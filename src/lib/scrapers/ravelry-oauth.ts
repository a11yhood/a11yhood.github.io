/**
 * Ravelry OAuth Manager
 * Handles OAuth2 flow for Ravelry authentication
 */

import { APIService, type OAuthConnectionStatus } from '../api'
import { redactOAuthData } from './oauth-storage'

/** Shape of errors thrown by APIService — only the fields we actually read. */
type ApiErrorLike = { status?: number; message?: string; data?: unknown }

/** Credentials entered by an admin. They are sent to the backend and not kept here. */
export interface OAuth2Credentials {
  clientId: string
  clientSecret: string
  redirectUri?: string
}

const STATE_KEY = 'ravelry-oauth-config-state'
const FLOW_LOG_KEY = 'ravelry-oauth-flow-log'

const OAUTH_AUTHORIZE_URL = 'https://www.ravelry.com/oauth2/auth'
const SCOPES = 'offline forum-write'

/**
 * Generate a secure random state parameter for OAuth2 flow
 */
function generateState(): string {
  const array = new Uint8Array(16)
  crypto.getRandomValues(array)
  return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Get the connection status from the backend, or null when there is none or it can't be read.
 */
async function getConfig(): Promise<OAuthConnectionStatus | null> {
  try {
    return await APIService.getOAuthConfig('ravelry')
  } catch (error) {
    console.error('[Ravelry OAuth] Error retrieving config:', {
      status: (error as ApiErrorLike)?.status,
      message: (error as ApiErrorLike)?.message,
    })
    return null
  }
}

/**
 * Save client credentials to the backend. Any existing tokens are kept.
 */
async function saveConfig(config: OAuth2Credentials): Promise<void> {
  await APIService.upsertOAuthConfig('ravelry', {
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    // An empty value would overwrite the stored redirect URI.
    ...(config.redirectUri ? { redirectUri: config.redirectUri } : {}),
  })
}

/**
 * Disconnect: remove the tokens held by the backend
 */
async function clearConfig(): Promise<void> {
  try {
    await APIService.disconnectOAuth('ravelry')
  } catch (error) {
    // If backend already has no config (e.g., after DB reset), ignore 404
    if ((error as ApiErrorLike)?.status !== 404) {
      console.error('[Ravelry OAuth] Failed to clear configuration:', error)
      throw error
    }
  }
}

/**
 * Check whether the backend holds an access token
 */
async function isAuthorized(): Promise<boolean> {
  return !!(await getConfig())?.hasAccessToken
}

/**
 * Get the OAuth2 authorization URL
 */
async function getAuthorizationUrl(redirectUri: string): Promise<string> {
  console.log('[Ravelry OAuth] Getting authorization URL')
  
  const config = await getConfig()
  if (!config?.clientId) {
    throw new Error('Client ID not configured')
  }
  
  const state = generateState()
  localStorage.setItem(STATE_KEY, state)
  
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: SCOPES,
    state,
  })
  
  return `${OAUTH_AUTHORIZE_URL}?${params.toString()}`
}

/**
 * Hand the authorization code to the backend, which exchanges and stores the tokens
 */
async function exchangeCodeForToken(code: string, redirectUri: string): Promise<boolean> {
  const writeLog = (entry: Record<string, unknown>) =>
    localStorage.setItem(FLOW_LOG_KEY, JSON.stringify({ timestamp: Date.now(), ...entry }))

  try {
    writeLog({ step: 'token-exchange-start', redirectUri })
    await APIService.completeOAuthCallback('ravelry', code)

    if (!(await isAuthorized())) {
      writeLog({ step: 'token-exchange-failed', error: 'The backend has no access token' })
      return false
    }

    writeLog({ step: 'token-saved' })
    return true
  } catch (error) {
    const apiError = error as ApiErrorLike
    console.error('[Ravelry OAuth] Exception during token exchange:', { status: apiError?.status })
    writeLog({
      step: 'token-exchange-exception',
      status: apiError?.status,
      error: redactOAuthData(apiError?.message || String(error)),
    })
    return false
  }
}

export const RavelryOAuthManager = {
  getConfig,
  saveConfig,
  clearConfig,
  isAuthorized,
  getAuthorizationUrl,
  exchangeCodeForToken,
}
