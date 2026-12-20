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
import type { ImpactSnapshot } from '../../api/impact'
import {
  buildGraph,
  filterGraph,
  graphFacets,
  neighborIds,
  type ImpactFlowEdge,
  type ImpactFlowNode,
} from './graphModel'
import { ImpactNodeCard } from './ImpactNodeCard'
import { ImpactToolbar } from './ImpactToolbar'
import { ImpactDetailPanel, type ImpactNeighborRow } from './ImpactDetailPanel'

const nodeTypes = { impact: ImpactNodeCard }

export interface ImpactGraphProps {
  snapshot: ImpactSnapshot
  repoMode?: boolean
  height?: number
}

function computeNeighborRows(
  flowEdges: ImpactFlowEdge[],
  flowNodes: ImpactFlowNode[],
  selectedId: string | null,
): ImpactNeighborRow[] {
  if (!selectedId) return []
  const labelById = new Map(flowNodes.map((n) => [n.id, n.data.label] as const))
  const rows: ImpactNeighborRow[] = []
  const seen = new Set<string>()
  for (const e of flowEdges) {
    const row: ImpactNeighborRow | null =
      e.source === selectedId
        ? {
            id: e.target,
            label: labelById.get(e.target) || e.target,
            rel: e.data?.rel || '',
            dir: 'out',
          }
        : e.target === selectedId
          ? {
              id: e.source,
              label: labelById.get(e.source) || e.source,
              rel: e.data?.rel || '',
              dir: 'in',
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
}

function decorateFlowNodes(
  flowNodes: ImpactFlowNode[],
  selectedId: string | null,
  neighbors: Set<string>,
): ImpactFlowNode[] {
  return flowNodes.map((n) => ({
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
  }))
}

function decorateFlowEdges(
  flowEdges: ImpactFlowEdge[],
  selectedId: string | null,
): ImpactFlowEdge[] {
  return flowEdges.map((e) => {
    const active = Boolean(selectedId) && (e.source === selectedId || e.target === selectedId)
    const dim = Boolean(selectedId) && !active
    const cls = [e.className || 'impact-edge', active ? 'is-active' : '', dim ? 'is-dim' : '']
      .filter(Boolean)
      .join(' ')
    return { ...e, selected: active, className: cls }
  })
}

function snapshotIdentityKey(snapshot: ImpactSnapshot): string {
  return [
    snapshot.task_id || '',
    snapshot.platform || '',
    snapshot.owner || '',
    snapshot.repo || '',
    String(snapshot.nodes?.length ?? 0),
    String(snapshot.edges?.length ?? 0),
  ].join('|')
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
  const nextKey = snapshotIdentityKey(snapshot)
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
    () => decorateFlowNodes(flowNodes, selectedId, neighbors),
    [flowNodes, selectedId, neighbors],
  )
  const displayEdges = useMemo(
    () => decorateFlowEdges(flowEdges, selectedId),
    [flowEdges, selectedId],
  )
  const selectedNode = useMemo(
    () => flowNodes.find((n) => n.id === selectedId) ?? null,
    [flowNodes, selectedId],
  )
  const neighborRows = useMemo(
    () => computeNeighborRows(flowEdges, flowNodes, selectedId),
    [flowEdges, flowNodes, selectedId],
  )

  return (
    <div className="impact-graph-shell">
      <ImpactToolbar
        query={query}
        onQueryChange={setQuery}
        nodeKind={nodeKind}
        onNodeKindChange={setNodeKind}
        edgeRel={edgeRel}
        onEdgeRelChange={setEdgeRel}
        onlyChanged={onlyChanged}
        onOnlyChangedChange={setOnlyChanged}
        facets={facets}
        nodeCount={filtered.nodes.length}
        totalNodes={filtered.total}
        edgeCount={filtered.edges.length}
        onFitView={() => void flow.fitView({ padding: 0.2, duration: 200 })}
      />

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
        <ImpactDetailPanel
          snapshot={snapshot}
          repoMode={repoMode}
          selectedNode={selectedNode}
          neighborRows={neighborRows}
          onClear={() => setSelectedId(null)}
          onSelectNode={setSelectedId}
        />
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
