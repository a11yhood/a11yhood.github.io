import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BlogPostEditor } from '@/components/BlogPostEditor'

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
    notifications: [],
    registerModal: vi.fn(() => 'm1'),
    unregisterModal: vi.fn(),
    dismissModal: vi.fn(),
    dismiss: vi.fn(),
  }),
}))

describe('BlogPostEditor image URL feedback (#588)', () => {
  beforeEach(() => {
    notifySuccess.mockReset()
    notifyError.mockReset()
  })

  it('warns when a Flickr photo page URL is entered as the header image', () => {
    render(
      <BlogPostEditor
        authorName="alice"
        authorId="user-1"
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />
    )

    fireEvent.change(screen.getByLabelText(/set by url/i), {
      target: {
        value: 'https://www.flickr.com/photos/lizhenry/55460828424/in/album-72177720335150575/lightbox/',
      },
    })
    fireEvent.click(screen.getByRole('button', { name: /^set$/i }))

    expect(screen.getByRole('alert')).toHaveTextContent(/looks like a webpage/i)
    expect(notifyError).toHaveBeenCalledWith(expect.stringMatching(/looks like a webpage/i))
  })

  it('accepts a direct image URL and surfaces an alert if the preview image fails to load', () => {
    render(
      <BlogPostEditor
        authorName="alice"
        authorId="user-1"
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />
    )

    fireEvent.change(screen.getByLabelText(/set by url/i), {
      target: { value: 'https://live.staticflickr.com/65535/55460828424_b.jpg' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^set$/i }))

    expect(notifySuccess).toHaveBeenCalledWith('Header image URL set')
    const img = screen.getByAltText('Header preview')
    expect(img).toHaveAttribute('src', 'https://live.staticflickr.com/65535/55460828424_b.jpg')

    fireEvent.error(img)
    expect(screen.getByRole('alert')).toHaveTextContent(/could not be loaded/i)
  })
})
