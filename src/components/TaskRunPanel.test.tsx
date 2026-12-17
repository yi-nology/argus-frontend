// @vitest-environment jsdom
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { App } from 'antd'
import {
  buildArchifyWaterfallIR,
  buildWaterfallRows,
  runHarnessLine,
  runUsageLine,
  TaskRunPanel,
} from './TaskRunPanel'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// jsdom 无 matchMedia，antd Descriptions 的 useBreakpoint 需要它。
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

describe('runUsageLine', () => {
  it('renders calls/io/cached/cost; 0 cost 与缺项不渲染货币', () => {
    expect(
      runUsageLine({ calls: 3, input: 1200, output: 400, cached: 100, cost_usd: 0.0042 }),
    ).toBe('调用 3 · 输入 1,200 → 输出 400 · 缓存命中 100 · ≈ $0.0042')
    // 成本 0 = 未计价（与「价格未知」同义），不得渲染 $0.0000 造成已计价假象。
    expect(runUsageLine({ calls: 1, input: 5, output: 0, cost_usd: 0 })).toBe(
      '调用 1 · 输入 5 → 输出 0',
    )
    expect(runUsageLine(undefined)).toBe('—')
    expect(runUsageLine({})).toBe('—')
  })
})

describe('runHarnessLine', () => {
  it('joins profile/mode/external session/tool calls; 全缺返回空串', () => {
    expect(
      runHarnessLine({
        harness_profile: 'deep@v2',
        delegated_mode: 'code_review',
        harness_usage: { tool_calls: 7, external_session: 'sess-1' },
      }),
    ).toBe('画像 deep@v2 · 委派 code_review · 外部会话 sess-1 · 工具调用 7')
    expect(runHarnessLine({})).toBe('')
  })
})

describe('buildArchifyWaterfallIR', () => {
  it('returns null when no workflow steps and generates valid Archify Waterfall IR', () => {
    expect(buildArchifyWaterfallIR({})).toBeNull()
    const steps = [
      { ID: 'sec', Bot: 'security-bot', Status: 'completed', DurationMS: 1200, Findings: 1 },
      { ID: 'corr', Bot: 'correctness-bot', Status: 'failed', DurationMS: 800, CostUSD: 0.01 },
    ]
    const rows = buildWaterfallRows(steps)
    expect(rows).toHaveLength(2)
    const ir = buildArchifyWaterfallIR({
      task_id: 't-1',
      workflow_run: { Slug: 'wf-v13', Version: 1, Steps: steps },
    }) as Record<string, unknown>
    expect(ir.diagram_type).toBe('waterfall')
    expect(Array.isArray(ir.spans)).toBe(true)
    expect((ir.spans as unknown[]).length).toBe(2)
  })
})

// V12 观测工作台：任务详情「执行观测」面板把 /tasks/:id/run 呈现出来——
// attempt/trace/用量/工作流画像缺一不炸，全缺字段显示 —。
describe('TaskRunPanel render', () => {
  it('renders identity, usage, workflow summary and step waterfall', async () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => {
      root.render(
        <App>
          <TaskRunPanel
            info={{
              task_id: 't-1',
              attempt_id: 'a-2',
              attempts: ['a-1', 'a-2'],
              trace_id: 'tr-9',
              usage: { calls: 3, input: 1200, output: 400, cost_usd: 0.0042 },
              workflow_summary: 'workflow:wf-deep@v2（2 步：base=go@v1/completed）',
              workflow_run: {
                Slug: 'wf-deep',
                Version: 2,
                Steps: [
                  {
                    ID: 'base',
                    Bot: 'base-bot',
                    Status: 'completed',
                    DurationMS: 950,
                    Findings: 2,
                  },
                ],
              },
            }}
          />
        </App>,
      )
    })
    const text = el.textContent || ''
    expect(text).toContain('执行观测')
    expect(text).toContain('a-2')
    expect(text).toContain('共 2 次')
    expect(text).toContain('tr-9')
    expect(text).toContain('≈ $0.0042')
    expect(text).toContain('workflow:wf-deep@v2')
    expect(text).toContain('工作流步骤瀑布')
    expect(text).toContain('base')
    await act(async () => root.unmount())
    el.remove()
  })

  it('renders dashes for empty info without crashing', async () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => {
      root.render(
        <App>
          <TaskRunPanel info={{}} />
        </App>,
      )
    })
    const text = el.textContent || ''
    expect(text).toContain('执行观测')
    expect((text.match(/—/g) || []).length).toBeGreaterThan(0)
    await act(async () => root.unmount())
    el.remove()
  })
})
