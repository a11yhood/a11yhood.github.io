import type { UserRequest } from './types'

const REQUEST_TYPE_LABELS: Record<UserRequest['type'], string> = {
  moderator: 'Moderator Request',
  admin: 'Admin Request',
  'collection-ownership': 'Collection Editor Request',
  'source-domain': 'Source Domain Request',
  'product-ownership': 'Product Editor Request',
  'ban-appeal': 'Ban Appeal',
}

/** Visible name of a request type, e.g. "Ban Appeal". */
export function getRequestTypeLabel(type: UserRequest['type']): string {
  return REQUEST_TYPE_LABELS[type] ?? 'Product Editor Request'
}

/** Request types that are about one product and show its details. */
export function isProductRequest(request: UserRequest): boolean {
  return request.type === 'product-ownership' || request.type === 'ban-appeal'
}
