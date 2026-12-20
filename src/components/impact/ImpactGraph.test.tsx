// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ImpactSnapshot } from '../../api/impact'
import ImpactGraph from './ImpactGraph'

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

describe('ImpactGraph', () => {
  it('默认显示影响面摘要，并支持点击节点查看详情与一跳邻居跳转', () => {
    const { container } = render(<ImpactGraph snapshot={sampleSnapshot} repoMode={false} />)

    expect(screen.getByText('影响面摘要')).toBeTruthy()
    expect(screen.getByText(/风险 high（82 分）/)).toBeTruthy()
    expect(screen.getByText('对外暴露面扩大')).toBeTruthy()
    expect(screen.getByText(/显示 2 \/ 2 节点 · 1 边/)).toBeTruthy()

    // 点击改动节点 core.go，验证函数 diff、审查意见与一跳邻居展示
    const coreNode = container.querySelector('[data-id="file:internal/core.go"]')
    expect(coreNode).toBeTruthy()
    fireEvent.click(coreNode!)

    expect(screen.getByText('函数级变更（1）')).toBeTruthy()
    expect(screen.getByText('审查意见（1）')).toBeTruthy()
    expect(screen.getByText('一跳邻居（1）')).toBeTruthy()

    // 点击一跳邻居按钮跳转至 internal/api，验证包聚合详情展示
    const neighborBtn = container.querySelector('.impact-neighbor-btn')
    expect(neighborBtn).toBeTruthy()
    fireEvent.click(neighborBtn!)

    expect(screen.getByText('包聚合')).toBeTruthy()
    expect(screen.getByText(/文件 4 · 测试 2 · 对外暴露 是/)).toBeTruthy()

    // 点击清除按钮回到摘要视图
    fireEvent.click(screen.getByRole('button', { name: '清除' }))
    expect(screen.getByText('影响面摘要')).toBeTruthy()
  })

  it('仓库地图模式展示地图摘要，且搜索过滤实时更新节点统计', () => {
    render(<ImpactGraph snapshot={sampleSnapshot} repoMode={true} />)

    expect(screen.getByText('仓库代码地图')).toBeTruthy()
    const input = screen.getByPlaceholderText('搜索节点（标签/路径）')
    fireEvent.change(input, { target: { value: 'core.go' } })
    expect(screen.getByText(/显示 1 \/ 2 节点 · 0 边/)).toBeTruthy()
  })
})
