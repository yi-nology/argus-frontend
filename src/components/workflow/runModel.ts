/**
 * 任务执行观测模型（#24）：GET /tasks/:id/run → 瀑布图行 / 工作流 DAG / Archify IR。
 *
 * 纯函数层：解码 plan_snapshot.workflow.steps.needs、合并 workflow 步骤执行摘要
 * （时间/成本/状态）、归一 attempt_spans / call_events 时间轴，并生成可被
 * archify validate/render 消费的 Waterfall v1 / Workflow IR。
 */
import type { TaskRunInfo, WorkflowRunInfo } from '../../api/client'

export interface PlannedStep {
  id: string
  bot: string
  version?: number
  mode?: string
  needs: string[]
  input_from: string[]
  skipped: boolean
  skip_reason?: string
}

export interface WorkflowPlan {
  slug: string
  version?: number
  max_parallel?: number
  steps: PlannedStep[]
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  const out: string[] = []
  for (const x of v) {
    if (typeof x === 'string' && x.trim() !== '') out.push(x.trim())
  }
  return out
}

function asNum(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

/** 从冻结计划快照解析工作流步骤与 needs/input_from（缺省/坏数据返回空计划）。 */
export function parseWorkflowPlan(planSnapshot?: Record<string, unknown> | null): WorkflowPlan {
  const empty: WorkflowPlan = { slug: '', steps: [] }
  const plan = asRecord(planSnapshot)
  const wf = asRecord(plan?.workflow)
  if (!wf) return empty
  const rawSteps = Array.isArray(wf.steps) ? wf.steps : []
  const steps: PlannedStep[] = []
  const seen = new Set<string>()
  for (const item of rawSteps) {
    const r = asRecord(item)
    if (!r) continue
    const id = typeof r.id === 'string' ? r.id.trim() : ''
    if (!id || seen.has(id)) continue
    seen.add(id)
    steps.push({
      id,
      bot: typeof r.bot === 'string' ? r.bot : '',
      version: asNum(r.version),
      mode: typeof r.mode === 'string' ? r.mode : undefined,
      needs: asStringArray(r.needs).filter((n) => n !== id),
      input_from: asStringArray(r.input_from).filter((n) => n !== id),
      skipped: r.skipped === true,
      skip_reason: typeof r.skip_reason === 'string' ? r.skip_reason : undefined,
    })
  }
  return {
    slug: typeof wf.slug === 'string' ? wf.slug : '',
    version: asNum(wf.version),
    max_parallel: asNum(wf.max_parallel),
    steps,
  }
}

export type WaterfallKind = 'step' | 'attempt' | 'call'

export interface WaterfallRow {
  id: string
  kind: WaterfallKind
  label: string
  start_ms: number
  duration_ms: number
  end_ms: number
  status: string
  bot?: string
  cost_usd?: number
  tokens?: number
  calls?: number
  findings?: number
  detail?: string
  /** true = 该行缺少绝对起止时间戳，按 duration 顺序推算的相对位置。 */
  synthetic?: boolean
}

export interface WaterfallModel {
  rows: WaterfallRow[]
  total_ms: number
  synthetic: boolean
  step_count: number
  attempt_count: number
  call_count: number
  calls_total?: number
}

interface RawRow extends Omit<WaterfallRow, 'start_ms' | 'end_ms'> {
  abs_start?: number
  abs_end?: number
}

function statusToneValue(status: string): string {
  const s = (status || '').toLowerCase()
  if (s === 'completed' || s === 'success' || s === 'ok' || s === 'done') return 'ok'
  if (s === 'failed' || s === 'error') return 'error'
  if (s === 'skipped' || s === 'cancelled' || s === 'canceled') return 'skipped'
  if (s === 'running' || s === 'in_progress') return 'running'
  return 'pending'
}

/** 状态中文标签（瀑布图/工具提示用）。 */
export function statusLabel(status: string): string {
  const s = (status || '').toLowerCase()
  if (s === 'completed' || s === 'success' || s === 'ok' || s === 'done') return '完成'
  if (s === 'failed' || s === 'error') return '失败'
  if (s === 'skipped') return '跳过'
  if (s === 'cancelled' || s === 'canceled') return '取消'
  if (s === 'running' || s === 'in_progress') return '运行中'
  if (s === 'pending' || s === 'queued') return '待执行'
  if (!s) return '未知'
  return status
}

export function statusTone(status: string): string {
  return statusToneValue(status)
}

/** 耗时人类可读文本（ms → 1.23s / 2 分 05 秒）。 */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 1000) return Math.round(ms) + 'ms'
  const sec = ms / 1000
  if (sec < 60) return sec.toFixed(sec < 10 ? 2 : 1) + 's'
  const m = Math.floor(sec / 60)
  const s = Math.round(sec % 60)
  return m + ' 分 ' + String(s).padStart(2, '0') + ' 秒'
}

