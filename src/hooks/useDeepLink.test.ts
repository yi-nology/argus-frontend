import { describe, expect, it } from 'vitest'
import { scopeQuery } from './useDeepLink'

describe('scopeQuery 深链契约（?platform&owner&repo&number）', () => {
  it('三参齐全 + PR 号', () => {
    expect(scopeQuery({ platform: 'gitea', owner: 'acme', repo: 'app' }, 42)).toBe(
      '?platform=gitea&owner=acme&repo=app&number=42',
    )
  })

  it('无 PR 号省略 number（仓库域页面语义）', () => {
    expect(scopeQuery({ platform: 'github', owner: 'o', repo: 'r' })).toBe(
      '?platform=github&owner=o&repo=r',
    )
    expect(scopeQuery({ platform: 'github', owner: 'o', repo: 'r' }, null)).toBe(
      '?platform=github&owner=o&repo=r',
    )
  })

  it('空坐标返回空串（不带 ?）', () => {
    expect(scopeQuery({ platform: '', owner: '', repo: '' })).toBe('')
  })

  it('部分字段按序保留', () => {
    expect(scopeQuery({ platform: '', owner: 'acme', repo: 'app' })).toBe('?owner=acme&repo=app')
  })
})
