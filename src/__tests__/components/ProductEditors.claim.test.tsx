import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ProductEditors } from '@/components/ProductEditors'
import { APIService } from '@/lib/api'

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }))

vi.mock('@/contexts/NotificationContext', () => ({
  useNotifications: () => ({ notify }),
}))

const account = { id: 'user-1', username: 'claimant', role: 'user' }

async function submitRequest(status: 'approved' | 'pending', onEditorsChange = vi.fn()) {
  vi.spyOn(APIService, 'createUserRequest').mockResolvedValue({ status } as Awaited<
    ReturnType<typeof APIService.createUserRequest>
  >)

  render(
    <MemoryRouter>
      <ProductEditors
        productId="product-1"
        username="claimant"
        isEditor={false}
        onEditorsChange={onEditorsChange}
      />
    </MemoryRouter>
  )

  fireEvent.click(await screen.findByRole('button', { name: /become an editor/i }))
  fireEvent.click(screen.getByRole('button', { name: /submit request/i }))
  await waitFor(() => expect(notify.success).toHaveBeenCalled())
  return onEditorsChange
}

describe('ProductEditors ownership requests', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    notify.success.mockClear()
    vi.spyOn(APIService, 'getProductOwners').mockResolvedValue([])
    vi.spyOn(APIService, 'getMyRequests').mockResolvedValue([])
    vi.spyOn(APIService, 'getUserAccount').mockResolvedValue(
      account as unknown as Awaited<ReturnType<typeof APIService.getUserAccount>>
    )
  })

  it('reports editor access and refreshes when approved at once', async () => {
    const onEditorsChange = await submitRequest('approved')

    expect(notify.success).toHaveBeenCalledWith('You are now an editor of this product')
    await waitFor(() => expect(onEditorsChange).toHaveBeenCalled())
    expect(screen.queryByText(/editor request pending/i)).toBeNull()
  })

  it('refreshes the product without waiting for the editor list', async () => {
    vi.mocked(APIService.getProductOwners)
      .mockResolvedValueOnce([])
      .mockReturnValue(new Promise(() => {}))

    const onEditorsChange = await submitRequest('approved')

    expect(onEditorsChange).toHaveBeenCalled()
  })

  it('shows a pending request otherwise', async () => {
    const onEditorsChange = await submitRequest('pending')

    expect(notify.success).toHaveBeenCalledWith('Management request submitted')
    expect(await screen.findByText(/editor request pending/i)).toBeInTheDocument()
    expect(onEditorsChange).not.toHaveBeenCalled()
  })
})
