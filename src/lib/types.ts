/**
 * Core TypeScript types for a11yhood frontend.
 * 
 * All types use camelCase (API service converts from backend's snake_case).
 * Product editorship tracked via editorIds array populated from product_editors table.
 * Source ratings (sourceRating, stars) come from external platforms; internal ratings computed separately.
 */

export type Product = {
  // Core identifiers
  id: string
  slug?: string
  name: string
  
  // Source tracking - indicates platform origin
  // Values: 'user-submitted', 'thingiverse', 'ravelry', 'github', etc.
  source: string
  sourceUrl?: string // Primary URL to the product
  sourceUrls?: string[] // Additional URLs (mirrors/versions)
  
  // Product classification and presentation
  description: string
  imageUrl?: string // Editor input or product image URL (may be transient during upload)
  imageId?: string // Canonical backend image reference (maps from image_id)
  imageAlt?: string // Accessibility: descriptive text for screen readers
  tags: string[] // User-defined and scraped tags
  
  // Creation metadata
  createdAt: number // Timestamp when product was added
  createdBy?: string // Canonical owner user ID from backend created_by
  submittedBy?: string // Legacy owner field kept for backward compatibility
  
  // Edit history tracking
  lastEditedAt?: number // Timestamp of last modification
  lastEditedBy?: string // Editor: 'system', 'admin', or user ID
  
  // Source update tracking
  source_last_updated?: number // Legacy snake_case timestamp from backend
  sourceLastUpdated?: number | string // CamelCase alias for scraper-provided last updated timestamp
  
  // Ban status - prevents product from being updated during scraping
  banned?: boolean
  bannedAt?: number
  bannedBy?: string // Who banned: 'admin' or user ID
  bannedReason?: string
  
  // Ownership tracking - populated from product_editors relationship table
  editorIds?: string[] // Array of user IDs who are product editors
  
  // Source rating - rating from original platform (e.g., Thingiverse, Ravelry)
  // Separate from internal user ratings to preserve platform data
  sourceRating?: number // Rating from source platform (0-5 scale)
  sourceRatingCount?: number // Number of ratings on source platform
  stars?: number // Number of stars/followers/likes from source platform
}

/**
 * Payload type for updating a product. Extends Product but allows null for
 * image fields so they can be explicitly cleared via PATCH.
 */
export type ProductUpdate = Omit<Product, 'imageUrl' | 'imageAlt'> & {
  imageUrl?: string | null
  imageAlt?: string | null
}

export type Rating = {
  productId: string
  userId: string
  rating: number
  createdAt: number
}

/** Sentinel value used for soft-deleted discussion content. */
export const DELETED_DISCUSSION_CONTENT = '[deleted]'

export type Discussion = {
  id: string
  productId: string
  userId: string
  username: string
  content: string
  parentId?: string
  createdAt: number
  blocked?: boolean
  blockedBy?: string
  blockedReason?: string
  blockedAt?: number
  editedAt?: number
}

export type UserData = {
  id: string
  username: string
  avatarUrl?: string
}

export type UserPreferences = {
  productCardColumns?: 1 | 3
}

export type ProductSubmitActivityMetadata = {
  action?: 'create' | 'edit'
}

export type RatingActivityMetadata = {
  rating?: number
}

export type DiscussionActivityMetadata = {
  parentId?: string
}

export type TagActivityMetadata = {
  tag?: string
}

export type UserAccount = {
  id: string
  username?: string
  displayName?: string
  avatarUrl?: string
  email?: string
  role: 'user' | 'moderator' | 'admin'
  bio?: string
  location?: string
  website?: string
  preferences?: UserPreferences
  createdAt?: string | number
  joinedAt?: string
  lastActive?: string
}

type UserActivityBase = {
  userId: string
  productId?: string
  timestamp: string
}

export type UserActivity =
  | (UserActivityBase & { type: 'product_submit'; metadata?: ProductSubmitActivityMetadata })
  | (UserActivityBase & { type: 'rating'; metadata?: RatingActivityMetadata })
  | (UserActivityBase & { type: 'discussion'; metadata?: DiscussionActivityMetadata })
  | (UserActivityBase & { type: 'tag'; metadata?: TagActivityMetadata })

