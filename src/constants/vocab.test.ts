import { describe, expect, it } from 'vitest'
import { fmtNum, kindLabel, platformLabel, statusLabel } from './vocab'

describe('vocab 标签词表（值域单源，前端不手抄）', () => {
  it('platformLabel 命中词表 / 未知回退原值', () => {
    expect(platformLabel('gitea')).toBe('Gitea')
    expect(platformLabel('unknown-platform')).toBe('unknown-platform')
    expect(platformLabel(undefined)).toBe('—')
  })

  it('kindLabel / statusLabel 同形态', () => {
    expect(kindLabel('code_review')).not.toBe('')
    expect(kindLabel('nope')).toBe('nope')
    expect(statusLabel('running')).not.toBe('')
    expect(statusLabel('weird')).toBe('weird')
  })

  it('fmtNum 千分位与空值', () => {
    expect(fmtNum(1234567)).toBe('1,234,567')
    expect(fmtNum(0)).toBe('0')
    expect(fmtNum(null)).toBe('—')
    expect(fmtNum(undefined)).toBe('—')
  })
})
