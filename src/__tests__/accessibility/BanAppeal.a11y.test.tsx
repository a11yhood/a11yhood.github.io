/**
 * axe scans for ban appeals (#509): the banned-product banner with its appeal
 * controls, the appeal dialog, and a ban appeal in the moderators' request list.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ProductDetail } from '@/components/ProductDetail'
import { RequestCard } from '@/components/RequestCard'
import { APIService } from '@/lib/api'
import type { UserData, UserRequest } from '@/lib/types'
import { runA11yScan } from '../helpers/a11y'
import { createMockProduct, createMockUserAccount } from '../helpers/create-mocks'

const product = createMockProduct({
  id: 'product-1',
  slug: 'switch-adapter',
  name: 'Switch Adapter',
  banned: true,
  bannedAt: Date.parse('2026-12-01T00:00:00Z'),
  bannedReason: 'Not an assistive product',
})
const user: UserData = { id: 'u1', username: 'alice' }
const userAccount = createMockUserAccount({ id: 'u1', username: 'alice', role: 'user' })
const appeal: UserRequest = {
  id: 'appeal-1',
  userId: 'u1',
  userName: 'alice',
  type: 'ban-appeal',
  status: 'rejected',
  productId: 'product-1',
  reason: 'It is a switch adapter',
  reviewerNote: 'This is a toy',
  createdAt: Date.parse('2026-12-02T00:00:00Z'),
  reviewedAt: Date.parse('2026-12-03T00:00:00Z'),
}

function renderDetail(props: Partial<Parameters<typeof ProductDetail>[0]> = {}) {
  return render(
    <MemoryRouter>
      <ProductDetail
        product={product}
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

describe('Ban appeal axe', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  function mockApi(requests: UserRequest[] = []) {
    vi.spyOn(APIService, 'getUserCollections').mockResolvedValue([])
    vi.spyOn(APIService, 'getProductOwners').mockResolvedValue([])
    vi.spyOn(APIService, 'getMyRequests').mockResolvedValue(requests)
  }

  it('has no violations in the banned banner for signed-out visitors', async () => {
    mockApi()
    const { container } = renderDetail({ user: null, userAccount: null, onRequireLogin: vi.fn() })
    expect(screen.getByRole('button', { name: 'Sign in to appeal this ban' })).toBeInTheDocument()
    expect(await runA11yScan(container)).toHaveNoViolations()
  })

  it('has no violations in the open appeal dialog', async () => {
    mockApi()
    renderDetail()
    await userEvent.click(await screen.findByRole('button', { name: 'Appeal this ban' }))
    const dialog = await screen.findByRole('dialog', { name: 'Appeal this ban' })
    expect(await runA11yScan(dialog)).toHaveNoViolations()
  })

  it('has no violations when showing a rejected appeal', async () => {
    mockApi([appeal])
    const { container } = renderDetail()
    await screen.findByText('A moderator reviewed your appeal and kept the ban.')
    expect(await runA11yScan(container)).toHaveNoViolations()
  })

  it('has no violations for a ban appeal in the request list', async () => {
    const { container } = render(
      <MemoryRouter>
        <RequestCard request={{ ...appeal, status: 'pending' }} product={product} showActions onApprove={vi.fn()} onReject={vi.fn()} />
      </MemoryRouter>
    )
    expect(await runA11yScan(container)).toHaveNoViolations()
  })
})
