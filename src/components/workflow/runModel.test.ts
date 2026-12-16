import { describe, expect, it } from 'vitest'
import type { TaskRunInfo } from '../../api/client'
import {
  buildWaterfall,
  buildWaterfallIR,
  buildWorkflowDag,
  buildWorkflowIR,
  dagNodeTooltip,
  formatDuration,
  irSpanStatus,
  parseWorkflowPlan,
  rowTooltip,
  sanitizeIrId,
  statusLabel,
  statusTone,
} from './runModel'

const IR_ID = /^[a-zA-Z][a-zA-Z0-9_-]*$/

const info: TaskRunInfo = {
  task_id: 'task-0123456789abcdef',
  workflow: {
    slug: 'wf-deep',
    version: 2,
    steps: [
      {
        id: 'base',
        bot: 'go-expert',
        status: 'completed',
        duration_ms: 1500,
        started_at_ms: 1000,
        ended_at_ms: 2500,
        cost_usd: 0.01,
        tokens_used: 120,
        findings: 2,
      },
      {
        id: 'sec:extra',
        bot: 'sec-bot',
        status: 'failed',
        duration_ms: 500,
        started_at_ms: 2600,
        ended_at_ms: 3100,
        note: 'boom',
      },
      { id: 'legacy', bot: 'legacy', status: 'completed', duration_ms: 800 },
    ],
  },
  plan_snapshot: {
    workflow: {
      slug: 'wf-deep',
      version: 2,
      steps: [
        { id: 'base', bot: 'go-expert', version: 1, needs: [], input_from: [] },
        { id: 'sec:extra', bot: 'sec-bot', version: 1, needs: ['base'], input_from: ['base'] },
        { id: 'legacy', bot: 'legacy', version: 1, needs: ['base', 'ghost'], input_from: [] },
        {
          id: 'skipped',
          bot: 'x',
          skipped: true,
          skip_reason: 'needs 未命中',
          input_from: ['base'],
        },
      ],
    },
  },
  attempt_spans: [
    {
      attempt_id: 'n1',
      started_at_ms: 1000,
      ended_at_ms: 2200,
      calls: 2,
      input: 30,
      output: 15,
      cached: 5,
      cost_usd: 0.003,
    },
    {
      attempt_id: 'n2',
      started_at_ms: 2600,
      ended_at_ms: 3100,
      calls: 1,
      input: 20,
      output: 10,
      cost_usd: 0.002,
    },
  ],
  call_events: [
    {
      at_ms: 1100,
      attempt_id: 'n1',
      provider: 'minimax',
      model: 'MiniMax-M3',
      input: 10,
      output: 5,
      cost_usd: 0.001,
    },
    { attempt_id: 'n1', provider: 'stub' },
  ],
  call_events_total: 250,
}

describe('parseWorkflowPlan', () => {
  it('提取步骤与 needs/input_from，去重并剔除自依赖', () => {
    const plan = parseWorkflowPlan({
      workflow: {
        slug: 'wf-deep',
        version: 2,
        max_parallel: 2,
        steps: [
          { id: 'a', bot: 'go', needs: ['b', 'a'], input_from: ['b'] },
          { id: 'a', bot: 'dup' },
          { id: 'c', skipped: true, skip_reason: 'x' },
          null,
        ],
      },
    })
    expect(plan.slug).toBe('wf-deep')
    expect(plan.version).toBe(2)
    expect(plan.max_parallel).toBe(2)
    expect(plan.steps.map((s) => s.id)).toEqual(['a', 'c'])
    expect(plan.steps[0].needs).toEqual(['b'])
    expect(plan.steps[0].input_from).toEqual(['b'])
    expect(plan.steps[1].skipped).toBe(true)
    expect(plan.steps[1].skip_reason).toBe('x')
    expect(parseWorkflowPlan(null)).toEqual({ slug: '', steps: [] })
    expect(parseWorkflowPlan({})).toEqual({ slug: '', steps: [] })
  })
})

