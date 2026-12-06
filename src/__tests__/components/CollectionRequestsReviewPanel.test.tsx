import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { CollectionRequestsReviewPanel } from '@/components/CollectionRequestsReviewPanel'
import { APIService } from '@/lib/api'
import { createMockProduct } from '../helpers/create-mocks'
import type { Collection, UserAccount, UserRequest } from '@/lib/types'

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/contexts/NotificationContext', () => ({
  useNotifications: () => ({ notify }),
}))

const ME = 'owner-1'

function makeRequest(overrides: Partial<UserRequest>): UserRequest {
  return {
    id: 'req-1',
    userId: 'requester-1',
    userName: '',
    type: 'collection-add-product',
    status: 'pending',
    createdAt: Date.parse('2026-12-06T12:00:00Z'),
    collectionId: 'collection-1',
    productId: 'product-1',
    reason: 'Fits this collection',
    ...overrides,
  }
}

function renderPanel() {
  return render(
    <MemoryRouter>
      <CollectionRequestsReviewPanel userId={ME} />
    </MemoryRouter>
  )
}

describe('CollectionRequestsReviewPanel', () => {
  beforeEach(() => {
    vi.spyOn(APIService, 'getCollection').mockResolvedValue({
      id: 'collection-1',
      name: 'Accessible Gadgets',
    } as Collection)
    vi.spyOn(APIService, 'getProductById').mockResolvedValue(
      createMockProduct({ id: 'product-1', slug: 'cool-widget', name: 'Cool Widget' })
    )
    vi.spyOn(APIService, 'getUserAccount').mockResolvedValue({
      id: 'requester-1',
      username: 'requester',
      displayName: 'Rita Requester',
    } as UserAccount)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it('renders nothing when there is nothing to review', async () => {
    vi.spyOn(APIService, 'getAllRequests').mockResolvedValue([])
    const { container } = renderPanel()
    await waitFor(() => expect(APIService.getAllRequests).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('lists only pending collection requests from other people', async () => {
    vi.spyOn(APIService, 'getAllRequests').mockResolvedValue([
      makeRequest({ id: 'shown' }),
      makeRequest({ id: 'mine', userId: ME }),
      makeRequest({ id: 'done', status: 'approved' }),
      makeRequest({ id: 'product-editor', type: 'product-ownership', collectionId: undefined }),
    ])
    renderPanel()

    expect(await screen.findByRole('heading', { name: /requests for your collections/i })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^approve$/i })).toHaveLength(1)
  })

  it('shows who is asking, which product, and which collection', async () => {
    vi.spyOn(APIService, 'getAllRequests').mockResolvedValue([makeRequest({})])
    renderPanel()

    expect(await screen.findByText('Add Cool Widget to Accessible Gadgets')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Rita Requester' })).toHaveAttribute('href', '/profile/requester')
    expect(screen.getByText('Fits this collection')).toBeInTheDocument()
  })

  it('approves a request and refreshes the list', async () => {
    const getAll = vi
      .spyOn(APIService, 'getAllRequests')
      .mockResolvedValueOnce([makeRequest({})])
      .mockResolvedValue([])
    const approve = vi.spyOn(APIService, 'approveRequest').mockResolvedValue({} as never)
    const user = userEvent.setup()

    const { container } = renderPanel()
    await user.click(await screen.findByRole('button', { name: /^approve$/i }))

    await waitFor(() => expect(approve).toHaveBeenCalledWith('req-1', ME))
    expect(notify.success).toHaveBeenCalledWith('Request approved')
    await waitFor(() => expect(container).toBeEmptyDOMElement())
    expect(getAll).toHaveBeenCalledTimes(2)
  })

  it('rejects a request without approving it', async () => {
    vi.spyOn(APIService, 'getAllRequests')
      .mockResolvedValueOnce([makeRequest({})])
      .mockResolvedValue([])
    const approve = vi.spyOn(APIService, 'approveRequest')
    const reject = vi.spyOn(APIService, 'rejectRequest').mockResolvedValue({} as never)
    const user = userEvent.setup()

    renderPanel()
    await user.click(await screen.findByRole('button', { name: /^reject$/i }))

    await waitFor(() => expect(reject).toHaveBeenCalledWith('req-1', ME))
    expect(approve).not.toHaveBeenCalled()
  })

  it('shows the backend reason when approval fails, and reloads', async () => {
    const getAll = vi.spyOn(APIService, 'getAllRequests').mockResolvedValue([makeRequest({})])
    vi.spyOn(APIService, 'approveRequest').mockRejectedValue({
      data: { detail: 'The collection or product no longer exists' },
    })
    const user = userEvent.setup()

    renderPanel()
    await user.click(await screen.findByRole('button', { name: /^approve$/i }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('The collection or product no longer exists')
    )
    await waitFor(() => expect(getAll).toHaveBeenCalledTimes(2))
  })

  it('shows the requester\'s real role, not a hard-coded one', async () => {
    vi.spyOn(APIService, 'getAllRequests').mockResolvedValue([makeRequest({})])
    vi.mocked(APIService.getUserAccount).mockResolvedValue({
      id: 'requester-1',
      username: 'requester',
      displayName: 'Rita Requester',
      role: 'moderator',
    } as UserAccount)

    renderPanel()

    await screen.findByText('Add Cool Widget to Accessible Gadgets')
    expect(screen.getByText('Moderator')).toBeInTheDocument()
  })

  it('disables every review button while one request is being processed', async () => {
    vi.spyOn(APIService, 'getAllRequests').mockResolvedValue([
      makeRequest({ id: 'first' }),
      makeRequest({ id: 'second', userId: 'requester-2' }),
    ])
    let finish: (value: never) => void = () => {}
    vi.spyOn(APIService, 'approveRequest').mockReturnValue(
      new Promise<never>((resolve) => {
        finish = resolve
      })
    )
    const user = userEvent.setup()

    renderPanel()
    const approveButtons = await screen.findAllByRole('button', { name: /^approve$/i })
    expect(approveButtons).toHaveLength(2)
    await user.click(approveButtons[0])

    // While the first approval is in flight there is nothing left to click on either card.
    await waitFor(() => expect(screen.queryAllByRole('button', { name: /^(approve|reject)$/i })).toHaveLength(0))

    finish({} as never)
    await waitFor(() => expect(APIService.getAllRequests).toHaveBeenCalledTimes(2))
  })
})
