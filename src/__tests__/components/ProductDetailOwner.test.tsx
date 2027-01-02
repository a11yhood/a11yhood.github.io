import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { axe } from 'vitest-axe'
import { ProductDetail } from '@/components/ProductDetail'
import { APIService } from '@/lib/api'
import { Product, UserAccount } from '@/lib/types'

vi.mock('@/contexts/NotificationContext', () => ({
  useNotifications: () => ({
    notify: {
      success: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      warning: vi.fn(),
    },
  }),
}))

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-1',
    slug: 'annotate-braille',
    name: 'Annotate Braille',
    description: 'Braille annotation helper',
    source: 'github',
    sourceUrl: 'https://github.com/example/annotate-braille',
    tags: ['braille'],
    createdAt: Date.parse('2026-01-01T00:00:00Z'),
    ...overrides,
  }
}

function makeAccount(overrides: Partial<UserAccount> = {}): UserAccount {
  return {
    id: 'user-1',
    username: 'alice',
    displayName: 'Alice Smith',
    role: 'user',
    ...overrides,
  }
}

function renderDetail(product: Product, props: Partial<Parameters<typeof ProductDetail>[0]> = {}) {
  return render(
    <MemoryRouter>
      <main>
        <ProductDetail
          product={product}
          ratings={[]}
          discussions={[]}
          user={null}
          userAccount={null}
          onBack={vi.fn()}
          onRate={vi.fn()}
          onDiscuss={vi.fn()}
          onAddTag={vi.fn()}
          allTags={[]}
          {...props}
        />
      </main>
    </MemoryRouter>
  )
}

describe('ProductDetail ownership display (#607)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(APIService, 'getProductUrls').mockResolvedValue([])
  })

  it('shows the owner and additional editors linked to their public profiles for signed-out visitors', async () => {
    const owner = makeAccount({ id: 'owner-1', username: 'alice', displayName: 'Alice Smith' })
    const editor = makeAccount({ id: 'editor-2', username: 'bob', displayName: 'Bob Jones' })
    vi.spyOn(APIService, 'getProductOwners').mockResolvedValue([owner, editor])

    const { container } = renderDetail(
      makeProduct({ createdBy: 'owner-1', editorIds: ['owner-1', 'editor-2'] })
    )

    const ownerLink = await screen.findByRole('link', { name: 'Alice Smith' })
    expect(ownerLink).toHaveAttribute('href', '/profile/alice')
    expect(screen.getByText(/owned by/i)).toBeInTheDocument()

    const editorLink = screen.getByRole('link', { name: 'Bob Jones' })
    expect(editorLink).toHaveAttribute('href', '/profile/bob')
    expect(screen.getByText(/edited by/i)).toBeInTheDocument()

    const results = await axe(container)
    expect(results).toHaveNoViolations()
  })

  it('shows editors-only when a scraped product has editors but no creator', async () => {
    const editor = makeAccount({ id: 'editor-2', username: 'bob', displayName: 'Bob Jones' })
    vi.spyOn(APIService, 'getProductOwners').mockResolvedValue([editor])

    renderDetail(makeProduct({ createdBy: undefined, editorIds: ['editor-2'] }))

    const editorLink = await screen.findByRole('link', { name: 'Bob Jones' })
    expect(editorLink).toHaveAttribute('href', '/profile/bob')
    expect(screen.getByText(/edited by/i)).toBeInTheDocument()
    expect(screen.queryByText(/owned by/i)).not.toBeInTheDocument()
  })

  it('shows "No owner yet" with a Request to edit action for unowned or system-created products', async () => {
    const systemUser = makeAccount({ id: 'system', username: 'system', displayName: 'System' })
    vi.spyOn(APIService, 'getProductOwners').mockResolvedValue([systemUser])
    const onRequireLogin = vi.fn()

    renderDetail(makeProduct({ createdBy: 'system' }), { onRequireLogin })

    await waitFor(() => expect(screen.getByText(/no owner yet/i)).toBeInTheDocument())
    expect(screen.queryByText('System')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /request to edit/i }))
    expect(onRequireLogin).toHaveBeenCalledTimes(1)
  })
})
