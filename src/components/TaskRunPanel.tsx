/**
 * 执行观测面板（V12 观测工作台 + #24 步骤瀑布图/DAG + Archify Waterfall IR 导出）：
 * GET /tasks/:id/run 的呈现面——Run/Attempt 身份、逐调用实销账聚合、工作流画像
 * 与逐步骤执行瀑布图。纯展示组件，数据由页面拉取。
 */
import { App, Button, Descriptions, Space, Tooltip } from 'antd'
import { DownloadOutlined } from '@ant-design/icons'
import type { TaskRunInfo, WorkflowStepRun } from '../api/client'
import { fmtNum } from '../constants/vocab'
import { t } from '../theme/tokens'
import { MetaLine, Panel } from './Widgets'

/** 用量摘要行：调用数 · 输入→输出 · 缓存命中 · 成本（缺项跳过，全缺返回 —）。 */
export function runUsageLine(u: TaskRunInfo['usage']): string {
  if (!u) return '—'
  const parts: string[] = []
  if (u.calls != null) parts.push(`调用 ${fmtNum(u.calls)}`)
  if (u.input != null || u.output != null) {
    parts.push(`输入 ${fmtNum(u.input ?? null)} → 输出 ${fmtNum(u.output ?? null)}`)
  }
  if (u.cached != null && u.cached > 0) parts.push(`缓存命中 ${fmtNum(u.cached)}`)
  if (u.cost_usd != null && u.cost_usd > 0) parts.push(`≈ $${u.cost_usd.toFixed(4)}`)
  return parts.length > 0 ? parts.join(' · ') : '—'
}

/** Harness 画像行：profile/模式/外部会话/工具调用（全缺返回空串 = 整段不渲染）。 */
export function runHarnessLine(info: TaskRunInfo): string {
  const parts: string[] = []
  if (info.harness_profile) parts.push(`画像 ${info.harness_profile}`)
  if (info.delegated_mode) parts.push(`委派 ${info.delegated_mode}`)
  const hu = info.harness_usage
  if (hu?.external_session) parts.push(`外部会话 ${hu.external_session}`)
  if (hu?.tool_calls != null && hu.tool_calls > 0) parts.push(`工具调用 ${fmtNum(hu.tool_calls)}`)
  return parts.join(' · ')
}

export interface WaterfallRow {
  id: string
  bot: string
  status: string
  durationMS: number
  findings: number
  tokensUsed: number
  costUSD: number
  delegated: boolean
  note: string
  leftPct: number
  widthPct: number
}

export function buildWaterfallRows(steps: WorkflowStepRun[]): WaterfallRow[] {
  if (steps.length === 0) return []
  // 启发式时序排布：无精确绝对开始时间时按 needs 拓扑分层估算并行起止位置，
  // 仅用于前端瀑布可视化；Archify 导出会标注 evidence: 'illustrative'。
  const endMS = new Map<string, number>()
  const rows: WaterfallRow[] = []
  let maxEnd = 1
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i]
    const id = s.ID || `step-${i + 1}`
    const dur = Math.max(1, s.DurationMS ?? 1)
    const start = i === 0 ? 0 : (endMS.get(steps[i - 1].ID || `step-${i}`) ?? 0)
    const end = start + dur
    endMS.set(id, end)
    if (end > maxEnd) maxEnd = end
    rows.push({
      id,
      bot: s.Bot || id,
      status: (s.Status || 'pending').toLowerCase(),
      durationMS: dur,
      findings: s.Findings ?? 0,
      tokensUsed: s.TokensUsed ?? 0,
      costUSD: s.CostUSD ?? 0,
      delegated: Boolean(s.Delegated),
      note: s.Note || '',
      leftPct: 0,
      widthPct: 0,
    })
  }
  return rows.map((r) => {
    const end = endMS.get(r.id) ?? r.durationMS
    const start = Math.max(0, end - r.durationMS)
    return {
      ...r,
      leftPct: (start / maxEnd) * 100,
      widthPct: Math.max(4, (r.durationMS / maxEnd) * 100),
    }
  })
}

/** 导出为符合 waterfall.schema.json v1 的 Archify Waterfall IR。 */
export function buildArchifyWaterfallIR(info: TaskRunInfo): Record<string, unknown> | null {
  const steps = info.workflow_run?.Steps
  if (!steps || steps.length === 0) return null
  const rows = buildWaterfallRows(steps)
  const totalMS = rows.reduce((acc, r) => acc + r.durationMS, 0)
  let cursor = 0
  const spans = rows.map((r) => {
    const uid = `s_${r.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`
    const start = cursor
    cursor += r.durationMS
    const st =
      r.status === 'done' || r.status === 'completed'
        ? 'ok'
        : r.status === 'failed' || r.status === 'error'
          ? 'error'
          : r.status === 'cancelled'
            ? 'cancelled'
            : 'incomplete'
    return {
      id: uid,
      name: r.bot,
      start,
      end: start + r.durationMS,
      duration: r.durationMS,
      status: st,
      service: r.bot,
    }
  })
  return {
    schema_version: 1,
    diagram_type: 'waterfall',
    meta: {
      title: `Workflow Waterfall · ${info.workflow_run?.Slug || info.task_id || 'run'}`,
      subtitle: `共 ${rows.length} 步 · 累计耗时 ${(totalMS / 1000).toFixed(2)}s`,
      locale: 'zh-CN',
      output: 'workflow-waterfall.html',
      evidence: 'illustrative',
      unit: 'ms',
    },
    spans,
  }
}

