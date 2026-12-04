/**
 * Whether the local dev sign-in (default admin user) is enabled.
 *
 * Opt-in through VITE_DEV_MODE, and never on the live site: the build fails when
 * a Vercel production build has the flag set (see vite.config.ts), and this also
 * refuses to run on the production hostnames as a second line of defense.
 */
const PRODUCTION_HOSTNAMES = new Set(['a11yhood.org', 'www.a11yhood.org'])

export function isDevModeEnabled(): boolean {
  if (import.meta.env.VITE_DEV_MODE !== 'true') return false
  if (typeof window !== 'undefined' && PRODUCTION_HOSTNAMES.has(window.location.hostname)) {
    return false
  }
  return true
}
