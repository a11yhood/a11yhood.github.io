import { beforeEach, describe, expect, it, vi } from 'vitest'
import { APIService } from '@/lib/api'

describe('APIService completeOAuthCallback', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('sends the authorization code in the body, not the URL', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    await APIService.completeOAuthCallback('ravelry', 'one-time-code')

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, init] = fetchSpy.mock.calls[0]
    expect(String(url)).not.toContain('one-time-code')
    expect(String(url)).not.toContain('code=')
    expect(String(url)).toContain('/scrapers/oauth/ravelry/callback')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({ code: 'one-time-code' })
  })
})
