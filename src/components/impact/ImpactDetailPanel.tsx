import { Button, Typography } from 'antd'
import type { ImpactSnapshot } from '../../api/impact'
import { SeverityBadge } from '../Widgets'
import { t } from '../../theme/tokens'
import { edgeLabel, kindLabel, type ImpactFlowNode } from './graphModel'

export interface ImpactNeighborRow {
  id: string
  label: string
  rel: string
  dir: 'in' | 'out'
}

export interface ImpactDetailPanelProps {
  snapshot: ImpactSnapshot
  repoMode: boolean
  selectedNode: ImpactFlowNode | null
  neighborRows: ImpactNeighborRow[]
  onClear: () => void
  onSelectNode: (id: string) => void
}

type FuncDiffItem = ImpactFlowNode['data']['funcDiffs'][number]
type FindingItem = ImpactFlowNode['data']['findings'][number]

function NodeFuncDiffItem({ fd }: { fd: FuncDiffItem }) {
  return (
    <div className="impact-fd">
      <div className="t-xs mono">
        <span className="sev sev-info" style={{ marginInlineEnd: t.space.xs }}>
          {fd.status}
        </span>
        {fd.name}
        {fd.sig_same ? ' · 签名未变' : ''}
      </div>
      {fd.before?.signature || fd.after?.signature ? (
        <div className="meta-sm mono" style={{ overflowWrap: 'anywhere' }}>
          {fd.before?.signature ? '- ' + fd.before.signature : ''}
          {fd.before?.signature && fd.after?.signature ? ' ' : ''}
          {fd.after?.signature ? '+ ' + fd.after.signature : ''}
        </div>
      ) : null}
      {(fd.calls_added?.length ?? 0) > 0 ? (
        <div className="meta-sm">新增调用：{fd.calls_added?.join('、')}</div>
      ) : null}
      {(fd.calls_removed?.length ?? 0) > 0 ? (
        <div className="meta-sm">移除调用：{fd.calls_removed?.join('、')}</div>
      ) : null}
    </div>
  )
}

function NodeFindingItem({ finding }: { finding: FindingItem }) {
  return (
    <div className="impact-finding">
      <div className="t-xs">
        <SeverityBadge severity={finding.severity} />{' '}
        <span className="mono">
          {finding.file}
          {finding.line ? ':' + finding.line : ''}
        </span>
        {finding.by ? <span className="meta-sm"> · {finding.by}</span> : null}
      </div>
      <div className="meta-sm" style={{ overflowWrap: 'anywhere' }}>
        {finding.advisory ? '[建议] ' : ''}
        {finding.comment || ''}
      </div>
    </div>
  )
}

function NodeNeighborList({
  rows,
  onSelect,
}: {
  rows: ImpactNeighborRow[]
  onSelect: (id: string) => void
}) {
  return (
    <div className="impact-detail-block">
      <div className="t-xs t-semibold">一跳邻居（{rows.length}）</div>
      {rows.length === 0 ? (
        <div className="meta-sm">该节点无直接相连的边</div>
      ) : (
        rows.map((row) => (
          <button
            key={row.dir + row.id + row.rel}
            type="button"
            className="impact-neighbor-btn"
            onClick={() => onSelect(row.id)}
          >
            <span className="meta-sm">{row.dir === 'out' ? '→' : '←'}</span>{' '}
            <span className="mono t-xs" style={{ overflowWrap: 'anywhere' }}>
              {row.label}
            </span>
            <span className="meta-sm"> · {edgeLabel(row.rel)}</span>
          </button>
        ))
      )}
    </div>
  )
}

