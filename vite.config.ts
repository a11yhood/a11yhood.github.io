import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react-swc";
import { defineConfig, loadEnv } from "vite";
import { resolve } from 'path'
import fs from 'fs'
import { latestChangelogVersion } from './src/lib/changelogVersion'

const projectRoot = process.env.PROJECT_ROOT || import.meta.dirname

// Check if SSL certificates exist (for local dev)
const keyPath = resolve(projectRoot, '../localhost+2-key.pem')
const certPath = resolve(projectRoot, '../localhost+2.pem')
const hasSSLCerts = fs.existsSync(keyPath) && fs.existsSync(certPath)

function withApiProxy(target: string) {
  return {
    '/api': {
      target,
      changeOrigin: true,
      secure: false,
      // Forward all headers (Authorization and others) to backend
      configure: (
        proxy: {
          on: (
            event: 'proxyReq',
            handler: (
              proxyReq: { setHeader: (key: string, value: string) => void; removeHeader: (key: string) => void },
              req: { headers: Record<string, string | string[] | undefined>; url?: string; method?: string },
              _res: unknown,
            ) => void,
          ) => void
        },
        _options: unknown,
      ) => {
        proxy.on('proxyReq', (proxyReq, req, _res) => {
          const headers = req.headers
          const isGet = req.method?.toUpperCase() === 'GET'
          const url = req.url || ''
          const usersPath = url.split('?')[0]

          const isPublicByUsernameRead = isGet && usersPath.startsWith('/api/users/by-username/')
          const publicUserReadMatch = usersPath.match(/^\/api\/users\/([^/]+)(?:\/(stats))?\/?$/)
          const isPublicUserRead =
            isGet &&
            !!publicUserReadMatch &&
            publicUserReadMatch[1] !== 'me'

          const isUserAccountRead = isPublicByUsernameRead || isPublicUserRead

          const isPrivateUsersSubresource =
            url.includes('/owned-products') ||
            url.includes('/requests') ||
            url.includes('/collections') ||
            url.includes('/role') ||
            url.includes('/export')

          const shouldStripAuthForPublicRead = isUserAccountRead && !isPrivateUsersSubresource

          // Copy every header from the incoming request to the proxy request
          for (const [key, value] of Object.entries(headers)) {
            if (typeof value !== 'undefined') {
              try {
                const normalizedValue = Array.isArray(value) ? value.join(', ') : value
                proxyReq.setHeader(key, normalizedValue)
              } catch {
                // ignore headers that http-proxy disallows setting
              }
            }
          }

          // For public user account reads, drop auth headers to avoid backend 500s
          // when auth is unnecessary. Keep auth for private user sub-resources.
          if (shouldStripAuthForPublicRead) {
            proxyReq.removeHeader('authorization')
            proxyReq.removeHeader('x-forwarded-authorization')
          }

          // If Authorization is missing but we have X-Forwarded-Authorization, restore it (unless we purposely stripped for user read)
          const hasAuth = typeof headers['authorization'] !== 'undefined'
          const forwarded = headers['x-forwarded-authorization']
          if (!shouldStripAuthForPublicRead && !hasAuth && typeof forwarded !== 'undefined') {
            try {
              const val = Array.isArray(forwarded) ? forwarded[0] : forwarded
              if (typeof val === 'string' && val.length > 0) {
                const finalVal = val.startsWith('Bearer ') ? val : `Bearer ${val}`
                proxyReq.setHeader('Authorization', finalVal)
              }
            } catch {
              // Ignore header recovery failures for forwarded auth.
            }
          }
        })
      }
    }
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, projectRoot, '')

  // Never ship the dev sign-in (default admin user) to the live site. Vercel sets
  // VERCEL_ENV=production for production deployments only.
  if (
    process.env.VERCEL_ENV === 'production' &&
    (process.env.VITE_DEV_MODE === 'true' || env.VITE_DEV_MODE === 'true')
  ) {
    throw new Error('VITE_DEV_MODE must not be enabled for a production build')
  }

  // Prefer GitHub tag version in CI builds so the footer tracks releases
  // even when package.json version is omitted.
  const githubRef = process.env.GITHUB_REF || ''
  const githubRefName = process.env.GITHUB_REF_NAME || ''
  const githubRefType = process.env.GITHUB_REF_TYPE || ''
  const githubTagFromRef = githubRef.startsWith('refs/tags/')
    ? githubRef.replace('refs/tags/', '')
    : ''
  const githubTag =
    githubRefType === 'tag'
      ? githubRefName
      : githubTagFromRef

  // Vercel builds the `release` branch with no tag, so fall back to the newest
  // release heading in CHANGELOG.md (kept current by every release PR).
  let changelogVersion = ''
  try {
    changelogVersion =
      latestChangelogVersion(fs.readFileSync(resolve(projectRoot, 'CHANGELOG.md'), 'utf8')) || ''
  } catch {
    // no changelog available; fall through
  }

  const appVersion =
    process.env.VITE_APP_VERSION ||
    githubTag ||
    process.env.npm_package_version ||
    changelogVersion ||
    'unknown'
  const apiProxyTarget =
    process.env.VITE_API_URL ||
    process.env.TEST_BACKEND_URL ||
    env.VITE_API_URL ||
    env.TEST_BACKEND_URL ||
    env.VITE_BACKEND_URL ||
    'http://localhost:8002'

  console.info(`\x1b[36m[a11yhood]\x1b[0m Backend: ${apiProxyTarget}`)

  return {
    base: process.env.VITE_BASE_URL || env.VITE_BASE_URL || '/',
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
    },
    plugins: [
      react(),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        '@': resolve(projectRoot, 'src')
      }
    },
    server: {
      port: 5173,
      ...(hasSSLCerts && {
        https: {
          key: fs.readFileSync(keyPath),
          cert: fs.readFileSync(certPath),
        },
      }),
      // Enable client-side routing fallback
      historyApiFallback: true,
      // Proxy API requests to backend during development
      proxy: withApiProxy(apiProxyTarget)
    },
    preview: {
      port: 4173,
      ...(hasSSLCerts && {
        https: {
          key: fs.readFileSync(keyPath),
          cert: fs.readFileSync(certPath),
        },
      }),
      // Proxy API requests to backend in preview mode
      proxy: withApiProxy(apiProxyTarget)
    },
  }
})
