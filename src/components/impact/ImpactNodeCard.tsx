/**
 * 影响面节点卡片（#23）：React Flow 自定义节点——种类徽章 + 改动源 + 函数 diff /
 * 意见计数 + 包聚合摘要；颜色全部走全局 CSS 变量（自动跟随明暗主题）。
 */
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { kindLabel, type ImpactFlowNode } from './graphModel'

export function ImpactNodeCard({ data, selected }: NodeProps<ImpactFlowNode>) {
  const findings = data.findings?.length ?? 0
  const diffs = data.funcDiffs?.length ?? 0
  const cls = [
    'impact-node',
    data.changed ? 'is-changed' : '',
    data.repoMode ? 'is-repo' : '',
    selected ? 'is-selected' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <div className={cls}>
      <Handle type="target" position={Position.Left} className="impact-handle" />
      <div className="impact-node-top">
        <span className="sev sev-info">{kindLabel(data.kind)}</span>
        {data.changed ? <span className="sev sev-attention">改动源</span> : null}
        {diffs > 0 ? <span className="sev sev-low">函数 {diffs}</span> : null}
        {findings > 0 ? <span className="sev sev-high">意见 {findings}</span> : null}
      </div>
      <div className="impact-node-label mono" title={data.label}>
        {data.label}
      </div>
      {data.pkg ? (
        <div className="impact-node-sub">
          {data.pkg.files} 文件 · {data.pkg.tests} 测试
          {data.pkg.exposed ? ' · 暴露' : ''}
        </div>
      ) : data.detail ? (
        <div className="impact-node-sub" title={data.detail}>
          {data.detail}
        </div>
      ) : null}
      <Handle type="source" position={Position.Right} className="impact-handle" />
    </div>
  )
}
