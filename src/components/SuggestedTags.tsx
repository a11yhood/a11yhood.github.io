import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { APIService } from '@/lib/api'
import { Product, TagSuggestion, TagSuggestionDecision, UserData } from '@/lib/types'
import { useNotifications } from '@/contexts/NotificationContext'

type SuggestedTagsProps = {
  product: Product
  user: UserData | null
  /** Called with the product's tags after a suggestion is accepted. */
  onTagsChange?: (tags: string[]) => void
  onRequireLogin?: () => void
}

/** Same loose comparison as the backend: case, hyphens and spacing don't matter. */
function tagKey(name: string): string {
  return (name.toLowerCase().match(/[a-z0-9]+/g) ?? []).join(' ')
}

function describeMatch(suggestion: TagSuggestion): string {
  const where = suggestion.field === 'name' ? 'name' : 'description'
  return `found “${suggestion.matchedText}” in the ${where}`
}

/**
 * Tags suggested from words in the product's name and description (#510).
 * Anyone signed in can add a suggestion to the product or say it doesn't fit;
 * either way it isn't suggested again. Signed-out visitors see the suggestions
 * and a button to sign in. Shows nothing when there are no suggestions or the
 * backend can't provide them.
 */
export function SuggestedTags({ product, user, onTagsChange, onRequireLogin }: SuggestedTagsProps) {
  const { notify } = useNotifications()
  const [suggestions, setSuggestions] = useState<TagSuggestion[]>([])
  const [reviewedCount, setReviewedCount] = useState(0)
  const [busyTag, setBusyTag] = useState<string | null>(null)
  // After a review the item's buttons disappear; focus goes to the next item, or to the status.
  const focusIndex = useRef<number | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const doneRef = useRef<HTMLParagraphElement>(null)

  const productId = product.id
  const banned = !!product.banned

  const load = useCallback(
    async (isActive: () => boolean = () => true) => {
      if (!productId || banned) {
        setSuggestions([])
        return
      }
      try {
        const loaded = await APIService.getTagSuggestions(productId)
        if (isActive()) setSuggestions(loaded)
      } catch (error) {
        // Optional: without suggestions the page works as before.
        console.warn('Failed to load suggested tags:', error)
        if (isActive()) setSuggestions([])
      }
    },
    [productId, banned]
  )

  useEffect(() => {
    let active = true
    setReviewedCount(0)
    void load(() => active)
    return () => {
      active = false
    }
    // Reload when the text the suggestions come from changes.
  }, [load, product.name, product.description])

  // Hide suggestions the product got some other way (e.g. added by hand).
  const productTagKeys = useMemo(() => new Set((product.tags ?? []).map(tagKey)), [product.tags])
  const visible = suggestions.filter((s) => !productTagKeys.has(tagKey(s.tag)))

  useEffect(() => {
    if (focusIndex.current === null) return
    const index = focusIndex.current
    focusIndex.current = null
    const items = listRef.current?.querySelectorAll<HTMLButtonElement>('button[data-suggestion-add]')
    if (items && items.length > 0) {
      items[Math.min(index, items.length - 1)].focus()
    } else {
      doneRef.current?.focus()
    }
  }, [suggestions])

  if (banned || (visible.length === 0 && reviewedCount === 0)) return null

  const review = async (suggestion: TagSuggestion, decision: TagSuggestionDecision, index: number) => {
    // aria-disabled rather than disabled, so the focused button keeps focus while saving.
    if (busyTag) return
    setBusyTag(suggestion.tag)
    try {
      const result = await APIService.reviewTagSuggestion(productId, suggestion.tag, decision)
      focusIndex.current = index
      setSuggestions((current) => current.filter((s) => s.tag !== suggestion.tag))
      setReviewedCount((count) => count + 1)
      if (decision === 'accepted') {
        onTagsChange?.(result.tags)
        notify.success(`Added tag ${result.tag}`)
      } else {
        notify.success(`${result.tag} won't be suggested for this product again`)
      }
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Failed to save your review')
      // Someone else reviewed it, or the product changed: show what's current.
      focusIndex.current = index
      await load()
    } finally {
      setBusyTag(null)
    }
  }

  return (
    <section aria-labelledby="suggested-tags-heading" className="mt-4 rounded-md border border-dashed p-3">
      <h3 id="suggested-tags-heading" className="text-base font-semibold">
        Suggested tags
      </h3>
      <p className="text-sm text-muted-foreground mb-2">
        Suggested automatically from words in this product&apos;s name and description. Anyone signed in can add the
        ones that fit.
      </p>

      {visible.length > 0 ? (
        <ul ref={listRef} className="space-y-2">
          {visible.map((suggestion, index) => {
            return (
              <li key={suggestion.tag} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  <span className="font-medium">{suggestion.tag}</span>{' '}
                  <span className="text-sm text-muted-foreground">({describeMatch(suggestion)})</span>
                </span>
                {user && (
                  <span className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-suggestion-add=""
                      aria-label={`Add tag ${suggestion.tag}`}
                      aria-disabled={busyTag !== null}
                      className="aria-disabled:opacity-50 aria-disabled:cursor-not-allowed"
                      onClick={() => void review(suggestion, 'accepted', index)}
                    >
                      Add
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Not a fit: ${suggestion.tag}`}
                      aria-disabled={busyTag !== null}
                      className="aria-disabled:opacity-50 aria-disabled:cursor-not-allowed"
                      onClick={() => void review(suggestion, 'rejected', index)}
                    >
                      Not a fit
                    </Button>
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p ref={doneRef} tabIndex={-1} className="text-sm outline-none">
          You&apos;ve reviewed all the suggested tags.
        </p>
      )}

      {!user && onRequireLogin && (
        <Button type="button" size="sm" variant="outline" className="mt-2" onClick={onRequireLogin}>
          Sign in to review suggested tags
        </Button>
      )}
    </section>
  )
}