function fmtCost(cost?: number): string {
  if (cost == null || cost <= 0) return ''
  return '≈ $' + cost.toFixed(4)
}

/** 单行悬停提示文本（耗时 / Bot / 成本 / 用量等）。 */
export function rowTooltip(row: WaterfallRow): string {
  const parts: string[] = []
  if (row.kind === 'step') parts.push('步骤 ' + row.label)
  else if (row.kind === 'attempt') parts.push('执行尝试 ' + row.label)
  else parts.push('调用 ' + row.label)
  if (row.status) parts.push('状态 ' + statusLabel(row.status))
  parts.push('耗时 ' + formatDuration(row.duration_ms))
  if (row.bot) parts.push('Bot ' + row.bot)
  if (row.cost_usd != null && row.cost_usd > 0) parts.push('成本 ' + fmtCost(row.cost_usd))
  if (row.tokens != null && row.tokens > 0) parts.push('tokens ' + row.tokens)
  if (row.calls != null && row.calls > 0) parts.push('调用 ' + row.calls)
  if (row.findings != null && row.findings > 0) parts.push('意见 ' + row.findings)
  if (row.detail) parts.push(row.detail)
  if (row.synthetic) parts.push('起止时间为推算值')
  return parts.join(' · ')
}

function positiveMs(v?: number): number | undefined {
  return v != null && v > 0 ? v : undefined
}

function formatUsageDetail(
  input?: number,
  output?: number,
  cached?: number,
  prefix?: string,
): string | undefined {
  const parts: string[] = []
  if (prefix) parts.push(prefix)
  if (input != null || output != null) {
    parts.push('输入 ' + (input ?? 0) + ' → 输出 ' + (output ?? 0))
  }
  if (cached != null && cached > 0) parts.push('缓存 ' + cached)
  return parts.length > 0 ? parts.join(' · ') : undefined
}

function collectStepRawRows(info: TaskRunInfo): RawRow[] {
  const out: RawRow[] = []
  for (const step of info.workflow?.steps ?? []) {
    if (!step?.id) continue
    const started = positiveMs(step.started_at_ms)
    const ended = positiveMs(step.ended_at_ms)
    const dur =
      positiveMs(step.duration_ms) ?? (started && ended && ended >= started ? ended - started : 0)
    const absStart = started ?? (ended && dur > 0 ? ended - dur : undefined)
    out.push({
      id: 'step:' + step.id,
      kind: 'step',
      label: step.id,
      abs_start: absStart,
      abs_end: absStart != null ? absStart + dur : undefined,
      duration_ms: dur,
      status: step.status || '',
      bot: step.bot || undefined,
      cost_usd: step.cost_usd,
      tokens: step.tokens_used,
      findings: step.findings,
      detail: step.note || undefined,
    })
  }
  return out
}

