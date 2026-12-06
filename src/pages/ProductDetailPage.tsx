import React, { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ProductDetail } from '@/components/ProductDetail'
import { APIService } from '@/lib/api'
import { AddToCollectionTargets, Collection, CollectionCreateInput, CollectionEntry, Discussion, Product, Rating, UserAccount, UserData } from '@/lib/types'
import { ApiErrorLike } from '@/App'
import { useNotifications } from '@/contexts/NotificationContext'

export function ProductDetailPage({
    products,
    ratings,
    discussions,
    user,
    userAccount,
    userCollections,
    onRate,
    onDiscuss,
    onAddTag,
    onTagsChange,
    onAddToCollection,
    onRemoveFromCollection,
    onCreateCollection,
    onDelete,
    onEdit,
    onToggleBan,
    onEditDiscussion,
    onDeleteDiscussion,
    onToggleBlockDiscussion,
    onLogin,
    allTags,
}: {
    products: Product[]
    ratings: Rating[]
    discussions: Discussion[]
    user: UserData | null
    userAccount: UserAccount | null
    userCollections: Collection[]
    onRate: (productId: string, rating: number) => void
    onDiscuss: (productId: string, content: string, parentId?: string) => void
    onAddTag: (productId: string, tag: string, productObj?: Product) => void
    onTagsChange?: (productId: string, tags: string[]) => void
    onAddToCollection: (collectionSlug: string) => Promise<void>
    onRemoveFromCollection: (collectionSlug: string) => Promise<void>
    onCreateCollection: (data: CollectionCreateInput) => void
    onDelete: (productId: string) => void
    onEdit: (product: Product) => void
    onToggleBan: (product: Product, reason?: string) => void
    onEditDiscussion: (id: string, content: string) => Promise<void> | void
    onDeleteDiscussion: (id: string) => Promise<void> | void
    onToggleBlockDiscussion: (id: string, block: boolean) => Promise<void> | void
    onLogin: (returnToPath?: string) => void
    allTags: string[]
}) {
    const { slug: productKey } = useParams()
    const [searchParams] = useSearchParams()
    const autoOpenEdit = searchParams.get('edit') === '1'
    const autoOpenOwnershipRequest = searchParams.get('requestEdit') === '1'
    const navigate = useNavigate()
    const [product, setProduct] = useState<Product | null>(null)
    const [loading, setLoading] = useState(true)
    const previousProductKeyRef = useRef<string | undefined>(undefined)

    useEffect(() => {
        let isActive = true

        const productChanged = previousProductKeyRef.current !== productKey
        previousProductKeyRef.current = productKey

        // Clear stale product data immediately when navigating between route params.
        // Without this, child effects can issue requests for the previous product ID.
        if (productChanged) {
            setLoading(true)
            setProduct(null)
        }

        const fetchProduct = async () => {
            if (!productKey) {
                if (isActive) {
                    setLoading(false)
                }
                return
            }

            try {
                // First check if product is already in the products array (from home page navigation)
                const cachedProduct = products.find(p => p.slug === productKey || p.id === productKey)
                if (cachedProduct) {
                    if (isActive) {
                        setProduct({ ...cachedProduct, slug: cachedProduct.slug ?? productKey })
                        setLoading(false)
                    }
                    return
                }

                // Otherwise fetch by slug first, then fall back to id if the route uses a raw product id.
                const fetchedProduct = await APIService.getProduct(productKey)
                if (isActive) {
                    setProduct(fetchedProduct ? { ...fetchedProduct, slug: fetchedProduct.slug ?? productKey } : null)
                }
            } catch (error) {
                const status = (error as ApiErrorLike | undefined)?.status
                // 404 is expected when the URL slug is stale or invalid.
                // Treat it as a normal "not found" state without noisy error logging.
                if (status !== 404 && isActive) {
                    console.error('Failed to fetch product:', error)
                }
                if (isActive) {
                    setProduct(null)
                }
            } finally {
                if (isActive) {
                    setLoading(false)
                }
            }
        }

        void fetchProduct()

        return () => {
            isActive = false
        }
    }, [productKey, products])

    // Editing controls depend on product.editorIds, so reload after editors change.
    const refreshProduct = async () => {
        if (!productKey) return
        try {
            const fresh = await APIService.getProduct(productKey)
            // Ignore the result if the user has moved to another product.
            if (fresh && previousProductKeyRef.current === productKey) {
                setProduct({ ...fresh, slug: fresh.slug ?? productKey })
            }
        } catch (error) {
            console.warn('[ProductDetailPage] Failed to refresh product:', error)
        }
    }

    if (loading) {
        return (
            <div className="text-center py-12">
                <p className="text-lg text-muted-foreground">Loading...</p>
            </div>
        )
    }

    if (!product) {
        return (
            <div className="text-center py-12">
                <h1 className="text-2xl font-bold">Product not found</h1>
                <Button variant="outline" onClick={() => navigate('/')} className="mt-4">
                    Back to Products
                </Button>
            </div>
        )
    }

    return (
        <ProductDetail
            product={product}
            ratings={ratings}
            discussions={discussions}
            user={user}
            userAccount={userAccount}
            userCollections={userCollections}
            onBack={() => navigate('/')}
            onRate={(rating) => onRate(product.id, rating)}
            onDiscuss={(content, parentId) => onDiscuss(product.id, content, parentId)}
            onAddTag={(tag) => onAddTag(product.slug ?? product.id, tag, product)}
            onTagsChange={(tags) => {
                // The page may hold a fetched copy that isn't in App's products list.
                setProduct((current) => (current && current.id === product.id ? { ...current, tags } : current))
                onTagsChange?.(product.id, tags)
            }}
            onAddToCollection={onAddToCollection}
            onRemoveFromCollection={onRemoveFromCollection}
            onCreateCollection={onCreateCollection}
            allTags={allTags}
            onDelete={onDelete}
            onEditorsChange={() => void refreshProduct()}
            onEdit={onEdit}
            onToggleBan={onToggleBan}
            onEditDiscussion={onEditDiscussion}
            onDeleteDiscussion={onDeleteDiscussion}
            onToggleBlockDiscussion={onToggleBlockDiscussion}
            onRequireLogin={onLogin}
            autoOpenEdit={autoOpenEdit}
            autoOpenOwnershipRequest={autoOpenOwnershipRequest}
        />
    )
}

