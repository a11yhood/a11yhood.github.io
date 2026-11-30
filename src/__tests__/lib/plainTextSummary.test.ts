import { describe, it, expect } from 'vitest'
import { createPlainTextSummary } from '@/lib/plainTextSummary'

describe('createPlainTextSummary', () => {
  it('keeps link text and drops the URL', () => {
    expect(createPlainTextSummary('See [the docs](https://example.com/a) now.', 300)).toBe(
      'See the docs now.'
    )
  })

  it('drops image syntax including the URL and alt-free images', () => {
    expect(createPlainTextSummary('Before ![Logo](https://example.com/logo.png) after.', 300)).toBe(
      'Before after.'
    )
    expect(createPlainTextSummary('A ![](https://example.com/x.jpg) B', 300)).toBe('A B')
  })

  it('removes list markers but keeps item text', () => {
    const md = '- first item\n- second item\n\n1. numbered one\n2. numbered two'
    expect(createPlainTextSummary(md, 300)).toBe(
      'first item second item numbered one numbered two'
    )
  })

  it('removes heading markers', () => {
    expect(createPlainTextSummary('## Big News\n\nBody text here.', 300)).toBe(
      'Big News Body text here.'
    )
  })

  it('keeps code text and drops fence markers and inline backticks', () => {
    const md = 'Run `npm test` now:\n\n```bash\nnpm run build\n```\n\nDone.'
    expect(createPlainTextSummary(md, 300)).toBe('Run npm test now: npm run build Done.')
  })

  it('removes emphasis markers', () => {
    expect(createPlainTextSummary('This is **bold** and *italic* and __strong__.', 300)).toBe(
      'This is bold and italic and strong.'
    )
  })

  it('returns very short posts unchanged apart from whitespace cleanup', () => {
    expect(createPlainTextSummary('  Hi there.  ', 300)).toBe('Hi there.')
    expect(createPlainTextSummary('', 300)).toBe('')
  })

  it('does not cut in the middle of a word', () => {
    const result = createPlainTextSummary('alpha beta gamma delta epsilon', 12)
    expect(result).toBe('alpha beta...')
    expect(result.endsWith('...')).toBe(true)
  })

  it('keeps the word when the cut lands exactly on a word boundary', () => {
    // "alpha beta" is exactly 10 chars and text[10] is a space
    expect(createPlainTextSummary('alpha beta gamma', 10)).toBe('alpha beta...')
  })

  it('hard-cuts a single word longer than the limit', () => {
    expect(createPlainTextSummary('supercalifragilistic', 5)).toBe('super...')
  })

  it('does not drop text between a less-than and a greater-than sign', () => {
    expect(createPlainTextSummary('a < b and c > d', 300)).toBe('a < b and c > d')
  })

  it('strips real HTML tags but keeps their text', () => {
    expect(createPlainTextSummary('<p>Hello <strong>world</strong></p><br/>', 300)).toBe(
      'Hello world'
    )
  })

  it.each([
    ['a code fence marker followed by text', '```npm test``` runs the suite', 'npm test runs the suite'],
    [
      'HTML in inline and fenced code',
      'Use `<main>` and `my_fn()` here; `__init__`.\n\n```html\n<main>Hi</main>\n```',
      'Use <main> and my_fn() here; __init__. <main>Hi</main>',
    ],
    [
      'nested and reference links',
      '[Braille](https://en.wikipedia.org/wiki/Braille_(disambiguation)) and [the [new] docs](https://example.com) and [Braille][g]\n\n[g]: https://example.com/reference',
      'Braille and the [new] docs and Braille',
    ],
    [
      'an autolink URL',
      'Visit <https://example.com> today.',
      'Visit example.com today.',
    ],
    [
      'tables, thematic breaks and setext headings',
      'Heading\n=======\n\n| Name | Status |\n| --- | --- |\n| keyboard | supported |\n\n---\n\nAfter.',
      'Heading Name Status keyboard supported After.',
    ],
    [
      'strikethrough, task boxes, comments and entities',
      '~~old~~\n\n- [ ] todo\n- [x] done\n\n<!-- secret -->Visible &amp; decoded.',
      'old todo done Visible & decoded.',
    ],
    ['escaped punctuation', String.raw`\*literal\* and \[text\].`, '*literal* and [text].'],
  ])('renders %s as plain text', (_name, markdown, expected) => {
    expect(createPlainTextSummary(markdown, 500)).toBe(expected)
  })

  it('does not expose URLs from images', () => {
    expect(createPlainTextSummary('![x](https://e.com/a_(1).png)', 300)).toBe('')
  })

  it('keeps bare URLs including their path, without the scheme', () => {
    expect(
      createPlainTextSummary('Our site is https://example.org/path, join.', 300)
    ).toBe('Our site is example.org/path, join.')
    expect(createPlainTextSummary('<https://example.org/path>', 300)).toBe(
      'example.org/path'
    )
  })

  it('normalizes encoded URL hrefs before matching visible URL text', () => {
    expect(
      createPlainTextSummary(
        '[https://example.com/café](https://example.com/café) and [https://en.wikipedia.org/wiki/A|B](https://en.wikipedia.org/wiki/A|B)',
        300
      )
    ).toBe('example.com/café and en.wikipedia.org/wiki/A|B')
  })

  it('keeps spaces at Markdown hard breaks and between HTML blocks', () => {
    expect(createPlainTextSummary('line one  \nline two\n\nnext paragraph', 300)).toBe(
      'line one line two next paragraph'
    )
    expect(createPlainTextSummary('a<br>b<div>one</div><div>two</div>', 300)).toBe(
      'a b one two'
    )
  })

  it('separates details, summary, and center block content', () => {
    expect(
      createPlainTextSummary(
        'Before<details><summary>More</summary>Hidden</details><center>Centered</center>Next',
        300
      )
    ).toBe('Before More Hidden Centered Next')
  })

  it('removes style and script contents', () => {
    expect(
      createPlainTextSummary(
        'Hi\n\n<style>.a{color:red}</style><script>alert("x")</script>',
        300
      )
    ).toBe('Hi')
  })

  it('does not discard most of a no-space summary when an early space is present', () => {
    expect(createPlainTextSummary('A 你好世界，这是中文内容，应该继续显示', 10)).toBe(
      'A 你好世界，这是中...'
    )
  })

  it('does not split a joined emoji when truncating', () => {
    expect(createPlainTextSummary('alpha 👩‍👩‍👧‍👦 beta', 7)).toBe('alpha 👩‍👩‍👧‍👦...')
  })
})
