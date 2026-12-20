// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { ImpactSnapshot } from '../../api/impact'
import ImpactGraph from './ImpactGraph'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// jsdom 缺少 ResizeObserver / matchMedia，@xyflow/react 与 antd 均依赖。
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver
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

const sampleSnapshot: ImpactSnapshot = {
  version: 1,
  generated_at: '2026-12-20T10:00:00Z',
  changed: ['internal/core.go'],
  risk: { level: 'high', score: 82, reasons: ['对外暴露面扩大'] },
  stats: { go_files: 10, packages: 3, call_sites: 5, took_ms: 12 },
  notes: ['符号层未全量命中'],
  nodes: [
    {
      id: 'file:internal/core.go',
      kind: 'file',
      label: 'core.go',
      changed: true,
      detail: 'internal/core.go',
    },
    {
      id: 'pkg:internal/api',
      kind: 'package',
      label: 'internal/api',
      changed: false,
      depth: 1,
      detail: 'HTTP 入口包',
    },
  ],
  edges: [{ from: 'file:internal/core.go', to: 'pkg:internal/api', rel: 'import' }],
  packages: [
    { path: 'internal/api', files: 4, tests: 2, exposed: true, depth: 1, direct_change: false },
  ],
  func_diffs: [
    {
      file: 'internal/core.go',
      name: 'Run',
      status: 'modified',
      sig_same: false,
      before: { signature: 'func Run(a int)', lines: 10 },
      after: { signature: 'func Run(a int) error', lines: 12 },
      calls_added: ['validate()'],
      calls_removed: [],
    },
  ],
  findings: [
    {
      file: 'internal/core.go',
      line: 10,
      severity: 'high',
      comment: '缺少 error 返回校验',
      by: 'go-expert',
    },
  ],
}

function mountImpactGraph(props: Parameters<typeof ImpactGraph>[0]) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  return {
    el,
    root,
    async render() {
      await act(async () => {
        root.render(<ImpactGraph {...props} />)
      })
    },
    async unmount() {
      await act(async () => root.unmount())
      el.remove()
    },
  }
}

describe('ImpactGraph', () => {
  it('默认显示影响面摘要，并支持点击节点查看详情与一跳邻居跳转', async () => {
    const h = mountImpactGraph({ snapshot: sampleSnapshot, repoMode: false })
    await h.render()
    try {
      expect(h.el.textContent).toContain('影响面摘要')
      expect(h.el.textContent).toContain('风险 high（82 分）')
      expect(h.el.textContent).toContain('对外暴露面扩大')
      expect(h.el.textContent).toContain('显示 2 / 2 节点 · 1 边')

      const coreNode = h.el.querySelector('[data-id="file:internal/core.go"]')
      expect(coreNode).toBeTruthy()
      await act(async () => {
        coreNode!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      })

      expect(h.el.textContent).toContain('函数级变更（1）')
      expect(h.el.textContent).toContain('审查意见（1）')
      expect(h.el.textContent).toContain('一跳邻居（1）')

      const neighborBtn = h.el.querySelector<HTMLButtonElement>('.impact-neighbor-btn')
      expect(neighborBtn).toBeTruthy()
      await act(async () => {
        neighborBtn!.click()
      })

      expect(h.el.textContent).toContain('包聚合')
      expect(h.el.textContent).toContain('文件 4 · 测试 2 · 对外暴露 是')

      const clearBtn = Array.from(h.el.querySelectorAll('button')).find(
        (b) => (b.textContent || '').trim() === '清除',
      )
      expect(clearBtn).toBeTruthy()
      await act(async () => {
        clearBtn!.click()
      })
      expect(h.el.textContent).toContain('影响面摘要')
    } finally {
      await h.unmount()
    }
  })

  it('仓库地图模式展示地图摘要，且搜索过滤实时更新节点统计', async () => {
    const h = mountImpactGraph({ snapshot: sampleSnapshot, repoMode: true })
    await h.render()
    try {
      expect(h.el.textContent).toContain('仓库代码地图')
      const input = h.el.querySelector<HTMLInputElement>(
        'input[placeholder="搜索节点（标签/路径）"]',
      )
      expect(input).toBeTruthy()
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      await act(async () => {
        setter?.call(input!, 'core.go')
        input!.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(h.el.textContent).toContain('显示 1 / 2 节点 · 0 边')
    } finally {
      await h.unmount()
    }
  })
})
