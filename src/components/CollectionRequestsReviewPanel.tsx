import { useCallback, useEffect, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { FolderOpen } from '@phosphor-icons/react'
import { APIService } from '@/lib/api'
import { Collection, Product, UserAccount, UserRequest } from '@/lib/types'
import { useNotifications } from '@/contexts/NotificationContext'
import { RequestCard } from './RequestCard'

const COLLECTION_REQUEST_TYPES: UserRequest['type'][] = ['collection-ownership', 'collection-add-product']

type CollectionRequestsReviewPanelProps = {
  /** The signed-in user. Their own requests are never listed for review. */
  userId: string
}

/**
 * Pending requests from other people for collections the signed-in user owns or edits.
 * The backend decides what each person may see and decide; renders nothing when there
 * is nothing to review.
 */
export function CollectionRequestsReviewPanel({ userId }: CollectionRequestsReviewPanelProps) {
  const { notify } = useNotifications()
  const [requests, setRequests] = useState<UserRequest[]>([])
  const [collections, setCollections] = useState<Record<string, Collection | null>>({})
  const [products, setProducts] = useState<Record<string, Product | null>>({})
  const [requesters, setRequesters] = useState<
    Record<string, { name?: string; username?: string; role?: UserAccount['role'] }>
  >({})
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const all = await APIService.getAllRequests()
      const reviewable = (Array.isArray(all) ? all : []).filter(
        (r) => COLLECTION_REQUEST_TYPES.includes(r.type) && r.status === 'pending' && r.userId !== userId
      )
      setRequests(reviewable)

      const lookup = async <T,>(
        ids: (string | undefined)[],
        fetcher: (id: string) => Promise<T | null>
      ): Promise<Record<string, T | null>> => {
        const unique = Array.from(new Set(ids.filter((id): id is string => !!id)))
        const entries = await Promise.all(
          unique.map(async (id) => [id, await fetcher(id).catch(() => null)] as const)
        )
        return Object.fromEntries(entries)
      }

      const [collectionMap, productMap, userMap] = await Promise.all([
        lookup(reviewable.map((r) => r.collectionId), (id) => APIService.getCollection(id)),
        lookup(
          reviewable.filter((r) => r.type === 'collection-add-product').map((r) => r.productId),
          (id) => APIService.getProductById(id)
        ),
        lookup(reviewable.map((r) => r.userId), (id) => APIService.getUserAccount(id)),
      ])
      setCollections(collectionMap)
      setProducts(productMap)
      setRequesters(
        Object.fromEntries(
          Object.entries(userMap).map(([id, account]) => [
            id,
            {
              name: account?.displayName || account?.username,
              username: account?.username,
              role: account?.role,
            },
          ])
        )
      )
    } catch (error) {
      console.error('Failed to load collection requests:', error)
    }
  }, [userId])

  useEffect(() => {
    void load()
  }, [load])

  const review = async (request: UserRequest, action: 'approve' | 'reject') => {
    setBusyId(request.id)
    try {
      if (action === 'approve') {
        await APIService.approveRequest(request.id, userId)
      } else {
        await APIService.rejectRequest(request.id, userId)
      }
      notify.success(`Request ${action}d`)
    } catch (error) {
      const apiError = error as { data?: { detail?: string }; message?: string }
      notify.error(apiError.data?.detail || apiError.message || `Failed to ${action} request`)
    } finally {
      setBusyId(null)
      await load()
    }
  }

  if (requests.length === 0) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2" className="flex items-center gap-2">
          <FolderOpen size={24} />
          Requests for your collections
        </CardTitle>
        <CardDescription>
          People asking to add products to, or help edit, collections you own or edit.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {requests.map((request) => (
            <RequestCard
              key={request.id}
              request={request}
              product={request.productId ? products[request.productId] : null}
              collectionName={request.collectionId ? collections[request.collectionId]?.name : undefined}
              userLookup={requesters}
              // One review at a time: disable every card while any request is in flight.
              showActions={busyId === null}
              onApprove={(r) => void review(r, 'approve')}
              onReject={(r) => void review(r, 'reject')}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
