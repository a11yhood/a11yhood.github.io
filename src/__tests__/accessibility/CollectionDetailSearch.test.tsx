import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { axe } from 'vitest-axe'
import { CollectionDetail } from '@/components/CollectionDetail'
import { Collection, Product } from '@/lib/types'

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

const sampleProducts: Product[] = [
  {
    id: 'prod-1',
    slug: 'braille-display',
    name: 'Braille Display',
    description: 'Refreshable tactile display',
    source: 'github',
    sourceUrl: 'https://github.com/example/braille',
    tags: ['braille', 'blind'],
    createdAt: Date.parse('2026-01-01T00:00:00Z'),
  },
  {
    id: 'prod-2',
    slug: 'sip-and-puff-switch',
    name: 'Sip and Puff Switch',
    description: 'Assistive input switch',
    source: 'thingiverse',
    sourceUrl: 'https://thingiverse.com/thing:1',
    tags: ['switch', 'motor'],
    createdAt: Date.parse('2026-01-02T00:00:00Z'),
  },
  {
    id: 'prod-3',
    slug: 'screen-magnifier',
    name: 'Screen Magnifier',
    description: 'Low-vision magnification tool',
    source: 'github',
    sourceUrl: 'https://github.com/example/mag',
    tags: ['low-vision', 'blind'],
    createdAt: Date.parse('2026-01-03T00:00:00Z'),
  },
]

const sampleCollection: Collection = {
  id: 'col-1',
  slug: 'core-tools',
  name: 'Core Tools',
  description: 'Helpful assistive tools',
  userId: 'owner-1',
  username: 'owner',
  isPublic: true,
  entries: [],
  productSlugs: ['braille-display', 'sip-and-puff-switch', 'screen-magnifier'],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}

function renderCollectionDetail(collection: Collection = sampleCollection) {
  return render(
    <MemoryRouter>
      <main>
        <CollectionDetail
          collection={collection}
          collections={[collection]}
          products={sampleProducts}
          ratings={[]}
          onBack={vi.fn()}
          onRemoveProduct={vi.fn()}
          onSelectProduct={vi.fn()}
          onDeleteProduct={vi.fn()}
          isOwner={false}
        />
      </main>
    </MemoryRouter>
  )
}

describe('CollectionDetail search within collection (#585)', () => {
  it('filters by product name and tag, announces count in a live region, and clears cleanly', () => {
    renderCollectionDetail()

    const searchLandmark = screen.getByRole('search', { name: /search within collection/i })
    expect(searchLandmark).toBeInTheDocument()

    const searchInput = screen.getByLabelText(/search within this collection/i) as HTMLInputElement
    expect(searchInput.type).toBe('search')

    // All 3 items initially visible in collection order
    expect(screen.getByText('Braille Display')).toBeInTheDocument()
    expect(screen.getByText('Sip and Puff Switch')).toBeInTheDocument()
    expect(screen.getByText('Screen Magnifier')).toBeInTheDocument()

    // Filter by tag ("blind" matches Braille Display and Screen Magnifier)
    fireEvent.change(searchInput, { target: { value: 'blind' } })
    expect(screen.getByText('Braille Display')).toBeInTheDocument()
    expect(screen.getByText('Screen Magnifier')).toBeInTheDocument()
    expect(screen.queryByText('Sip and Puff Switch')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('2 of 3 items shown')

    // Filter with no matches shows plain-text no-results state
    fireEvent.change(searchInput, { target: { value: 'nonexistent-xyz' } })
    expect(screen.getByText(/no products match/i)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('0 of 3 items shown')

    // Clicking "Clear search" restores all items and returns focus to search input
    const clearButtons = screen.getAllByRole('button', { name: /clear search/i })
    fireEvent.click(clearButtons[0])
    expect(searchInput.value).toBe('')
    expect(document.activeElement).toBe(searchInput)
    expect(screen.getByText('Braille Display')).toBeInTheDocument()
    expect(screen.getByText('Sip and Puff Switch')).toBeInTheDocument()
    expect(screen.getByText('Screen Magnifier')).toBeInTheDocument()
  })

  it('has no axe accessibility violations', async () => {
    const { container } = renderCollectionDetail()
    const results = await axe(container)
    expect(results).toHaveNoViolations()
  })
})
