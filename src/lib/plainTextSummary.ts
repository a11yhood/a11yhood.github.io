import { Marked } from 'marked'

const summaryMarkdown = new Marked({ breaks: false })

/** Build a plain-text preview without changing the app's shared Markdown renderer. */
export function createPlainTextSummary(markdown: string, maxLength: number): string {
  const text = markdownToPlainText(markdown)
  return truncateAtWordBoundary(text, maxLength)
}

function markdownToPlainText(markdown: string): string {
  const html = summaryMarkdown.parse(markdown, { async: false })
  const document = new DOMParser().parseFromString(html, 'text/html')

  document.querySelectorAll('script, style').forEach((element) => element.remove())

  // Keep bare URLs readable but avoid repeating their scheme. Descriptive link
  // text and image links already have useful labels (or are omitted by Marked).
  for (const link of document.querySelectorAll('a')) {
    const href = link.getAttribute('href')?.trim()
    const visibleText = link.textContent?.trim()
    if (
      href &&
      visibleText &&
      normalizeUrlForComparison(href) === normalizeUrlForComparison(visibleText)
    ) {
      link.replaceWith(visibleText.replace(/^https?:\/\//i, ''))
    }
  }

  return readTextWithBlockSeparators(document.body).replace(/\s+/g, ' ').trim()
}

const blockElements = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'CENTER', 'DD', 'DETAILS', 'DIV', 'DL', 'DT',
  'FIELDSET',
  'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'SUMMARY', 'TABLE',
  'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL',
])

function normalizeUrlForComparison(value: string): string {
  try {
    return decodeURI(value)
  } catch {
    return value
  }
}

function readTextWithBlockSeparators(root: Node): string {
  let text = ''

  const visit = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.textContent ?? ''
      return
    }

    if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_NODE) return

    const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : undefined
    const isBlock = Boolean(element && blockElements.has(element.tagName))
    if (isBlock && text && !/\s$/.test(text)) text += ' '

    if (element?.tagName === 'BR') {
      text += ' '
    } else {
      node.childNodes.forEach(visit)
    }

    if (isBlock && text && !/\s$/.test(text)) text += ' '
  }

  visit(root)
  return text
}

function graphemes(text: string): string[] {
  if (typeof Intl.Segmenter === 'function') {
    return Array.from(
      new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text),
      ({ segment }) => segment
    )
  }

  const units = Array.from(text)
  const result: string[] = []
  let regionalIndicators = 0

  for (const unit of units) {
    const codePoint = unit.codePointAt(0) ?? 0
    const isRegionalIndicator = codePoint >= 0x1f1e6 && codePoint <= 0x1f1ff
    const isEmojiModifier = codePoint >= 0x1f3fb && codePoint <= 0x1f3ff
    const isEmojiTag = codePoint >= 0xe0020 && codePoint <= 0xe007f
    const previous = result.length - 1
    const joinsPrevious =
      previous >= 0 &&
      (unit === '\u200d' ||
        result[previous].endsWith('\u200d') ||
        isEmojiModifier ||
        isEmojiTag ||
        /\p{Mark}/u.test(unit) ||
        (isRegionalIndicator && regionalIndicators % 2 === 1))

    if (joinsPrevious) result[previous] += unit
    else result.push(unit)

    regionalIndicators = isRegionalIndicator ? regionalIndicators + 1 : 0
  }

  return result
}

function truncateAtWordBoundary(text: string, maxLength: number): string {
  const units = graphemes(text)
  if (units.length <= maxLength) return text

  const cut = units.slice(0, maxLength).join('')
  // If the cut lands exactly on a space, the slice already ends on a whole word.
  if (units[maxLength] === ' ') {
    return cut.replace(/[\s.,;:!?-]+$/, '') + '...'
  }
  const lastSpace = cut.lastIndexOf(' ')
  // Prefer a nearby word boundary, but don't discard a long CJK/no-space run
  // just because it contains an early space near the beginning.
  const base = lastSpace >= Math.floor(maxLength * 0.75) ? cut.slice(0, lastSpace) : cut
  return base.replace(/[\s.,;:!?-]+$/, '') + '...'
}
