import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom'
import { CollectionDetailPage } from '@/pages/CollectionDetailPage'
import { APIService } from '@/lib/api'
import type { Collection } from '@/lib/types'

vi.mock('@/contexts/NotificationContext', () => ({
  useNotifications: () => ({ notify: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }, notifications: [], dismiss: vi.fn(), dismissModal: vi.fn() }),
}))
vi.mock('@/components/CollectionDetail', () => ({
  CollectionDetail: ({ collection }: { collection: Collection }) => <div data-testid="detail">{collection.name}</div>,
}))

afterEach(() => vi.restoreAllMocks())

const col = (slug: string): Collection =>
  ({ id: `id-${slug}`, slug, name: `Name ${slug}`, productSlugs: [], isPublic: true } as unknown as Collection)

let go: (to: string) => void = () => {}
const Nav = () => {
  const nav = useNavigate()
  go = (to) => nav(to)
  return null
}
const page = () => (
  <MemoryRouter initialEntries={['/collections/a']}>
    <Nav />
    <Routes>
      <Route path="/collections/:collectionSlug" element={
        <CollectionDetailPage collections={[]} ratings={[]} products={[]} user={null} userAccount={null}
          onRemoveProductFromCollection={() => {}} onDeleteProduct={() => {}} />
      } />
    </Routes>
  </MemoryRouter>
)

describe('CollectionDetailPage external fetch (F-8)', () => {
  it('shows a loading state, not "Not found", while a directly visited collection loads', async () => {
    let resolveA!: (c: Collection) => void
    vi.spyOn(APIService, 'getCollection').mockImplementation(() => new Promise<Collection>((r) => { resolveA = r }))
    render(page())
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.queryByText('Collection not found')).not.toBeInTheDocument()
    await act(async () => { resolveA(col('a')) })
    expect(await screen.findByTestId('detail')).toHaveTextContent('Name a')
  })

  it('does not show the previous collection after navigating to another slug', async () => {
    let resolveB!: (c: Collection) => void
    vi.spyOn(APIService, 'getCollection').mockImplementation((slug: string) =>
      slug === 'a' ? Promise.resolve(col('a')) : new Promise<Collection>((r) => { resolveB = r }))
    render(page())
    expect(await screen.findByTestId('detail')).toHaveTextContent('Name a')

    act(() => go('/collections/b'))
    await waitFor(() => expect(screen.queryByText('Name a')).not.toBeInTheDocument())
    expect(screen.getByRole('status')).toBeInTheDocument()
    await act(async () => { resolveB(col('b')) })
    expect(await screen.findByTestId('detail')).toHaveTextContent('Name b')
  })
})
