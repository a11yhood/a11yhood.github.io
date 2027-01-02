/**
 * API service layer for backend communication.
 * 
 * Provides type-safe REST client with automatic snake_case/camelCase conversion.
 * All requests include auth token from AuthContext when available.
 * Token getter is set by AuthContext once on app load.
 * 
 * Security: Never bypasses backend validation; all authorization enforced server-side.
 */
import { UserAccount, UserActivity, Product, ProductUpdate, Rating, Discussion, ScrapingLog, BlogPost, Collection, CollectionCreateInput, UserRequest, SupportedSource, ScraperJob } from './types'
import { logger } from './logger'
import { ProductUrl, ProductUrlCreate, ProductUrlUpdate } from '../types/product-url'
import { toIsoTimestamp } from './utils'
import { serializeCollectionEntryForCreate } from './collectionEntrySerialization'

// Use relative path for dev/preview (Vite proxy will handle it), or explicit URL if configured
export function getApiBaseUrl(
  configuredUrl?: string,
  locationOrigin?: string,
  _locationProtocol?: string
) {
  const configuredBaseUrl = configuredUrl ?? import.meta.env.VITE_API_URL ?? ''

  const origin = locationOrigin ?? (typeof window !== 'undefined' ? window.location.origin : '')

  // For localhost frontend talking to a localhost backend on a different port, fall back to
  // relative paths so the Vite proxy handles the request (avoids CORS and mixed-content).
  // Only do this for runtime (tests pass locationOrigin explicitly and keep the configured base).
  if (!locationOrigin && /^https?:\/\/localhost(:\d+)?/.test(configuredBaseUrl) && /^https?:\/\/localhost(:\d+)?/.test(origin)) {
    return ''
  }

  // When running on localhost without explicit API URL,
  // use relative paths so Vite proxy can handle requests to the backend
  if (!configuredBaseUrl) return ''

  // If a base URL is explicitly configured, always return it (even if http on https localhost);
  // environments that need proxying should leave VITE_API_URL unset.
  return configuredBaseUrl
}

export function resolveApiImageUrl(
  imageUrl: string,
  configuredUrl?: string,
  locationOrigin?: string,
  _locationProtocol?: string
): string {
  const trimmed = imageUrl.trim()
  if (!trimmed.startsWith('/api/images/')) {
    return trimmed
  }

  const base = getApiBaseUrl(configuredUrl, locationOrigin, _locationProtocol)
  if (!base) {
    return trimmed
  }

  return `${base.replace(/\/$/, '')}${trimmed}`
}

