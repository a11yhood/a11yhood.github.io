import { useEffect, useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

function MarkdownPage({ title, file }: { title: string; file: string }) {
  const [content, setContent] = useState<string>('')
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const loadAbout = async () => {
      setIsLoading(true)
      setError(null)
      try {
        const response = await fetch(file)
        if (!response.ok) {
          throw new Error(`Failed to load page content (status ${response.status})`)
        }
        const markdown = await response.text()
        const html = await marked.parse(markdown)
        const safeHtml = DOMPurify.sanitize(html)
        setContent(safeHtml)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load page content'
        setError(message)
        setContent('')
      } finally {
        setIsLoading(false)
      }
    }

    loadAbout()
  }, [file])

  return (
    // Rendered inside App's <main> landmark — use div to avoid nested <main> elements
    <div className="max-w-4xl mx-auto px-4 py-10">
      <header className="mb-6">
        <h1 className="text-xl leading-none font-semibold">{title}</h1>
      </header>
      <Card>
        <CardContent>
          {isLoading && (
            <p className="text-muted-foreground">Loading...</p>
          )}
          {error && (
            <p className="text-destructive">{error}</p>
          )}
          {!isLoading && !error && (
            <div
              className="prose prose-sm sm:prose max-w-none text-foreground"
              dangerouslySetInnerHTML={{ __html: content }}
            />
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export function AboutPage() {
  return <MarkdownPage title="About a11yhood" file="/about.md" />
}

export function PrivacyPage() {
  return <MarkdownPage title="Privacy Policy" file="/privacy.md" />
}
