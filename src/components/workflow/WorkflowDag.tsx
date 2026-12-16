/**
 * 工作流 DAG 拓扑（#24）：基于冻结计划的 needs/input_from 依赖分层渲染，
 * 节点着色反映执行状态（完成/失败/跳过/运行中/待执行）；悬停显示详情。
 */
import type { DagNode, WorkflowDagModel } from './runModel'
import { dagNodeTooltip, statusLabel, statusTone } from './runModel'

const NODE_W = 184
const NODE_H = 56
const COL_GAP = 48
const ROW_GAP = 20
const PAD = 10

function truncate(s: string, max: number): string {
  if (s.length <= max) return s
  return s.slice(0, max - 1) + '…'
}

function nodePosition(n: DagNode): { x: number; y: number } {
  return {
    x: PAD + n.col * (NODE_W + COL_GAP),
    y: PAD + n.row * (NODE_H + ROW_GAP),
  }
}

export function WorkflowDag({ dag }: { dag: WorkflowDagModel }) {
  if (!dag || dag.nodes.length === 0) return null
  const pos = new Map<string, { x: number; y: number }>()
  let maxCol = 0
  let maxRow = 0
  for (const n of dag.nodes) {
    pos.set(n.id, nodePosition(n))
    if (n.col > maxCol) maxCol = n.col
    if (n.row > maxRow) maxRow = n.row
  }
  const width = PAD * 2 + (maxCol + 1) * NODE_W + maxCol * COL_GAP
  const height = PAD * 2 + (maxRow + 1) * NODE_H + maxRow * ROW_GAP
  return (
    <div className="wf-dag-wrap">
      <svg
        className="wf-dag"
        width={width}
        height={height}
        viewBox={'0 0 ' + width + ' ' + height}
        role="img"
        aria-label="工作流 DAG 拓扑"
      >
        <defs>
          <marker
            id="wf-dag-arrow"
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
            markerUnits="strokeWidth"
          >
            <path d="M0,0 L8,4 L0,8 Z" className="wf-dag-arrowhead" />
          </marker>
        </defs>
        {dag.edges.map((e) => {
          const a = pos.get(e.from)
          const b = pos.get(e.to)
          if (!a || !b) return null
          const x1 = a.x + NODE_W
          const y1 = a.y + NODE_H / 2
          const x2 = b.x
          const y2 = b.y + NODE_H / 2
          const dx = Math.max(20, (x2 - x1) / 2)
          const d =
            'M ' +
            x1 +
            ' ' +
            y1 +
            ' C ' +
            (x1 + dx) +
            ' ' +
            y1 +
            ', ' +
            (x2 - dx) +
            ' ' +
            y2 +
            ', ' +
            x2 +
            ' ' +
            y2
          return (
            <path
              key={e.id}
              d={d}
              className={'wf-dag-edge' + (e.kind === 'input_from' ? ' is-dashed' : '')}
              markerEnd="url(#wf-dag-arrow)"
            />
          )
        })}
        {dag.nodes.map((n) => {
          const p = pos.get(n.id)
          if (!p) return null
          const tone = statusTone(n.status)
          return (
            <g
              key={n.id}
              className={'wf-dag-node wf-tone-' + tone}
              transform={'translate(' + p.x + ',' + p.y + ')'}
            >
              <title>{dagNodeTooltip(n)}</title>
              <rect width={NODE_W} height={NODE_H} rx="8" className="wf-dag-node-box" />
              <text x="12" y="22" className="wf-dag-node-title">
                {truncate(n.label, 22)}
              </text>
              <text x="12" y="40" className="wf-dag-node-sub">
                {truncate((n.bot ? n.bot + ' · ' : '') + statusLabel(n.status), 28)}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
