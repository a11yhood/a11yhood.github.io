import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { RavelryOAuthManager } from '@/lib/scrapers/ravelry-oauth'
import { APIService } from '@/lib/api'

// Backend as the admin API returns it: connection status only, never secrets or tokens.
const backend: { cfg: Record<string, unknown> | null } = { cfg: null }

vi.mock('@/lib/api', () => ({
  APIService: {
    getOAuthConfig: vi.fn(async () => backend.cfg),
    upsertOAuthConfig: vi.fn(async (_platform: string, config: Record<string, unknown>) => {
      backend.cfg = { ...(backend.cfg || {}), ...config }
      return backend.cfg
    }),
    saveOAuthToken: vi.fn(),
    disconnectOAuth: vi.fn(),
    completeOAuthCallback: vi.fn(),
    triggerScraper: vi.fn(),
    getAllProducts: vi.fn(async () => []),
  },
}))

vi.mock('@/contexts/NotificationContext', () => ({
  useNotifications: () => ({ notify: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }),
}))

import { RavelrySettings } from '@/components/RavelrySettings'

async function renderSettings() {
  render(<RavelrySettings />)
  await waitFor(() => expect(screen.queryByText(/Loading authorization/)).toBeNull())
}

describe('RavelrySettings connection states', () => {
  beforeEach(() => {
    localStorage.clear()
    backend.cfg = { clientId: 'abc', redirectUri: 'x', hasClientSecret: true, hasAccessToken: false }
  })

  it('offers Connect when credentials are saved but there is no token', async () => {
    await renderSettings()
    expect(screen.getByRole('button', { name: 'Connect to Ravelry' })).toBeInTheDocument()
  })

  it('keeps Connect available while editing credentials, and lets you cancel', async () => {
    await renderSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Update Credentials' }))

    expect(screen.getByLabelText('Ravelry Client ID')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Connect to Ravelry' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByLabelText('Ravelry Client ID')).toBeNull()
  })

  it('shows the credentials form when Update Credentials is used while connected', async () => {
    backend.cfg = { ...backend.cfg, hasAccessToken: true }
    await renderSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Update Credentials' }))
    expect(screen.getByLabelText('Ravelry Client ID')).toBeInTheDocument()
  })

  it('ignores anything left in localStorage and trusts the backend', async () => {
    localStorage.setItem(
      'ravelry-oauth-config',
      JSON.stringify({ clientId: 'abc', clientSecret: 'secret', accessToken: 'stale-token' }),
    )
    // backend.cfg has no access token (set in beforeEach)
    await renderSettings()

    expect(screen.queryByText('Connected to Ravelry')).toBeNull()
    expect(screen.getByRole('button', { name: 'Connect to Ravelry' })).toBeInTheDocument()
  })

  it('sends new credentials to the backend and keeps none in the browser', async () => {
    const stored = vi.spyOn(localStorage, 'setItem')
    await renderSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Update Credentials' }))
    fireEvent.change(screen.getByLabelText('Ravelry Client ID'), { target: { value: 'new-id' } })
    fireEvent.change(screen.getByLabelText('Ravelry Client Secret'), { target: { value: 'new-secret' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Credentials' }))

    await waitFor(() => expect(screen.queryByLabelText('Ravelry Client Secret')).toBeNull())
    expect(APIService.upsertOAuthConfig).toHaveBeenCalledWith(
      'ravelry',
      expect.objectContaining({ clientId: 'new-id', clientSecret: 'new-secret' }),
    )
    expect(JSON.stringify(stored.mock.calls)).not.toContain('new-secret')
    stored.mockRestore()
  })

  it('completes authorization without storing the code or any token', async () => {
    backend.cfg = { ...backend.cfg, hasAccessToken: true }
    const stored = vi.spyOn(localStorage, 'setItem')

    expect(await RavelryOAuthManager.exchangeCodeForToken('one-time-code', 'x')).toBe(true)

    expect(APIService.completeOAuthCallback).toHaveBeenCalledWith('ravelry', 'one-time-code')
    expect(APIService.saveOAuthToken).not.toHaveBeenCalled()
    expect(stored).toHaveBeenCalled()
    expect(JSON.stringify(stored.mock.calls)).not.toContain('one-time-code')
    stored.mockRestore()
  })

  it('shows a persistent error when saving credentials fails', async () => {
    vi.spyOn(RavelryOAuthManager, 'saveConfig').mockRejectedValueOnce(new Error('boom'))
    await renderSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Update Credentials' }))
    fireEvent.change(screen.getByLabelText('Ravelry Client ID'), { target: { value: 'new-id' } })
    fireEvent.change(screen.getByLabelText('Ravelry Client Secret'), { target: { value: 'new-secret' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Credentials' }))

    expect(await screen.findByText(/Failed to save credentials.*boom/)).toBeInTheDocument()
    // Still able to connect with the previously saved credentials.
    expect(screen.getByRole('button', { name: 'Connect to Ravelry' })).toBeInTheDocument()
  })
})
