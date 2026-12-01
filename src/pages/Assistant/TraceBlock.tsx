/**
 * TraceBlock —— 取证过程与推理链可折叠卡片（v9.5.0）。
 *
 * - 生成中默认展开：实时显示 Argus 正在调用的工具（中文语义 + 原始工具名 + 耗时）；
 * - 生成结束后自动折叠为一行摘要（如「已完成 · 3 次取证 · 4.2s」），点击可展开回看。
 */
import { useEffect, useState } from 'react'
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  DownOutlined,
  LoadingOutlined,
  RightOutlined,
  ToolOutlined,
} from '@ant-design/icons'
import { t } from '../../theme/tokens'
import type { ToolTraceItem } from './types'

const TOOL_LABELS: Record<string, string> = {
  get_diff: '读取 PR 变更 Diff',
  get_file: '查阅源码文件',
  search_code: '全文检索代码',
  search_sem: '语义检索代码',
  get_trace: '追踪调用链路',
  get_symbol_context: '解析符号上下文',
  search_similar: '检索相似历史问题',
  search_knowledge: '检索知识库',
}

function toolLabel(name: string): string {
  return TOOL_LABELS[name] || `调用工具 ${name}`
}

function fmtDuration(ms?: number): string {
  if (ms === undefined || ms === null || ms < 0) return ''
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

export default function TraceBlock({
  tools,
  reasoning,
  streaming,
  stopped,
}: {
  tools?: ToolTraceItem[]
  reasoning?: string
  streaming?: boolean
  stopped?: boolean
}) {
  const list = tools ?? []
  const hasDetail = list.length > 0 || !!reasoning
  const [expanded, setExpanded] = useState(!!streaming)

  // 生成完成时自动收起，保持回答流清爽；生成开始时展开以便观察进度。
  useEffect(() => {
    setExpanded(!!streaming)
  }, [streaming])

  if (!streaming && !hasDetail) return null

  const totalMs = list.reduce((acc, item) => acc + (item.durationMs ?? 0), 0)
  const failedCount = list.filter((x) => !!x.error).length

  let summaryText = ''
  if (streaming) {
    summaryText =
      list.length > 0
        ? `正在取证分析（已完成 ${list.length} 步${totalMs > 0 ? ` · ${fmtDuration(totalMs)}` : ''}）`
        : '正在查阅审查报告与代码上下文…'
  } else if (stopped) {
    summaryText =
      list.length > 0
        ? `已停止 · 取证 ${list.length} 步${totalMs > 0 ? ` · ${fmtDuration(totalMs)}` : ''}`
        : '已停止生成'
  } else {
    const parts: string[] = []
    if (list.length > 0) parts.push(`${list.length} 次取证`)
    if (totalMs > 0) parts.push(fmtDuration(totalMs))
    if (failedCount > 0) parts.push(`${failedCount} 步降级`)
    if (parts.length === 0 && reasoning) parts.push('含推理过程')
    summaryText = `取证过程 · ${parts.join(' · ')}`
  }

  return (
    <div className="assistant-trace">
      <button
        type="button"
        className="assistant-trace-head"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        {streaming ? (
          <LoadingOutlined style={{ color: t.color.accent }} />
        ) : (
          <ToolOutlined style={{ color: t.color.textMuted }} />
        )}
        <span style={{ flex: 1, minWidth: 0 }}>{summaryText}</span>
        {hasDetail && (expanded ? <DownOutlined /> : <RightOutlined />)}
      </button>

      {expanded && hasDetail && (
        <div className="assistant-trace-body">
          {list.map((step) => (
            <div key={step.id} className="assistant-trace-step">
              {step.error ? (
                <CloseCircleOutlined style={{ color: t.color.attention, flex: 'none' }} />
              ) : (
                <CheckCircleOutlined style={{ color: t.color.success, flex: 'none' }} />
              )}
              <span style={{ flex: 1, minWidth: 0 }}>
                {toolLabel(step.tool)} <span className="mono meta-sm">({step.tool})</span>
                {step.error && (
                  <span className="meta-sm" style={{ color: t.color.attention, marginLeft: 6 }}>
                    {step.error}
                  </span>
                )}
              </span>
              {step.durationMs !== undefined && (
                <span className="mono meta-sm num">{fmtDuration(step.durationMs)}</span>
              )}
            </div>
          ))}
          {reasoning && (
            <div className="assistant-trace-reasoning" aria-label="推理过程">
              {reasoning}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
