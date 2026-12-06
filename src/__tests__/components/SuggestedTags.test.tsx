/**
 * Suggested tags on the product page (#510): what each visitor sees, what a
 * review sends, and where focus goes afterwards.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ProductDetail } from '@/components/ProductDetail'
import { SuggestedTags } from '@/components/SuggestedTags'
import { APIService } from '@/lib/api'
import type { Product, TagSuggestion, UserData } from '@/lib/types'
import { createMockProduct, createMockUserAccount } from '../helpers/create-mocks'

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }))

vi.mock('@/contexts/NotificationContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/contexts/NotificationContext')>()
  return {
    ...actual,
    useNotifications: () => ({ ...actual.useNotifications(), notify }),
  }
})

const product = createMockProduct({
  id: 'product-1',
  slug: 'cup-holder',
  name: 'Wheelchair cup holder',
  description: 'For people with limited mobility.',
  tags: ['cup'],
})

const user: UserData = { id: 'user-1', username: 'alice', avatarUrl: '' }

const SUGGESTIONS: TagSuggestion[] = [
  { tag: 'wheelchair', field: 'name', matchedText: 'wheelchair', method: 'lexicon' },
  { tag: 'mobility aid', field: 'description', matchedText: 'limited mobility', method: 'lexicon' },
]

function renderSuggested(props: Partial<Parameters<typeof SuggestedTags>[0]> = {}) {
  return render(<SuggestedTags product={product} user={user} {...props} />)
}

const section = () => screen.findByRole('region', { name: 'Suggested tags' })

describe('SuggestedTags', () => {
  beforeEach(() => {
    vi.spyOn(APIService, 'getTagSuggestions').mockResolvedValue(SUGGESTIONS)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it('lists each suggestion with the words that suggested it and named buttons', async () => {
    renderSuggested()

    const region = await section()
    expect(within(region).getByRole('heading', { level: 3, name: 'Suggested tags' })).toBeInTheDocument()
    expect(region).toHaveTextContent('wheelchair (found “wheelchair” in the name)')
    expect(region).toHaveTextContent('mobility aid (found “limited mobility” in the description)')
    // Visible text "Add" / "Not a fit" starts each accessible name (label in name).
    const add = within(region).getByRole('button', { name: 'Add tag wheelchair' })
    expect(add).toHaveTextContent('Add')
    expect(within(region).getByRole('button', { name: 'Not a fit: mobility aid' })).toHaveTextContent('Not a fit')
    expect(APIService.getTagSuggestions).toHaveBeenCalledWith('product-1')
  })

  it('adds a tag, reports the new tags and moves focus to the next suggestion', async () => {
    const review = vi.spyOn(APIService, 'reviewTagSuggestion').mockResolvedValue({
      productId: 'product-1',
      tag: 'wheelchair',
      decision: 'accepted',
      tags: ['cup', 'wheelchair'],
    })
    const onTagsChange = vi.fn()
    renderSuggested({ onTagsChange })

    await userEvent.click(await screen.findByRole('button', { name: 'Add tag wheelchair' }))

    expect(review).toHaveBeenCalledWith('product-1', 'wheelchair', 'accepted')
    expect(onTagsChange).toHaveBeenCalledWith(['cup', 'wheelchair'])
    expect(notify.success).toHaveBeenCalledWith('Added tag wheelchair')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Add tag wheelchair' })).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add tag mobility aid' })).toHaveFocus())
  })

  it('rejects a suggestion without changing tags, then says when all are reviewed', async () => {
    vi.spyOn(APIService, 'getTagSuggestions').mockResolvedValue([SUGGESTIONS[1]])
    const review = vi.spyOn(APIService, 'reviewTagSuggestion').mockResolvedValue({
      productId: 'product-1',
      tag: 'mobility aid',
      decision: 'rejected',
      tags: ['cup'],
    })
    const onTagsChange = vi.fn()
    renderSuggested({ onTagsChange })

    await userEvent.click(await screen.findByRole('button', { name: 'Not a fit: mobility aid' }))

    expect(review).toHaveBeenCalledWith('product-1', 'mobility aid', 'rejected')
    expect(onTagsChange).not.toHaveBeenCalled()
    expect(notify.success).toHaveBeenCalledWith("mobility aid won't be suggested for this product again")
    const done = await screen.findByText("You've reviewed all the suggested tags.")
    await waitFor(() => expect(done).toHaveFocus())
  })

  it('reports a refused review and reloads the current suggestions', async () => {
    vi.spyOn(APIService, 'reviewTagSuggestion').mockRejectedValue(
      new Error('Someone already reviewed this suggestion. Reload to see the current suggestions.')
    )
    const load = vi.spyOn(APIService, 'getTagSuggestions')
    load.mockResolvedValueOnce(SUGGESTIONS).mockResolvedValueOnce([SUGGESTIONS[1]])
    renderSuggested()

    await userEvent.click(await screen.findByRole('button', { name: 'Add tag wheelchair' }))

    expect(notify.error).toHaveBeenCalledWith(
      'Someone already reviewed this suggestion. Reload to see the current suggestions.'
    )
    await waitFor(() => expect(screen.queryByText(/found “wheelchair”/)).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add tag mobility aid' })).toHaveFocus())
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('ignores clicks while a review is saving', async () => {
    let finish: (value: Awaited<ReturnType<typeof APIService.reviewTagSuggestion>>) => void = () => {}
    const review = vi
      .spyOn(APIService, 'reviewTagSuggestion')
      .mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    renderSuggested()

    const add = await screen.findByRole('button', { name: 'Add tag wheelchair' })
    await userEvent.click(add)
    expect(add).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Not a fit: mobility aid' }))

    expect(review).toHaveBeenCalledTimes(1)
    finish({ productId: 'product-1', tag: 'wheelchair', decision: 'accepted', tags: ['wheelchair'] })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add tag mobility aid' })).not.toHaveAttribute('aria-disabled', 'true'))
  })

  it('shows signed-out visitors the suggestions and a sign-in button, without review buttons', async () => {
    const onRequireLogin = vi.fn()
    renderSuggested({ user: null, onRequireLogin })

    const region = await section()
    expect(within(region).queryByRole('button', { name: /^Add tag/ })).not.toBeInTheDocument()
    await userEvent.click(within(region).getByRole('button', { name: 'Sign in to review suggested tags' }))
    expect(onRequireLogin).toHaveBeenCalled()
  })

  it('hides suggestions the product already has, compared loosely', async () => {
    renderSuggested({ product: { ...product, tags: ['Mobility-Aid'] } })

    const region = await section()
    expect(within(region).getByRole('button', { name: 'Add tag wheelchair' })).toBeInTheDocument()
    expect(within(region).queryByText('mobility aid')).not.toBeInTheDocument()
  })

  it.each([
    ['there are no suggestions', () => vi.spyOn(APIService, 'getTagSuggestions').mockResolvedValue([])],
    ['the backend cannot provide them', () => vi.spyOn(APIService, 'getTagSuggestions').mockRejectedValue(new Error('Not Found'))],
  ])('shows nothing when %s', async (_, setup) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const load = setup()
    const { container } = renderSuggested()

    await waitFor(() => expect(load).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('does not ask for suggestions for a banned product', () => {
    const { container } = renderSuggested({ product: { ...product, banned: true } as Product })

    expect(APIService.getTagSuggestions).not.toHaveBeenCalled()
    expect(container).toBeEmptyDOMElement()
  })
})

describe('SuggestedTags on the product page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it('appears under the Tags heading and passes accepted tags up', async () => {
    vi.spyOn(APIService, 'getUserCollections').mockResolvedValue([])
    vi.spyOn(APIService, 'getProductOwners').mockResolvedValue([])
    vi.spyOn(APIService, 'getMyRequests').mockResolvedValue([])
    vi.spyOn(APIService, 'getTagSuggestions').mockResolvedValue([SUGGESTIONS[0]])
    vi.spyOn(APIService, 'reviewTagSuggestion').mockResolvedValue({
      productId: 'product-1',
      tag: 'wheelchair',
      decision: 'accepted',
      tags: ['cup', 'wheelchair'],
    })
    const onTagsChange = vi.fn()

    render(
      <MemoryRouter>
        <ProductDetail
          product={product}
          ratings={[]}
          discussions={[]}
          userCollections={[]}
          onBack={vi.fn()}
          onRate={vi.fn()}
          onDiscuss={vi.fn()}
          onAddTag={vi.fn()}
          onTagsChange={onTagsChange}
          allTags={[]}
          user={user}
          userAccount={createMockUserAccount({ id: 'user-1', username: 'alice', role: 'user' })}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { level: 2, name: /Tags/ })).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Add tag wheelchair' }))
    expect(onTagsChange).toHaveBeenCalledWith(['cup', 'wheelchair'])
  })
})
