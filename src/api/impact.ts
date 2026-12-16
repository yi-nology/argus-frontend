/**
 * 影响面/仓库代码地图数据契约（#23 / #230）：对应 argus-service
 * GET /tasks/:id/impact?format=json 与 GET /repos/map?format=json 的响应。
 * 后端 Snapshot 契约只加不改，这里全部字段可选、缺省安全。
 */

export interface ImpactNode {
  id: string
  kind: string
  label: string
  changed?: boolean
  detail?: string
  depth?: number
}

export interface ImpactEdge {
  from: string
  to: string
  rel: string
}

export interface PkgImpact {
  path: string
  files: number
  tests: number
  exposed: boolean
  depth: number
  direct_change?: boolean
}

export interface ImpactRisk {
  level?: string
  score?: number
  reasons?: string[]
}

export interface ImpactCouple {
  file: string
  other: string
  count: number
}

export interface FuncSnap {
  signature?: string
  calls?: string[]
  lines?: number
  body_hash?: string
}

export interface FuncDiff {
  file: string
  name: string
  status: string
  sig_same?: boolean
  before?: FuncSnap
  after?: FuncSnap
  calls_added?: string[]
  calls_removed?: string[]
}

export interface ImpactFinding {
  file?: string
  line?: number
  severity?: string
  comment?: string
  by?: string
  fp?: string
  advisory?: boolean
  confidence?: number
  chain?: string
  evidence?: string
}

export interface ImpactStats {
  go_files?: number
  packages?: number
  symbols?: number
  call_sites?: number
  caller_source?: string
  commits?: number
  func_diffs?: number
  truncated?: boolean
  took_ms?: number
}

export interface ImpactCompare {
  prev_task_id?: string
  risk_before?: ImpactRisk
  risk_after?: ImpactRisk
  added_nodes?: ImpactNode[]
  removed_nodes?: ImpactNode[]
  added_edges?: ImpactEdge[]
  removed_edges?: ImpactEdge[]
  new_func_diffs?: string[]
  resolved_func_diffs?: string[]
  prev_nodes?: number
  cur_nodes?: number
  prev_edges?: number
  cur_edges?: number
}

export interface ImpactSnapshot {
  version?: number
  generated_at?: string
  risk?: ImpactRisk
  changed?: string[]
  nodes?: ImpactNode[]
  edges?: ImpactEdge[]
  packages?: PkgImpact[]
  coupling?: ImpactCouple[]
  func_diffs?: FuncDiff[]
  stats?: ImpactStats
  stack?: string[]
  notes?: string[]
  // impact JSON 出口附加字段
  task_id?: string
  task_status?: string
  platform?: string
  owner?: string
  repo?: string
  number?: string
  kind?: string
  findings?: ImpactFinding[]
  compare?: ImpactCompare
}