export function ProductDetailPageWrapper({
    products,
    ratings,
    discussions,
    user,
    userAccount,
    userCollections,
    onRate,
    onDiscuss,
    onAddTag,
    onTagsChange,
    onCollectionsChange,
    onCreateCollection,
    onDelete,
    onEdit,
    onToggleBan,
    onEditDiscussion,
    onDeleteDiscussion,
    onToggleBlockDiscussion,
    onLogin,
    allTags,
}: {
    products: Product[]
    ratings: Rating[]
    discussions: Discussion[]
    user: UserData | null
    userAccount: UserAccount | null
    userCollections: Collection[]
    onRate: (productId: string, rating: number) => void
    onDiscuss: (productId: string, content: string, parentId?: string) => void
    onAddTag: (productId: string, tag: string, productObj?: Product) => void
    onTagsChange?: (productId: string, tags: string[]) => void
    onCollectionsChange: (collections: Collection[] | ((current: Collection[]) => Collection[])) => void
    onCreateCollection: (data: CollectionCreateInput) => void
    onDelete: (productId: string) => void
    onEdit: (product: Product) => void
    onToggleBan: (product: Product, reason?: string) => void
    onEditDiscussion: (id: string, content: string) => Promise<void> | void
    onDeleteDiscussion: (id: string) => Promise<void> | void
    onToggleBlockDiscussion: (id: string, block: boolean) => Promise<void> | void
    onLogin: (returnToPath?: string) => void
    allTags: string[]
}) {
    const { notify } = useNotifications()
    const { slug } = useParams()
    const [searchParams] = useSearchParams()
    void searchParams

    const [localRatings, setLocalRatings] = useState<Rating[]>(ratings)
    const [localDiscussions, setLocalDiscussions] = useState<Discussion[]>(discussions)
    const localDiscussionsRef = useRef<Discussion[]>(discussions)

    // Fetch missing ratings/discussions independently.
    // Avoid coupling discussion availability to ratings preloads.
    useEffect(() => {
        const fetchData = async () => {
            const needsRatings = ratings.length === 0
            const needsDiscussions = discussions.length === 0

            if (!needsRatings && !needsDiscussions) {
                return
            }

            try {
                const tasks: Array<Promise<Rating[] | Discussion[]>> = []
                if (needsRatings) tasks.push(APIService.getAllRatings())
                if (needsDiscussions) tasks.push(APIService.getAllDiscussions())

                const results = await Promise.allSettled(tasks)
                let idx = 0

                if (needsRatings) {
                    const ratingsResult = results[idx]
                    idx += 1
                    if (ratingsResult?.status === 'fulfilled') {
                        setLocalRatings(ratingsResult.value as Rating[])
                    }
                }

                if (needsDiscussions) {
                    const discussionsResult = results[idx]
                    if (discussionsResult?.status === 'fulfilled') {
                        setLocalDiscussions(discussionsResult.value as Discussion[])
                    }
                }
            } catch (error) {
                console.warn('[ProductDetailPageWrapper] Failed to fetch ratings/discussions:', error)
            }
        }
        fetchData()
    }, [ratings.length, discussions.length])

    // Keep local state in sync when parent updates
    useEffect(() => {
        if (ratings.length > 0) setLocalRatings(ratings)
    }, [ratings])

    useEffect(() => {
        if (discussions.length > 0) setLocalDiscussions(discussions)
    }, [discussions])

    useEffect(() => {
        localDiscussionsRef.current = localDiscussions
    }, [localDiscussions])

    const resolveProductCollectionTarget = async (candidate?: string): Promise<string> => {
        // Collection write endpoints require the product's UUID id, not a slug.
        const normalizedCandidate = typeof candidate === 'string' ? candidate.trim() : ''
        if (!normalizedCandidate) {
            return normalizedCandidate || slug || ''
        }

        // Mirrors ProductDetailPage's own product resolution above: check the
        // cached products list first, then fall back to a direct fetch --
        // this page can be loaded directly (e.g. from a URL), so `products`
        // (the full list) may not yet include the product being viewed.
        const cachedProduct = products.find((item) =>
            item.id === normalizedCandidate || item.slug === normalizedCandidate
        )
        if (cachedProduct) {
            return cachedProduct.id
        }

        try {
            const fetchedProduct = await APIService.getProduct(normalizedCandidate)
            if (fetchedProduct?.id) {
                return fetchedProduct.id
            }
        } catch (error) {
            console.warn('[ProductDetailPageWrapper] Failed to resolve product id for collection write:', error)
        }

        return normalizedCandidate || slug || ''
    }

    const extractProductTarget = (targets?: AddToCollectionTargets): string | undefined => {
        if (!targets || targets.length === 0) return undefined
        if (typeof targets[0] === 'string') {
            return (targets as string[]).find(Boolean)
        }
        const entry = (targets as CollectionEntry[]).find((e) => e.kind === 'product')
        return entry?.targetSlug || entry?.targetId
    }

    // Collection write endpoints require the collection's UUID id, not a slug.
    const resolveCollectionId = (collectionSlug: string): string => {
        const resolvedCollection = userCollections.find(
            (collection) => collection.id === collectionSlug || collection.slug === collectionSlug
        )
        return resolvedCollection?.id || collectionSlug
    }

    const handleAddToCollection = async (collectionSlug: string, targets?: AddToCollectionTargets) => {
        const targetKey = await resolveProductCollectionTarget(extractProductTarget(targets))
        if (!targetKey || !collectionSlug) return

        const updated = await APIService.addProductToCollection(resolveCollectionId(collectionSlug), targetKey)
        if (updated) {
            onCollectionsChange((current) => current.map((c) => ((c.slug || c.id) === collectionSlug ? updated : c)))
            notify.success('Added to collection')
        }
    }

    const handleRemoveFromCollection = async (collectionSlug: string, targets?: AddToCollectionTargets) => {
        const targetKey = await resolveProductCollectionTarget(extractProductTarget(targets))
        if (!targetKey) return

        const updated = await APIService.removeProductFromCollection(resolveCollectionId(collectionSlug), targetKey)
        if (updated) {
            onCollectionsChange((current) => current.map((c) => ((c.slug || c.id) === collectionSlug ? updated : c)))
            notify.success('Removed from collection')
        }
    }

    const handleEditDiscussionLocal = async (id: string, content: string) => {
        const previous = localDiscussionsRef.current.find((d) => d.id === id)

        setLocalDiscussions((current) => {
            const editedAt = Date.now()
            return current.map((d) => (d.id === id ? { ...d, content, editedAt } : d))
        })

        try {
            await onEditDiscussion(id, content)
        } catch (error) {
            if (previous) {
                setLocalDiscussions((current) => current.map((d) => (d.id === id ? previous : d)))
            }
            throw error
        }
    }

    return (
        <ProductDetailPage
            products={products}
            ratings={localRatings}
            discussions={localDiscussions}
            user={user}
            userAccount={userAccount}
            userCollections={userCollections}
            onRate={onRate}
            onDiscuss={onDiscuss}
            onAddTag={onAddTag}
            onTagsChange={onTagsChange}
            onAddToCollection={handleAddToCollection}
            onRemoveFromCollection={handleRemoveFromCollection}
            onCreateCollection={onCreateCollection}
            onDelete={onDelete}
            onEdit={onEdit}
            onToggleBan={onToggleBan}
            onEditDiscussion={handleEditDiscussionLocal}
            onDeleteDiscussion={onDeleteDiscussion}
            onToggleBlockDiscussion={onToggleBlockDiscussion}
            onLogin={onLogin}
            allTags={allTags}
        />
    )
}
