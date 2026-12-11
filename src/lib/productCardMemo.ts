import type { Rating } from '@/lib/types'

/**
 * True when the ratings that belong to `productId` are the same in both lists,
 * comparing the actual values (not just the count) so that editing an existing
 * rating still re-renders the card.
 */
export function sameProductRatings(prev: Rating[], next: Rating[], productId: string): boolean {
  const a = prev.filter((r) => r.productId === productId)
  const b = next.filter((r) => r.productId === productId)
  if (a.length !== b.length) return false
  return a.every((r, i) => r.userId === b[i].userId && r.rating === b[i].rating)
}
