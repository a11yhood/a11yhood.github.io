import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CollapsibleCard } from '@/components/CollapsibleCard'
import { DiscussionSection } from '@/components/DiscussionSection'

describe('CollapsibleCard (F-28)', () => {
  it('updates the caret when toggled in uncontrolled mode', () => {
    const { container } = render(<CollapsibleCard title="Details">body</CollapsibleCard>)
    const details = container.querySelector('details') as HTMLDetailsElement
    const caret = () => container.querySelector('[data-slot="card-action"] svg')?.outerHTML

    const openCaret = caret()
    details.open = false
    fireEvent(details, new Event('toggle'))
    expect(caret()).not.toEqual(openCaret)
    details.open = true
    fireEvent(details, new Event('toggle'))
    expect(caret()).toEqual(openCaret)
  })
})

describe('DiscussionSection (F-12)', () => {
  const user = { id: 'u1', username: 'alex' }

  it('re-enables Post and keeps the draft when onDiscuss rejects', async () => {
    const onDiscuss = vi.fn().mockRejectedValue(new Error('network'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const u = userEvent.setup()
    render(<DiscussionSection discussions={[]} user={user} onDiscuss={onDiscuss} />)

    const box = screen.getByRole('textbox')
    await u.type(box, 'hello there')
    const post = screen.getByRole('button', { name: /post|start/i })
    await u.click(post)

    await waitFor(() => expect(onDiscuss).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(post).toBeEnabled())
    expect(box).toHaveValue('hello there')
  })
})

describe('AppFooter (F-32a)', () => {
  it('lets the link row wrap for 400% zoom', async () => {
    const { AppFooter } = await import('@/components/AppFooter')
    render(<AppFooter />)
    const row = screen.getByRole('navigation', { name: 'Footer links' }).firstElementChild
    expect(row?.className).toContain('flex-wrap')
  })
})
