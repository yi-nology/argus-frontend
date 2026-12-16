/**
 * 执行瀑布图（#24）：按相对时间轴展示 workflow step / attempt / LLM 调用
 * 的起止与状态；悬停展示耗时、Bot、成本与用量。
 */
import type { WaterfallModel, WaterfallKind, WaterfallRow } from './runModel'
import { formatDuration, rowTooltip, statusLabel, statusTone } from './runModel'

const KIND_TEXT: Record<WaterfallKind, string> = {
  step: '步骤',
  attempt: '尝试',
  call: '调用',
}

function kindText(kind: WaterfallKind): string {
  return KIND_TEXT[kind] || kind
}

export function RunWaterfall({ model }: { model: WaterfallModel }) {
  if (!model || model.rows.length === 0) return null
  const total = Math.max(1, model.total_ms)
  return (
    <div className="wf">
      <div className="wf-head meta-sm">
        <span>相对时间轴（0 → {formatDuration(model.total_ms)}）</span>
        <span>
          步骤 {model.step_count} · 尝试 {model.attempt_count} · 调用 {model.call_count}
          {model.calls_total != null && model.calls_total > model.call_count
            ? ' / 共 ' + model.calls_total
            : ''}
        </span>
      </div>
      {model.synthetic ? (
        <div className="wf-note meta-sm">
          部分步骤缺少起止时间戳，按耗时顺序推算位置（仅示意真实相对关系）。
        </div>
      ) : null}
      <div className="wf-list" role="list" aria-label="执行瀑布图">
        {model.rows.map((row) => (
          <WaterfallBar key={row.id} row={row} total={total} />
        ))}
      </div>
    </div>
  )
}

function WaterfallBar({ row, total }: { row: WaterfallRow; total: number }) {
  const left = Math.min(100, (row.start_ms / total) * 100)
  const width = Math.max(1.2, (row.duration_ms / total) * 100)
  const barStyle: { left: string; width?: string } =
    row.kind === 'call' ? { left: left + '%' } : { left: left + '%', width: width + '%' }
  const tone = statusTone(row.status)
  const cls = [
    'wf-bar',
    'wf-tone-' + tone,
    'wf-kind-' + row.kind,
    row.duration_ms === 0 ? 'is-point' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <div className="wf-row" role="listitem" title={rowTooltip(row)}>
      <div className="wf-label">
        <span className={'wf-kind-chip wf-kind-' + row.kind}>{kindText(row.kind)}</span>
        <span className="mono t-xs wf-name">{row.label}</span>
        {row.status ? <span className="meta-sm wf-status">{statusLabel(row.status)}</span> : null}
      </div>
      <div className="wf-track" aria-hidden="true">
        <div className={cls} style={barStyle} />
      </div>
      <div className="wf-meta meta-sm mono">
        {formatDuration(row.duration_ms)}
        {row.cost_usd != null && row.cost_usd > 0 ? ' · $' + row.cost_usd.toFixed(4) : ''}
      </div>
    </div>
  )
}