describe('buildWaterfall', () => {
  const model = buildWaterfall(info)

  it('归一相对时间轴并统计各类行', () => {
    expect(model.step_count).toBe(3)
    expect(model.attempt_count).toBe(2)
    expect(model.call_count).toBe(2)
    expect(model.calls_total).toBe(250)
    const base = model.rows.find((r) => r.id === 'step:base')!
    expect(base.start_ms).toBe(0)
    expect(base.duration_ms).toBe(1500)
    expect(base.end_ms).toBe(1500)
    const sec = model.rows.find((r) => r.id === 'step:sec:extra')!
    expect(sec.start_ms).toBe(1600)
    expect(sec.duration_ms).toBe(500)
    const call = model.rows.find((r) => r.kind === 'call' && r.start_ms === 100)!
    expect(call.duration_ms).toBe(0)
  })

  it('缺时间戳的行按耗时顺排并标记 synthetic', () => {
    expect(model.synthetic).toBe(true)
    const legacy = model.rows.find((r) => r.id === 'step:legacy')!
    expect(legacy.synthetic).toBe(true)
    expect(legacy.start_ms).toBe(2100)
    expect(legacy.duration_ms).toBe(800)
    expect(model.total_ms).toBeGreaterThanOrEqual(2900)
  })

  it('空 info 返回空模型', () => {
    const empty = buildWaterfall({})
    expect(empty.rows).toHaveLength(0)
    expect(empty.synthetic).toBe(false)
    expect(empty.total_ms).toBe(0)
  })

  it('工具提示含耗时/Bot/成本/用量；缺少时间戳时注明推算', () => {
    const base = model.rows.find((r) => r.id === 'step:base')!
    const tip = rowTooltip(base)
    expect(tip).toContain('步骤 base')
    expect(tip).toContain('状态 完成')
    expect(tip).toContain('耗时 1.50s')
    expect(tip).toContain('Bot go-expert')
    expect(tip).toContain('成本 ≈ $0.0100')
    expect(tip).toContain('tokens 120')
    expect(tip).toContain('意见 2')
    const legacy = model.rows.find((r) => r.id === 'step:legacy')!
    expect(rowTooltip(legacy)).toContain('起止时间为推算值')
    const att = model.rows.find((r) => r.kind === 'attempt')!
    expect(rowTooltip(att)).toContain('执行尝试 n1')
    expect(rowTooltip(att)).toContain('输入 30 → 输出 15')
  })
})

describe('formatDuration / 状态映射', () => {
  it('时长格式化', () => {
    expect(formatDuration(0)).toBe('0ms')
    expect(formatDuration(999)).toBe('999ms')
    expect(formatDuration(1500)).toBe('1.50s')
    expect(formatDuration(12500)).toBe('12.5s')
    expect(formatDuration(125000)).toBe('2 分 05 秒')
    expect(formatDuration(-1)).toBe('—')
  })

  it('状态中文与色调', () => {
    expect(statusLabel('completed')).toBe('完成')
    expect(statusLabel('failed')).toBe('失败')
    expect(statusLabel('skipped')).toBe('跳过')
    expect(statusLabel('pending')).toBe('待执行')
    expect(statusTone('failed')).toBe('error')
    expect(statusTone('')).toBe('pending')
    expect(irSpanStatus('completed')).toBe('ok')
    expect(irSpanStatus('failed')).toBe('error')
    expect(irSpanStatus('skipped')).toBe('cancelled')
    expect(irSpanStatus('running')).toBe('incomplete')
    expect(irSpanStatus('')).toBe('')
  })
})

describe('buildWorkflowDag', () => {
  const plan = parseWorkflowPlan(info.plan_snapshot)
  const dag = buildWorkflowDag(plan, info.workflow)

  it('按 needs 分层并合并执行状态', () => {
    expect(dag.nodes.map((n) => n.id)).toEqual(['base', 'sec:extra', 'legacy', 'skipped'])
    const byId = new Map(dag.nodes.map((n) => [n.id, n] as const))
    expect(byId.get('base')!.col).toBe(0)
    expect(byId.get('base')!.status).toBe('completed')
    expect(byId.get('sec:extra')!.col).toBe(1)
    expect(byId.get('sec:extra')!.status).toBe('failed')
    expect(byId.get('legacy')!.col).toBe(1)
    expect(byId.get('legacy')!.row).toBe(1)
    expect(byId.get('skipped')!.col).toBe(0)
    expect(byId.get('skipped')!.status).toBe('skipped')
    expect(dag.cols).toBe(2)
  })

  it('只保留已知节点的边；input_from 与 needs 区分', () => {
    expect(dag.edges).toEqual([
      { id: 'base->sec:extra|needs', from: 'base', to: 'sec:extra', kind: 'needs' },
      { id: 'base->legacy|needs', from: 'base', to: 'legacy', kind: 'needs' },
      { id: 'base->skipped|input_from', from: 'base', to: 'skipped', kind: 'input_from' },
    ])
  })

  it('无计划时回落 workflow.steps；环依赖有界不崩溃', () => {
    const fallback = buildWorkflowDag({ slug: '', steps: [] }, info.workflow)
    expect(fallback.nodes.map((n) => n.id)).toEqual(['base', 'sec:extra', 'legacy'])
    expect(fallback.nodes.every((n) => n.col === 0)).toBe(true)
    const cycle = buildWorkflowDag(
      {
        slug: '',
        steps: [
          { id: 'a', bot: '', needs: ['b'], input_from: [], skipped: false },
          { id: 'b', bot: '', needs: ['a'], input_from: [], skipped: false },
        ],
      },
      undefined,
    )
    expect(cycle.nodes).toHaveLength(2)
    expect(cycle.nodes.every((n) => n.col <= 1)).toBe(true)
    expect(buildWorkflowDag({ slug: '', steps: [] }, undefined).nodes).toHaveLength(0)
  })

  it('节点提示包含状态/Bot/耗时/成本', () => {
    const base = dag.nodes.find((n) => n.id === 'base')!
    const tip = dagNodeTooltip(base)
    expect(tip).toContain('步骤 base')
    expect(tip).toContain('状态 完成')
    expect(tip).toContain('Bot go-expert')
    expect(tip).toContain('耗时 1.50s')
    expect(tip).toContain('成本 ≈ $0.0100')
    expect(tip).toContain('tokens 120')
  })
})

