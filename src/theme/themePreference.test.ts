// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest'
import { readThemePreference, writeThemePreference } from './useThemeMode'

describe('theme preference persistence', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('defaults to system and persists light/dark choices', () => {
    expect(readThemePreference()).toBe('system')
    writeThemePreference('dark')
    expect(readThemePreference()).toBe('dark')
    writeThemePreference('light')
    expect(readThemePreference()).toBe('light')
    localStorage.setItem('argus.theme.pref', 'invalid')
    expect(readThemePreference()).toBe('system')
  })
})
