import { useEffect, useState } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { CollectionDetail } from '@/components/CollectionDetail'
import { AddToCollectionDefaults, Collection, Product, Rating, UserAccount, UserData } from '@/lib/types'
import { useNotifications } from '@/contexts/NotificationContext'
import { APIService } from '@/lib/api'

export function CollectionDetailPage({
    collections,
    ratings,
    products,
    user,
    userAccount,
    onRemoveProductFromCollection,
    onDeleteProduct,
    onDeleteCollection,
    onEditCollection,
    onOpenAddToCollection,
}: {
    collections: Collection[]
    ratings: Rating[]
    products: Product[]
    user: UserData | null
    userAccount: UserAccount | null
    onRemoveProductFromCollection: (collectionSlug: string, productSlug: string) => void | Promise<void>
    onDeleteProduct: (productId: string) => void
    onDeleteCollection?: (collectionSlug: string) => void
    onEditCollection?: (collection: Collection) => void
    onOpenAddToCollection?: (defaults: AddToCollectionDefaults) => void
}) {
    const { notify } = useNotifications()
    const { collectionSlug } = useParams()
    const navigate = useNavigate()
    const location = useLocation()
    const state = location.state as { collectionSnapshot?: Collection } | null

    // Try to find by slug first, then by ID.
    const collection = collections.find(c => c.slug === collectionSlug || c.id === collectionSlug)
    const snapshotCollection = state?.collectionSnapshot &&
        (state.collectionSnapshot.slug === collectionSlug || state.collectionSnapshot.id === collectionSlug)
        ? state.collectionSnapshot
        : null
    // The fetched collection is keyed by the slug it was fetched for, so navigating between
    // /collections/:slug routes never shows the previous route's collection.
    const [external, setExternal] = useState<{ slug: string; collection: Collection | null } | null>(null)
    const externalCollection = external && external.slug === collectionSlug ? external.collection : null
    const setExternalCollection = (next: Collection | null) =>
        setExternal({ slug: collectionSlug ?? '', collection: next })
    const needsFetch = !collection && !snapshotCollection && !!collectionSlug
    const isLoadingExternal = needsFetch && external?.slug !== collectionSlug

    // Explicit refresh for post-mutation actions.
    const refetchExternalCollection = async () => {
        if (collectionSlug) {
            try {
                const fetched = await APIService.getCollection(collectionSlug)
                setExternal({ slug: collectionSlug, collection: fetched })
            } catch (e) {
                console.error('Failed to refetch collection:', e)
                // Clear so the App-state collection wins rather than showing stale data.
                setExternal({ slug: collectionSlug, collection: null })
            }
        }
    }

    useEffect(() => {
        // Ignore a response that arrives after the route changed or the page unmounted.
        let cancelled = false
        const load = async () => {
            // Avoid extra backend call when we already have collection data from
            // list state or route-state snapshot.
            if (!collection && !snapshotCollection && collectionSlug) {
                try {
                    const fetched = await APIService.getCollection(collectionSlug)
                    if (!cancelled) setExternal({ slug: collectionSlug, collection: fetched })
                } catch (error) {
                    console.warn('[CollectionDetailPage] Failed to load collection:', collectionSlug, error)
                    if (!cancelled) setExternal({ slug: collectionSlug, collection: null })
                }
            }
        }
        load()
        return () => {
            cancelled = true
        }
    }, [collection, snapshotCollection, collectionSlug])

    const effectiveCollection = externalCollection || collection || snapshotCollection || null
    const effectiveCurrentUserId = userAccount?.id || user?.id

    if (!effectiveCollection && isLoadingExternal) {
        return (
            <div className="text-center py-12" role="status">
                <h1 className="sr-only">Loading collection</h1>
                <p className="text-muted-foreground">Loading collection...</p>
            </div>
        )
    }

    if (!effectiveCollection) {
        return (
            <div className="text-center py-12">
                <h1 className="text-2xl font-bold">Collection not found</h1>
                <Button variant="outline" onClick={() => navigate('/collections')} className="mt-4">
                    Back to Collections
                </Button>
            </div>
        )
    }

    return (
        <CollectionDetail
            collection={effectiveCollection}
            collections={collections}
            ratings={ratings}
            products={products}
            onBack={() => navigate('/collections')}
            onRemoveProduct={async (productSlug) => {
                await onRemoveProductFromCollection(effectiveCollection.slug || effectiveCollection.id, productSlug)
                await refetchExternalCollection()
            }}
            onSelectProduct={(productSlug) => navigate(`/product/${productSlug}`)}
            isOwner={effectiveCurrentUserId === effectiveCollection.userId}
            userAccount={userAccount}
            onDeleteProduct={onDeleteProduct}
            onDeleteCollection={onDeleteCollection ? async () => {
                await onDeleteCollection(effectiveCollection.slug || effectiveCollection.id)
                navigate('/collections')
            } : undefined}
            onEditCollection={onEditCollection ? () => onEditCollection(effectiveCollection) : undefined}
            onOpenAddToCollection={onOpenAddToCollection}
            onCollectionUpdated={(updatedCollection) => {
                setExternalCollection(updatedCollection)
            }}
            onTogglePrivacy={async (nextPublic) => {
                try {
                    const updated = await APIService.updateCollection(effectiveCollection.id, { isPublic: nextPublic })
                    if (updated) {
                        // Update local list if present
                        if (collections.find(c => c.slug === effectiveCollection.slug)) {
                            // trigger state change via navigation back
                        }
                        // Update fallback state for direct-link views
                        setExternalCollection(updated)
                        notify.success(`Collection is now ${nextPublic ? 'public' : 'private'}`)
                    }
                } catch {
                    notify.error('Failed to update collection visibility')
                }
            }}
        />
    )
}