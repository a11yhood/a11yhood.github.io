import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { APIService } from '@/lib/api'
import { Product, UserAccount, UserData, UserRequest } from '@/lib/types'
import { useNotifications } from '@/contexts/NotificationContext'

/** Matches the backend limit for a ban appeal's reason. */
export const BAN_APPEAL_MAX_LENGTH = 2000

type BanAppealProps = {
  product: Product
  user: UserData | null
  userAccount?: UserAccount | null
  onRequireLogin?: () => void
}

function toTime(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null
  const time = typeof value === 'number' ? value : new Date(String(value)).getTime()
  return Number.isNaN(time) ? null : time
}

/**
 * Lets someone who isn't a moderator appeal a product ban (#509).
 *
 * Signed-out visitors get a sign-in button. Signed-in users see their appeal's
 * status for the current ban, or a button that opens the appeal form.
 * Moderators and admins see nothing here: they can unban the product directly.
 */
export function BanAppeal({ product, user, userAccount, onRequireLogin }: BanAppealProps) {
  const { notify } = useNotifications()
  const [appeal, setAppeal] = useState<UserRequest | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const statusRef = useRef<HTMLParagraphElement>(null)
  const focusStatusOnClose = useRef(false)

  const canModerate = userAccount?.role === 'admin' || userAccount?.role === 'moderator'
  const signedIn = !!user && !!userAccount
  const accountId = userAccount?.id
  const userId = user?.id

  const loadAppeal = useCallback(async () => {
    // Never show another account's appeal while this one loads (or if it fails).
    setAppeal(null)
    // Moderators unban directly, and only a banned product can be appealed.
    if (!accountId || !userId || canModerate || !product.banned || !product.id) return
    try {
      const requests = (await APIService.getMyRequests(undefined, 'ban-appeal')) || []
      const bannedAt = toTime(product.bannedAt)
      // A pending appeal always counts (the backend allows one per product); a
      // reviewed one only counts for the current ban, not an earlier one.
      const current = requests
        .filter((request) => request.productId === product.id)
        .filter((request) => {
          if (request.status === 'pending') return true
          const createdAt = toTime(request.createdAt)
          return bannedAt === null || createdAt === null || createdAt >= bannedAt
        })
        .sort((a, b) => (toTime(b.createdAt) ?? 0) - (toTime(a.createdAt) ?? 0))[0]
      setAppeal(current ?? null)
    } catch (error) {
      // Optional UI state: without it the form is still offered and the backend
      // refuses a duplicate with a clear message.
      console.warn('Failed to load ban appeals:', error)
    }
  }, [accountId, userId, canModerate, product.banned, product.id, product.bannedAt])

  useEffect(() => {
    void loadAppeal()
  }, [loadAppeal])

  if (!product.banned || canModerate) return null

  if (!signedIn) {
    if (!onRequireLogin) return null
    return (
      <Button type="button" size="sm" variant="outline" onClick={onRequireLogin}>
        Sign in to appeal this ban
      </Button>
    )
  }

  const handleSubmit = async () => {
    if (!user || !userAccount) return
    const trimmed = reason.trim()
    if (!trimmed) {
      notify.error('Please explain why this ban should be lifted')
      return
    }

    setSubmitting(true)
    try {
      const created = await APIService.createUserRequest({
        userId: userAccount.id,
        userName: userAccount.username ?? user.username,
        userAvatarUrl: userAccount.avatarUrl ?? user.avatarUrl,
        type: 'ban-appeal',
        reason: trimmed,
        productId: product.id,
      })
      setAppeal(created)
      setReason('')
      // The button that opened the dialog is replaced by the status text,
      // so send focus there instead of letting it fall to the page.
      focusStatusOnClose.current = true
      setDialogOpen(false)
      notify.success('Appeal sent. A moderator will review it.')
    } catch (error) {
      console.error('Failed to send ban appeal:', error)
      notify.error(error instanceof Error ? error.message : 'Failed to send appeal')
    } finally {
      setSubmitting(false)
    }
  }

  let status: ReactNode
  if (appeal?.status === 'pending') {
    status = (
      <p ref={statusRef} tabIndex={-1} className="text-sm text-foreground outline-none">
        Your appeal is waiting for a moderator to review it.
      </p>
    )
  } else if (appeal?.status === 'approved') {
    // The product data on this page predates the approval.
    status = (
      <p ref={statusRef} tabIndex={-1} className="text-sm text-foreground outline-none">
        Your appeal was approved. Reload the page to see the product without the ban.
      </p>
    )
  } else if (appeal?.status === 'rejected') {
    status = (
      <div ref={statusRef} tabIndex={-1} className="space-y-1 text-sm outline-none">
        <p className="text-foreground">A moderator reviewed your appeal and kept the ban.</p>
        {appeal.reviewerNote && (
          <p className="text-muted-foreground whitespace-pre-wrap">Moderator's note: {appeal.reviewerNote}</p>
        )}
      </div>
    )
  } else {
    status = (
      <Button type="button" size="sm" variant="outline" onClick={() => setDialogOpen(true)}>
        Appeal this ban
      </Button>
    )
  }

  return (
    <>
      {status}
      {/* Kept mounted after the button is replaced so closing it can move focus to the status. */}
      <Dialog open={dialogOpen} onOpenChange={(open) => !submitting && setDialogOpen(open)}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            if (focusStatusOnClose.current) {
              focusStatusOnClose.current = false
              event.preventDefault()
              statusRef.current?.focus()
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Appeal this ban</DialogTitle>
            <DialogDescription>
              Explain why {product.name} belongs on a11yhood. A moderator will review your appeal.
              If they approve it, the product is unbanned.
            </DialogDescription>
          </DialogHeader>
          <form
            id="ban-appeal-form"
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault()
              void handleSubmit()
            }}
          >
            <Label htmlFor="ban-appeal-reason">Why should this ban be lifted?</Label>
            <Textarea
              id="ban-appeal-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={BAN_APPEAL_MAX_LENGTH}
              rows={6}
              required
              aria-describedby="ban-appeal-reason-hint"
            />
            <p id="ban-appeal-reason-hint" className="text-xs text-muted-foreground">
              Up to {BAN_APPEAL_MAX_LENGTH} characters.
            </p>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" form="ban-appeal-form" disabled={submitting}>
              {submitting ? 'Sending…' : 'Send appeal'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
