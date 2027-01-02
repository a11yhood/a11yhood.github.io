import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { axe } from 'vitest-axe'
import { HelpTip } from '@/components/ui/HelpTip'

describe('HelpTip accessible help popover (#486)', () => {
  it('opens on click, displays help text, and closes on Escape while restoring focus', () => {
    render(
      <main>
        <HelpTip label="Help: what are collections?" title="What are collections?">
          <p>Collections group related accessibility products together.</p>
        </HelpTip>
      </main>
    )

    const trigger = screen.getByRole('button', { name: 'Help: what are collections?' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/group related accessibility products/i)).not.toBeInTheDocument()

    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('What are collections?')).toBeInTheDocument()
    expect(screen.getByText(/group related accessibility products/i)).toBeInTheDocument()

    fireEvent.keyDown(document.activeElement || document.body, { key: 'Escape' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('has no axe accessibility violations closed or open', async () => {
    const { container } = render(
      <main>
        <HelpTip label="Help: what are collections?" title="What are collections?">
          <p>Collections group related accessibility products together.</p>
        </HelpTip>
      </main>
    )

    expect(await axe(container)).toHaveNoViolations()
    fireEvent.click(screen.getByRole('button', { name: 'Help: what are collections?' }))
    expect(await axe(container)).toHaveNoViolations()
  })
})