describe('sanitizeIrId', () => {
  it('输出符合 Archify ID 规则且确定', () => {
    const a = sanitizeIrId('step:base', 's')
    expect(a).toMatch(IR_ID)
    expect(a).toBe(sanitizeIrId('step:base', 's'))
    expect(sanitizeIrId('clean-id', 'step')).toBe('step-clean-id')
    expect(sanitizeIrId('', 'call')).toMatch(IR_ID)
    expect(sanitizeIrId('中文/特殊 字符', 'x')).toMatch(IR_ID)
    const long = sanitizeIrId('a'.repeat(120), 'step')
    expect(long).toMatch(IR_ID)
    expect(long.length).toBeLessThanOrEqual(64)
    expect(long).toBe(sanitizeIrId('a'.repeat(120), 'step'))
  })
})

describe('buildWaterfallIR', () => {
  it('产出可被 Archify 校验的 Waterfall v1 IR', () => {
    const ir = buildWaterfallIR(info)!
    expect(ir.schema_version).toBe(1)
    expect(ir.diagram_type).toBe('waterfall')
    const meta = ir.meta as Record<string, unknown>
    expect(meta.title).toContain('任务执行瀑布图')
    expect(meta.evidence).toBe('measured')
    expect(meta.unit).toBe('ms')
    expect(String(meta.output)).toMatch(/.html$/)
    const spans = ir.spans as Record<string, unknown>[]
    expect(spans).toHaveLength(7)
    const ids = new Set<string>()
    for (const s of spans) {
      const id = s.id as string
      expect(id).toMatch(IR_ID)
      expect(ids.has(id)).toBe(false)
      ids.add(id)
      expect(typeof s.name).toBe('string')
      expect((s.name as string).length).toBeGreaterThan(0)
      expect((s.service as string).length).toBeGreaterThan(0)
      expect(s.start as number).toBeGreaterThanOrEqual(0)
      expect(Number.isInteger(s.start)).toBe(true)
      expect(s.duration as number).toBeGreaterThanOrEqual(0)
      expect(Number.isInteger(s.duration)).toBe(true)
    }
    const base = spans.find((s) => (s.name as string) === 'base')!
    expect(base.status).toBe('ok')
    const sec = spans.find((s) => (s.name as string) === 'sec:extra')!
    expect(sec.status).toBe('error')
    const callSpan = spans.find((s) => (s.service as string) === 'MiniMax-M3')!
    expect(callSpan.status).toBeUndefined()
    expect(buildWaterfallIR({})).toBeNull()
  })
})

describe('buildWorkflowIR', () => {
  it('产出可被 Archify 校验的 Workflow IR', () => {
    const plan = parseWorkflowPlan(info.plan_snapshot)
    const ir = buildWorkflowIR(info, plan)!
    expect(ir.schema_version).toBe(2)
    expect(ir.diagram_type).toBe('workflow')
    const meta = ir.meta as Record<string, unknown>
    expect(meta.title).toContain('wf-deep')
    expect(String(meta.output)).toMatch(/.html$/)
    const lanes = ir.lanes as { id: string; label: string }[]
    expect(lanes.length).toBeGreaterThan(0)
    const laneIds = new Set(lanes.map((l) => l.id))
    const nodes = ir.nodes as Record<string, unknown>[]
    expect(nodes).toHaveLength(4)
    const nodeIds = new Set<string>()
    for (const n of nodes) {
      expect(n.id as string).toMatch(IR_ID)
      expect(nodeIds.has(n.id as string)).toBe(false)
      nodeIds.add(n.id as string)
      expect(laneIds.has(n.lane as string)).toBe(true)
      expect(n.col as number).toBeGreaterThanOrEqual(0)
      expect(n.col as number).toBeLessThanOrEqual(5)
      expect((n.label as string).length).toBeGreaterThan(0)
    }
    const edges = ir.edges as Record<string, unknown>[]
    expect(edges).toHaveLength(3)
    const inputEdge = edges.find((e) => e.variant === 'dashed')!
    expect(inputEdge.label).toBeUndefined()
    expect(inputEdge.to).toBe('step-skipped')
    for (const e of edges) {
      expect(nodeIds.has(e.from as string)).toBe(true)
      expect(nodeIds.has(e.to as string)).toBe(true)
    }
    const baseNode = nodes.find((n) => (n.label as string) === 'base')!
    expect(baseNode.sublabel).toContain('go-expert')
    expect(baseNode.tag).toContain('$0.0100')
    expect(buildWorkflowIR({}, { slug: '', steps: [] })).toBeNull()
  })
})
