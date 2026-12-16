/**
 * 交互式影响面图 / 仓库代码地图（#23）：@xyflow/react + dagre。
 *
 * - 节点按「改动源 → 受影响包/文件/符号/资源 → 测试」自动分层布局；
 * - 缩放/拖拽/一键回正/搜索/按节点种类/边关系/只看改动过滤；
 * - 点击节点高亮一跳邻居并在侧栏展示详情（包聚合/函数 diff before-after/findings）；
 * - 颜色全部走 CSS 变量，随控制台明暗主题联动。
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Button, Input, Select, Space, Switch, Tooltip, Typography } from 'antd'
import { AimOutlined, SearchOutlined } from '@ant-design/icons'
import type { ImpactSnapshot } from '../../api/impact'
import { SeverityBadge } from '../Widgets'
import { t } from '../../theme/tokens'
import {
  buildGraph,
  edgeLabel,
  filterGraph,
  graphFacets,
  kindLabel,
  neighborIds,
  type ImpactFlowEdge,
  type ImpactFlowNode,
} from './graphModel'
import { ImpactNodeCard } from './ImpactNodeCard'

const nodeTypes = { impact: ImpactNodeCard }

export interface ImpactGraphProps {
  snapshot: ImpactSnapshot
  repoMode?: boolean
  height?: number
}

function ImpactGraphInner({ snapshot, repoMode = false, height = 440 }: ImpactGraphProps) {
  const flow = useReactFlow()
  const model = useMemo(() => buildGraph(snapshot, repoMode), [snapshot, repoMode])
  const facets = useMemo(() => graphFacets(snapshot), [snapshot])
  const [query, setQuery] = useState('')
  const [nodeKind, setNodeKind] = useState('all')
  const [edgeRel, setEdgeRel] = useState('all')
  const [onlyChanged, setOnlyChanged] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const filtered = useMemo(
    () => filterGraph(model, { query, nodeKind, edgeRel, onlyChanged }),
    [model, query, nodeKind, edgeRel, onlyChanged],
  )
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<ImpactFlowNode>(filtered.nodes)
  const [flowEdges, setFlowEdges, onEdgesChange] = useEdgesState<ImpactFlowEdge>(filtered.edges)

  useEffect(() => {
    setFlowNodes(filtered.nodes)
    setFlowEdges(filtered.edges)
  }, [filtered, setFlowNodes, setFlowEdges])

  const snapshotKey = useRef('')
  const nextKey = [
    snapshot.task_id || '',
    snapshot.platform || '',
    snapshot.owner || '',
    snapshot.repo || '',
    String(snapshot.nodes?.length ?? 0),
    String(snapshot.edges?.length ?? 0),
  ].join('|')
  useEffect(() => {
    if (snapshotKey.current === nextKey) return
    snapshotKey.current = nextKey
    const timer = setTimeout(() => {
      void flow.fitView({ padding: 0.2, duration: 200 })
    }, 60)
    return () => clearTimeout(timer)
  }, [nextKey, flow])

  const neighbors = useMemo(() => neighborIds(flowEdges, selectedId), [flowEdges, selectedId])
  const displayNodes = useMemo(
    () =>
      flowNodes.map((n) => ({
        ...n,
        className: [
          'impact-flow-node',
          n.data.changed ? 'is-changed' : '',
          selectedId === n.id ? 'is-selected' : '',
          selectedId && neighbors.has(n.id) && selectedId !== n.id ? 'is-neighbor' : '',
          selectedId && !neighbors.has(n.id) ? 'is-dim' : '',
        ]
          .filter(Boolean)
          .join(' '),
      })),
    [flowNodes, selectedId, neighbors],
  )
  const displayEdges = useMemo(() => {
    return flowEdges.map((e) => {
      const active = Boolean(selectedId) && (e.source === selectedId || e.target === selectedId)
      const dim = Boolean(selectedId) && !active
      const cls = [e.className || 'impact-edge', active ? 'is-active' : '', dim ? 'is-dim' : '']
        .filter(Boolean)
        .join(' ')
      return { ...e, selected: active, className: cls }
    })
  }, [flowEdges, selectedId])

  const selectedNode = useMemo(
    () => flowNodes.find((n) => n.id === selectedId) ?? null,
    [flowNodes, selectedId],
  )
  const neighborRows = useMemo(() => {
    if (!selectedId) return []
    const labelById = new Map(flowNodes.map((n) => [n.id, n.data.label] as const))
    const rows: { id: string; label: string; rel: string; dir: 'in' | 'out' }[] = []
    const seen = new Set<string>()
    for (const e of flowEdges) {
      const row =
        e.source === selectedId
          ? {
              id: e.target,
              label: labelById.get(e.target) || e.target,
              rel: e.data?.rel || '',
              dir: 'out' as const,
            }
          : e.target === selectedId
            ? {
                id: e.source,
                label: labelById.get(e.source) || e.source,
                rel: e.data?.rel || '',
                dir: 'in' as const,
              }
            : null
      if (!row) continue
      const key = row.dir + '|' + row.id + '|' + row.rel
      if (seen.has(key)) continue
      seen.add(key)
      rows.push(row)
    }
    rows.sort((a, b) => (a.label + a.rel).localeCompare(b.label + b.rel))
    return rows
  }, [flowEdges, flowNodes, selectedId])

  const kindOpts = [
    { value: 'all', label: '全部类型' },
    ...facets.kinds.map((k) => ({ value: k, label: kindLabel(k) })),
  ]
  const relOpts = [
    { value: 'all', label: '全部关系' },
    ...facets.rels.map((r) => ({ value: r, label: edgeLabel(r) })),
  ]

  return (
    <div className="impact-graph-shell">
      <div className="impact-graph-toolbar">
        <Input
          size="small"
          allowClear
          prefix={<SearchOutlined />}
          placeholder="搜索节点（标签/路径）"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ width: 200 }}
        />
        <Select
          size="small"
          value={nodeKind}
          onChange={setNodeKind}
          options={kindOpts}
          style={{ width: 120 }}
          aria-label="按节点类型过滤"
        />
        <Select
          size="small"
          value={edgeRel}
          onChange={setEdgeRel}
          options={relOpts}
          style={{ width: 140 }}
          aria-label="按边关系过滤"
        />
        <Space size={t.space.xs}>
          <Switch
            size="small"
            checked={onlyChanged}
            onChange={setOnlyChanged}
            aria-label="只看改动节点"
          />
          <span className="meta-sm">只看改动</span>
        </Space>
        <span className="meta-sm" style={{ marginLeft: 'auto' }}>
          显示 {filtered.nodes.length} / {filtered.total} 节点 · {filtered.edges.length} 边
        </span>
        <Tooltip title="一键回正（fit view）">
          <Button
            size="small"
            icon={<AimOutlined />}
            onClick={() => void flow.fitView({ padding: 0.2, duration: 200 })}
            aria-label="一键回正"
          >
            回正
          </Button>
        </Tooltip>
      </div>

      <div className="impact-graph-body" style={{ height }}>
        <div className="impact-flow">
          <ReactFlow
            nodes={displayNodes}
            edges={displayEdges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={(_, node) => setSelectedId(node.id)}
            onPaneClick={() => setSelectedId(null)}
            fitView
            minZoom={0.2}
            maxZoom={1.8}
            nodesConnectable={false}
            proOptions={{ hideAttribution: false }}
          >
            <Background gap={18} size={1} />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
        <aside className="impact-side" aria-label="节点详情">
          {selectedNode ? (
            <div className="impact-side-inner">
              <div className="impact-side-head">
                <span className="sev sev-info">{kindLabel(selectedNode.data.kind)}</span>
                {selectedNode.data.changed ? (
                  <span className="sev sev-attention">改动源</span>
                ) : null}
                <Button
                  size="small"
                  type="text"
                  style={{ marginLeft: 'auto' }}
                  onClick={() => setSelectedId(null)}
                >
                  清除
                </Button>
              </div>
              <Typography.Text strong className="mono" style={{ overflowWrap: 'anywhere' }}>
                {selectedNode.data.label}
              </Typography.Text>
              <div className="meta-sm mono" style={{ overflowWrap: 'anywhere' }}>
                {selectedNode.data.nodeId}
              </div>
              {selectedNode.data.pkg ? (
                <div className="impact-detail-block">
                  <div className="t-xs t-semibold">包聚合</div>
                  <div className="meta-sm">
                    文件 {selectedNode.data.pkg.files} · 测试 {selectedNode.data.pkg.tests} ·
                    对外暴露 {selectedNode.data.pkg.exposed ? '是' : '否'} · 深度{' '}
                    {selectedNode.data.pkg.depth}
                    {selectedNode.data.pkg.direct_change ? ' · 含直接改动' : ''}
                  </div>
                </div>
              ) : null}
              {selectedNode.data.detail ? (
                <div className="meta-sm" style={{ overflowWrap: 'anywhere' }}>
                  {selectedNode.data.detail}
                </div>
              ) : null}

              {selectedNode.data.funcDiffs.length > 0 ? (
                <div className="impact-detail-block">
                  <div className="t-xs t-semibold">
                    函数级变更（{selectedNode.data.funcDiffs.length}）
                  </div>
                  {selectedNode.data.funcDiffs.map((fd) => (
                    <div key={fd.name + fd.status} className="impact-fd">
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
                  ))}
                </div>
              ) : null}

              {selectedNode.data.findings.length > 0 ? (
                <div className="impact-detail-block">
                  <div className="t-xs t-semibold">
                    审查意见（{selectedNode.data.findings.length}）
                  </div>
                  {selectedNode.data.findings.map((f, i) => (
                    <div key={(f.fp || '') + i} className="impact-finding">
                      <div className="t-xs">
                        <SeverityBadge severity={f.severity} />{' '}
                        <span className="mono">
                          {f.file}
                          {f.line ? ':' + f.line : ''}
                        </span>
                        {f.by ? <span className="meta-sm"> · {f.by}</span> : null}
                      </div>
                      <div className="meta-sm" style={{ overflowWrap: 'anywhere' }}>
                        {f.advisory ? '[建议] ' : ''}
                        {f.comment || ''}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="impact-detail-block">
                <div className="t-xs t-semibold">一跳邻居（{neighborRows.length}）</div>
                {neighborRows.length === 0 ? (
                  <div className="meta-sm">该节点无直接相连的边</div>
                ) : (
                  neighborRows.map((row) => (
                    <button
                      key={row.dir + row.id + row.rel}
                      type="button"
                      className="impact-neighbor-btn"
                      onClick={() => setSelectedId(row.id)}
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
            </div>
          ) : (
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
              {snapshot.stats ? (
                <div className="meta-sm">
                  文件 {snapshot.stats.go_files ?? 0} · 包 {snapshot.stats.packages ?? 0}
                  {snapshot.stats.call_sites ? ' · 调用位 ' + snapshot.stats.call_sites : ''}
                  {snapshot.stats.took_ms != null ? ' · 耗时 ' + snapshot.stats.took_ms + 'ms' : ''}
                </div>
              ) : null}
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
          )}
        </aside>
      </div>
    </div>
  )
}

export default function ImpactGraph(props: ImpactGraphProps) {
  return (
    <ReactFlowProvider>
      <ImpactGraphInner {...props} />
    </ReactFlowProvider>
  )
}
