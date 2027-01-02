/**
 * Keeps OAuth secrets out of the browser: removes entries older versions stored, and
 * redacts anything sensitive before it is displayed.
 */

const SECRET_KEYS = ['ravelry-oauth-config', 'ravelry-last-auth-code', 'ravelry-oauth-save-log']
const FLOW_LOG_KEY = 'ravelry-oauth-flow-log'

const REDACTED = '[REDACTED]'
const SENSITIVE_KEY = /(secret|token|testcode|authorization|(?:^|[-_])code(?:$|[-_]))/i
const SENSITIVE_PARAM = /\b((?:code|testCode|access_token|refresh_token|client_secret)=)[^&#\s"']+/gi

/** Return a copy of `value` that is safe to show on screen or copy. */
export function redactOAuthData<T>(value: T): T {
  if (typeof value === 'string') {
    return value.replace(SENSITIVE_PARAM, `$1${REDACTED}`) as T
  }
  if (Array.isArray(value)) {
    return value.map(redactOAuthData) as T
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        key,
        // Numbers and booleans (such as lengths and "has token" flags) reveal no secret.
        SENSITIVE_KEY.test(key) && typeof child === 'string' ? REDACTED : redactOAuthData(child),
      ])
    ) as T
  }
  return value
}

/** Delete secrets that earlier versions of the app saved in this browser. */
export function purgeStoredOAuthSecrets(): void {
  try {
    for (const key of SECRET_KEYS) localStorage.removeItem(key)
    const flowLog = localStorage.getItem(FLOW_LOG_KEY)
    if (flowLog && /code=|"testCode"/i.test(flowLog)) localStorage.removeItem(FLOW_LOG_KEY)
  } catch {
    // Storage can be unavailable (for example in private windows); nothing to remove then.
  }
}
