/**
 * Contract tests for request moderation API calls used by AdminRequestsPanel.
 *
 * These tests assert endpoint, HTTP method, and payload shape without relying
 * on a live backend so failures are deterministic and not network-dependent.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { APIError, APIService } from '@/lib/api'
import { AdminRequestsPanel } from '@/components/AdminRequestsPanel'
import { Product, UserRequest } from '@/lib/types'

vi.mock('@/contexts/NotificationContext', () => ({
  useNotifications: () => ({
    notify: {
      success: vi.fn(),
      error: vi.fn(),
    },
    // Read by DialogNotifications inside the review dialog.
    notifications: [],
    dismiss: vi.fn(),
    dismissModal: vi.fn(),
  }),
}))

describe('AdminRequestsPanel API Contract', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sends PATCH /api/requests/{id} with approved status', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'req-123',
          status: 'approved',
          created_at: '2026-01-01T00:00:00Z',
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      )
    )

    const result = await APIService.approveRequest('req-123', 'admin-id', 'looks good')

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, options] = fetchSpy.mock.calls[0]
    expect(String(url)).toContain('/api/requests/req-123')
    expect(options?.method).toBe('PATCH')
    expect(options?.headers).toMatchObject({
      'Content-Type': 'application/json',
    })
    expect(options?.body).toBe(JSON.stringify({ status: 'approved', reviewer_note: 'looks good' }))

    expect(result).toBeTruthy()
    expect(result?.status).toBe('approved')
    expect((result as any)?.created_at).toBeUndefined()
  })

  it('sends PATCH /api/requests/{id} with rejected status', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'req-456',
          status: 'rejected',
          created_at: '2026-01-01T00:00:00Z',
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      )
    )

    const result = await APIService.rejectRequest('req-456', 'admin-id', 'does not meet criteria')

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, options] = fetchSpy.mock.calls[0]
    expect(String(url)).toContain('/api/requests/req-456')
    expect(options?.method).toBe('PATCH')
    expect(options?.body).toBe(JSON.stringify({ status: 'rejected', reviewer_note: 'does not meet criteria' }))

    expect(result).toBeTruthy()
    expect(result?.status).toBe('rejected')
  })

  it('throws APIError when moderation request fails', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ detail: 'Not authorized to moderate this request' }),
        {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }
      )
    )

    await expect(APIService.approveRequest('req-789', 'moderator-id')).rejects.toEqual(
      expect.objectContaining<Partial<APIError>>({
        name: 'APIError',
        status: 403,
      })
    )
  })
})

describe('AdminRequestsPanel product ownership request resolution', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('resolves request product by ID when product is missing from props list', async () => {
    const request: UserRequest = {
      id: 'req-product-1',
      userId: 'user-123',
      userName: 'Requester',
      type: 'product-ownership',
      status: 'pending',
      createdAt: Date.now(),
      productId: 'b5a1cc2b-a50c-4017-b215-b2921a030ef1',
    }

    const resolvedProduct: Product = {
      id: 'b5a1cc2b-a50c-4017-b215-b2921a030ef1',
      slug: 'assistive-widget',
      name: 'Assistive Widget',
      source: 'Github',
      description: 'A test product resolved by ID',
      tags: ['a11y'],
      createdAt: Date.now(),
      editorIds: [],
    }

    vi.spyOn(APIService, 'getAllRequests').mockResolvedValue([request])
    vi.spyOn(APIService, 'getUserAccount').mockResolvedValue({
      id: 'user-123',
      role: 'user',
      username: 'requester',
    })
    const getProductSpy = vi.spyOn(APIService, 'getProductById').mockResolvedValue(resolvedProduct)

    render(
      <MemoryRouter>
        <AdminRequestsPanel adminId="admin-1" products={[]} canManageRoleRequests />
      </MemoryRouter>
    )

    expect(await screen.findByText('Assistive Widget')).toBeInTheDocument()
    expect(screen.queryByText('Product Not Found')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled()
    expect(getProductSpy).toHaveBeenCalledWith('b5a1cc2b-a50c-4017-b215-b2921a030ef1')
  })
})

describe('AdminRequestsPanel ban appeals (#509)', () => {
  const appeal: UserRequest = {
    id: 'appeal-1',
    userId: 'user-123',
    userName: 'Requester',
    type: 'ban-appeal',
    status: 'pending',
    createdAt: Date.now(),
    productId: 'product-1',
    reason: 'It is a switch adapter, which is assistive tech',
  }

  const bannedProduct: Product = {
    id: 'product-1',
    slug: 'switch-adapter',
    name: 'Switch Adapter',
    source: 'Github',
    description: 'A switch adapter',
    tags: [],
    createdAt: Date.now(),
    editorIds: [],
    banned: true,
    bannedReason: 'Not an assistive product',
  }

  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(APIService, 'getUserAccount').mockResolvedValue({ id: 'user-123', role: 'user', username: 'requester' })
  })

  function renderPanel(products: Product[] = []) {
    return render(
      <MemoryRouter>
        <AdminRequestsPanel adminId="mod-1" products={products} canManageRoleRequests={false} />
      </MemoryRouter>
    )
  }

  it('labels the appeal and shows the product, its ban reason and the appeal text', async () => {
    vi.spyOn(APIService, 'getAllRequests').mockResolvedValue([appeal])
    // The page's product list may be stale, so appealed products are always fetched.
    const getProduct = vi.spyOn(APIService, 'getProductById').mockResolvedValue(bannedProduct)
    renderPanel([{ ...bannedProduct, banned: false }])

    expect(await screen.findByText('Ban reason: Not an assistive product')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Ban Appeal' })).toBeInTheDocument()
    expect(screen.getByText('Appeal from user:')).toBeInTheDocument()
    expect(screen.getByText('It is a switch adapter, which is assistive tech')).toBeInTheDocument()
    expect(getProduct).toHaveBeenCalledWith('product-1')
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled()
  })

  it('explains that approving unbans the product and sends the reviewer note', async () => {
    vi.spyOn(APIService, 'getAllRequests').mockResolvedValue([appeal])
    vi.spyOn(APIService, 'getProductById').mockResolvedValue(bannedProduct)
    const approve = vi.spyOn(APIService, 'approveRequest').mockResolvedValue({ ...appeal, status: 'approved' })
    renderPanel()

    await screen.findByText('Ban reason: Not an assistive product')
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))

    const dialog = await screen.findByRole('dialog', { name: 'Approve Request' })
    expect(dialog).toHaveAccessibleDescription(/This unbans the product/)
    await userEvent.type(screen.getByRole('textbox', { name: 'Note to the requester (optional)' }), 'Thanks for explaining')
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))

    await waitFor(() => expect(approve).toHaveBeenCalledWith('appeal-1', 'mod-1', 'Thanks for explaining'))
  })

  it('tells the reviewer that rejecting keeps the ban', async () => {
    vi.spyOn(APIService, 'getAllRequests').mockResolvedValue([appeal])
    vi.spyOn(APIService, 'getProductById').mockResolvedValue(bannedProduct)
    renderPanel()

    await screen.findByText('Ban reason: Not an assistive product')
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }))

    expect(await screen.findByRole('dialog', { name: 'Reject Request' })).toHaveAccessibleDescription(
      /The product stays banned/
    )
  })

  it('blocks approval when the appealed product was deleted', async () => {
    vi.spyOn(APIService, 'getAllRequests').mockResolvedValue([{ ...appeal, productId: undefined }])
    renderPanel()

    expect(await screen.findByText('Product Not Found')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reject' })).toBeEnabled()
  })

  it('shows when an appealed product is no longer banned', async () => {
    vi.spyOn(APIService, 'getAllRequests').mockResolvedValue([{ ...appeal, status: 'approved', reviewerNote: 'Unbanned' }])
    vi.spyOn(APIService, 'getProductById').mockResolvedValue({ ...bannedProduct, banned: false, bannedReason: undefined })
    renderPanel()

    await userEvent.click(await screen.findByRole('tab', { name: /Reviewed/ }))
    expect(await screen.findByText('This product is no longer banned.')).toBeInTheDocument()
    expect(screen.getByText("Reviewer's note:")).toBeInTheDocument()
  })
})