function collectAttemptRawRows(spans: TaskRunInfo['attempt_spans']): RawRow[] {
  const out: RawRow[] = []
  for (const span of spans ?? []) {
    const id = span.attempt_id || ''
    const started = positiveMs(span.started_at_ms)
    const ended = positiveMs(span.ended_at_ms)
    const dur = started && ended && ended >= started ? ended - started : 0
    out.push({
      id: 'attempt:' + (id || 'unknown'),
      kind: 'attempt',
      label: id || 'attempt',
      abs_start: started,
      abs_end: started != null ? started + dur : undefined,
      duration_ms: dur,
      status: '',
      cost_usd: span.cost_usd,
      calls: span.calls,
      detail: formatUsageDetail(span.input, span.output, span.cached),
    })
  }
  return out
}

function collectCallRawRows(events: TaskRunInfo['call_events']): RawRow[] {
  const out: RawRow[] = []
  const list = events ?? []
  for (let i = 0; i < list.length; i++) {
    const ev = list[i]
    if (!ev) continue
    const at = positiveMs(ev.at_ms)
    out.push({
      id: 'call:' + i + ':' + (ev.attempt_id || '') + ':' + (at ?? ''),
      kind: 'call',
      label: ev.model || ev.provider || 'llm-call',
      abs_start: at,
      abs_end: at,
      duration_ms: 0,
      status: '',
      cost_usd: ev.cost_usd,
      detail: formatUsageDetail(ev.input, ev.output, ev.cached, ev.provider || undefined),
    })
  }
  return out
}

function findMinAbsStart(raw: RawRow[]): number {
  let origin = Number.POSITIVE_INFINITY
  for (const r of raw) {
    if (r.abs_start != null && r.abs_start < origin) origin = r.abs_start
  }
  return Number.isFinite(origin) ? origin : 0
}

function toWaterfallRow(
  r: RawRow,
  origin: number,
  cursor: number,
  maxEnd: number,
): { row: WaterfallRow; nextCursor: number; end: number; synthetic: boolean } {
  const dur = r.duration_ms > 0 ? r.duration_ms : 0
  const hasAbs = r.abs_start != null
  const start = hasAbs ? Math.max(0, r.abs_start! - origin) : Math.max(cursor, maxEnd)
  const end = start + dur
  const row: WaterfallRow = {
    id: r.id,
    kind: r.kind,
    label: r.label,
    start_ms: start,
    duration_ms: dur,
    end_ms: end,
    status: r.status,
  }
  if (r.bot) row.bot = r.bot
  if (r.cost_usd != null) row.cost_usd = r.cost_usd
  if (r.tokens != null) row.tokens = r.tokens
  if (r.calls != null) row.calls = r.calls
  if (r.findings != null) row.findings = r.findings
  if (r.detail) row.detail = r.detail
  if (!hasAbs) row.synthetic = true
  return { row, nextCursor: hasAbs ? cursor : end, end, synthetic: !hasAbs }
}

function countWaterfallKinds(rows: WaterfallRow[]): {
  step: number
  attempt: number
  call: number
} {
  const counts = { step: 0, attempt: 0, call: 0 }
  for (const r of rows) counts[r.kind]++
  return counts
}

/** 任务执行数据 → 瀑布图模型（绝对时间戳归一为相对轨迹起点）。 */
export function buildWaterfall(info: TaskRunInfo): WaterfallModel {
  const raw: RawRow[] = [
    ...collectStepRawRows(info),
    ...collectAttemptRawRows(info.attempt_spans),
    ...collectCallRawRows(info.call_events),
  ]
  const origin = findMinAbsStart(raw)
  const rows: WaterfallRow[] = []
  let cursor = 0
  let maxEnd = 0
  let synthetic = false
  for (const r of raw) {
    const norm = toWaterfallRow(r, origin, cursor, maxEnd)
    rows.push(norm.row)
    if (norm.synthetic) {
      cursor = norm.nextCursor
      synthetic = true
    }
    if (norm.end > maxEnd) maxEnd = norm.end
  }

  const counts = countWaterfallKinds(rows)
  const model: WaterfallModel = {
    rows,
    total_ms: maxEnd,
    synthetic,
    step_count: counts.step,
    attempt_count: counts.attempt,
    call_count: counts.call,
  }
  if (info.call_events_total != null && info.call_events_total > counts.call) {
    model.calls_total = info.call_events_total
  }
  return model
}

