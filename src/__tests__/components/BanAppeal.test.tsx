/**
 * Ban appeals on the product page (#509): who sees what in the banned banner,
 * and what the appeal form sends.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ProductDetail } from '@/components/ProductDetail'
import { APIService } from '@/lib/api'
import type { UserData, UserRequest } from '@/lib/types'
import { createMockProduct, createMockUserAccount } from '../helpers/create-mocks'

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }))

vi.mock('@/contexts/NotificationContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/contexts/NotificationContext')>()
  return {
    ...actual,
    useNotifications: () => ({ ...actual.useNotifications(), notify }),
  }
})

const BANNED_AT = Date.parse('2026-12-01T00:00:00Z')

const bannedProduct = createMockProduct({
  id: 'product-1',
  slug: 'switch-adapter',
  name: 'Switch Adapter',
  banned: true,
  bannedAt: BANNED_AT,
  bannedReason: 'Not an assistive product',
})

const user: UserData = { id: 'user-1', username: 'alice', avatarUrl: '' }
const userAccount = createMockUserAccount({ id: 'user-1', username: 'alice', role: 'user' })

function appeal(overrides: Partial<UserRequest> = {}): UserRequest {
  return {
    id: 'appeal-1',
    userId: 'user-1',
    userName: 'alice',
    type: 'ban-appeal',
    status: 'pending',
    productId: 'product-1',
    reason: 'It is a switch adapter',
    createdAt: BANNED_AT + 60_000,
    ...overrides,
  }
}

function renderDetail(props: Partial<Parameters<typeof ProductDetail>[0]> = {}) {
  return render(
    <MemoryRouter>
      <ProductDetail
        product={bannedProduct}
        ratings={[]}
        discussions={[]}
        userCollections={[]}
        onBack={vi.fn()}
        onRate={vi.fn()}
        onDiscuss={vi.fn()}
        onAddTag={vi.fn()}
        allTags={[]}
        user={user}
        userAccount={userAccount}
        {...props}
      />
    </MemoryRouter>
  )
}

describe('BanAppeal on the banned product banner', () => {
  beforeEach(() => {
    vi.spyOn(APIService, 'getUserCollections').mockResolvedValue([])
    vi.spyOn(APIService, 'getProductOwners').mockResolvedValue([])
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it('offers signed-out visitors a sign-in button whose name matches its text', async () => {
    const onRequireLogin = vi.fn()
    window.history.pushState({}, '', '/product/switch-adapter')
    renderDetail({ user: null, userAccount: null, onRequireLogin })

    await userEvent.click(screen.getByRole('button', { name: 'Sign in to appeal this ban' }))

    expect(onRequireLogin).toHaveBeenCalledWith('/product/switch-adapter')
    expect(screen.queryByRole('button', { name: 'Appeal this ban' })).not.toBeInTheDocument()
  })

  it('shows no appeal controls to moderators, who can unban directly', async () => {
    const getMyRequests = vi.spyOn(APIService, 'getMyRequests').mockResolvedValue([])
    renderDetail({ userAccount: createMockUserAccount({ id: 'user-1', role: 'moderator' }), onToggleBan: vi.fn() })

    expect(screen.getAllByRole('button', { name: 'Unban product' }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Appeal this ban' })).not.toBeInTheDocument()
    // ProductEditors looks up pending ownership requests; ban appeals aren't loaded for moderators.
    await waitFor(() => expect(getMyRequests).toHaveBeenCalled())
    expect(getMyRequests).not.toHaveBeenCalledWith(undefined, 'ban-appeal')
  })

  it('shows nothing when the product is not banned', () => {
    vi.spyOn(APIService, 'getMyRequests').mockResolvedValue([])
    renderDetail({ product: { ...bannedProduct, banned: false } })

    expect(screen.queryByText('This product is banned')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Appeal this ban' })).not.toBeInTheDocument()
  })

  it('sends an appeal and moves focus to its pending status', async () => {
    vi.spyOn(APIService, 'getMyRequests').mockResolvedValue([])
    const create = vi.spyOn(APIService, 'createUserRequest').mockResolvedValue(appeal())
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Appeal this ban' }))
    const dialog = await screen.findByRole('dialog', { name: 'Appeal this ban' })
    expect(dialog).toHaveAccessibleDescription(/A moderator will review your appeal/)

    const field = screen.getByRole('textbox', { name: 'Why should this ban be lifted?' })
    expect(field).toHaveAccessibleDescription('Up to 2000 characters.')
    expect(field).toHaveAttribute('maxLength', '2000')

    await userEvent.type(field, '  It is a switch adapter  ')
    await userEvent.click(screen.getByRole('button', { name: 'Send appeal' }))

    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      type: 'ban-appeal',
      productId: 'product-1',
      reason: 'It is a switch adapter',
      userId: 'user-1',
    }))
    const status = await screen.findByText('Your appeal is waiting for a moderator to review it.')
    await waitFor(() => expect(status).toHaveFocus())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(notify.success).toHaveBeenCalledWith('Appeal sent. A moderator will review it.')
  })

  it('does not send a blank appeal', async () => {
    vi.spyOn(APIService, 'getMyRequests').mockResolvedValue([])
    const create = vi.spyOn(APIService, 'createUserRequest')
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Appeal this ban' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Why should this ban be lifted?' }), '   ')
    await userEvent.click(screen.getByRole('button', { name: 'Send appeal' }))

    expect(create).not.toHaveBeenCalled()
    expect(notify.error).toHaveBeenCalledWith('Please explain why this ban should be lifted')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('keeps the dialog open and reports the server message when sending fails', async () => {
    vi.spyOn(APIService, 'getMyRequests').mockResolvedValue([])
    vi.spyOn(APIService, 'createUserRequest').mockRejectedValue(new Error('You already have a pending ban-appeal request'))
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Appeal this ban' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Why should this ban be lifted?' }), 'Please')
    await userEvent.click(screen.getByRole('button', { name: 'Send appeal' }))

    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('You already have a pending ban-appeal request'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('shows a pending appeal instead of the button', async () => {
    vi.spyOn(APIService, 'getMyRequests').mockResolvedValue([appeal()])
    renderDetail()

    expect(await screen.findByText('Your appeal is waiting for a moderator to review it.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Appeal this ban' })).not.toBeInTheDocument()
  })

  it("shows a rejected appeal of the current ban with the moderator's note", async () => {
    vi.spyOn(APIService, 'getMyRequests').mockResolvedValue([
      appeal({ status: 'rejected', reviewerNote: 'This is a toy, not assistive tech' }),
    ])
    renderDetail()

    expect(await screen.findByText('A moderator reviewed your appeal and kept the ban.')).toBeInTheDocument()
    expect(screen.getByText("Moderator's note: This is a toy, not assistive tech")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Appeal this ban' })).not.toBeInTheDocument()
  })

  it('says when an appeal was approved but the page still has the banned product', async () => {
    vi.spyOn(APIService, 'getMyRequests').mockResolvedValue([appeal({ status: 'approved' })])
    renderDetail()

    expect(await screen.findByText(/Your appeal was approved/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Appeal this ban' })).not.toBeInTheDocument()
  })

  it("does not keep showing the previous account's appeal after switching accounts", async () => {
    const getMyRequests = vi.spyOn(APIService, 'getMyRequests').mockResolvedValueOnce([appeal()])
    const { rerender } = renderDetail()
    expect(await screen.findByText('Your appeal is waiting for a moderator to review it.')).toBeInTheDocument()

    getMyRequests.mockResolvedValue([])
    rerender(
      <MemoryRouter>
        <ProductDetail
          product={bannedProduct}
          ratings={[]}
          discussions={[]}
          userCollections={[]}
          onBack={vi.fn()}
          onRate={vi.fn()}
          onDiscuss={vi.fn()}
          onAddTag={vi.fn()}
          allTags={[]}
          user={{ id: 'user-2', username: 'bob', avatarUrl: '' }}
          userAccount={createMockUserAccount({ id: 'user-2', username: 'bob', role: 'user' })}
        />
      </MemoryRouter>
    )

    expect(await screen.findByRole('button', { name: 'Appeal this ban' })).toBeInTheDocument()
    expect(screen.queryByText(/Your appeal is waiting/)).not.toBeInTheDocument()
  })

  it('ignores appeals of an earlier ban and of other products', async () => {
    vi.spyOn(APIService, 'getMyRequests').mockResolvedValue([
      appeal({ id: 'old', status: 'rejected', createdAt: BANNED_AT - 60_000 }),
      appeal({ id: 'other', productId: 'product-2' }),
    ])
    renderDetail()

    expect(await screen.findByRole('button', { name: 'Appeal this ban' })).toBeInTheDocument()
    expect(screen.queryByText(/kept the ban/)).not.toBeInTheDocument()
  })
})
