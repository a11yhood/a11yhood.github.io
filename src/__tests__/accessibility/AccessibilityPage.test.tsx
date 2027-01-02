import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { axe } from 'vitest-axe'
import { AccessibilityPage } from '@/components/AccessibilityPage'
import { AppFooter } from '@/components/AppFooter'

describe('AccessibilityPage (#586)', () => {
  it('renders ACCESSIBILITY.md with one h1, logical headings, and an accessible severity table', () => {
    const { container } = render(<AccessibilityPage />)

    // Single h1 from ACCESSIBILITY.md
    const h1s = container.querySelectorAll('h1')
    expect(h1s).toHaveLength(1)
    expect(h1s[0].textContent).toBe('Accessibility')

    // No skipped heading levels (h1 -> h2 only in ACCESSIBILITY.md)
    const headings = Array.from(container.querySelectorAll('h1, h2, h3, h4, h5, h6'))
    let prevLevel = 0
    for (const h of headings) {
      const level = Number(h.tagName.slice(1))
      expect(level).toBeLessThanOrEqual(prevLevel + 1)
      prevLevel = level
    }

    // Severity table is a real accessible table with scoped column headers
    const table = container.querySelector('table')
    expect(table).not.toBeNull()
    const ths = Array.from(container.querySelectorAll('table thead th'))
    expect(ths.map((th) => th.textContent?.trim())).toEqual(['Level', 'Meaning', 'Example'])
    for (const th of ths) {
      expect(th.getAttribute('scope')).toBe('col')
    }
    const rows = container.querySelectorAll('table tbody tr')
    expect(rows.length).toBeGreaterThanOrEqual(4)

    // Contact email and GitHub issue reporting link are present
    expect(container.textContent).toContain('create-contact@uw.edu')
    const issueLink = screen.getByRole('link', { name: /open an issue/i })
    expect(issueLink).toHaveAttribute(
      'href',
      'https://github.com/a11yhood/a11yhood.github.io/issues/new'
    )
    expect(issueLink).toHaveAttribute('target', '_blank')
    expect(issueLink).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('has no axe accessibility violations', async () => {
    const { container } = render(
      <main>
        <AccessibilityPage />
      </main>
    )
    const results = await axe(container)
    expect(results).toHaveNoViolations()
  })

  it('is linked from AppFooter', () => {
    render(<AppFooter />)
    const link = screen.getByRole('link', { name: /^accessibility$/i })
    expect(link).toHaveAttribute('href', '/accessibility')
  })
})
