import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { BlogPostEditor } from '@/components/BlogPostEditor'
import { APIService } from '@/lib/api'
import { BlogPost } from '@/lib/types'

const notifySuccess = vi.fn()
const notifyError = vi.fn()

vi.mock('@/contexts/NotificationContext', () => ({
  useNotifications: () => ({
    notify: {
      success: notifySuccess,
      error: notifyError,
      info: vi.fn(),
      warning: vi.fn(),
    },
  }),
}))

function makePost(overrides: Partial<BlogPost> = {}): BlogPost {
  return {
    id: 'post-1',
    title: 'Existing Post',
    slug: 'existing-post',
    content: 'Body content here.',
    excerpt: 'Initial saved excerpt.',
    authorId: 'user-1',
    authorName: 'alice',
    authorNames: ['alice'],
    published: true,
    featured: false,
    tags: ['news'],
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    ...overrides,
  }
}

describe('BlogPostEditor excerpt saving (#590)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    notifySuccess.mockReset()
    notifyError.mockReset()
  })

  it('sends the typed excerpt when creating a new post', async () => {
    const saved = makePost({ id: 'new-1', excerpt: 'A concise summary for readers.' })
    const createSpy = vi.spyOn(APIService, 'createBlogPost').mockResolvedValue(saved)
    const onSave = vi.fn()

    render(
      <BlogPostEditor
        authorName="alice"
        authorId="user-1"
        onSave={onSave}
        onCancel={vi.fn()}
      />
    )

    fireEvent.change(screen.getByLabelText(/^title/i), { target: { value: 'New Post' } })
    fireEvent.change(screen.getByLabelText(/excerpt/i), {
      target: { value: 'A concise summary for readers.' },
    })
    fireEvent.change(document.getElementById('post-content') as HTMLTextAreaElement, {
      target: { value: 'Full markdown body' },
    })

    fireEvent.click(screen.getByRole('button', { name: /save post/i }))

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1))
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'New Post',
        excerpt: 'A concise summary for readers.',
      })
    )
    expect(onSave).toHaveBeenCalledWith(saved)
  })

  it('resets excerpt state when the post prop loads or switches to another post', () => {
    const { rerender } = render(
      <BlogPostEditor
        post={undefined}
        authorName="alice"
        authorId="user-1"
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />
    )

    const excerptInput = screen.getByLabelText(/excerpt/i) as HTMLTextAreaElement
    expect(excerptInput.value).toBe('')

    rerender(
      <BlogPostEditor
        post={makePost({ id: 'post-2', excerpt: 'Loaded from backend' })}
        authorName="alice"
        authorId="user-1"
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />
    )

    expect(excerptInput.value).toBe('Loaded from backend')
  })

  it('omits unchanged excerpt on update and sends excerpt when edited', async () => {
    const existing = makePost({ excerpt: 'Original excerpt' })
    const updateSpy = vi.spyOn(APIService, 'updateBlogPost').mockResolvedValue(existing)
    const onSave = vi.fn()

    render(
      <BlogPostEditor
        post={existing}
        authorName="alice"
        authorId="user-1"
        onSave={onSave}
        onCancel={vi.fn()}
      />
    )

    // Save without modifying excerpt -> excerpt should not be sent
    fireEvent.click(screen.getByRole('button', { name: /save post/i }))
    await waitFor(() => expect(updateSpy).toHaveBeenCalledTimes(1))
    expect(updateSpy.mock.calls[0][1]).not.toHaveProperty('excerpt')

    // Modify excerpt and save -> updated excerpt should be sent
    fireEvent.change(screen.getByLabelText(/excerpt/i), {
      target: { value: 'Updated excerpt text' },
    })
    fireEvent.click(screen.getByRole('button', { name: /save post/i }))
    await waitFor(() => expect(updateSpy).toHaveBeenCalledTimes(2))
    expect(updateSpy.mock.calls[1][1]).toEqual(
      expect.objectContaining({ excerpt: 'Updated excerpt text' })
    )
  })

  it('rejects excerpts over 1000 characters and surfaces backend save errors', async () => {
    const createSpy = vi
      .spyOn(APIService, 'createBlogPost')
      .mockRejectedValue(new Error('Validation failed: excerpt too long'))

    render(
      <BlogPostEditor
        authorName="alice"
        authorId="user-1"
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />
    )

    fireEvent.change(screen.getByLabelText(/^title/i), { target: { value: 'My Post' } })
    fireEvent.change(document.getElementById('post-content') as HTMLTextAreaElement, {
      target: { value: 'Body' },
    })
    fireEvent.change(screen.getByLabelText(/excerpt/i), {
      target: { value: 'a'.repeat(1001) },
    })

    fireEvent.click(screen.getByRole('button', { name: /save post/i }))
    expect(screen.getAllByText(/1000 characters or fewer/i).length).toBeGreaterThan(0)
    expect(createSpy).not.toHaveBeenCalled()

    // Now shorten excerpt to valid length and verify backend error surfaces clearly
    fireEvent.change(screen.getByLabelText(/excerpt/i), { target: { value: 'Valid excerpt' } })
    fireEvent.click(screen.getByRole('button', { name: /save post/i }))

    await waitFor(() =>
      expect(notifyError).toHaveBeenCalledWith('Validation failed: excerpt too long')
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Validation failed: excerpt too long')
  })
})
