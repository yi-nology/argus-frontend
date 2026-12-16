/**
 * 执行观测面板（V12 观测工作台）：GET /tasks/:id/run 的呈现面——Run/Attempt
 * 身份、逐调用实销账聚合、工作流与委派画像。纯展示组件，数据由页面拉取。
 */
import { Descriptions, Tooltip } from 'antd'
import type { TaskRunInfo } from '../api/client'
import { fmtNum } from '../constants/vocab'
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

export function TaskRunPanel({ info }: { info: TaskRunInfo }) {
  const attempts = info.attempts ?? []
  const usageLine = runUsageLine(info.usage)
  const harnessLine = runHarnessLine(info)
  return (
    <Panel className="section" title="执行观测" bodyStyle={{ paddingTop: 8, paddingBottom: 8 }}>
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
      <MetaLine size="xs">
        用量账本来自逐调用实销记录（不含预算预估）；冻结计划见任务产物，重试不漂移版本口径。
      </MetaLine>
    </Panel>
  )
}
