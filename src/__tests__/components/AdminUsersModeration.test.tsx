import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { axe } from 'vitest-axe'
import { AdminUsersStats } from '@/components/AdminUsersStats'
import { APIService } from '@/lib/api'
import { UserAccount } from '@/lib/types'

const notifySuccess = vi.fn()
const notifyError = vi.fn()
const mockNotify = {
  success: notifySuccess,
  error: notifyError,
  info: vi.fn(),
  warning: vi.fn(),
}

const mockNotificationsContext = {
  notify: mockNotify,
  notifications: [],
  registerModal: vi.fn(() => 'modal-1'),
  unregisterModal: vi.fn(),
  dismissModal: vi.fn(),
  dismiss: vi.fn(),
}

vi.mock('@/contexts/NotificationContext', () => ({
  useNotifications: () => mockNotificationsContext,
}))

const sampleUsers: UserAccount[] = [
  { id: 'admin-1', username: 'boss', role: 'admin', email: 'boss@example.com' },
  { id: 'mod-1', username: 'moduser', role: 'moderator', email: 'mod@example.com' },
  { id: 'user-1', username: 'regular', role: 'user', email: 'reg@example.com', banned: false },
  {
    id: 'user-2',
    username: 'suspended',
    role: 'user',
    email: 'sus@example.com',
    banned: true,
    bannedReason: 'Spam',
  },
]

describe('AdminUsersStats ban, unban, and delete controls (#591)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    notifySuccess.mockReset()
    notifyError.mockReset()
    vi.spyOn(APIService, 'getAllUsers').mockResolvedValue(sampleUsers)
    vi.spyOn(APIService, 'getUserStats').mockResolvedValue({
      productsSubmitted: 0,
      collectionsCreated: 0,
      productsOwnedSubmitted: 0,
      productsEditedManaged: 0,
      collectionsOwnedSubmitted: 0,
      collectionsEditedManaged: 0,
      ratingsGiven: 0,
      discussionsParticipated: 0,
      totalContributions: 0,
    })
  })

  it('hides moderation buttons for self, admins, and moderators; shows banned status with text', async () => {
    const { container } = render(
      <MemoryRouter>
        <main>
          <AdminUsersStats currentUserRole="admin" currentUserId="admin-1" />
        </main>
      </MemoryRouter>
    )

    await screen.findByText('regular')

    expect(screen.queryByRole('button', { name: /ban boss/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete boss/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ban moduser/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete moduser/i })).not.toBeInTheDocument()

    expect(screen.getByRole('button', { name: /ban regular/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /delete regular/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /unban suspended/i })).toBeInTheDocument()
    expect(screen.getByText('Banned')).toBeInTheDocument()
    expect(screen.getByText(/reason: spam/i)).toBeInTheDocument()

    const results = await axe(container)
    expect(results).toHaveNoViolations()
  })

  it('confirms before banning with an optional reason, and supports unbanning', async () => {
    const banSpy = vi
      .spyOn(APIService, 'banUser')
      .mockResolvedValue({ id: 'user-1', username: 'regular', banned: true })

    render(
      <MemoryRouter>
        <AdminUsersStats currentUserRole="admin" currentUserId="admin-1" />
      </MemoryRouter>
    )

    const banBtn = await screen.findByRole('button', { name: /ban regular/i })
    fireEvent.click(banBtn)

    expect(screen.getByRole('heading', { name: /ban regular\?/i })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/reason/i), { target: { value: 'Abuse' } })
    fireEvent.click(screen.getByRole('button', { name: /confirm ban/i }))

    await waitFor(() => expect(banSpy).toHaveBeenCalledWith('regular', true, 'Abuse'))
    expect(
      screen.getAllByRole('status').some((el) => el.textContent?.includes('regular has been banned.'))
    ).toBe(true)

    // Unban suspended user
    fireEvent.click(screen.getByRole('button', { name: /unban suspended/i }))
    await waitFor(() => expect(banSpy).toHaveBeenCalledWith('suspended', false))
  })

  it('confirms permanent deletion with re-signup warning before calling deleteUser', async () => {
    const deleteSpy = vi
      .spyOn(APIService, 'deleteUser')
      .mockResolvedValue({ deleted: true, id: 'user-1', username: 'regular' })

    render(
      <MemoryRouter>
        <AdminUsersStats currentUserRole="admin" currentUserId="admin-1" />
      </MemoryRouter>
    )

    const deleteBtn = await screen.findByRole('button', { name: /delete regular/i })
    fireEvent.click(deleteBtn)

    expect(screen.getByRole('heading', { name: /delete regular\?/i })).toBeInTheDocument()
    expect(screen.getByText(/is permanent and cannot be undone/i)).toBeInTheDocument()
    expect(screen.getByText(/does not block re-signup/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /permanently delete/i }))
    await waitFor(() => expect(deleteSpy).toHaveBeenCalledWith('regular'))
    expect(
      screen
        .getAllByRole('status')
        .some((el) => el.textContent?.includes('regular has been permanently deleted.'))
    ).toBe(true)
  })
})