function barColor(status: string): string {
  if (status === 'done' || status === 'completed') return t.color.success
  if (status === 'failed' || status === 'error') return t.color.danger
  if (status === 'skipped' || status === 'cancelled') return t.color.textSubtle
  return t.color.accent
}

export function TaskRunPanel({ info }: { info: TaskRunInfo }) {
  const { message } = App.useApp()
  const attempts = info.attempts ?? []
  const usageLine = runUsageLine(info.usage)
  const harnessLine = runHarnessLine(info)
  const wfSteps = info.workflow_run?.Steps ?? []
  const rows = buildWaterfallRows(wfSteps)

  const handleExportWaterfall = () => {
    const ir = buildArchifyWaterfallIR(info)
    if (!ir) return
    const blob = new Blob([JSON.stringify(ir, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `argus-waterfall-${(info.task_id || 'run').slice(0, 12)}.archify.json`
    a.click()
    URL.revokeObjectURL(url)
    message.success('已导出 Archify Waterfall IR')
  }

  return (
    <Panel
      className="section"
      title="执行观测"
      extra={
        rows.length > 0 ? (
          <Space size={t.space.sm}>
            <Button size="small" icon={<DownloadOutlined />} onClick={handleExportWaterfall}>
              导出瀑布 IR
            </Button>
          </Space>
        ) : undefined
      }
      bodyStyle={{ paddingTop: 8, paddingBottom: 8 }}
    >
      <Descriptions
        column={{ xs: 1, md: 2 }}
        size="small"
        items={[
          {
            key: 'attempt',
            label: '执行尝试',
            children: (
              <Tooltip
                title={attempts.length > 1 ? `历史 attempt：${attempts.join('、')}` : undefined}
              >
                <span className="mono">
                  {info.attempt_id ?? '—'}
                  {attempts.length > 1 ? `（共 ${attempts.length} 次）` : ''}
                </span>
              </Tooltip>
            ),
          },
          {
            key: 'usage',
            label: '用量账本',
            children: <span className="mono">{usageLine}</span>,
          },
          {
            key: 'trace',
            label: 'Trace',
            children: <span className="mono">{info.trace_id || '—'}</span>,
          },
          {
            key: 'wf',
            label: '工作流',
            children: <span className="mono">{info.workflow_summary || '—'}</span>,
          },
        ].concat(
          harnessLine
            ? [
                {
                  key: 'harness',
                  label: 'Harness',
                  children: <span className="mono">{harnessLine}</span>,
                },
              ]
            : [],
        )}
      />

      {rows.length > 0 && (
        <div
          style={{
            marginTop: t.space.sm,
            paddingTop: t.space.sm,
            borderTop: `1px solid ${t.color.borderMuted}`,
          }}
        >
          <div className="meta-sm" style={{ marginBottom: t.space.xs }}>
            工作流步骤瀑布（共 {rows.length} 步）
          </div>
          <div style={{ display: 'grid', gap: t.space.xs }}>
            {rows.map((r) => (
              <div
                key={r.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(120px, 180px) 1fr auto',
                  alignItems: 'center',
                  gap: t.space.sm,
                }}
              >
                <span
                  className="mono t-xs"
                  style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                  {r.id}
                  {r.delegated ? ' [委派]' : ''}
                </span>
                <div
                  style={{
                    height: 12,
                    borderRadius: t.radius.sm,
                    background: t.color.surfaceMuted,
                    position: 'relative',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: `${r.leftPct}%`,
                      width: `${r.widthPct}%`,
                      background: barColor(r.status),
                      borderRadius: t.radius.sm,
                    }}
                  />
                </div>
                <span className="mono t-xs">
                  {r.durationMS}ms · {r.status}
                  {r.findings > 0 ? ` · ${r.findings} 意见` : ''}
                  {r.costUSD > 0 ? ` · ≈$${r.costUSD.toFixed(4)}` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <MetaLine size="xs">
        用量账本来自逐调用实销记录（不含预算预估）；冻结计划见任务产物，重试不漂移版本口径。
      </MetaLine>
    </Panel>
  )
}
