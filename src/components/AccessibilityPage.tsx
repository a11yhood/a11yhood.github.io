import { useMemo } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { renderMarkdown } from '@/lib/markdown'
import accessibilityMarkdown from '../../ACCESSIBILITY.md?raw'

/**
 * AccessibilityPage — renders the repo's ACCESSIBILITY.md as the single source
 * of truth so the website statement and repository document never drift apart.
 */
export function AccessibilityPage() {
  const safeHtml = useMemo(() => renderMarkdown(accessibilityMarkdown), [])

  return (
    // Rendered inside App's <main> landmark — use article/div to avoid nested <main> elements
    <article aria-label="Accessibility statement" className="max-w-4xl mx-auto px-4 py-10">
      <Card>
        <CardContent className="pt-6">
          <div
            className="prose prose-sm sm:prose max-w-none text-foreground"
            dangerouslySetInnerHTML={{ __html: safeHtml }}
          />
        </CardContent>
      </Card>
    </article>
  )
}