export type ScrapingLog = {
  id: string
  timestamp: number
  status: 'success' | 'error'
  totalProductsScraped: number
  productsPerSource: Record<string, number>
  productsAdded: number
  productsUpdated: number
  duration: number
  errors: string[]
}

/**
 * Blog post type for community articles and announcements
 * Supports markdown content with image support and full admin lifecycle
 */
export type BlogPost = {
  // Core identifiers
  id: string
  title: string
  slug: string // URL-friendly identifier (auto-generated from title)
  
  // Content
  content: string // Markdown content (supports inline images)
  excerpt?: string // Short preview text
  
  // Images
  headerImage?: string // Base64 or URL for header image
  headerImageAlt?: string // Alt text for header image
  
  // Metadata
  authorId: string // User ID of the primary author
  authorName: string // Display name of the primary author
  authorIds?: string[] // User IDs of all authors (includes primary author)
  authorNames?: string[] // Display names of all authors (includes primary author)
  createdAt: string // ISO 8601 timestamp when created
  updatedAt: string // ISO 8601 timestamp of last edit
  publishDate?: string // ISO 8601 custom publication date (for backdating posts)
  
  // Publishing
  published: boolean // Whether the post is visible to users
  publishedAt?: string // ISO 8601 timestamp when published
  
  // Organization
  tags?: string[] // Topic tags for categorization
  featured?: boolean // Whether to highlight on homepage
}

export type Collection = {
  id: string
  slug?: string
  name: string
  description?: string
  userId: string
  username: string
  entries: CollectionEntry[]
  productIds?: string[]
  productSlugs?: string[]
  accessRole?: 'owner' | 'editor'
  isOwner?: boolean
  editorIds?: string[]
  editorUsernames?: string[]
  createdAt: string | number
  updatedAt: string | number
  isPublic: boolean
}

export type CollectionEntryKind = 'product' | 'collection' | 'blogPost' | 'query'

export type CollectionQuerySpec = {
  search?: string
  sources?: string[]
  tags?: string[]
  tagsMode?: 'or' | 'and'
  minRating?: number
  updatedSince?: string | null
  sortBy?: 'rating' | 'updated_at' | 'created_at'
  sortOrder?: 'asc' | 'desc'
}

export type CollectionEntry = {
  kind: CollectionEntryKind
  targetId?: string
  targetSlug?: string
  query?: CollectionQuerySpec
  title?: string
  description?: string
  order?: number
  pinned?: boolean
}

export type AddToCollectionTargets = CollectionEntry[] | string[]

export type AddToCollectionDefaults = {
  name?: string
  description?: string
  entries: CollectionEntry[]
  preselectedCollectionKeys?: string[]
  isPublic?: boolean
}

export type CollectionCreateInput = {
  name: string
  description?: string
  isPublic: boolean
  entries: CollectionEntry[]
  username: string
}

/** A tag suggested for a product from words in its name or description (#510). */
export type TagSuggestion = {
  tag: string
  /** Where the words were found. */
  field: 'name' | 'description'
  /** The words that suggested the tag, lowercased. */
  matchedText: string
  method: string
}

export type TagSuggestionDecision = 'accepted' | 'rejected'

export type TagSuggestionReviewResult = {
  productId: string
  tag: string
  decision: TagSuggestionDecision
  /** The product's tags after the review. */
  tags: string[]
}

export type UserRequest = {
  id: string
  userId: string
  userName: string
  userAvatarUrl?: string
  type: 'moderator' | 'admin' | 'product-ownership' | 'collection-ownership' | 'collection-add-product' | 'source-domain'
  message?: string
  reason?: string
  status: 'pending' | 'approved' | 'rejected'
  createdAt: number
  reviewedAt?: number
  reviewedBy?: string
  reviewerNote?: string
  productId?: string
  collectionId?: string
}

export type SupportedSource = {
  id: string
  domain: string
  name: string
  description?: string
  createdAt: string
  updatedAt: string
}

export type ScraperJob = {
  id: string
  name: string
  source: string
  nextRunTime?: string
  lastRunTime?: string
  status?: string
}