export interface DagNode {
  id: string
  label: string
  bot: string
  status: string
  col: number
  row: number
  duration_ms?: number
  cost_usd?: number
  tokens?: number
  note?: string
}

export interface DagEdge {
  id: string
  from: string
  to: string
  kind: 'needs' | 'input_from'
}

export interface WorkflowDagModel {
  nodes: DagNode[]
  edges: DagEdge[]
  cols: number
}

interface DagStepSpec {
  id: string
  bot: string
  needs: string[]
  input_from: string[]
  skipped: boolean
}

type WorkflowStepRun = NonNullable<WorkflowRunInfo['steps']>[number]

function collectDagSpecs(plan: WorkflowPlan, workflow?: WorkflowRunInfo | null): DagStepSpec[] {
  const specs: DagStepSpec[] = plan.steps.map((step) => ({
    id: step.id,
    bot: step.bot,
    needs: step.needs,
    input_from: step.input_from,
    skipped: step.skipped,
  }))
  if (specs.length > 0) return specs
  for (const s of workflow?.steps ?? []) {
    if (!s?.id) continue
    specs.push({ id: s.id, bot: s.bot || '', needs: [], input_from: [], skipped: false })
  }
  return specs
}

function collectDagEdges(specs: DagStepSpec[], known: Set<string>): DagEdge[] {
  const edges: DagEdge[] = []
  const pairSeen = new Set<string>()
  const addEdge = (from: string, to: string, kind: DagEdge['kind']) => {
    if (from === to || !known.has(from) || !known.has(to)) return
    const pair = from + '\u0000' + to
    if (pairSeen.has(pair)) return // 同对节点同时有 needs/input_from 时以 needs 为准
    pairSeen.add(pair)
    edges.push({ id: from + '->' + to + '|' + kind, from, to, kind })
  }
  for (const s of specs) {
    for (const n of s.needs) addEdge(n, s.id, 'needs')
  }
  for (const s of specs) {
    for (const n of s.input_from) addEdge(n, s.id, 'input_from')
  }
  return edges
}

function computeDagRanks(
  specs: DagStepSpec[],
  specsById: Map<string, DagStepSpec>,
): Map<string, number> {
  const rank = new Map<string, number>()
  const maxIter = specs.length + 1
  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false
    for (const s of specs) {
      let r = 0
      for (const n of s.needs) {
        if (!specsById.has(n)) continue
        r = Math.max(r, (rank.get(n) ?? 0) + 1)
      }
      r = Math.min(r, specs.length - 1)
      if (rank.get(s.id) !== r) {
        rank.set(s.id, r)
        changed = true
      }
    }
    if (!changed) break
  }
  return rank
}

function buildDagNodes(
  specs: DagStepSpec[],
  rank: Map<string, number>,
  runById: Map<string, WorkflowStepRun>,
): DagNode[] {
  const rowCount = new Map<number, number>()
  return specs.map((s) => {
    const col = rank.get(s.id) ?? 0
    const row = rowCount.get(col) ?? 0
    rowCount.set(col, row + 1)
    const run = runById.get(s.id)
    const node: DagNode = {
      id: s.id,
      label: s.id,
      bot: run?.bot || s.bot || '',
      status: run?.status || (s.skipped ? 'skipped' : 'pending'),
      col,
      row,
    }
    if (run?.duration_ms != null) node.duration_ms = run.duration_ms
    if (run?.cost_usd != null) node.cost_usd = run.cost_usd
    if (run?.tokens_used != null) node.tokens = run.tokens_used
    if (run?.note) node.note = run.note
    return node
  })
}

