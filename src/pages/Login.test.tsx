// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { safeRedirectTarget } from '../auth/safeRedirect'

describe('safeRedirectTarget', () => {
  const origin = 'https://argus.corp.example'

  it('allows safe relative paths and preserves query/hash', () => {
    expect(safeRedirectTarget(null, '/tasks/abc?tab=report#top', origin)).toBe(
      '/tasks/abc?tab=report#top',
    )
  })

  it('blocks open redirect vectors including backslash, protocol-relative, control chars, and external URLs', () => {
    const bad = [
      '/\\evil.com',
      '//evil.com',
      '/\t/evil.com',
      'https://evil.com/phish',
      '/login?from=/tasks',
      '/accept-invite?token=abc',
      'javascript:alert(1)',
    ]
    for (const candidate of bad) {
      expect(safeRedirectTarget(null, candidate, origin)).toBe('/dashboard')
    }
  })
})
