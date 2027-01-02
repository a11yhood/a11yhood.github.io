import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { latestChangelogVersion } from '@/lib/changelogVersion'

describe('latestChangelogVersion', () => {
  it('skips Unreleased and returns the newest release', () => {
    const text = '# Changelog\n\n## [Unreleased]\n\n- x\n\n## [0.6.5] - 2026-12-02\n\n## [0.6.4] - 2026-11-30\n'
    expect(latestChangelogVersion(text)).toBe('0.6.5')
  })

  it('returns null when there is no release heading', () => {
    expect(latestChangelogVersion('# Changelog\n\n## [Unreleased]\n')).toBeNull()
  })

  it('finds a version in the real CHANGELOG.md', () => {
    const text = readFileSync(resolve(__dirname, '../../../CHANGELOG.md'), 'utf8')
    expect(latestChangelogVersion(text)).toMatch(/^\d+\.\d+\.\d+/)
  })
})
