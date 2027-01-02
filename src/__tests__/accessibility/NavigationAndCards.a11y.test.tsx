import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { BlogPostList } from '@/components/BlogPostList'
import { ProductCard } from '@/components/ProductCard'
import { ProductListItem } from '@/components/ProductListItem'
import { AlertBanner } from '@/components/AlertBanner'
import { AppHeader } from '@/components/AppHeader'
import { NotificationProvider } from '@/contexts/NotificationContext'
import type { BlogPost, Product } from '@/lib/types'

const samplePost: BlogPost = {
  id: 'post-1',
  slug: 'accessible-switches',
  title: 'Accessible Switches Guide',
  content: 'Body content here.',
  excerpt: 'Short summary.',
  authorId: 'author-1',
  authorName: 'Alex',
  authorNames: ['Alex'],
  tags: ['switches'],
  published: true,
  featured: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}

const sampleProduct: Product = {
  id: 'prod-1',
  slug: 'sip-and-puff',
  name: 'Sip and Puff Switch',
  description: 'Open-source assistive switch',
  source: 'Github',
  sourceUrl: 'https://github.com/example/sip-and-puff',
  tags: ['switch', 'open-source'],
  createdAt: Date.parse('2026-01-01T00:00:00Z'),
  banned: false,
}

describe('Batch 1 accessibility regressions', () => {
  it('BlogPostList exposes a real link to each post from its title', () => {
    render(
      <MemoryRouter>
        <BlogPostList posts={[samplePost]} onSelectPost={vi.fn()} />
      </MemoryRouter>,
    )

    const link = screen.getByRole('link', { name: 'Accessible Switches Guide' })
    expect(link).toHaveAttribute('href', '/blog/accessible-switches')
  })

  it('ProductCard does not hijack Enter/Space pressed on nested controls', () => {
    const onNavigate = vi.fn()
    const onTagClick = vi.fn()
    render(
      <MemoryRouter>
        <ProductCard
          product={sampleProduct}
          ratings={[]}
          onNavigate={onNavigate}
          onTagClick={onTagClick}
        />
      </MemoryRouter>,
    )

    const tagBtn = screen.getByRole('button', { name: 'Filter by tag switch' })
    fireEvent.keyDown(tagBtn, { key: 'Enter' })
    fireEvent.keyDown(tagBtn, { key: ' ' })
    expect(onNavigate).not.toHaveBeenCalled()

    const card = screen.getByRole('article')
    fireEvent.keyDown(card, { key: 'Enter' })
    expect(onNavigate).toHaveBeenCalledTimes(1)
  })

  it('ProductListItem does not hijack Enter/Space pressed on nested controls', () => {
    const onNavigate = vi.fn()
    const onTagClick = vi.fn()
    render(
      <MemoryRouter>
        <ProductListItem
          product={sampleProduct}
          ratings={[]}
          onNavigate={onNavigate}
          onTagClick={onTagClick}
        />
      </MemoryRouter>,
    )

    const tagBtn = screen.getByRole('button', { name: 'Filter by tag switch' })
    fireEvent.keyDown(tagBtn, { key: 'Enter' })
    fireEvent.keyDown(tagBtn, { key: ' ' })
    expect(onNavigate).not.toHaveBeenCalled()

    const item = screen.getByRole('article')
    fireEvent.keyDown(item, { key: 'Enter' })
    expect(onNavigate).toHaveBeenCalledTimes(1)
  })

  it('AlertBanner keeps assertive and polite live regions mounted when empty', () => {
    render(
      <NotificationProvider>
        <AlertBanner />
      </NotificationProvider>,
    )

    expect(screen.getByRole('alert')).toHaveAttribute('aria-live', 'assertive')
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite')
    // No empty "Notifications" landmark while there is nothing to announce
    expect(screen.queryByRole('region', { name: 'Notifications' })).not.toBeInTheDocument()
  })

  it('AppHeader keeps nav link accessible names and sets aria-current="page"', () => {
    render(
      <MemoryRouter initialEntries={['/blog']}>
        <NotificationProvider>
          <AppHeader
            user={null}
            userAccount={null}
            pendingRequestsCount={0}
            onLogin={vi.fn()}
            onLogout={vi.fn()}
          />
        </NotificationProvider>
      </MemoryRouter>,
    )

    expect(screen.getByRole('link', { name: 'About' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Blog' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Collections' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Products' })).not.toHaveAttribute('aria-current')
  })
})