function SelectedNodeDetail({
  node,
  neighborRows,
  onClear,
  onSelectNode,
}: {
  node: ImpactFlowNode
  neighborRows: ImpactNeighborRow[]
  onClear: () => void
  onSelectNode: (id: string) => void
}) {
  const { data } = node
  return (
    <div className="impact-side-inner">
      <div className="impact-side-head">
        <span className="sev sev-info">{kindLabel(data.kind)}</span>
        {data.changed ? <span className="sev sev-attention">改动源</span> : null}
        <Button size="small" type="text" style={{ marginLeft: 'auto' }} onClick={onClear}>
          清除
        </Button>
      </div>
      <Typography.Text strong className="mono" style={{ overflowWrap: 'anywhere' }}>
        {data.label}
      </Typography.Text>
      <div className="meta-sm mono" style={{ overflowWrap: 'anywhere' }}>
        {data.nodeId}
      </div>
      {data.pkg ? (
        <div className="impact-detail-block">
          <div className="t-xs t-semibold">包聚合</div>
          <div className="meta-sm">
            文件 {data.pkg.files} · 测试 {data.pkg.tests} · 对外暴露{' '}
            {data.pkg.exposed ? '是' : '否'} · 深度 {data.pkg.depth}
            {data.pkg.direct_change ? ' · 含直接改动' : ''}
          </div>
        </div>
      ) : null}
      {data.detail ? (
        <div className="meta-sm" style={{ overflowWrap: 'anywhere' }}>
          {data.detail}
        </div>
      ) : null}

      {data.funcDiffs.length > 0 ? (
        <div className="impact-detail-block">
          <div className="t-xs t-semibold">函数级变更（{data.funcDiffs.length}）</div>
          {data.funcDiffs.map((fd) => (
            <NodeFuncDiffItem key={`${fd.file || ''}:${fd.name}:${fd.status}`} fd={fd} />
          ))}
        </div>
      ) : null}

      {data.findings.length > 0 ? (
        <div className="impact-detail-block">
          <div className="t-xs t-semibold">审查意见（{data.findings.length}）</div>
          {data.findings.map((finding, i) => (
            <NodeFindingItem key={(finding.fp || '') + i} finding={finding} />
          ))}
        </div>
      ) : null}

      <NodeNeighborList rows={neighborRows} onSelect={onSelectNode} />
    </div>
  )
}

function GraphSummaryView({ snapshot, repoMode }: { snapshot: ImpactSnapshot; repoMode: boolean }) {
  const statsText = snapshot.stats
    ? [
        `文件 ${snapshot.stats.go_files ?? 0}`,
        `包 ${snapshot.stats.packages ?? 0}`,
        snapshot.stats.call_sites ? `调用位 ${snapshot.stats.call_sites}` : '',
        snapshot.stats.took_ms != null ? `耗时 ${snapshot.stats.took_ms}ms` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

  return (
    <div className="impact-side-inner">
      <Typography.Text strong className="t-sm">
        {repoMode ? '仓库代码地图' : '影响面摘要'}
      </Typography.Text>
      <div className="meta-sm">
        {snapshot.risk
          ? `风险 ${snapshot.risk.level || 'unknown'}（${snapshot.risk.score ?? 0} 分）`
          : '点击节点查看一跳邻居、包聚合、函数 diff 与审查意见'}
      </div>
      {(snapshot.risk?.reasons?.length ?? 0) > 0 ? (
        <ul className="impact-reasons">
          {snapshot.risk?.reasons?.map((r, i) => (
            <li key={i} className="meta-sm">
              {r}
            </li>
          ))}
        </ul>
      ) : null}
      {statsText ? <div className="meta-sm">{statsText}</div> : null}
      {(snapshot.changed?.length ?? 0) > 0 ? (
        <div className="meta-sm" style={{ overflowWrap: 'anywhere' }}>
          改动文件：{snapshot.changed?.join('、')}
        </div>
      ) : null}
      {(snapshot.notes?.length ?? 0) > 0 ? (
        <div className="impact-detail-block">
          <div className="t-xs t-semibold">降级/截断注明</div>
          {snapshot.notes?.map((n, i) => (
            <div key={i} className="meta-sm">
              {n}
            </div>
          ))}
        </div>
      ) : null}
      <div className="meta-sm">点击任意节点查看一跳邻居与详情。</div>
    </div>
  )
}

export function ImpactDetailPanel({
  snapshot,
  repoMode,
  selectedNode,
  neighborRows,
  onClear,
  onSelectNode,
}: ImpactDetailPanelProps) {
  return (
    <aside className="impact-side" aria-label="节点详情">
      {selectedNode ? (
        <SelectedNodeDetail
          node={selectedNode}
          neighborRows={neighborRows}
          onClear={onClear}
          onSelectNode={onSelectNode}
        />
      ) : (
        <GraphSummaryView snapshot={snapshot} repoMode={repoMode} />
      )}
    </aside>
  )
}
