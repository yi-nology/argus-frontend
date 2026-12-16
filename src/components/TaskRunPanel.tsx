/**
 * 执行观测面板（V12 观测工作台）：GET /tasks/:id/run 的呈现面——Run/Attempt
 * 身份、逐调用实销账聚合、工作流与委派画像。纯展示组件，数据由页面拉取。
 */
import { useMemo, useState } from 'react'
import { Button, Descriptions, Space, Tooltip } from 'antd'
import { DownloadOutlined } from '@ant-design/icons'
import type { TaskRunInfo } from '../api/client'
import { fmtNum } from '../constants/vocab'
import { saveBlob } from './download'
import { MetaLine, Panel } from './Widgets'
import { RunWaterfall } from './workflow/RunWaterfall'
import { WorkflowDag } from './workflow/WorkflowDag'
import {
  buildWaterfall,
  buildWaterfallIR,
  buildWorkflowDag,
  buildWorkflowIR,
  parseWorkflowPlan,
} from './workflow/runModel'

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
  const [exporting, setExporting] = useState<'waterfall' | 'workflow' | null>(null)
  const [exportErr, setExportErr] = useState('')
  const attempts = info.attempts ?? []
  const usageLine = runUsageLine(info.usage)
  const harnessLine = runHarnessLine(info)
  const plan = useMemo(() => parseWorkflowPlan(info.plan_snapshot), [info.plan_snapshot])
  const dag = useMemo(() => buildWorkflowDag(plan, info.workflow), [plan, info.workflow])
  const waterfall = useMemo(() => buildWaterfall(info), [info])
  const waterfallIR = useMemo(() => buildWaterfallIR(info), [info])
  const workflowIR = useMemo(() => buildWorkflowIR(info, plan), [info, plan])

  const exportIR = (kind: 'waterfall' | 'workflow') => {
    const ir = kind === 'waterfall' ? waterfallIR : workflowIR
    if (!ir) return
    setExporting(kind)
    setExportErr('')
    try {
      const name =
        kind === 'waterfall' ? 'argus-task-run.waterfall.json' : 'argus-workflow.workflow.json'
      saveBlob(new Blob([JSON.stringify(ir, null, 2) + '\n'], { type: 'application/json' }), name)
    } catch (e) {
      setExportErr(e instanceof Error ? e.message : '导出失败')
    } finally {
      setExporting(null)
    }
  }

  const extra = (
    <Space size={4} wrap>
      <Tooltip title={waterfallIR ? '导出 Archify Waterfall IR（JSON）' : '暂无瀑布图时间数据'}>
        <Button
          size="small"
          icon={<DownloadOutlined />}
          disabled={!waterfallIR}
          loading={exporting === 'waterfall'}
          onClick={() => exportIR('waterfall')}
        >
          导出 Waterfall IR
        </Button>
      </Tooltip>
      <Tooltip title={workflowIR ? '导出 Archify Workflow IR（JSON）' : '暂无工作流步骤数据'}>
        <Button
          size="small"
          icon={<DownloadOutlined />}
          disabled={!workflowIR}
          loading={exporting === 'workflow'}
          onClick={() => exportIR('workflow')}
        >
          导出 Workflow IR
        </Button>
      </Tooltip>
    </Space>
  )

  return (
    <Panel
      className="section"
      title="执行观测"
      extra={extra}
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
      <MetaLine size="xs">
        用量账本来自逐调用实销记录（不含预算预估）；冻结计划见任务产物，重试不漂移版本口径。
      </MetaLine>
      {exportErr ? (
        <div className="meta-sm" role="alert">
          导出失败：{exportErr}
        </div>
      ) : null}
      {dag.nodes.length > 0 ? (
        <div className="run-obs-block">
          <div className="run-obs-title t-sm t-semibold">工作流 DAG</div>
          <WorkflowDag dag={dag} />
        </div>
      ) : null}
      {waterfall.rows.length > 0 ? (
        <div className="run-obs-block">
          <div className="run-obs-title t-sm t-semibold">执行瀑布图</div>
          <RunWaterfall model={waterfall} />
        </div>
      ) : null}
    </Panel>
  )
}
