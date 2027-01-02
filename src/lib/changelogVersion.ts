/**
 * Latest released version in a Keep a Changelog file: the first
 * `## [x.y.z]` heading. `[Unreleased]` and anything else is skipped.
 * Used at build time so the footer shows the release even when the build has
 * no Git tag or package version (Vercel builds the `release` branch).
 */
export function latestChangelogVersion(changelog: string): string | null {
  const match = changelog.match(/^##\s+\[v?(\d+\.\d+\.\d+[^\]\s]*)\]/m)
  return match ? match[1] : null
}