/** 冻结计划 + 执行摘要 → 工作流 DAG（按 needs 最长路径分层，状态合并）。 */
export function buildWorkflowDag(
  plan: WorkflowPlan,
  workflow?: WorkflowRunInfo | null,
): WorkflowDagModel {
  const runById = new Map<string, WorkflowStepRun>()
  for (const s of workflow?.steps ?? []) {
    if (s?.id) runById.set(s.id, s)
  }
  const specs = collectDagSpecs(plan, workflow)
  if (specs.length === 0) return { nodes: [], edges: [], cols: 0 }
  const known = new Set(specs.map((s) => s.id))
  const specsById = new Map(specs.map((s) => [s.id, s] as const))
  const edges = collectDagEdges(specs, known)
  const rank = computeDagRanks(specs, specsById)
  const nodes = buildDagNodes(specs, rank, runById)
  const cols = nodes.reduce((m, n) => Math.max(m, n.col + 1), 0)
  return { nodes, edges, cols }
}

export function dagNodeTooltip(n: DagNode): string {
  const parts = ['步骤 ' + n.label]
  if (n.status) parts.push('状态 ' + statusLabel(n.status))
  if (n.bot) parts.push('Bot ' + n.bot)
  if (n.duration_ms != null && n.duration_ms > 0)
    parts.push('耗时 ' + formatDuration(n.duration_ms))
  if (n.cost_usd != null && n.cost_usd > 0) parts.push('成本 ' + fmtCost(n.cost_usd))
  if (n.tokens != null && n.tokens > 0) parts.push('tokens ' + n.tokens)
  if (n.note) parts.push(n.note)
  return parts.join(' · ')
}

// —— Archify IR 生成（schema_version 1；ID 规则 ^[a-zA-Z][a-zA-Z0-9_-]*$）——

