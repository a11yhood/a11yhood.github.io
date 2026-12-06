import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ProductCard } from '@/components/ProductCard'
import { ProductListItem } from '@/components/ProductListItem'
import { sameProductRatings } from '@/lib/productCardMemo'
import type { Product, Rating } from '@/lib/types'

const base: Product = {
  id: 'p1', slug: 'p1', name: 'Original name', description: 'd', source: 'Github',
  sourceUrl: 'https://github.com/x/y', tags: [], createdAt: 1, banned: false,
}
const rating = (userId: string, value: number): Rating => ({ productId: 'p1', userId, rating: value, createdAt: 1 })

describe('sameProductRatings (F-10)', () => {
  it('detects a changed rating value even when the count is the same', () => {
    expect(sameProductRatings([rating('u1', 3)], [rating('u1', 5)], 'p1')).toBe(false)
  })
  it('ignores ratings for other products and identical values', () => {
    const other: Rating = { productId: 'p2', userId: 'u9', rating: 1, createdAt: 1 }
    expect(sameProductRatings([rating('u1', 3)], [rating('u1', 3), other], 'p1')).toBe(true)
  })
})

describe.each([
  ['ProductCard', ProductCard],
  ['ProductListItem', ProductListItem],
])('%s re-renders on content changes (F-10)', (_name, Component) => {
  const ui = (product: Product) => (
    <MemoryRouter><Component product={product} ratings={[]} /></MemoryRouter>
  )

  it('shows an edited product name', () => {
    const { rerender } = render(ui(base))
    expect(screen.getByText('Original name')).toBeInTheDocument()
    rerender(ui({ ...base, name: 'Edited name' }))
    expect(screen.getByText('Edited name')).toBeInTheDocument()
  })

  it('retries the image when imageUrl changes after a load error', () => {
    const withImage = (url: string) => ({ ...base, imageUrl: url, imageAlt: 'pic' })
    const { rerender, container } = render(ui(withImage('https://example.com/a.png')))
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
    rerender(ui(withImage('https://example.com/b.png')))
    expect(container.querySelector('img')).not.toBeNull()
  })
})
