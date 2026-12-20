import { describe, expect, it } from 'vitest'
import {
  buildRepoSettingsPayload,
  hasRepoSettingsOverride,
  parseRepoFromParams,
  parseRepoSettingsValues,
  resolveDefaultPlatform,
} from './repoSettingsModel'
import { DEFAULTS } from './types'

describe('repoSettingsModel', () => {
  it('parseRepoFromParams 仅在 owner/repo 齐全时返回坐标', () => {
    expect(parseRepoFromParams(new URLSearchParams('platform=gitlab&owner=team&repo=app'))).toEqual(
      {
        platform: 'gitlab',
        owner: 'team',
        repo: 'app',
      },
    )
    expect(parseRepoFromParams(new URLSearchParams('owner=team'))).toBeNull()
    expect(parseRepoFromParams(new URLSearchParams('repo=app'))).toBeNull()
  })

  it('resolveDefaultPlatform 优先使用 deployed_platforms 再回落 platforms', () => {
    expect(resolveDefaultPlatform({ deployed_platforms: ['gitlab'], platforms: ['github'] })).toBe(
      'gitlab',
    )
    expect(resolveDefaultPlatform({ deployed_platforms: [], platforms: ['github'] })).toBe('github')
    expect(resolveDefaultPlatform(null)).toBe('')
  })

  it('parseRepoSettingsValues 兼容对象、JSON 串与空行', () => {
    expect(parseRepoSettingsValues(null)).toEqual({})
    expect(parseRepoSettingsValues({ settings: { findings_cap: 10 } })).toEqual({
      findings_cap: 10,
    })
    expect(parseRepoSettingsValues({ settings_json: '{"findings_cap":15}' })).toEqual({
      findings_cap: 15,
    })
  })

  it('buildRepoSettingsPayload 与 hasRepoSettingsOverride 正确处理默认值和显式覆盖', () => {
    const emptyPayload = buildRepoSettingsPayload(DEFAULTS)
    expect(hasRepoSettingsOverride(emptyPayload)).toBe(false)
    expect(emptyPayload.ocr_delegate_enabled).toBeUndefined()

    const customPayload = buildRepoSettingsPayload({
      ...DEFAULTS,
      throttle: 15,
      ocrEnabled: false,
      reportTemplate: 'minimal',
    })
    expect(hasRepoSettingsOverride(customPayload)).toBe(true)
    expect(customPayload).toMatchObject({
      comment_throttle_minutes: 15,
      ocr_delegate_enabled: false,
      report_template: 'minimal',
    })
  })
})
