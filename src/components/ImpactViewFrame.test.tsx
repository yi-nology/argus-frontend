// @vitest-environment jsdom
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { App } from 'antd'
import { buildImpactViewUrl, ImpactViewFrame } from './ImpactViewFrame'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

window.matchMedia = vi.fn().mockImplementation((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  dispatchEvent: vi.fn(),
}))

describe('buildImpactViewUrl', () => {
  it('encodes taskId, format and theme query params cleanly', () => {
    expect(buildImpactViewUrl('task/1', { format: 'archify', theme: 'dark' })).toBe(
      '/api/tasks/task%2F1/impact?format=archify&theme=dark',
    )
    expect(buildImpactViewUrl('t-1')).toBe('/api/tasks/t-1/impact')
  })
})

describe('ImpactViewFrame render', () => {
  it('renders Archify iframe and export IR action', async () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => {
      root.render(
        <App>
          <ImpactViewFrame taskId="t-1" prLabel="gitea/acme/demo#42" />
        </App>,
      )
    })
    const iframe = el.querySelector('iframe')
    expect(iframe).not.toBeNull()
    expect(iframe?.getAttribute('src')).toContain('/api/tasks/t-1/impact?format=archify')
    expect(el.textContent).toContain('影响面交互图')
    expect(el.textContent).toContain('导出 IR')
    await act(async () => root.unmount())
    el.remove()
  })
})
