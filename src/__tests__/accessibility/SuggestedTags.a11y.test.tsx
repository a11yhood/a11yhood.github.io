/**
 * Suggested tags (#510): no axe violations signed in or out, and once every
 * suggestion is reviewed.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SuggestedTags } from '@/components/SuggestedTags'
import { APIService } from '@/lib/api'
import { NotificationProvider } from '@/contexts/NotificationContext'
import { createMockProduct } from '../helpers/create-mocks'
import { runA11yScan } from '../helpers/a11y'

const product = createMockProduct({ id: 'product-1', name: 'Wheelchair cup holder', tags: [] })

function renderSuggested(signedIn: boolean) {
  return render(
    <NotificationProvider>
      <main>
        <h2>Tags</h2>
        <SuggestedTags
          product={product}
          user={signedIn ? { id: 'user-1', username: 'alice', avatarUrl: '' } : null}
          onRequireLogin={vi.fn()}
        />
      </main>
    </NotificationProvider>
  )
}

describe('SuggestedTags accessibility', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    ['signed in', true],
    ['signed out', false],
  ])('has no axe violations when %s', async (_, signedIn) => {
    vi.spyOn(APIService, 'getTagSuggestions').mockResolvedValue([
      { tag: 'wheelchair', field: 'name', matchedText: 'wheelchair', method: 'lexicon' },
    ])
    const { container } = renderSuggested(signedIn)
    await screen.findByRole('region', { name: 'Suggested tags' })

    const results = await runA11yScan(container)
    expect(results.violations).toHaveLength(0)
  })

  it('has no axe violations after every suggestion is reviewed', async () => {
    vi.spyOn(APIService, 'getTagSuggestions').mockResolvedValue([
      { tag: 'wheelchair', field: 'name', matchedText: 'wheelchair', method: 'lexicon' },
    ])
    vi.spyOn(APIService, 'reviewTagSuggestion').mockResolvedValue({
      productId: 'product-1',
      tag: 'wheelchair',
      decision: 'rejected',
      tags: [],
    })
    const { container } = renderSuggested(true)
    await userEvent.click(await screen.findByRole('button', { name: 'Not a fit: wheelchair' }))
    await screen.findByText("You've reviewed all the suggested tags.")

    const results = await runA11yScan(container)
    expect(results.violations).toHaveLength(0)
  })
})
