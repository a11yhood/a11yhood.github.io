import { beforeEach, describe, expect, it } from 'vitest'
import { purgeStoredOAuthSecrets, redactOAuthData } from '@/lib/scrapers/oauth-storage'

describe('purgeStoredOAuthSecrets', () => {
  beforeEach(() => localStorage.clear())

  it('removes secrets saved by earlier versions and keeps unrelated entries', () => {
    localStorage.setItem('ravelry-oauth-config', '{"clientSecret":"s"}')
    localStorage.setItem('ravelry-last-auth-code', 'c')
    localStorage.setItem('ravelry-oauth-save-log', '{"response":{}}')
    localStorage.setItem('ravelry-oauth-flow-log', '{"url":"https://a.example/admin?code=abc"}')
    localStorage.setItem('ravelry-oauth-config-state', 'state')

    purgeStoredOAuthSecrets()

    for (const key of [
      'ravelry-oauth-config',
      'ravelry-last-auth-code',
      'ravelry-oauth-save-log',
      'ravelry-oauth-flow-log',
    ]) {
      expect(localStorage.getItem(key)).toBeNull()
    }
    expect(localStorage.getItem('ravelry-oauth-config-state')).toBe('state')
  })

  it('keeps a flow log that holds nothing sensitive', () => {
    localStorage.setItem('ravelry-oauth-flow-log', '{"step":"token-saved","timestamp":1}')

    purgeStoredOAuthSecrets()

    expect(localStorage.getItem('ravelry-oauth-flow-log')).not.toBeNull()
  })
})

describe('redactOAuthData', () => {
  it('hides secrets, tokens and codes at any depth', () => {
    const result = redactOAuthData({
      clientSecret: 'one',
      nested: [{ access_token: 'two', refreshToken: 'three', code: 'four', testCode: 'five' }],
      url: 'https://a.example/admin?code=six&state=ok',
    })

    expect(JSON.stringify(result)).not.toMatch(/one|two|three|four|five|six/)
    expect(result.url).toContain('state=ok')
  })

  it('keeps lengths and status flags', () => {
    const value = { codeLength: 12, hasClientSecret: true, step: 'token-saved' }

    expect(redactOAuthData(value)).toEqual(value)
  })
})