function fnv32Hex(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/** Archify 组件/span ID 清洗：只保留 [A-Za-z0-9_-]，截断或含非法字符时追加指纹。 */
export function sanitizeIrId(raw: string, prefix: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
  const base = prefix + '-' + (clean || 'x')
  let out = base.length > 56 ? base.slice(0, 56) : base
  if (out !== prefix + '-' + raw) out = out + '-' + fnv32Hex(raw)
  return out.length > 64 ? out.slice(0, 64) : out
}

function uniqueId(used: Set<string>, base: string): string {
  if (!used.has(base)) {
    used.add(base)
    return base
  }
  for (let i = 2; ; i++) {
    const cand = base + '-' + i
    if (!used.has(cand)) {
      used.add(cand)
      return cand
    }
  }
}

export function irSpanStatus(status: string): 'ok' | 'error' | 'cancelled' | 'incomplete' | '' {
  if (!status) return ''
  const tone = statusToneValue(status)
  if (tone === 'ok') return 'ok'
  if (tone === 'error') return 'error'
  if (tone === 'skipped') return 'cancelled'
  return 'incomplete'
}

/** 任务执行链路 → Archify Waterfall IR v1（measured，单位 ms）；无数据返回 null。 */
export function buildWaterfallIR(info: TaskRunInfo): Record<string, unknown> | null {
  const model = buildWaterfall(info)
  if (model.rows.length === 0) return null
  const used = new Set<string>()
  const spans = model.rows.map((row) => {
    const prefix = row.kind === 'step' ? 'step' : row.kind === 'attempt' ? 'att' : 'call'
    const id = uniqueId(used, sanitizeIrId(row.id, prefix))
    const service =
      row.kind === 'step'
        ? row.bot || 'workflow'
        : row.kind === 'attempt'
          ? 'attempt'
          : row.label || 'llm-call'
    const span: Record<string, unknown> = {
      id,
      name: row.label || row.id,
      service,
      start: Math.max(0, Math.round(row.start_ms)),
      duration: Math.max(0, Math.round(row.duration_ms)),
      detail: rowTooltip(row),
    }
    const st = irSpanStatus(row.status)
    if (st) span.status = st
    return span
  })
  const suffix = info.task_id ? ' · ' + info.task_id.slice(0, 12) : ''
  return {
    schema_version: 1,
    diagram_type: 'waterfall',
    meta: {
      title: '任务执行瀑布图' + suffix,
      subtitle:
        '实销事件与工作流步骤时间戳（' +
        model.rows.length +
        ' 行' +
        (model.synthetic ? '，部分为推算' : '') +
        '）',
      output: 'argus-task-run.waterfall.html',
      evidence: 'measured',
      unit: 'ms',
      locale: 'zh-CN',
      feedback_links: false,
    },
    spans,
  }
}

/** 工作流 DAG → Archify Workflow IR（schema_version 1）；无节点返回 null。 */
export function buildWorkflowIR(
  info: TaskRunInfo,
  plan: WorkflowPlan,
): Record<string, unknown> | null {
  const dag = buildWorkflowDag(plan, info.workflow)
  if (dag.nodes.length === 0) return null
  const used = new Set<string>()
  const idMap = new Map<string, string>()
  // workflow 渲染器同一 lane+col 只能容纳一个节点：并行分支各占一条泳道
  // （lane-per-row）；col 超过 5 时钳制并在冲突槽位顺延新泳道。
  const laneOf = new Map<string, number>()
  const usedSlot = new Set<string>()
  const usedLanes = new Set<number>()
  const nodes = dag.nodes.map((n) => {
    const id = uniqueId(used, sanitizeIrId(n.id, 'step'))
    idMap.set(n.id, id)
    const col = Math.min(5, Math.max(0, n.col))
    let row = n.row
    while (usedSlot.has(row + '|' + col)) row++
    usedSlot.add(row + '|' + col)
    usedLanes.add(row)
    laneOf.set(n.id, row)
    const sub = (n.bot ? n.bot + ' · ' : '') + statusLabel(n.status)
    const node: Record<string, unknown> = {
      id,
      lane: 'lane-' + row,
      col,
      type: 'backend',
      label: n.label,
      sublabel: sub,
      explanation: dagNodeTooltip(n),
    }
    if (n.cost_usd != null && n.cost_usd > 0) node.tag = '≈ $' + n.cost_usd.toFixed(4)
    return node
  })
  const laneRows = Array.from(usedLanes).sort((a, b) => a - b)
  const lanes = laneRows.map((row) => ({
    id: 'lane-' + row,
    label: row === 0 ? 'Argus 工作流' : '并行轨 ' + row,
  }))
  const edges = daggerEdges(dag, idMap, laneOf)
  const slug = plan.slug || info.workflow?.slug || 'workflow'
  return {
    // schema v2：列宽随内容自适应，并行多泳道/长链不会被 fixed-v1 列容量卡死。
    schema_version: 2,
    diagram_type: 'workflow',
    meta: {
      title: '工作流 DAG · ' + slug,
      subtitle: '来自任务冻结计划与执行摘要 · 实线 needs / 虚线 input_from',
      output: 'argus-workflow.workflow.html',
      locale: 'zh-CN',
      feedback_links: false,
    },
    lanes,
    nodes,
    edges,
  }
}

function daggerEdges(
  dag: WorkflowDagModel,
  idMap: Map<string, string>,
  laneOf: Map<string, number>,
): Record<string, unknown>[] {
  const edges: Record<string, unknown>[] = []
  let i = 0
  for (const e of dag.edges) {
    const from = idMap.get(e.from)
    const to = idMap.get(e.to)
    if (!from || !to) continue
    const edge: Record<string, unknown> = {
      id: 'e' + i + '-' + from + '-' + to,
      from,
      to,
      variant: e.kind === 'input_from' ? 'dashed' : 'default',
    }
    const fromLane = laneOf.get(e.from)
    const toLane = laneOf.get(e.to)
    if (fromLane != null && toLane != null && fromLane !== toLane) {
      if (fromLane < toLane) {
        edge.fromSide = 'bottom'
        edge.toSide = 'top'
      } else {
        edge.fromSide = 'top'
        edge.toSide = 'bottom'
      }
    }
    edges.push(edge)
    i++
  }
  return edges
}
