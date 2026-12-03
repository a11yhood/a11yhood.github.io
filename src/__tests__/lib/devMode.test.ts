import { afterEach, describe, expect, it, vi } from 'vitest'
import { isDevModeEnabled } from '@/lib/devMode'

function setHostname(hostname: string) {
  Object.defineProperty(window, 'location', { value: { hostname }, writable: true, configurable: true })
}

describe('isDevModeEnabled', () => {
  const original = window.location

  afterEach(() => {
    vi.unstubAllEnvs()
    Object.defineProperty(window, 'location', { value: original, writable: true, configurable: true })
  })

  it('is off unless VITE_DEV_MODE is "true"', () => {
    vi.stubEnv('VITE_DEV_MODE', 'false')
    expect(isDevModeEnabled()).toBe(false)
    vi.stubEnv('VITE_DEV_MODE', '')
    expect(isDevModeEnabled()).toBe(false)
  })

  it('is on for local and preview hosts when the flag is set', () => {
    vi.stubEnv('VITE_DEV_MODE', 'true')
    setHostname('localhost')
    expect(isDevModeEnabled()).toBe(true)
    setHostname('a11yhood-pr-1.vercel.app')
    expect(isDevModeEnabled()).toBe(true)
  })

  it('is never on for the production hostnames, even with the flag set', () => {
    vi.stubEnv('VITE_DEV_MODE', 'true')
    for (const host of ['a11yhood.org', 'www.a11yhood.org']) {
      setHostname(host)
      expect(isDevModeEnabled()).toBe(false)
    }
  })
})
