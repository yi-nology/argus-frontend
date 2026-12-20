import { Button, Input, Select, Space, Switch, Tooltip } from 'antd'
import { AimOutlined, SearchOutlined } from '@ant-design/icons'
import { t } from '../../theme/tokens'
import { edgeLabel, graphFacets, kindLabel } from './graphModel'

export type ImpactGraphFacets = ReturnType<typeof graphFacets>

export interface ImpactToolbarProps {
  query: string
  onQueryChange: (value: string) => void
  nodeKind: string
  onNodeKindChange: (value: string) => void
  edgeRel: string
  onEdgeRelChange: (value: string) => void
  onlyChanged: boolean
  onOnlyChangedChange: (checked: boolean) => void
  facets: ImpactGraphFacets
  nodeCount: number
  totalNodes: number
  edgeCount: number
  onFitView: () => void
}

export function ImpactToolbar({
  query,
  onQueryChange,
  nodeKind,
  onNodeKindChange,
  edgeRel,
  onEdgeRelChange,
  onlyChanged,
  onOnlyChangedChange,
  facets,
  nodeCount,
  totalNodes,
  edgeCount,
  onFitView,
}: ImpactToolbarProps) {
  const kindOpts = [
    { value: 'all', label: '全部类型' },
    ...facets.kinds.map((k) => ({ value: k, label: kindLabel(k) })),
  ]
  const relOpts = [
    { value: 'all', label: '全部关系' },
    ...facets.rels.map((r) => ({ value: r, label: edgeLabel(r) })),
  ]

  return (
    <div className="impact-graph-toolbar">
      <Input
        size="small"
        allowClear
        prefix={<SearchOutlined />}
        placeholder="搜索节点（标签/路径）"
        aria-label="搜索节点（标签/路径）"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        style={{ width: 200 }}
      />
      <Select
        size="small"
        value={nodeKind}
        onChange={onNodeKindChange}
        options={kindOpts}
        style={{ width: 120 }}
        aria-label="按节点类型过滤"
      />
      <Select
        size="small"
        value={edgeRel}
        onChange={onEdgeRelChange}
        options={relOpts}
        style={{ width: 140 }}
        aria-label="按边关系过滤"
      />
      <Space size={t.space.xs}>
        <Switch
          size="small"
          checked={onlyChanged}
          onChange={onOnlyChangedChange}
          aria-label="只看改动节点"
        />
        <span className="meta-sm">只看改动</span>
      </Space>
      <span className="meta-sm" style={{ marginLeft: 'auto' }}>
        显示 {nodeCount} / {totalNodes} 节点 · {edgeCount} 边
      </span>
      <Tooltip title="一键回正（fit view）">
        <Button size="small" icon={<AimOutlined />} onClick={onFitView} aria-label="一键回正">
          回正
        </Button>
      </Tooltip>
    </div>
  )
}
