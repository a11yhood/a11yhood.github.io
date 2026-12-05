import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PublicProfile } from '@/components/PublicProfile'
import { ScraperManager } from '@/components/ScraperManager'
import { APIService } from '@/lib/api'
import type { Product, UserAccount } from '@/lib/types'

afterEach(() => vi.restoreAllMocks())

const stats = {
  productsSubmitted: 0, collectionsCreated: 0, productsOwnedSubmitted: 0, productsEditedManaged: 0,
  collectionsOwnedSubmitted: 0, collectionsEditedManaged: 0, ratingsGiven: 0,
  discussionsParticipated: 0, totalContributions: 0,
}
const acct = (username: string): UserAccount => ({
  id: `id-${username}`, username, role: 'user', createdAt: new Date('2024-01-01').toISOString(),
})

describe('PublicProfile (F-31)', () => {
  it('shows a labelled loading status and ignores a stale profile response', async () => {
    let resolveSlow!: (a: UserAccount) => void
    vi.spyOn(APIService, 'getUserByUsername').mockImplementation((name: string) =>
      name === 'slow' ? new Promise<UserAccount>((r) => { resolveSlow = r }) : Promise.resolve(acct(name)),
    )
    vi.spyOn(APIService, 'getUserStats').mockResolvedValue(stats)
    vi.spyOn(APIService, 'getOwnedProducts').mockResolvedValue([])
    vi.spyOn(APIService, 'getUserPublicCollections').mockResolvedValue([])
    vi.spyOn(APIService, 'getAllBlogPosts').mockResolvedValue([])
    vi.spyOn(APIService, 'getAllProducts').mockResolvedValue([])

    const ui = (u: string) => (
      <MemoryRouter><PublicProfile username={u} /></MemoryRouter>
    )
    const { rerender } = render(ui('slow'))
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Loading profile' })).toBeInTheDocument()

    rerender(ui('fast'))
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
    expect(screen.getAllByText(/fast/).length).toBeGreaterThan(0)

    await act(async () => { resolveSlow(acct('slow')) })
    expect(screen.queryByText(/slow/)).not.toBeInTheDocument()
  })
})

describe('ScraperManager edit save (F-9)', () => {
  const product: Product = {
    id: 'p1', name: 'Test Product', source: 'User-Submitted', description: 'desc',
    tags: [], createdAt: Date.now(), banned: false,
  }
  const open = async (onProductsUpdate: (p: Product[]) => void) => {
    render(<ScraperManager products={[product]} onProductsUpdate={onProductsUpdate} role="admin" currentUserId="u1" />)
    fireEvent.click(screen.getAllByLabelText('Edit Test Product')[0])
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Renamed' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
  }

  it('persists the edit through APIService.updateProduct before updating local state', async () => {
    const update = vi.spyOn(APIService, 'updateProduct').mockResolvedValue({ ...product, name: 'Renamed' })
    const onProductsUpdate = vi.fn()
    await open(onProductsUpdate)
    await waitFor(() => expect(onProductsUpdate).toHaveBeenCalled())
    // The third argument is the acting editor (currentUserId).
    expect(update).toHaveBeenCalledWith('p1', expect.objectContaining({ name: 'Renamed' }), 'u1')
    expect(onProductsUpdate.mock.calls[0][0][0].name).toBe('Renamed')
  })

  it('keeps local state unchanged and the dialog open when the backend rejects', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(APIService, 'updateProduct').mockRejectedValue(new Error('nope'))
    const onProductsUpdate = vi.fn()
    await open(onProductsUpdate)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save Changes' })).toBeEnabled())
    expect(onProductsUpdate).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Name')).toHaveValue('Renamed')
  })
})

describe('ScraperManager User-Submitted bulk delete (F-30)', () => {
  const mk = (id: string, source: string, createdBy: string): Product =>
    ({ id, name: id, source, description: '', tags: [], createdAt: 1, banned: false, createdBy } as Product)
  const products = [mk('mine', 'User-Submitted', 'u2'), mk('gh', 'GitHub', 'u2'), mk('sys', 'Thingiverse', 'system')]

  const openDialog = async (onProductsUpdate: (p: Product[]) => void) => {
    vi.spyOn(APIService, 'getProductSources').mockResolvedValue([])
    vi.spyOn(APIService, 'getProductCountBySource').mockResolvedValue(0)
    render(<ScraperManager products={products} onProductsUpdate={onProductsUpdate} role="admin" currentUserId="u1" />)
    const card = (await screen.findByText('1 product')).closest('div.flex') as HTMLElement
    fireEvent.click(card.querySelector('button')!)
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  }

  it('uses the backend source delete (including banned products), not per-product deletes', async () => {
    const bySource = vi.spyOn(APIService, 'deleteProductsBySource').mockResolvedValue({ deletedCount: 1 })
    const perProduct = vi.spyOn(APIService, 'deleteProduct').mockResolvedValue(undefined)
    vi.spyOn(APIService, 'getAllProducts').mockResolvedValue([products[1], products[2]])
    const onProductsUpdate = vi.fn()

    await openDialog(onProductsUpdate)

    await waitFor(() => expect(onProductsUpdate).toHaveBeenCalled())
    expect(bySource).toHaveBeenCalledWith('User-Submitted', { includeBanned: true })
    expect(perProduct).not.toHaveBeenCalled()
    expect(onProductsUpdate.mock.calls[0][0].map((p: Product) => p.id)).toEqual(['gh', 'sys'])
  })

  it('does not claim success or change the list when the backend deleted nothing', async () => {
    vi.spyOn(APIService, 'deleteProductsBySource').mockResolvedValue({ deletedCount: 0 })
    const getAll = vi.spyOn(APIService, 'getAllProducts').mockResolvedValue([])
    const onProductsUpdate = vi.fn()

    await openDialog(onProductsUpdate)

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(onProductsUpdate).not.toHaveBeenCalled()
    expect(getAll).not.toHaveBeenCalled()
  })
})
