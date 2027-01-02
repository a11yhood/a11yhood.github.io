import type { ReactNode } from 'react'
import { Question } from '@phosphor-icons/react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export type HelpTipProps = {
  /** Accessible button label describing what the help text is about, e.g. "About collections" */
  label: string
  /** Optional short heading shown at the top of the help popover */
  title?: string
  /** Plain-language help content (text or rich JSX) */
  children: ReactNode
  className?: string
  align?: 'start' | 'center' | 'end'
}

/**
 * HelpTip — reusable, accessible (?) disclosure popover for contextual help text.
 *
 * Uses a click/keyboard-activated Popover (rather than a hover-only tooltip) so it works
 * reliably with keyboard, touch, screen readers, Voice Control, and zoom/reflow (WCAG 1.4.13).
 */
export function HelpTip({ label, title, children, className, align = 'center' }: HelpTipProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            'inline-flex items-center justify-center rounded-full size-7 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer',
            className
          )}
        >
          <Question size={18} weight="bold" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align={align} className="w-80 text-sm leading-relaxed space-y-1.5">
        {title && <p className="font-semibold text-foreground">{title}</p>}
        <div className="text-muted-foreground">{children}</div>
      </PopoverContent>
    </Popover>
  )
}
