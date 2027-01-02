import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { CollectionDetail } from '@/components/CollectionDetail'
import { APIService } from '@/lib/api'
import { createMockProduct } from '../helpers/create-mocks'
import type { Collection, UserAccount } from '@/lib/types'

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/contexts/NotificationContext', () => ({
  useNotifications: () => ({ notify }),
}))

const collection: Collection = {
  id: 'collection-1',
  slug: 'collection-1',
  name: 'Accessible Gadgets',
  userId: 'owner-1',
  username: 'owner-user',
  entries: [],
  productSlugs: [],
  isPublic: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}

const requester = {
  id: 'user-1',
  username: 'requester',
  displayName: 'Requester',
  role: 'user',
} as UserAccount

function renderDetail({ isOwner = false, account = requester as UserAccount | null } = {}) {
  return render(
    <MemoryRouter>
      <CollectionDetail
        collection={collection}
        collections={[collection]}
        ratings={[]}
        products={[]}
        onBack={vi.fn()}
        onRemoveProduct={vi.fn()}
        onSelectProduct={vi.fn()}
        isOwner={isOwner}
        userAccount={account}
        onDeleteProduct={vi.fn()}
      />
    </MemoryRouter>
  )
}

async function submitRef(ref: string) {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText(/request a product be added/i), ref)
  await user.click(screen.getByRole('button', { name: /request to add product/i }))
}

describe('CollectionDetail: request a product be added', () => {
  beforeEach(() => {
    vi.spyOn(APIService, 'getCollectionEditors').mockResolvedValue({
      collectionId: collection.id,
      editorIds: [],
    })
    vi.spyOn(APIService, 'getMyRequests').mockResolvedValue([])
    vi.spyOn(APIService, 'getUserAccount').mockResolvedValue(requester)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it('is hidden from signed-out visitors and from the collection owner', async () => {
    const signedOut = renderDetail({ account: null })
    expect(screen.queryByLabelText(/request a product be added/i)).not.toBeInTheDocument()
    signedOut.unmount()

    renderDetail({ isOwner: true, account: { ...requester, id: 'owner-1' } as UserAccount })
    await waitFor(() => expect(APIService.getCollectionEditors).toHaveBeenCalled())
    expect(screen.queryByLabelText(/request a product be added/i)).not.toBeInTheDocument()
  })

  it('keeps the button disabled until a product is entered', async () => {
    renderDetail()
    await screen.findByLabelText(/request a product be added/i)
    expect(screen.getByRole('button', { name: /request to add product/i })).toBeDisabled()
  })

  it('looks the product up from a pasted page link and sends the request', async () => {
    const product = createMockProduct({ id: 'product-9', slug: 'cool-widget', name: 'Cool Widget' })
    vi.spyOn(APIService, 'getProduct').mockResolvedValue(product)
    const create = vi.spyOn(APIService, 'createUserRequest').mockResolvedValue({} as never)

    renderDetail()
    await submitRef('https://a11yhood.org/product/cool-widget?tab=reviews')

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
    expect(APIService.getProduct).toHaveBeenCalledWith('cool-widget')
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'collection-add-product',
        collectionId: 'collection-1',
        productId: 'product-9',
        userId: 'user-1',
        reason: 'Please add Cool Widget to Accessible Gadgets.',
      })
    )
    expect(notify.success).toHaveBeenCalled()
    // The field is cleared so the same request isn't resent by accident.
    expect(screen.getByLabelText(/request a product be added/i)).toHaveValue('')
  })

  it('accepts a bare product id or slug', async () => {
    vi.spyOn(APIService, 'getProduct').mockResolvedValue(createMockProduct({ id: 'product-9' }))
    vi.spyOn(APIService, 'createUserRequest').mockResolvedValue({} as never)

    renderDetail()
    await submitRef('product-9')

    await waitFor(() => expect(APIService.createUserRequest).toHaveBeenCalled())
    expect(APIService.getProduct).toHaveBeenCalledWith('product-9')
  })

  it('shows an error and sends nothing when the product is not found', async () => {
    vi.spyOn(APIService, 'getProduct').mockResolvedValue(null)
    const create = vi.spyOn(APIService, 'createUserRequest')

    renderDetail()
    await submitRef('https://a11yhood.org/product/nope')

    expect(await screen.findByRole('alert')).toHaveTextContent(/product not found/i)
    expect(create).not.toHaveBeenCalled()
  })

  it('shows the backend reason when the request is refused', async () => {
    vi.spyOn(APIService, 'getProduct').mockResolvedValue(createMockProduct({ id: 'product-9' }))
    vi.spyOn(APIService, 'createUserRequest').mockRejectedValue({
      data: { detail: 'Product is already in this collection' },
    })

    renderDetail()
    await submitRef('product-9')

    expect(await screen.findByRole('alert')).toHaveTextContent('Product is already in this collection')
    expect(notify.success).not.toHaveBeenCalled()
  })
})
