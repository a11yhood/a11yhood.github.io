import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { AdminUsersStats } from '@/components/AdminUsersStats'
import { APIService } from '@/lib/api'
import type { UserAccount } from '@/lib/types'

const notify = {
  success: vi.fn(),
  error: vi.fn(),
}

vi.mock('@/contexts/NotificationContext', () => ({
  useNotifications: () => ({
    notify,
    notifications: [],
    dismiss: vi.fn(),
    dismissModal: vi.fn(),
  }),
}))

describe('AdminUsersStats', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    vi.spyOn(APIService, 'getAllUsers').mockResolvedValue([
      {
        id: 'user-1',
        username: 'alice',
        role: 'user',
      },
      {
        id: 'user-2',
        username: 'bob',
        role: 'user',
      },
    ])

    const getUserStats = vi.spyOn(APIService, 'getUserStats')
    getUserStats.mockImplementation(async (id: string) => {
      if (id === 'user-1') {
        return {
          productsSubmitted: 3,
          collectionsCreated: 2,
          productsOwnedSubmitted: 2,
          productsEditedManaged: 1,
          collectionsOwnedSubmitted: 1,
          collectionsEditedManaged: 1,
          ratingsGiven: 1,
          discussionsParticipated: 1,
          totalContributions: 5,
        }
      }

      return {
        productsSubmitted: 0,
        collectionsCreated: 0,
        productsOwnedSubmitted: 0,
        productsEditedManaged: 0,
        collectionsOwnedSubmitted: 0,
        collectionsEditedManaged: 0,
        ratingsGiven: 1,
        discussionsParticipated: 0,
        totalContributions: 1,
      }
    })

    vi.spyOn(APIService, 'getOwnedProducts').mockResolvedValue([
      {
        id: 'prod-1',
        slug: 'example-product',
        name: 'Example Product',
        createdAt: Date.now(),
      },
    ] as never[])

    vi.spyOn(APIService, 'setUserRole').mockResolvedValue({ id: 'u1', role: 'admin' } as UserAccount)
  })

  it('does not fetch owned products when backend stats are trusted', async () => {
    render(
      <MemoryRouter>
        <AdminUsersStats />
      </MemoryRouter>
    )

    await screen.findByRole('heading', { name: /users & statistics/i })

    await waitFor(() => {
      expect(APIService.getOwnedProducts).not.toHaveBeenCalled()
    })
  })

  it('reuses embedded stats from getAllUsers when available', async () => {
    vi.spyOn(APIService, 'getAllUsers').mockResolvedValue([
      {
        id: 'user-1',
        username: 'alice',
        role: 'user',
        productsSubmitted: 2,
        collectionsCreated: 1,
        ratingsGiven: 3,
        discussionsParticipated: 1,
        totalContributions: 7,
      },
    ] as never[])

    const getUserStatsSpy = vi.spyOn(APIService, 'getUserStats')

    render(
      <MemoryRouter>
        <AdminUsersStats />
      </MemoryRouter>
    )

    await screen.findByRole('heading', { name: /users & statistics/i })
    await screen.findByText(/loaded stats for 1 of 1 users/i)

    expect(getUserStatsSpy).not.toHaveBeenCalled()
  })

  it('asks for confirmation before changing a role', async () => {
    render(
      <MemoryRouter>
        <AdminUsersStats currentUserRole="admin" />
      </MemoryRouter>
    )

    await screen.findByRole('heading', { name: /users & statistics/i })
    fireEvent.change(screen.getByRole('combobox', { name: 'Role for alice' }), {
      target: { value: 'moderator' },
    })

    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('alice')
    expect(dialog).toHaveTextContent('user')
    expect(dialog).toHaveTextContent('moderator')
    expect(APIService.setUserRole).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Change role' }))

    await waitFor(() => {
      expect(APIService.setUserRole).toHaveBeenCalledWith('alice', 'moderator')
    })
  })

  it('restores the previous role when the role change is cancelled', async () => {
    render(
      <MemoryRouter>
        <AdminUsersStats currentUserRole="admin" />
      </MemoryRouter>
    )

    await screen.findByRole('heading', { name: /users & statistics/i })
    const select = screen.getByRole('combobox', { name: 'Role for alice' })
    fireEvent.change(select, { target: { value: 'moderator' } })

    await screen.findByRole('alertdialog')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })
    expect(select).toHaveValue('user')
    expect(APIService.setUserRole).not.toHaveBeenCalled()
  })

  it('restores the previous role when the dialog is dismissed with Escape', async () => {
    render(
      <MemoryRouter>
        <AdminUsersStats currentUserRole="admin" />
      </MemoryRouter>
    )

    await screen.findByRole('heading', { name: /users & statistics/i })
    const select = screen.getByRole('combobox', { name: 'Role for alice' })
    fireEvent.change(select, { target: { value: 'admin' } })

    const dialog = await screen.findByRole('alertdialog')
    fireEvent.keyDown(dialog, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })
    expect(select).toHaveValue('user')
    expect(APIService.setUserRole).not.toHaveBeenCalled()
  })

  it('returns keyboard focus to the role dropdown after Cancel', async () => {
    render(
      <MemoryRouter>
        <AdminUsersStats currentUserRole="admin" />
      </MemoryRouter>
    )

    await screen.findByRole('heading', { name: /users & statistics/i })
    const select = screen.getByRole('combobox', { name: 'Role for alice' })
    select.focus()
    fireEvent.change(select, { target: { value: 'moderator' } })

    await screen.findByRole('alertdialog')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    await waitFor(() => {
      expect(select).toHaveFocus()
    })
    expect(APIService.setUserRole).not.toHaveBeenCalled()
  })

  it('returns keyboard focus to the role dropdown after Escape', async () => {
    render(
      <MemoryRouter>
        <AdminUsersStats currentUserRole="admin" />
      </MemoryRouter>
    )

    await screen.findByRole('heading', { name: /users & statistics/i })
    const select = screen.getByRole('combobox', { name: 'Role for alice' })
    select.focus()
    fireEvent.change(select, { target: { value: 'admin' } })

    const dialog = await screen.findByRole('alertdialog')
    fireEvent.keyDown(dialog, { key: 'Escape' })

    await waitFor(() => {
      expect(select).toHaveFocus()
    })
    expect(APIService.setUserRole).not.toHaveBeenCalled()
  })

  it('returns keyboard focus to the role dropdown after the change is confirmed', async () => {
    render(
      <MemoryRouter>
        <AdminUsersStats currentUserRole="admin" />
      </MemoryRouter>
    )

    await screen.findByRole('heading', { name: /users & statistics/i })
    const select = screen.getByRole('combobox', { name: 'Role for alice' })
    select.focus()
    fireEvent.change(select, { target: { value: 'moderator' } })

    await screen.findByRole('alertdialog')
    fireEvent.click(screen.getByRole('button', { name: 'Change role' }))

    await waitFor(() => {
      expect(APIService.setUserRole).toHaveBeenCalledWith('alice', 'moderator')
    })
    // The table reloads after the change, so the dropdown is a new element; query it again.
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Role for alice' })).toHaveFocus()
    })
  })
})