export function extractInternalImageIdFromReference(
  imageUrl: string,
  configuredUrl?: string,
  locationOrigin?: string,
  locationProtocol?: string
): string | undefined {
  const trimmed = imageUrl.trim()
  if (!trimmed) {
    return undefined
  }

  const relativeMatch = trimmed.match(/^\/api\/images\/([^/?#]+)$/)
  if (relativeMatch?.[1]) {
    return decodeURIComponent(relativeMatch[1])
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return undefined
  }

  const absoluteMatch = parsed.pathname.match(/^\/api\/images\/([^/?#]+)$/)
  if (!absoluteMatch?.[1]) {
    return undefined
  }

  const base = getApiBaseUrl(configuredUrl, locationOrigin, locationProtocol).trim()
  if (!base) {
    return undefined
  }

  let backendOrigin: string
  try {
    backendOrigin = new URL(base).origin
  } catch {
    return undefined
  }

  if (parsed.origin !== backendOrigin) {
    return undefined
  }

  return decodeURIComponent(absoluteMatch[1])
}

// Token getter function set by AuthContext on app load.
// In dev mode: returns dev-token-<role> (e.g., dev-token-admin)
// In prod mode: returns Supabase session access token
let getAuthToken: (() => Promise<string | null>) | null = null

export function setAuthTokenGetter(getter: () => Promise<string | null>) {
  logger.debug('[API] setAuthTokenGetter called - token getter registered')
  getAuthToken = getter
}

export function getAuthTokenGetter(): (() => Promise<string | null>) | null {
  return getAuthToken
}

/**
 * Convert snake_case API responses to camelCase for frontend consumption.
 * Recursively handles nested objects and arrays.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toCamelCase(obj: any): any {
  if (obj === null || obj === undefined) return obj
  if (Array.isArray(obj)) return obj.map(toCamelCase)
  if (typeof obj !== 'object') return obj
  
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result: any = {}
  for (const [key, value] of Object.entries(obj)) {
    const camelKey = key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase())
    result[camelKey] = toCamelCase(value)
  }
  return result
}

/**
 * Convert camelCase request bodies to snake_case for backend compatibility.
 * Backend expects snake_case field names in all API contracts.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toSnakeCase(obj: any): any {
  if (obj === null || obj === undefined) return obj
  if (Array.isArray(obj)) return obj.map(toSnakeCase)
  if (typeof obj !== 'object') return obj
  
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result: any = {}
  for (const [key, value] of Object.entries(obj)) {
    const snakeKey = key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`)
    result[snakeKey] = toSnakeCase(value)
  }
  return result
}

function normalizeProductImageReference<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeProductImageReference(item)) as T
  }

  if (!value || typeof value !== 'object') {
    return value
  }

  const record = value as Record<string, unknown> & {
    id?: unknown
    slug?: unknown
    imageId?: unknown
    imageUrl?: unknown
    imageAlt?: unknown
  }

  const imageId = typeof record.imageId === 'string' ? record.imageId.trim() : ''
  const imageUrl = typeof record.imageUrl === 'string' ? record.imageUrl.trim() : ''
  const resolvedImageUrl = imageUrl ? resolveApiImageUrl(imageUrl) : ''

  const hasProductIdentity = 'id' in record || 'slug' in record
  const hasStaleDataUrl = imageUrl.startsWith('data:image/')
  const shouldReplaceImageUrl = !imageUrl || hasStaleDataUrl

  if (hasProductIdentity && imageId && shouldReplaceImageUrl) {
    record.imageUrl = resolveApiImageUrl(`/api/images/${encodeURIComponent(imageId)}`)
  } else if (hasStaleDataUrl) {
    // Stale upload previews should never be persisted as product image references.
    delete record.imageUrl
  }

  if (resolvedImageUrl && resolvedImageUrl !== imageUrl) {
    record.imageUrl = resolvedImageUrl
  }

  for (const [key, child] of Object.entries(record)) {
    if (child && typeof child === 'object') {
      record[key] = normalizeProductImageReference(child)
    }
  }

  return record as T
}

class APIError extends Error {
  constructor(
    message: string,
    public status: number,
    public data?: unknown
  ) {
    super(message)
    this.name = 'APIError'
  }
}

function isLegacyNumericTimestamp(value: unknown): boolean {
  return typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim()))
}

// Strict ISO 8601 datetime pattern: YYYY-MM-DDTHH:MM:SS[.sss][Z|±HH:MM|±HHMM]
const ISO_8601_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}|[+-]\d{4})$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isUuid(value: string): boolean {
  return UUID_RE.test(value)
}

function assertIsoTimestamp(value: unknown, fieldName: string, context: string): string {
  // Detect digit-only strings (e.g. "1713182400000") as legacy numeric timestamps
  // before the typeof check, so they get the LegacyTimestampError type consistently
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    throw new APIError(`${context} uses a legacy numeric timestamp for ${fieldName}. Use an ISO 8601 string instead.`, 400, {
      field: fieldName,
      value,
      type: 'LegacyTimestampError',
    })
  }

  if (typeof value !== 'string') {
    if (isLegacyNumericTimestamp(value)) {
      throw new APIError(`${context} uses a legacy numeric timestamp for ${fieldName}. Use an ISO 8601 string instead.`, 400, {
        field: fieldName,
        value,
        type: 'LegacyTimestampError',
      })
    }

    throw new APIError(`${context} requires ${fieldName} to be an ISO 8601 string.`, 400, {
      field: fieldName,
      value,
      type: 'InvalidTimestampError',
    })
  }

  const trimmed = value.trim()
  if (!trimmed) {
    throw new APIError(`${context} requires ${fieldName} to be a non-empty ISO 8601 string.`, 400, {
      field: fieldName,
      value,
      type: 'InvalidTimestampError',
    })
  }

  // Strict ISO 8601 check: regex match + round-trip validation to reject
  // non-ISO formats that Date.parse() would otherwise accept (e.g. "April 15, 2026")
  const parsed = new Date(trimmed)
  if (!ISO_8601_RE.test(trimmed) || Number.isNaN(parsed.getTime())) {
    throw new APIError(`${context} requires ${fieldName} to be an ISO 8601 string.`, 400, {
      field: fieldName,
      value,
      type: 'InvalidTimestampError',
    })
  }

  return trimmed
}

function normalizeIsoTimestamp(
  value: unknown,
  fieldName: string,
  context: string,
  options?: { allowDateOnly?: boolean }
): string {
  if (typeof value === 'string') {
    const trimmed = value.trim()

    if (options?.allowDateOnly && /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const normalizedValue = toIsoTimestamp(trimmed)

      if (!normalizedValue) {
        throw new APIError(`${context} requires ${fieldName} to be an ISO 8601 string.`, 400, {
          field: fieldName,
          value,
          type: 'InvalidTimestampError',
        })
      }

      logger.warn(`[API] Normalized legacy date-only ${fieldName} to ISO 8601`, {
        context,
        fieldName,
        originalValue: value,
        normalizedValue,
      })

      return normalizedValue
    }
  }

  return assertIsoTimestamp(value, fieldName, context)
}

function setOptionalIsoTimestampParam(
  params: URLSearchParams,
  key: string,
  value: string | undefined,
  context: string
) {
  if (value === undefined) {
    return
  }

  params.set(key, normalizeIsoTimestamp(value, key, context, { allowDateOnly: true }))
}

/**
 * Process API response and handle errors.
 * 
 * FastAPI returns error details in 'detail' field; falls back to 'message' for compatibility.
 * Throws APIError with status code for upstream handling (e.g., toast notifications).
 */
async function handleResponse<T>(response: Response): Promise<T> {
  const isCountRequest = response.url.includes('/products/count')
  const isDeleteRequest = response.url.includes('/disconnect') || response.url.includes('/delete')
  const contentType = response.headers.get('content-type') || ''
  
  logger.debug('[API.handleResponse] Processing response:', {
    url: response.url,
    status: response.status,
    statusText: response.statusText,
    ok: response.ok,
    contentType,
  })
  
  if (!response.ok) {
    let errorData: { detail?: string; message?: string } = { message: response.statusText }

    if (contentType.includes('application/json')) {
      errorData = await response.json().catch(() => ({ message: response.statusText }))
    } else {
      const errorText = await response.text().catch(() => '')
      errorData = { message: errorText?.trim() || response.statusText }
    }

    // FastAPI returns errors with 'detail' field, fallback to 'message' for other APIs
    const errorMessage = errorData.detail || errorData.message || `HTTP ${response.status}: ${response.statusText}`
    const isMissingOAuthConfig = response.status === 404 && /\/scrapers\/oauth\/[^/]+\/config$/.test(response.url)

    if (isMissingOAuthConfig) {
      logger.debug('[API.handleResponse] OAuth config not found (expected before setup):', {
        url: response.url,
        status: response.status,
        statusText: response.statusText,
        errorMessage,
        errorData,
      })
    } else {
      console.error('[API.handleResponse] Error response:', {
        url: response.url,
        status: response.status,
        statusText: response.statusText,
        errorMessage,
        errorData
      })
    }
    throw new APIError(
      errorMessage,
      response.status,
      errorData
    )
  }
  if (response.status === 204 || response.status === 205) {
    // No content to parse
    logger.debug('[API.handleResponse] No content response (204/205):', { status: response.status })
    return undefined as T
  }
  const data = await response.json()
  if (isCountRequest) {
    logger.debug('[API.handleResponse] Count response:', { url: response.url, rawData: data })
  }
  if (isDeleteRequest) {
    logger.debug('[API.handleResponse] Delete response:', { url: response.url, status: response.status, data })
  }
  
  // Special logging for product update responses
  if (response.url.includes('/products/') && response.status === 200 && data && typeof data === 'object') {
    logger.debug('[API.handleResponse] 🖼️ Product update response:', {
      url: response.url,
      hasImageUrl: 'image_url' in data,
      hasImageId: 'image_id' in data,
      hasImageAlt: 'image_alt' in data,
      imageUrl: (data as { image_url?: string; image_id?: string; image_alt?: string }).image_url,
      imageId: (data as { image_url?: string; image_id?: string; image_alt?: string }).image_id,
      imageAlt: (data as { image_url?: string; image_id?: string; image_alt?: string }).image_alt,
      rawData: data
    })
  }

  const camel = toCamelCase(data)
  return normalizeProductImageReference(camel) as T
}

async function request<T>(
  endpoint: string,
  options: RequestInit & { signal?: AbortSignal } = {}
): Promise<T> {
  const base = getApiBaseUrl()
  const url = `${base}/api${endpoint}`
  const startTime = performance.now()
  
  logger.debug('[API] Request details:', { 
    endpoint, 
    base, 
    url,
    envViteApiUrl: import.meta.env.VITE_API_URL,
    windowOrigin: typeof window !== 'undefined' ? window.location.origin : 'N/A'
  })
  
  // Extract and log query parameters for debugging
  if (endpoint.includes('?')) {
    const [_path, queryString] = endpoint.split('?')
    const params = new URLSearchParams(queryString)
    logger.debug('[API] Query parameters:', Object.fromEntries(params.entries()))
  }
  
  // Only omit auth for explicitly public user-read endpoints.
  // Keep auth for users collection and private subresources.
  const method = (options.method || 'GET').toUpperCase()
  const endpointPath = endpoint.split('?')[0]
  const isGet = method === 'GET'
  const isPublicByUsernameRead = endpointPath.startsWith('/users/by-username/')
  const publicUserReadMatch = endpointPath.match(/^\/users\/([^/]+)(?:\/(stats))?\/?$/)
  const isPublicUserRead = !!publicUserReadMatch && publicUserReadMatch[1] !== 'me'
  const isPrivateUsersSubresource =
    endpointPath.includes('/requests') ||
    endpointPath.includes('/owned-products') ||
    endpointPath.includes('/collections') ||
    endpointPath.includes('/role') ||
    endpointPath.includes('/export') ||
    endpointPath.includes('/profile')

  const omitAuth =
    isGet &&
    (isPublicByUsernameRead || isPublicUserRead) &&
    !isPrivateUsersSubresource

  // Get auth token from registered getter (set by AuthContext on app load).
  // If no getter is registered, token will be null and the request will be sent without Authorization.
  // Backend will enforce auth checks and return 401 if required.
  const token = omitAuth ? null : (getAuthToken ? await getAuthToken() : null)
  const shouldSendAuth = !!token && !omitAuth
  
  logger.debug('[API] Making request:', { endpoint, hasTokenGetter: !!getAuthToken, hasToken: !!token, omitAuth, shouldSendAuth })

  const hasHeader = (headers: HeadersInit | undefined, headerName: string): boolean => {
    if (!headers) return false

    if (headers instanceof Headers) {
      return headers.has(headerName)
    }

    if (Array.isArray(headers)) {
      return headers.some(([name]) => name.toLowerCase() === headerName.toLowerCase())
    }

    return Object.keys(headers).some((name) => name.toLowerCase() === headerName.toLowerCase())
  }

  // Convert body to snake_case if present
  const processedOptions = { ...options }
  let payloadPreview: string | null = null
  if (processedOptions.body && typeof processedOptions.body === 'string') {
    try {
      const bodyObj = JSON.parse(processedOptions.body)
      const snakeCaseBody = toSnakeCase(bodyObj)
      logger.debug('[API] Body conversion - camelCase:', bodyObj)
      logger.debug('[API] Body conversion - snake_case:', snakeCaseBody)
      
      // Special logging for product image payloads
      if (endpoint.includes('/products/') && (bodyObj.image !== undefined || bodyObj.imageUrl !== undefined || bodyObj.imageAlt !== undefined)) {
        logger.debug('[API] 🖼️ Image fields in update:', {
          camelCase: { image: bodyObj.image, imageUrl: bodyObj.imageUrl, imageAlt: bodyObj.imageAlt },
          snakeCase: { image: snakeCaseBody.image, image_url: snakeCaseBody.image_url, image_alt: snakeCaseBody.image_alt }
        })
      }
      
      processedOptions.body = JSON.stringify(snakeCaseBody)
      payloadPreview = processedOptions.body
    } catch {
      // If body is not JSON, leave it as is
      payloadPreview = String(processedOptions.body)
    }
  }

  // Log the final request payload only in dev mode (never in production to avoid leaking sensitive data)
  if (import.meta.env.DEV && processedOptions.body) {
    try {
      const bodyAsString = typeof processedOptions.body === 'string' ? processedOptions.body : payloadPreview
      const parsedBody = bodyAsString ? JSON.parse(bodyAsString) : null
      logger.debug(`[API] ${endpoint} - Final JSON being sent:`, parsedBody)
      if (endpoint.startsWith('/collections') && (method === 'POST' || method === 'PUT')) {
        logger.debug(`[API] ${method} ${endpoint} payload: ${JSON.stringify(parsedBody)}`)
      }
    } catch {
      logger.debug(`[API] ${endpoint} - Final payload being sent:`, processedOptions.body)
      if (endpoint.startsWith('/collections') && (method === 'POST' || method === 'PUT')) {
        logger.debug(`[API] ${method} ${endpoint} payload: ${String(processedOptions.body)}`)
      }
    }
  }

  const hasRequestBody =
    processedOptions.body !== undefined &&
    processedOptions.body !== null &&
    method !== 'GET' &&
    method !== 'HEAD'
  const hasExplicitContentType = hasHeader(options.headers, 'Content-Type')
  const isBrowserRuntime = typeof window !== 'undefined' && typeof document !== 'undefined'

  const response = await fetch(url, {
    ...processedOptions,
    headers: {
      ...(hasRequestBody && !hasExplicitContentType ? { 'Content-Type': 'application/json' } : {}),
      ...(shouldSendAuth ? { 'Authorization': `Bearer ${token}` } : {}),
      // For browser requests this extra header forces stricter CORS preflights.
      // Keep it for non-browser runtimes where some proxies may drop Authorization.
      ...(shouldSendAuth && !isBrowserRuntime ? { 'X-Forwarded-Authorization': token } : {}),
      ...options.headers,
    },
  })
  const result = await handleResponse<T>(response)
  
  const endTime = performance.now()
  const duration = endTime - startTime
  // Only log timing; never include payload in production logs to avoid leaking sensitive data
  logger.debug(`[API] ${method} ${endpoint}: ${duration.toFixed(1)}ms`)
  
  return result
}

type ImageUploadCrop = {
  x: number
  y: number
  width: number
  height: number
}

function normalizeUploadedImageId(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) {
    return `/api/images/${encodeURIComponent(value.trim())}`
  }

  return null
}

function normalizeUploadedImageReference(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }

  const relativeMatch = trimmed.match(/^\/api\/images\/([^/?#]+)$/)
  if (relativeMatch?.[1]) {
    return `/api/images/${encodeURIComponent(decodeURIComponent(relativeMatch[1]))}`
  }

  try {
    const parsed = new URL(trimmed)
    const absoluteMatch = parsed.pathname.match(/^\/api\/images\/([^/?#]+)$/)
    if (absoluteMatch?.[1]) {
      return `/api/images/${encodeURIComponent(decodeURIComponent(absoluteMatch[1]))}`
    }
  } catch {
    // Not an absolute URL; fall back to treating as raw image ID.
  }

  return normalizeUploadedImageId(trimmed)
}

type ProductImagePayload = { id: string; alt?: string } | { url: string; alt?: string }

function normalizeImageAlt(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }

  const trimmed = value.trim()
  return trimmed || undefined
}

function buildImagePayloadFromUrl(imageUrl: string, imageAlt?: string): ProductImagePayload | undefined {
  if (imageUrl.startsWith('data:image/')) {
    return undefined
  }

  const relativeMatch = imageUrl.match(/^\/api\/images\/([^/?#]+)$/)
  if (relativeMatch?.[1]) {
    return imageAlt ? { id: decodeURIComponent(relativeMatch[1]), alt: imageAlt } : { id: decodeURIComponent(relativeMatch[1]) }
  }

  try {
    const parsed = new URL(imageUrl)
    const match = parsed.pathname.match(/^\/api\/images\/([^/?#]+)$/)
    if (match?.[1]) {
      return imageAlt ? { id: decodeURIComponent(match[1]), alt: imageAlt } : { id: decodeURIComponent(match[1]) }
    }
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return imageAlt ? { url: parsed.toString(), alt: imageAlt } : { url: parsed.toString() }
    }

    return undefined
  } catch {
    return undefined
  }
}

function buildProductImagePayload(input: {
  image?: unknown
  imageUrl?: unknown
  imageAlt?: unknown
}): ProductImagePayload | null | undefined {
  if (input.image === null) {
    return null
  }

  const imageAlt = normalizeImageAlt(input.imageAlt)

  if (input.image && typeof input.image === 'object') {
    const imageObj = input.image as { id?: unknown; url?: unknown; alt?: unknown }
    if (typeof imageObj.id === 'string' && imageObj.id.trim()) {
      const alt = normalizeImageAlt(imageObj.alt) ?? imageAlt
      const id = imageObj.id.trim()
      return alt ? { id, alt } : { id }
    }

    if (typeof imageObj.url === 'string' && imageObj.url.trim()) {
      const alt = normalizeImageAlt(imageObj.alt) ?? imageAlt
      return buildImagePayloadFromUrl(imageObj.url.trim(), alt)
    }
  }

  const imageUrl = typeof input.imageUrl === 'string' ? input.imageUrl.trim() : input.imageUrl

  if (imageUrl === null) {
    return null
  }

  if (typeof imageUrl !== 'string' || !imageUrl) {
    return undefined
  }

  return buildImagePayloadFromUrl(imageUrl, imageAlt)
}

/** A scraper the backend can run, and how it authenticates. */
export type AvailableScraper = {
  name: string
  label: string
  requiresOauth: boolean
  oauthOptional: boolean
  hasSearchTerms: boolean
  /** Whether an access token is stored; null when the scraper doesn't use OAuth. */
  isAuthorized: boolean | null
}

/** Connection status of a scraper platform. The backend never returns secrets or tokens. */
export type OAuthConnectionStatus = {
  platform?: string
  clientId?: string
  redirectUri?: string
  tokenExpiresAt?: string | null
  hasClientSecret?: boolean
  hasAccessToken?: boolean
  hasRefreshToken?: boolean
  isAuthorized?: boolean
  appName?: string
}

export class APIService {
  private static normalizeCollection(collection: Collection): Collection {
    const raw = collection as Collection & {
      userName?: string
      user_name?: string
      entries?: unknown
      productIds?: string[]
      product_ids?: string[]
      productSlugs?: string[]
      product_slugs?: string[]
      accessRole?: 'owner' | 'editor'
      access_role?: 'owner' | 'editor'
      isOwner?: boolean
      is_owner?: boolean
      editorIds?: string[]
      editor_ids?: string[]
      editorUsernames?: string[]
      editor_usernames?: string[]
      editors?: Array<{ id?: string; username?: string }>
    }

    const editors = Array.isArray(raw.editors) ? raw.editors : []
    const editorIds = collection.editorIds || raw.editor_ids || editors.map((editor) => editor?.id).filter(Boolean) as string[]
    const editorUsernames =
      collection.editorUsernames || raw.editor_usernames || editors.map((editor) => editor?.username).filter(Boolean) as string[]
    const entries = Array.isArray(raw.entries) ? raw.entries : []
    const productIds = collection.productIds || raw.product_ids || []
    const productSlugs = collection.productSlugs || raw.product_slugs || []
    const accessRole = collection.accessRole || raw.access_role
    const isOwner = collection.isOwner ?? raw.is_owner

    return {
      ...collection,
      username:
        collection.username ||
        raw.user_name ||
        raw.userName ||
        '',
      entries,
      productIds,
      productSlugs,
      accessRole,
      isOwner,
      editorIds,
      editorUsernames,
    }
  }

  private static normalizeCollections(collections: Collection[]): Collection[] {
    return (collections || []).map((collection) => APIService.normalizeCollection(collection))
  }

  // Backwards-compatible alias so tests can call APIService.setAuthTokenGetter
  static setAuthTokenGetter(getter: () => Promise<string | null>) {
    setAuthTokenGetter(getter)
  }

  static getAuthTokenGetter(): (() => Promise<string | null>) | null {
    return getAuthTokenGetter()
  }
  
  // Get API base URL for constructing full URLs
  static getBaseUrl(): string {
    return getApiBaseUrl()
  }
  
  // Get current authenticated user from backend.
  // Returns null only when the backend confirms the user does not exist (404).
  // All other errors (network failures, 401, 5xx, etc.) are re-thrown so the
  // caller can distinguish "user not found → create account" from "request failed".
  // Pass { fresh: true } after mutating the profile: the backend sends
  // `Cache-Control: private, max-age=30` on /users/me, so without revalidation the
  // browser can serve the pre-edit account for up to 30 seconds (#324).
  static async getCurrentUser(options: { fresh?: boolean } = {}): Promise<UserAccount | null> {
    try {
      return await request<UserAccount>('/users/me', options.fresh ? { cache: 'no-cache' } : {})
    } catch (err) {
      if (err instanceof APIError && err.status === 404) {
        return null
      }
      throw err
    }
  }
  
  // Sign out from backend
  static async signOut(): Promise<void> {
    await request('/auth/signout', {
      method: 'POST',
    })
  }

  static async uploadImage(file: File | Blob, crop?: ImageUploadCrop): Promise<string> {
    const base = getApiBaseUrl()
    const url = `${base}/api/images/upload`
    const token = getAuthToken ? await getAuthToken() : null
    const timeoutMs = 30000

    const fileLike = file as Blob & { name?: string; type?: string }
    // Strip ASCII control characters (including CR/LF) from header-interpolated values
    // to prevent multipart header injection / request smuggling.
    // eslint-disable-next-line no-control-regex
    const stripControls = (v: string) => v.replace(/[\x00-\x1f\x7f]/g, '')
    const fileName = stripControls(
      typeof fileLike.name === 'string' && fileLike.name.trim()
        ? fileLike.name.trim()
        : 'upload.bin'
    ) || 'upload.bin'
    const fileType = stripControls(
      typeof fileLike.type === 'string' && fileLike.type.trim()
        ? fileLike.type.trim()
        : 'application/octet-stream'
    ) || 'application/octet-stream'

    const normalizeBlob = async (): Promise<Blob> => {
      if (file instanceof Blob) {
        if (file.type === fileType) {
          return file
        }

        // If sanitization changed the type, re-wrap with the sanitized MIME value.
        return new Blob([await file.arrayBuffer()], { type: fileType })
      }

      return new Blob([
        new Uint8Array(await (file as { arrayBuffer(): Promise<ArrayBuffer> }).arrayBuffer()),
      ], { type: fileType })
    }

    const uploadBlob = await normalizeBlob()

    // Prefer standard FormData so backend frameworks can parse multipart reliably.
    const formData = new FormData()
    formData.append('file', uploadBlob, fileName)
    if (crop) {
      formData.append('crop_x', String(crop.x))
      formData.append('crop_y', String(crop.y))
      formData.append('crop_width', String(crop.width))
      formData.append('crop_height', String(crop.height))
    }

    logger.debug('[API.uploadImage] Starting upload:', {
      url,
      hasToken: !!token,
      fileName,
      fileType,
      fileSize: file.size,
      hasCrop: !!crop,
    })

    const upload = async (withSignal: boolean) => {
      const headers: Record<string, string> = {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(token ? { 'X-Forwarded-Authorization': token } : {}),
      }

      if (withSignal) {
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
        try {
          return await fetch(url, {
            method: 'POST',
            body: formData,
            signal: controller.signal,
            headers,
          })
        } finally {
          clearTimeout(timeoutId)
        }
      }

      let timeoutId: ReturnType<typeof setTimeout> | null = null
      const timeoutPromise = new Promise<Response>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new APIError('Image upload timed out after 30 seconds. Please try again.', 408))
        }, timeoutMs)
      })

      try {
        return await Promise.race([
          fetch(url, {
            method: 'POST',
            body: formData,
            headers,
          }),
          timeoutPromise,
        ])
      } finally {
        if (timeoutId) {
          clearTimeout(timeoutId)
        }
      }
    }

    const parseUploadError = async (res: Response): Promise<{ detail?: string; message?: string }> => {
      const ct = res.headers.get('content-type') || ''
      if (ct.includes('application/json')) {
        return await res.json().catch(() => ({ message: res.statusText }))
      }
      const errorText = await res.text().catch(() => '')
      return { message: errorText?.trim() || res.statusText }
    }

    const uploadWithSignalHandling = async () => {
      try {
        return await upload(true)
      } catch (error) {
        const message = String((error as Error)?.message || error)
        const signalMismatch = message.includes('Expected signal')
        if (signalMismatch) {
          // Some test/runtime combinations provide an AbortSignal implementation that
          // fetch rejects; retry without signal but still enforce timeout via Promise.race.
          return await upload(false)
        }

        if (error instanceof DOMException && error.name === 'AbortError') {
          logger.error('[API.uploadImage] Upload timed out after 30s')
          throw new APIError('Image upload timed out after 30 seconds. Please try again.', 408)
        }

        logger.error('[API.uploadImage] Upload request failed before response:', error)
        throw error
      }
    }

    const response = await uploadWithSignalHandling()

    logger.debug('[API.uploadImage] Upload response received:', {
      status: response.status,
      statusText: response.statusText,
      ok: response.ok,
      contentType: response.headers.get('content-type') || '',
    })

    if (!response.ok) {
      const errorData = await parseUploadError(response)
      throw new APIError(
        errorData.detail || errorData.message || `HTTP ${response.status}: ${response.statusText}`,
        response.status,
        errorData
      )
    }

    const responseContentType = response.headers.get('content-type') || ''
    if (responseContentType.includes('application/json')) {
      const data = await response.json()

      const objectData = data && typeof data === 'object'
        ? (data as Record<string, unknown>)
        : null

      const candidates: unknown[] = [
        data,
        objectData?.id,
        objectData?.image_id,
        objectData?.url,
        objectData?.image_url,
        objectData?.path,
      ]

      for (const candidate of candidates) {
        const normalized = normalizeUploadedImageReference(candidate)
        if (normalized) {
          return normalized
        }
      }

      logger.error('[API.uploadImage] Unexpected JSON upload payload shape:', data)

      throw new APIError('Image upload succeeded but returned an unexpected payload.', 500, data)
    }

    const rawBody = (await response.text()).trim()
    if (!rawBody) {
      throw new APIError('Image upload succeeded but returned an empty response.', 500)
    }

    const normalizedReference = normalizeUploadedImageReference(rawBody)
    if (normalizedReference) {
      return normalizedReference
    }

    throw new APIError('Image upload succeeded but returned an unexpected payload.', 500, rawBody)
  }
  
  // Get user account by internal user ID (Supabase UUID)
  static async getUserAccount(userId: string): Promise<UserAccount | null> {
    return request<UserAccount | null>(`/users/${encodeURIComponent(userId)}`)
  }

  // Get user account by display username (canonical frontend/backend identity)
  static async getUserByUsername(username: string): Promise<UserAccount | null> {
    return request<UserAccount | null>(`/users/by-username/${encodeURIComponent(username)}`)
  }

  static async createOrUpdateUserAccount(
    userId: string,
    username: string,
    avatarUrl?: string,
    email?: string
  ): Promise<UserAccount> {
    return request<UserAccount>(`/users/${encodeURIComponent(userId)}` , {
      method: 'PUT',
      body: JSON.stringify({ username, avatarUrl, email }),
    })
  }

  static async updateUserProfile(
    username: string,
    updates: Partial<Pick<UserAccount, 'displayName' | 'bio' | 'location' | 'website' | 'preferences'>>
  ): Promise<UserAccount | null> {
    return request<UserAccount | null>(`/users/${encodeURIComponent(username)}/profile`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    })
  }

  static async setUserRole(
    username: string,
    role: 'user' | 'moderator' | 'admin'
  ): Promise<UserAccount | null> {
    return request<UserAccount | null>(`/users/${encodeURIComponent(username)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    })
  }

  static async banUser(
    username: string,
    banned: boolean,
    reason?: string
  ): Promise<{ id: string; username?: string; banned: boolean; authUpdated?: boolean }> {
    return request<{ id: string; username?: string; banned: boolean; authUpdated?: boolean }>(
      `/users/${encodeURIComponent(username)}/ban`,
      {
        method: 'POST',
        body: JSON.stringify({ banned, reason: reason?.trim() || undefined }),
      }
    )
  }

  static async deleteUser(
    username: string
  ): Promise<{ deleted: boolean; id?: string; username?: string; authDeleted?: boolean }> {
    return request<{ deleted: boolean; id?: string; username?: string; authDeleted?: boolean }>(
      `/users/${encodeURIComponent(username)}`,
      {
        method: 'DELETE',
      }
    )
  }

  static async getModerators(): Promise<UserAccount[]> {
    return request<UserAccount[]>('/users/?role=moderator')
  }

  static async getAllUsers(): Promise<UserAccount[]> {
    return request<UserAccount[]>('/users/')
  }

  static async incrementUserStats(
    username: string,
    stat: 'productsSubmitted' | 'ratingsGiven' | 'discussionsParticipated'
  ): Promise<void> {
    await request(`/users/${encodeURIComponent(username)}/stats/${stat}`, {
      method: 'POST',
    })
  }

  private static validateBlogPostPayload<T extends Partial<Pick<BlogPost, 'publishDate' | 'publishedAt'>>>(
    payload: T
  ): T {
    const validatedPayload = { ...payload }

    if ('publishDate' in validatedPayload && validatedPayload.publishDate != null) {
      validatedPayload.publishDate = assertIsoTimestamp(validatedPayload.publishDate, 'publishDate', 'Blog post payload') as T['publishDate']
    }

    if ('publishedAt' in validatedPayload && validatedPayload.publishedAt != null) {
      validatedPayload.publishedAt = assertIsoTimestamp(validatedPayload.publishedAt, 'publishedAt', 'Blog post payload') as T['publishedAt']
    }

    return validatedPayload
  }

  private static validateActivity(activity: UserActivity, context: string): UserActivity {
    return {
      ...activity,
      timestamp: assertIsoTimestamp(activity.timestamp, 'timestamp', context),
    }
  }

  private static validateBlogPostResponse(post: BlogPost, context: string): BlogPost {
    const headerImageFromPost = typeof post.headerImage === 'string' ? post.headerImage.trim() : ''
    const rawPost = post as BlogPost & { headerImageId?: unknown; headerImageUrl?: unknown }
    const headerImageFromUrlField = typeof rawPost.headerImageUrl === 'string' ? rawPost.headerImageUrl.trim() : ''
    const headerImageId = typeof rawPost.headerImageId === 'string' ? rawPost.headerImageId.trim() : ''

    let normalizedHeaderImage = headerImageFromPost || headerImageFromUrlField
    if (!normalizedHeaderImage && headerImageId) {
      normalizedHeaderImage = `/api/images/${encodeURIComponent(headerImageId)}`
    }

    if (normalizedHeaderImage) {
      try {
        const normalizedReference = normalizeUploadedImageReference(normalizedHeaderImage)
        if (normalizedReference) {
          normalizedHeaderImage = normalizedReference
        }
      } catch {
        // Keep the trimmed original value when server-provided percent-encoding is malformed.
      }
      normalizedHeaderImage = resolveApiImageUrl(normalizedHeaderImage)
    }

    return {
      ...post,
      headerImage: normalizedHeaderImage || undefined,
      createdAt: assertIsoTimestamp(post.createdAt, 'createdAt', context),
      updatedAt: assertIsoTimestamp(post.updatedAt, 'updatedAt', context),
      publishDate: post.publishDate == null ? undefined : assertIsoTimestamp(post.publishDate, 'publishDate', context),
      publishedAt: post.publishedAt == null ? undefined : assertIsoTimestamp(post.publishedAt, 'publishedAt', context),
    }
  }

  static async logUserActivity(activity: UserActivity): Promise<UserActivity> {
    const validatedActivity = APIService.validateActivity(activity, 'Activity payload')

    const result = await request<UserActivity>('/activities', {
      method: 'POST',
      body: JSON.stringify(validatedActivity),
    })

    return APIService.validateActivity(result, 'Activity response')
  }

  static async getUserActivities(username: string, limit = 50): Promise<UserActivity[]> {
    const result = await request<UserActivity[]>(`/activities?username=${encodeURIComponent(username)}&limit=${limit}`)
    return result.map((activity) => APIService.validateActivity(activity, 'Activity response'))
  }

  static async getUserStats(username: string): Promise<{
    productsSubmitted: number
    collectionsCreated: number
    productsOwnedSubmitted: number
    productsEditedManaged: number
    collectionsOwnedSubmitted: number
    collectionsEditedManaged: number
    ratingsGiven: number
    discussionsParticipated: number
    totalContributions: number
  }> {
    try {
      const stats = await request<Record<string, unknown>>(`/users/${encodeURIComponent(username)}/stats`)

      const asNumber = (value: unknown): number =>
        typeof value === 'number' && Number.isFinite(value) ? value : 0

      const hasNumber = (value: unknown): boolean =>
        typeof value === 'number' && Number.isFinite(value)

      const productsOwnedSubmitted = hasNumber(stats.productsOwnedSubmitted)
        ? asNumber(stats.productsOwnedSubmitted)
        : hasNumber(stats.productsOwned)
          ? asNumber(stats.productsOwned)
          : asNumber(stats.productsSubmitted)
      const productsEditedManaged = hasNumber(stats.productsEditedManaged)
        ? asNumber(stats.productsEditedManaged)
        : hasNumber(stats.productsManaged)
          ? asNumber(stats.productsManaged)
          : asNumber(stats.productsEdited)
      const collectionsOwnedSubmitted = hasNumber(stats.collectionsOwnedSubmitted)
        ? asNumber(stats.collectionsOwnedSubmitted)
        : asNumber(stats.collectionsOwned)
      const collectionsEditedManaged = hasNumber(stats.collectionsEditedManaged)
        ? asNumber(stats.collectionsEditedManaged)
        : hasNumber(stats.collectionsManaged)
          ? asNumber(stats.collectionsManaged)
          : asNumber(stats.collectionsEdited)

      const hasSplitProductCounts =
        hasNumber(stats.productsOwnedSubmitted) ||
        hasNumber(stats.productsOwned) ||
        hasNumber(stats.productsEditedManaged) ||
        hasNumber(stats.productsManaged) ||
        hasNumber(stats.productsEdited)
      const hasSplitCollectionCounts =
        hasNumber(stats.collectionsOwnedSubmitted) ||
        hasNumber(stats.collectionsOwned) ||
        hasNumber(stats.collectionsEditedManaged) ||
        hasNumber(stats.collectionsManaged) ||
        hasNumber(stats.collectionsEdited)

      const productsSubmitted = hasSplitProductCounts
        ? productsOwnedSubmitted + productsEditedManaged
        : hasNumber(stats.productsSubmitted)
          ? asNumber(stats.productsSubmitted)
          : asNumber(stats.products)
      const collectionsCreated = hasSplitCollectionCounts
        ? collectionsOwnedSubmitted + collectionsEditedManaged
        : hasNumber(stats.collectionsCreated)
          ? asNumber(stats.collectionsCreated)
          : asNumber(stats.collections)

      return {
        productsSubmitted,
        collectionsCreated,
        productsOwnedSubmitted,
        productsEditedManaged,
        collectionsOwnedSubmitted,
        collectionsEditedManaged,
        ratingsGiven: asNumber(stats.ratingsGiven),
        discussionsParticipated: asNumber(stats.discussionsParticipated),
        totalContributions: asNumber(stats.totalContributions),
      }
    } catch {
      // Return empty stats if endpoint doesn't exist yet
      return {
        productsSubmitted: 0,
        collectionsCreated: 0,
        productsOwnedSubmitted: 0,
        productsEditedManaged: 0,
        collectionsOwnedSubmitted: 0,
        collectionsEditedManaged: 0,
        ratingsGiven: 0,
        discussionsParticipated: 0,
        totalContributions: 0
      }
    }
  }

  static async getAllProducts(options?: {
    includeBanned?: boolean
    search?: string
    limit?: number
    offset?: number
    sources?: string[]
    tags?: string[]
    minRating?: number
    updatedSince?: string // ISO date string
    sortBy?: 'rating' | 'updated_at' | 'created_at'
    sortOrder?: 'asc' | 'desc'
    signal?: AbortSignal
  }): Promise<Product[]> {
    const params = new URLSearchParams()
    if (options?.includeBanned) {
      params.set('include_banned', 'true')
    }
    if (options?.search) {
      params.set('search', options.search)
    }
    options?.sources?.forEach((source) => {
      if (source) params.append('source', source)
    })
    options?.tags?.forEach((tag) => {
      if (tag) params.append('tags', tag)
    })
    if (options?.minRating !== undefined) {
      params.set('min_rating', String(options.minRating))
    }
    setOptionalIsoTimestampParam(params, 'updated_since', options?.updatedSince, 'Product query parameter')
    if (options?.sortBy !== undefined) {
      params.set('sort_by', options.sortBy)
    }
    if (options?.sortOrder !== undefined) {
      params.set('sort_order', options.sortOrder)
    }
    if (options?.limit !== undefined) {
      params.set('limit', String(options.limit))
    }
    if (options?.offset !== undefined) {
      params.set('offset', String(options.offset))
    }
    const suffix = params.toString() ? `?${params.toString()}` : ''
    logger.debug('[API] getAllProducts URL:', `/products${suffix}`)
    logger.debug('[API] Source filters:', options?.sources)
    return request<Product[]>(`/products${suffix}`, { signal: options?.signal })
  }

  static async getProductCount(options?: {
    includeBanned?: boolean
    search?: string
    sources?: string[]
    tags?: string[]
    minRating?: number
    updatedSince?: string // ISO date string
    signal?: AbortSignal
  }): Promise<number> {
    const params = new URLSearchParams()
    if (options?.includeBanned) {
      params.set('include_banned', 'true')
    }
    if (options?.search) {
      params.set('search', options.search)
    }
    options?.sources?.forEach((source) => {
      if (source) params.append('source', source)
    })
    options?.tags?.forEach((tag) => {
      if (tag) params.append('tags', tag)
    })
    if (options?.minRating !== undefined) {
      params.set('min_rating', String(options.minRating))
    }
    setOptionalIsoTimestampParam(params, 'updated_since', options?.updatedSince, 'Product count query parameter')
    const suffix = params.toString() ? `?${params.toString()}` : ''
    const data = await request<{ count: number }>(`/products/count${suffix}`, { signal: options?.signal })
    return data.count || 0
  }

  static async getProductsBySource(
    source: string,
    options?: { includeBanned?: boolean; limit?: number; offset?: number; search?: string; sortBy?: 'rating' | 'updated_at' | 'created_at'; sortOrder?: 'asc' | 'desc' }
  ): Promise<Product[]> {
    const params = new URLSearchParams()
    if (source) params.set('source', source)
    if (options?.includeBanned) params.set('include_banned', 'true')
    if (options?.limit !== undefined) params.set('limit', String(options.limit))
    if (options?.offset !== undefined) params.set('offset', String(options.offset))
    if (options?.search) params.set('search', options.search)
    if (options?.sortBy !== undefined) params.set('sort_by', options.sortBy)
    if (options?.sortOrder !== undefined) params.set('sort_order', options.sortOrder)
    const suffix = params.toString() ? `?${params.toString()}` : ''
    return request<Product[]>(`/products${suffix}`)
  }

  static async getProductCountBySource(source: string, options?: { includeBanned?: boolean }): Promise<number> {
    const params = new URLSearchParams()
    params.set('source', source)
    if (options?.includeBanned) params.set('include_banned', 'true')
    const suffix = params.toString() ? `?${params.toString()}` : ''
    const endpoint = `/products/count${suffix}`
    
    logger.debug('[API.getProductCountBySource] Request:', {
      source,
      includeBanned: options?.includeBanned,
      queryString: params.toString(),
      endpoint,
      fullUrl: `${getApiBaseUrl()}/api${endpoint}`
    })
    
    try {
      const data = await request<{ count: number }>(endpoint)
      logger.debug('[API.getProductCountBySource] Success response:', {
        source,
        count: data.count,
        rawData: data,
        responseType: typeof data
      })
      return data.count ?? 0
    } catch (error) {
      console.error('[API.getProductCountBySource] Failed:', {
        source,
        endpoint,
        error: error instanceof Error ? error.message : String(error),
        fullError: error
      })
      throw error
    }
  }

  static async getProductSources(): Promise<Array<{ name: string; count: number }>> {
    const data = await request<{ sources: Array<{ name: string; count: number }> }>('/products/sources')
    return data.sources || []
  }

  static async getAvailableScrapers(): Promise<AvailableScraper[]> {
    return request<AvailableScraper[]>('/scrapers/available')
  }

  static async getPopularTags(limit: number = 10): Promise<string[]> {
    const data = await request<{ tags: string[] }>(`/products/tags?limit=${limit}`)
    return data.tags || []
  }

  static async getFilteredTags(options?: {
    search?: string
    sources?: string[]
    includeBanned?: boolean
    limit?: number
  }): Promise<string[]> {
    const params = new URLSearchParams()
    if (options?.search) params.set('search', options.search)
    if (options?.includeBanned) params.set('include_banned', 'true')
    if (options?.limit) params.set('limit', String(options.limit))
    options?.sources?.forEach((source) => {
      if (source) params.append('source', source)
    })
    const suffix = params.toString() ? `?${params.toString()}` : ''
    logger.debug('[API.getFilteredTags] Calling /products/tags' + suffix, 'with options:', options)
    const data = await request<{ tags: string[] }>(`/products/tags${suffix}`)
    logger.debug('[API.getFilteredTags] Response tags count:', data.tags?.length || 0, 'tags:', data.tags?.slice(0, 20))
    const hasHtmlAudioElement = data.tags?.some(tag => tag.toLowerCase() === 'htmlaudioelement')
    logger.debug('[API.getFilteredTags] Contains "htmlaudioelement":', hasHtmlAudioElement, 'all tags:', data.tags)
    return data.tags || []
  }
  static async getProduct(productIdOrSlug: string): Promise<Product | null> {
    if (isUuid(productIdOrSlug)) {
      return this.getProductById(productIdOrSlug)
    }

    // Prefer slug lookup; falls back to ID lookup on 404 for backwards compatibility
    try {
      return await request<Product | null>(`/products/slug/${encodeURIComponent(productIdOrSlug)}`)
    } catch (error) {
      if (error instanceof APIError && error.status === 404) {
        return this.getProductById(productIdOrSlug)
      }
      throw error
    }
  }

  static async getProductById(productId: string): Promise<Product | null> {
    return request<Product | null>(`/products/${encodeURIComponent(productId)}`)
  }

  static async productExistsByUrl(url: string): Promise<{ exists: boolean; product?: Product }> {
    // Use a manual fetch so we can treat 404 as {exists:false} without throwing
    const endpoint = `/products/exists?source_url=${encodeURIComponent(url)}`
    const base = getApiBaseUrl()
    const fullUrl = `${base}/api${endpoint}`
    const token = getAuthToken ? await getAuthToken() : null

    const response = await fetch(fullUrl, {
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
    })

    if (response.status === 404) {
      return { exists: false }
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ message: response.statusText }))
      const errorMessage = (errorData as { detail?: string; message?: string }).detail || (errorData as { detail?: string; message?: string }).message || `HTTP ${response.status}: ${response.statusText}`
      throw new APIError(errorMessage, response.status, errorData)
    }

    const data = await response.json()
    return toCamelCase(data) as { exists: boolean; product?: Product }
  }

  static async loadUrl(url: string): Promise<{ success: boolean; product?: Partial<Product>; message?: string; source?: string }> {
    const supportsAbort = typeof AbortController !== 'undefined' && typeof AbortSignal !== 'undefined'
    const controller = supportsAbort ? new AbortController() : null
    const timeout = controller ? setTimeout(() => controller.abort(), 12000) : null // Safety timeout

    const load = async (withSignal: boolean) => request<{ success: boolean; product?: Partial<Product>; message?: string; source?: string }>('/scrapers/load-url', {
      method: 'POST',
      body: JSON.stringify({ url }),
      ...(withSignal && controller ? { signal: controller.signal } : {}),
    })

    try {
      return await load(!!controller)
    } catch (err) {
      const message = String((err as { message?: string })?.message || err)
      const signalMismatch = err instanceof TypeError && message.includes('Expected signal')

      // Some test environments use a different AbortSignal implementation; retry without it
      if (controller && signalMismatch) {
        return await load(false)
      }

      throw err
    } finally {
      if (timeout) clearTimeout(timeout)
    }
  }

  static async createProduct(product: Omit<Product, 'id' | 'createdAt'>): Promise<Product> {
    const productWithImageInput = product as Omit<Product, 'id' | 'createdAt'> & {
      image?: unknown
      imageUrl?: unknown
      imageAlt?: unknown
    }
    const image = buildProductImagePayload({
      image: productWithImageInput.image,
      imageUrl: productWithImageInput.imageUrl,
      imageAlt: productWithImageInput.imageAlt,
    })

    const createPayload: Record<string, unknown> = {
      ...product,
      image,
    }

    // Image contract: send nested image object.
    delete createPayload.imageId
    delete createPayload.imageUrl
    delete createPayload.imageAlt

    return request<Product>('/products', {
      method: 'POST',
      body: JSON.stringify(createPayload),
    })
  }

  static async updateProduct(
    productId: string,
    updates: Partial<ProductUpdate> & { image?: unknown },
    editorId?: string
  ): Promise<Product | null> {
    logger.debug('[API.updateProduct] Raw updates received:', updates)
    logger.debug('[API.updateProduct] EditorId:', editorId)
    
    const image = buildProductImagePayload({
      image: updates.image,
      imageUrl: updates.imageUrl,
      imageAlt: updates.imageAlt,
    })

    // Extract only editable fields for backend update schema.
    const editableUpdates: Partial<ProductUpdate & { editorId?: string; image?: ProductImagePayload | null }> = {
      name: updates.name,
      description: updates.description,
      source: updates.source,
      sourceUrl: updates.sourceUrl,
      image,
      tags: updates.tags,
    }
    
    // Include editorId if provided
    if (editorId) {
      editableUpdates.editorId = editorId
    }
    
    // Remove undefined fields, but keep null values (null = explicitly clear the field)
    Object.keys(editableUpdates).forEach(key => {
      const value = editableUpdates[key as keyof typeof editableUpdates]
      if (value === undefined) {
        delete editableUpdates[key as keyof typeof editableUpdates]
      }
      // Keep null values - they indicate an intentional clear/delete
    })
    
    logger.debug('[API.updateProduct] Filtered editable updates (camelCase):', editableUpdates)
    logger.debug('[API.updateProduct] Image fields being sent:', {
      image: editableUpdates.image,
      hasImage: 'image' in editableUpdates,
    })
    logger.debug('[API.updateProduct] Target endpoint:', `/products/${productId}`)
    
    return request<Product | null>(`/products/${productId}`, {
      method: 'PATCH',
      body: JSON.stringify(editableUpdates),
    })
  }

  static async deleteProduct(productId: string): Promise<void> {
    // DELETE requires the UUID id, not a slug — the backend 404s on a slug
    // here (writes are scoped to the immutable identifier; only GET accepts
    // a slug lookup).
    logger.debug('[API.deleteProduct] Starting delete for product id:', productId)
    const endpoint = `/products/${productId}`
    const requestOptions = {
      method: 'DELETE',
    }

    logger.debug('[API.deleteProduct] Request details:', {
      endpoint,
      method: requestOptions.method,
      fullUrl: `${getApiBaseUrl()}/api${endpoint}`
    })

    try {
      const result = await request<void>(endpoint, requestOptions)
      logger.debug('[API.deleteProduct] Delete successful:', {
        productId,
        result,
        resultType: typeof result
      })
      return result
    } catch (error) {
      console.error('[API.deleteProduct] Delete failed:', {
        productId,
        endpoint,
        error: error instanceof Error ? error.message : String(error),
        errorStatus: (error as { status?: number; data?: unknown })?.status,
        errorData: (error as { status?: number; data?: unknown })?.data,
        fullError: error
      })
      throw error
    }
  }

  /**
   * Delete every product from a source (admin only). Pass `includeBanned` to remove banned
   * products too; the backend skips them by default, which would leave them behind.
   */
  static async deleteProductsBySource(
    source: string,
    options: { includeBanned?: boolean } = {},
  ): Promise<{ deletedCount: number }> {
    logger.debug('[API.deleteProductsBySource] Starting bulk delete for source:', source)
    
    // Backend expects 'source' as a query parameter
    const params = new URLSearchParams()
    params.set('source', source)
    if (options.includeBanned) params.set('include_banned', 'true')
    const endpoint = `/products/bulk-delete?${params.toString()}`
    
    logger.debug('[API.deleteProductsBySource] Request details:', {
      source,
      queryParam: params.toString(),
      endpoint,
      fullUrl: `${getApiBaseUrl()}/api${endpoint}`
    })
    
    try {
      const result = await request<{ deletedCount: number }>(endpoint, {
        method: 'POST',
      })
      logger.debug('[API.deleteProductsBySource] ✅ SUCCESS - Backend deleted:', {
        source,
        deletedCount: result.deletedCount,
        result
      })
      return result
    } catch (error) {
      console.error('[API.deleteProductsBySource] ❌ FAILED:', {
        source,
        endpoint,
        error: error instanceof Error ? error.message : String(error),
        fullError: error
      })
      throw error
    }
  }

  static async deleteProductsByIds(productIds: string[]): Promise<{ deletedCount: number }> {
    logger.debug('[API] deleteProductsByIds called for IDs:', productIds)
    const params = new URLSearchParams()
    productIds.forEach(id => params.append('product_ids', id))
    const result = await request<{ deletedCount: number }>(`/products/bulk-delete?${params.toString()}`, {
      method: 'POST',
    })
    logger.debug('[API] deleteProductsByIds result:', result)
    return result
  }

  static async deleteProductsByFilters(filters: {
    source?: string
    sources?: string[]
    tags?: string[]
    tagsMode?: 'or' | 'and'
    minRating?: number
    updatedSince?: string
    maxAge?: number
    search?: string
    createdBy?: string
    includeBanned?: boolean
  }): Promise<{ deletedCount: number }> {
    console.log('[API] deleteProductsByFilters called with filters:', filters)
    const params = new URLSearchParams()
    
    // Add single-value filters (map camelCase -> snake_case for backend)
    if (filters.source) params.set('source', filters.source)
    if (filters.tagsMode) params.set('tags_mode', filters.tagsMode)
    if (filters.minRating !== undefined) params.set('min_rating', String(filters.minRating))
    if (filters.updatedSince) {
      setOptionalIsoTimestampParam(params, 'updated_since', filters.updatedSince, 'Bulk delete query parameter')
    }
    if (filters.maxAge !== undefined) params.set('max_age', String(filters.maxAge))
    if (filters.search) params.set('search', filters.search)
    if (filters.createdBy) params.set('created_by', filters.createdBy)
    if (filters.includeBanned) params.set('include_banned', String(filters.includeBanned))
    
    // Add array-value filters using repeated singular keys (consistent with getAllProducts)
    filters.sources?.forEach(s => { if (s) params.append('source', s) })
    filters.tags?.forEach(tag => { if (tag) params.append('tags', tag) })
    
    const suffix = params.toString() ? `?${params.toString()}` : ''
    const result = await request<{ deletedCount: number }>(`/products/bulk-delete${suffix}`, {
      method: 'POST',
    })
    console.log('[API] deleteProductsByFilters result:', result, 'with filters:', filters)
    return result
  }

  static async getProductsByUser(username: string): Promise<Product[]> {
    return request<Product[]>(`/users/${encodeURIComponent(username)}/products`)
  }

  static async banProduct(
    productId: string,
    reason?: string,
    bannedBy?: string
  ): Promise<Product | null> {
    logger.debug('[API.banProduct] Request start', { productId, reason, bannedBy })
    const safeId = encodeURIComponent(productId)
    const result = await request<Product | null>(`/products/${safeId}/ban`, {
      method: 'POST',
      body: JSON.stringify({ reason, bannedBy }),
    })
    logger.debug('[API.banProduct] Response', { productId, ok: !!result, banned: result?.banned, bannedBy: result?.bannedBy })
    return result
  }

  static async unbanProduct(productId: string): Promise<Product | null> {
    logger.debug('[API.unbanProduct] Request start', { productId })
    const safeId = encodeURIComponent(productId)
    const result = await request<Product | null>(`/products/${safeId}/unban`, {
      method: 'POST',
    })
    logger.debug('[API.unbanProduct] Response', { productId, ok: !!result, banned: result?.banned })
    return result
  }

  static async getBannedProductsBySource(): Promise<Record<string, number>> {
    return request<Record<string, number>>('/products/banned/by-source')
  }

  static async addProductOwner(productId: string, userId: string): Promise<Product | null> {
    return request<Product | null>(`/products/${productId}/owners`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    })
  }

  static async removeProductOwner(productId: string, username: string): Promise<Product | null> {
    return request<Product | null>(`/products/${productId}/owners/${encodeURIComponent(username)}`, {
      method: 'DELETE',
    })
  }

  static async getProductsByOwner(username: string): Promise<Product[]> {
    return request<Product[]>(`/products/owner/${encodeURIComponent(username)}`)
  }

  static async getProductOwners(productId: string): Promise<UserAccount[]> {
    return request<UserAccount[]>(`/products/${productId}/owners`)
  }

  // Product URLs
  static async getProductUrls(productId: string): Promise<ProductUrl[]> {
    return request<ProductUrl[]>(`/products/${productId}/urls`)
  }

  static async addProductUrl(productId: string, url: ProductUrlCreate): Promise<ProductUrl> {
    return request<ProductUrl>(`/products/${productId}/urls`, {
      method: 'POST',
      body: JSON.stringify(url),
    })
  }

  static async updateProductUrl(
    productId: string,
    urlId: string,
    updates: ProductUrlUpdate
  ): Promise<ProductUrl> {
    return request<ProductUrl>(`/products/${productId}/urls/${urlId}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    })
  }

  static async deleteProductUrl(productId: string, urlId: string): Promise<void> {
    await request(`/products/${productId}/urls/${urlId}`, {
      method: 'DELETE',
    })
  }

  static async getAllRatings(): Promise<Rating[]> {
    return request<Rating[]>('/ratings')
  }

  static async createRating(rating: Rating): Promise<Rating> {
    return request<Rating>('/ratings', {
      method: 'POST',
      body: JSON.stringify(rating),
    })
  }

  static async updateRating(productId: string, userId: string, rating: number): Promise<Rating> {
    return request<Rating>(`/ratings/${productId}/${userId}`, {
      method: 'PUT',
      body: JSON.stringify({ rating }),
    })
  }

  static async deleteRating(productId: string, userId: string): Promise<void> {
    await request(`/ratings/${productId}/${userId}`, {
      method: 'DELETE',
    })
  }

  static async getRatingsByUser(username: string): Promise<Rating[]> {
    return request<Rating[]>(`/users/${encodeURIComponent(username)}/ratings`)
  }

  static async getAllDiscussions(): Promise<Discussion[]> {
    return request<Discussion[]>('/discussions')
  }

  static async createDiscussion(discussion: Omit<Discussion, 'id' | 'createdAt'>): Promise<Discussion> {
    return request<Discussion>('/discussions', {
      method: 'POST',
      body: JSON.stringify(discussion),
    })
  }

  static async updateDiscussion(
    discussionId: string,
    updates: Partial<Pick<Discussion, 'content'>>
  ): Promise<Discussion | null> {
    return request<Discussion | null>(`/discussions/${discussionId}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    })
  }

  static async deleteDiscussion(discussionId: string): Promise<Discussion> {
    return request<Discussion>(`/discussions/${discussionId}`, {
      method: 'DELETE',
    })
  }

  static async blockDiscussion(discussionId: string, reason?: string): Promise<Discussion> {
    return request<Discussion>(`/discussions/${discussionId}/block`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    })
  }

  static async unblockDiscussion(discussionId: string): Promise<Discussion> {
    return request<Discussion>(`/discussions/${discussionId}/unblock`, {
      method: 'POST',
    })
  }

  static async getDiscussionsByUser(username: string): Promise<Discussion[]> {
    return request<Discussion[]>(`/users/${encodeURIComponent(username)}/discussions`)
  }

  static async logScrapingSession(log: Omit<ScrapingLog, 'id'>): Promise<ScrapingLog> {
    return request<ScrapingLog>('/scraping-logs', {
      method: 'POST',
      body: JSON.stringify(log),
    })
  }

  static async getScrapingLogs(limit = 50): Promise<ScrapingLog[]> {
    return request<ScrapingLog[]>(`/scraping-logs?limit=${limit}`)
  }

  static async triggerScraper(source: string, testMode = false, testLimit = 5): Promise<{ message: string; testMode: boolean; testLimit?: number }> {
    return request(`/scrapers/trigger`, {
      method: 'POST',
      body: JSON.stringify({
        source,
        testMode,
        testLimit,
      }),
    })
  }

  static async saveOAuthToken(platform: string, tokenData: Record<string, string | undefined>): Promise<{ message: string }> {
    return request(`/scrapers/oauth/${platform}/save-token`, {
      method: 'POST',
      body: JSON.stringify(tokenData),
    })
  }

  static async disconnectOAuth(platform: string): Promise<void> {
    return request(`/scrapers/oauth/${platform}/disconnect`, {
      method: 'DELETE',
    })
  }

  static async getOAuthConfig(platform: string): Promise<OAuthConnectionStatus | null> {
    try {
      return await request<OAuthConnectionStatus>(`/scrapers/oauth/${platform}/config`)
    } catch (error) {
      // Missing config is an expected state before credentials are saved.
      if (error instanceof APIError && error.status === 404) {
        return null
      }
      throw error
    }
  }

  static async upsertOAuthConfig(
    platform: string,
    config: {
      clientId?: string
      clientSecret?: string
      redirectUri?: string
      accessToken?: string
      refreshToken?: string
    }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ): Promise<any> {
    return request(`/scrapers/oauth-configs/${platform}`, {
      method: 'PUT',
      body: JSON.stringify(config),
    })
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  static async completeOAuthCallback(platform: string, code: string): Promise<any> {
    // The code goes in the body, not the URL, so it stays out of access logs.
    return request(`/scrapers/oauth/${platform}/callback`, {
      method: 'POST',
      body: JSON.stringify({ code }),
    })
  }

  static async getScraperSearchTerms(platform: 'github' | 'thingiverse' | 'ravelry'): Promise<{ searchTerms: string[] }> {
    return request(`/scrapers/${platform}/search-terms`)
  }

  // Add a single search term using the add endpoint
  static async addScraperSearchTerm(platform: 'github' | 'thingiverse' | 'ravelry', searchTerm: string): Promise<{ searchTerms?: string[]; message?: string }> {
    return request(`/scrapers/${platform}/search-terms/add`, {
      method: 'POST',
      body: JSON.stringify({ searchTerm })
    })
  }

  static async updateScraperSearchTerms(platform: 'github' | 'thingiverse' | 'ravelry', searchTerms: string[]): Promise<{ searchTerms: string[]; message: string }> {
    return request(`/scrapers/${platform}/search-terms`, {
      method: 'POST',
      body: JSON.stringify({ searchTerms }),
    })
  }
  static async getAllBlogPosts(includeUnpublished = false): Promise<BlogPost[]> {
    const result = await request<BlogPost[]>(`/blog-posts?includeUnpublished=${includeUnpublished}`)
    return result.map((post) => APIService.validateBlogPostResponse(post, 'Blog post response'))
  }

  static async getBlogPost(postId: string): Promise<BlogPost | null> {
    const result = await request<BlogPost | null>(`/blog-posts/${postId}`)
    return result ? APIService.validateBlogPostResponse(result, 'Blog post response') : null
  }

  static async getBlogPostBySlug(slug: string): Promise<BlogPost | null> {
    const result = await request<BlogPost | null>(`/blog-posts/slug/${slug}`)
    return result ? APIService.validateBlogPostResponse(result, 'Blog post response') : null
  }

  static async createBlogPost(post: Omit<BlogPost, 'id' | 'createdAt' | 'updatedAt'>): Promise<BlogPost> {
    const result = await request<BlogPost>('/blog-posts', {
      method: 'POST',
      body: JSON.stringify(APIService.validateBlogPostPayload(post)),
    })

    return APIService.validateBlogPostResponse(result, 'Blog post response')
  }

  static async updateBlogPost(
    postId: string,
    updates: Partial<Omit<BlogPost, 'id' | 'createdAt'>>
  ): Promise<BlogPost | null> {
    const result = await request<BlogPost | null>(`/blog-posts/${postId}`, {
      method: 'PATCH',
      body: JSON.stringify(APIService.validateBlogPostPayload(updates)),
    })

    return result ? APIService.validateBlogPostResponse(result, 'Blog post response') : null
  }

  static async deleteBlogPost(postId: string): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(`/blog-posts/${postId}`, {
      method: 'DELETE',
    })
  }

  static async getAllCollections(): Promise<Collection[]> {
    const result = await request<Collection[]>('/collections')
    return APIService.normalizeCollections(result)
  }

  static async getCollection(collectionSlug: string): Promise<Collection | null> {
    const result = await request<Collection | null>(`/collections/${collectionSlug}`)
    const normalized = result ? APIService.normalizeCollection(result) : null
    if (result) {
      logger.debug(`[API] getCollection(${collectionSlug}):`, {
        id: result.id,
        name: result.name,
        entriesCount: result.entries?.length || 0,
        productSlugsCount: result.productSlugs?.length || 0,
      })
    }
    return normalized
  }

  static async getUserCollections(): Promise<Collection[]> {
    // Returns all collections the authenticated user can manage:
    // - collections owned by the user (collections.user_id = current user)
    // - collections where the user is an editor (collection_editors join)
    // Backend contract: both owned and editor-only collections must be included.
    // See: src/__tests__/integration/product-collection-membership-sequence.test.tsx
    const result = await request<Collection[]>('/collections')
    return APIService.normalizeCollections(result)
  }

  static async getPublicCollections(sortBy?: 'created_at' | 'product_count' | 'updated_at', search?: string): Promise<Collection[]> {
    const params = new URLSearchParams()
    if (sortBy) params.append('sort_by', sortBy)
    if (search) params.append('search', search)
    const query = params.toString() ? `?${params.toString()}` : ''
    const result = await request<Collection[]>(`/collections/public${query}`)
    return APIService.normalizeCollections(result)
  }

  static async getUserPublicCollections(username: string): Promise<Collection[]> {
    try {
      const response = await request<Collection[] | { collections?: Collection[] }>(`/users/${encodeURIComponent(username)}/collections`)
      const collections = Array.isArray(response) ? response : (response.collections || [])
      return APIService.normalizeCollections(collections)
    } catch (error) {
      // Backward compatibility for older backends that lack this endpoint.
      if (error instanceof APIError && error.status === 404) {
        console.warn('User collections endpoint not available:', error)
        return []
      }
      throw error
    }
  }

  static async createCollection(collection: CollectionCreateInput): Promise<Collection> {
    const payload: Omit<CollectionCreateInput, 'entries'> & { entries: Array<Record<string, unknown>> } = {
      ...collection,
      entries: Array.isArray(collection.entries)
        ? collection.entries.map((entry) => serializeCollectionEntryForCreate(entry))
        : [],
    }

    const result = await request<Collection>('/collections', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    return APIService.normalizeCollection(result)
  }

  static async createCollectionFromSearch(
    searchParams: {
      name: string
      description?: string
      isPublic: boolean
      search?: string
      sources?: string[]
      tags?: string[]
      tagsMode?: string
      minRating?: number
    }
  ): Promise<Collection> {
    const result = await request<Collection>('/collections/from-search', {
      method: 'POST',
      body: JSON.stringify(searchParams),
    })
    return APIService.normalizeCollection(result)
  }

  static async updateCollection(
    collectionId: string,
    updates: Partial<Omit<Collection, 'id' | 'createdAt' | 'updatedAt' | 'userId' | 'userName' | 'username' | 'entries'>> & { entries?: Record<string, unknown>[] }
  ): Promise<Collection | null> {
    const result = await request<Collection | null>(`/collections/${collectionId}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    })
    return result ? APIService.normalizeCollection(result) : null
  }

  static async deleteCollection(collectionId: string): Promise<{ message: string }> {
    // Write endpoint: requires the collection's UUID id, not a slug.
    return request<{ message: string }>(`/collections/${collectionId}`, {
      method: 'DELETE',
    })
  }

  static async addProductToCollection(collectionId: string, productId: string): Promise<Collection | null> {
    // Write endpoint: requires UUID ids for both the collection and the product, not slugs.
    logger.debug(`[API] addProductToCollection(${collectionId}, ${productId}) - sending POST request`)
    const result = await request<Collection | null>(`/collections/${collectionId}/products/${productId}`, {
      method: 'POST',
    })
    const normalized = result ? APIService.normalizeCollection(result) : null
    if (result) {
      logger.debug(`[API] ✅ addProductToCollection response:`, {
        id: result.id,
        name: result.name,
        entriesCount: result.entries?.length || 0,
        productSlugsCount: result.productSlugs?.length || 0,
      })
    } else {
      console.error(`[API] ❌ addProductToCollection returned null/undefined`)
    }
    return normalized
  }

  static async removeProductFromCollection(collectionId: string, productId: string): Promise<Collection | null> {
    // Write endpoint: requires UUID ids for both the collection and the product, not slugs.
    const result = await request<Collection | null>(`/collections/${collectionId}/products/${productId}`, {
      method: 'DELETE',
    })
    return result ? APIService.normalizeCollection(result) : null
  }

  static async addMultipleProductsToCollection(collectionId: string, productIds: string[]): Promise<Collection | null> {
    // Write endpoint: requires the collection's UUID id and each product's UUID id, not slugs.
    const result = await request<Collection | null>(`/collections/${collectionId}/products`, {
      method: 'POST',
      body: JSON.stringify({ productIds }),
    })
    return result ? APIService.normalizeCollection(result) : null
  }

  static async getCollectionEditors(collectionSlug: string): Promise<{ collectionId: string; editorIds: string[] }> {
    const result = await request<{ collectionId: string; editorIds?: string[] }>(`/collections/${collectionSlug}/editors`)
    return {
      collectionId: result.collectionId,
      editorIds: result.editorIds || [],
    }
  }

  static async addCollectionEditor(collectionId: string, editorUserId: string): Promise<Collection | null> {
    // Write endpoint: requires the collection's UUID id, not a slug.
    const result = await request<Collection | null>(`/collections/${collectionId}/editors/${editorUserId}`, {
      method: 'POST',
    })
    return result ? APIService.normalizeCollection(result) : null
  }

  static async removeCollectionEditor(collectionId: string, editorUserId: string): Promise<Collection | null> {
    // Write endpoint: requires the collection's UUID id, not a slug.
    const result = await request<Collection | null>(`/collections/${collectionId}/editors/${editorUserId}`, {
      method: 'DELETE',
    })
    return result ? APIService.normalizeCollection(result) : null
  }

  static async requestCollectionEditor(collectionSlug: string, message?: string): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(`/collections/${collectionSlug}/editors/request`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    })
  }

  static async getCollectionEditorRequests(collectionSlug: string): Promise<UserRequest[]> {
    return request<UserRequest[]>(`/collections/${collectionSlug}/editor-requests`)
  }

  static async approveCollectionEditorRequest(collectionSlug: string, requestId: string): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(`/collections/${collectionSlug}/editor-requests/${requestId}/approve`, {
      method: 'POST',
    })
  }

  static async rejectCollectionEditorRequest(collectionSlug: string, requestId: string): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(`/collections/${collectionSlug}/editor-requests/${requestId}/reject`, {
      method: 'POST',
    })
  }

  static async getUserRequests(username: string): Promise<UserRequest[]> {
    try {
      return await request<UserRequest[]>(`/users/${encodeURIComponent(username)}/requests`)
    } catch {
      // Return empty array if endpoint doesn't exist yet
      return []
    }
  }

  static async getMyRequests(status?: string, type?: string): Promise<UserRequest[]> {
    const params = new URLSearchParams()
    if (status) params.append('status', status)
    if (type) params.append('type', type)
    const query = params.toString() ? `?${params.toString()}` : ''
    return request<UserRequest[]>(`/requests/me${query}`)
  }

  static async getAllPendingRequests(): Promise<UserRequest[]> {
    return request<UserRequest[]>('/requests/?status=pending')
  }

  static async getAllRequests(): Promise<UserRequest[]> {
    return request<UserRequest[]>('/requests/')
  }

  static async createUserRequest(
    requestData: Omit<UserRequest, 'id' | 'createdAt' | 'status'>
  ): Promise<UserRequest> {
    return request<UserRequest>('/requests/', {
      method: 'POST',
      body: JSON.stringify(requestData),
    })
  }

  static async approveRequest(requestId: string, _reviewerId: string, _note?: string): Promise<UserRequest | null> {
    return request<UserRequest | null>(`/requests/${requestId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'approved' }),
    })
  }

  static async rejectRequest(requestId: string, _reviewerId: string, _note?: string): Promise<UserRequest | null> {
    return request<UserRequest | null>(`/requests/${requestId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'rejected' }),
    })
  }

  static async withdrawRequest(requestId: string, _userId: string): Promise<{ success: boolean }> {
    try {
      await request<void>(`/requests/${requestId}`, {
        method: 'DELETE',
      })
      return { success: true }
    } catch (error) {
      console.error('Failed to withdraw request:', error)
      return { success: false }
    }
  }

  static async getOwnedProducts(username: string): Promise<Product[]> {
    // Get all products owned by the user via product_editors table
    try {
      const response = await request<Product[] | { products?: Product[] }>(`/users/${encodeURIComponent(username)}/owned-products`)
      return Array.isArray(response) ? response : (response.products || [])
    } catch (error) {
      // Backward compatibility for older backends that lack this endpoint.
      // Do not swallow auth/network/server errors.
      if (error instanceof APIError && error.status === 404) {
        console.warn('Owned products endpoint not available:', error)
        return []
      }
      throw error
    }
  }

  static async deleteRequest(requestId: string): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(`/requests/${requestId}`, {
      method: 'DELETE',
    })
  }

  static async exportUserData(username: string): Promise<{
    account: UserAccount | null
    products: Product[]
    ratings: Rating[]
    discussions: Discussion[]
    activities: UserActivity[]
  }> {
    return request(`/users/${encodeURIComponent(username)}/export`)
  }

  static async cleanupOldActivities(daysToKeep = 90): Promise<{ success: boolean }> {
    return request<{ success: boolean }>('/activities/cleanup', {
      method: 'POST',
      body: JSON.stringify({ daysToKeep }),
    })
  }

  static async cleanupStaleRequests(): Promise<{
    removedStaleProductRequests: number
    archivedOldRequests: number
    totalRemaining: number
  }> {
    return request('/requests/cleanup', {
      method: 'POST',
    })
  }

  static async resetRequestsTable(): Promise<{ success: boolean }> {
    return request<{ success: boolean }>('/requests/reset', {
      method: 'POST',
    })
  }

  static async getScheduledScrapers(): Promise<{ status: string; jobs: ScraperJob[] }> {
    return request<{ status: string; jobs: ScraperJob[] }>('/scrapers/schedule')
  }

  // Supported Sources CRUD
  static async getSupportedSources(): Promise<SupportedSource[]> {
    return request<SupportedSource[]>('/supported-sources')
  }

  static async getSupportedSource(sourceId: string): Promise<SupportedSource | null> {
    return request<SupportedSource | null>(`/supported-sources/${encodeURIComponent(sourceId)}`)
  }

  static async createSupportedSource(
    source: Omit<SupportedSource, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<SupportedSource> {
    return request<SupportedSource>('/supported-sources', {
      method: 'POST',
      body: JSON.stringify(source),
    })
  }

  static async updateSupportedSource(
    sourceId: string,
    updates: Partial<Omit<SupportedSource, 'id' | 'createdAt' | 'updatedAt'>>
  ): Promise<SupportedSource | null> {
    return request<SupportedSource | null>(`/supported-sources/${encodeURIComponent(sourceId)}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    })
  }

  static async deleteSupportedSource(sourceId: string): Promise<void> {
    await request(`/supported-sources/${encodeURIComponent(sourceId)}`, {
      method: 'DELETE',
    })
  }
}

export { APIError }
