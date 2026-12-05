// @vitest-environment jsdom
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { PermissionBanners } from './PermissionBanners'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({
    user: { role: 'admin', permissions: { decide_review: false } },
    can: () => false,
  }),
}))

// #14 防回归：默认 noun=「裁定」的横幅曾渲染「无裁定裁定权限」叠字，
// 描述里残留「read 档」黑话。
describe('PermissionBanners copy', () => {
  it('renders non-stuttered title and no tier jargon', async () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => {
      root.render(<PermissionBanners canDecide={false} forbidden={true} />)
    })
    const text = el.textContent || ''
    expect(text).toContain('无裁定权限')
    expect(text).not.toContain('裁定裁定')
    expect(text).not.toContain('read 档')
    // v9.11.0：无裁定角色仍可读决策依据（人类辅助合并决策）。
    expect(text).toContain('决策依据')
    await act(async () => root.unmount())
    el.remove()
  })
})
