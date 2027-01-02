import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { BlogPostEditor } from '@/components/BlogPostEditor'

vi.mock('@/contexts/NotificationContext', () => ({
  useNotifications: () => ({
    notify: {
      success: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      warning: vi.fn(),
    },
  }),
}))

/**
 * Asserts that every element with aria-describedby in the container only
 * references IDs that actually exist in the DOM.
 */
function assertNoBrokenAriaDescribedBy(container: HTMLElement) {
  const elements = container.querySelectorAll('[aria-describedby]')
  for (const el of Array.from(elements)) {
    const raw = el.getAttribute('aria-describedby') || ''
    const ids = raw.trim().split(/\s+/).filter(Boolean)
    expect(ids.length).toBeGreaterThan(0)
    for (const id of ids) {
      const target = container.querySelector(`[id="${CSS.escape(id)}"]`) || document.getElementById(id)
      expect(target, `Broken aria-describedby reference "${id}" on <${el.tagName.toLowerCase()}>`).not.toBeNull()
    }
  }
}

function FormHarness({ withDescription, withError }: { withDescription: boolean; withError?: boolean }) {
  const form = useForm({
    defaultValues: { name: '' },
    errors: withError ? { name: { type: 'manual', message: 'Name is required' } } : undefined,
  })

  return (
    <Form {...form}>
      <form>
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Name</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              {withDescription && <FormDescription>Enter your full name.</FormDescription>}
              <FormMessage />
            </FormItem>
          )}
        />
      </form>
    </Form>
  )
}

describe('Broken ARIA aria-describedby guard (#80)', () => {
  it('FormControl omits aria-describedby when no FormDescription or FormMessage is rendered', () => {
    const { container } = render(<FormHarness withDescription={false} />)
    const input = screen.getByLabelText('Name')
    expect(input.getAttribute('aria-describedby')).toBeNull()
    assertNoBrokenAriaDescribedBy(container)
  })

  it('FormControl references only existing IDs when FormDescription and FormMessage are rendered', () => {
    const { container } = render(<FormHarness withDescription={true} withError={true} />)
    const input = screen.getByLabelText('Name')
    const describedBy = input.getAttribute('aria-describedby') || ''
    expect(describedBy.split(/\s+/)).toHaveLength(2)
    assertNoBrokenAriaDescribedBy(container)
  })

  it('BlogPostEditor renders with zero broken aria-describedby references', () => {
    const { container } = render(
      <BlogPostEditor
        authorName="alice"
        authorId="user-1"
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />
    )
    assertNoBrokenAriaDescribedBy(container)
  })
})
