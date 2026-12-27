/**
 * argus-service API 客户端（TypeScript）。
 * 信封 {code,data,message,trace_id}；Bearer 会话/静态 token。
 */

import type { ImpactSnapshot } from './impact'

const API_BASE = (
  typeof __ARGUS_API_BASE__ !== 'undefined' && __ARGUS_API_BASE__ ? __ARGUS_API_BASE__ : '/api'
).replace(/\/$/, '')

const TOKEN_KEY = 'argus.token'
const USER_KEY = 'argus.user'

export interface PermissionBits {
  read_repository?: boolean
  request_review?: boolean
  decide_review?: boolean
  apply_fix?: boolean
  merge_pr?: boolean
  read_audit?: boolean
  manage_membership?: boolean
  manage_instance?: boolean
}

export interface Me {
  username: string
  role: string
  scope: string
  tenant?: string
  permissions?: PermissionBits
  user_id?: string
}

export interface LoginRes {
  token: string
  username: string
  role: string
  scope: string
  expires_at: number
}

export interface TaskRow {
  id?: string
  task_id?: string
  kind?: string
  platform?: string
  owner?: string
  repo?: string
  number?: string
  status?: string
  verdict?: string
  fix_status?: string
  head_sha?: string
  created_at?: string
  updated_at?: string
  report?: string
  tokens_used?: number
  /** 回帖结果（v8.5.0）：posted | throttled | stale（结果过期未回帖）| 空（未达回帖出口）。 */
  reply_state?: string
  /** 终态原因（failed 错误摘要 / stale 过期解释；v9.9.1 详情页解释性文案单源）。 */
  fail_reason?: string
  /** 按仓回复控制静默条数（v8.5.0）：floor/cap 分列。 */
  silenced_floor?: number
  silenced_cap?: number
}

/** 工作流单步执行摘要（#24：/tasks/:id/run 的 result_json.workflow.steps）。 */
export interface WorkflowStepInfo {
  id: string
  bot?: string
  version?: number
  mode?: string
  status?: string
  findings?: number
  duration_ms?: number
  started_at_ms?: number
  ended_at_ms?: number
  delegated?: boolean
  tokens_used?: number
  cost_usd?: number
  note?: string
}

/** 工作流执行摘要（#24）。 */
export interface WorkflowRunInfo {
  slug?: string
  version?: number
  steps?: WorkflowStepInfo[]
}

/** 单 attempt 用量时间跨度（#24：瀑布图 attempt 泳道）。 */
export interface AttemptSpan {
  attempt_id?: string
  started_at_ms?: number
  ended_at_ms?: number
  calls?: number
  input?: number
  output?: number
  cached?: number
  cost_usd?: number
}

/** 逐调用用量事件（#24：瀑布图调用泳道；末 200 条）。 */
export interface CallEvent {
  at_ms?: number
  attempt_id?: string
  provider?: string
  model?: string
  input?: number
  output?: number
  cached?: number
  cost_usd?: number
}

/** 外部 Harness 自报用量（envelope usage 块）。 */
export interface HarnessUsageReported {
  reported?: boolean
  input_tokens?: number
  output_tokens?: number
  tool_calls?: number
  external_session?: string
}

/**
 * 统一执行观测读面（GET /tasks/:id/run；V12 观测工作台）：Run/Attempt 身份、
 * 用量账本聚合、冻结计划与工作流/委派画像。best-effort 消费方按可选字段渲染。
 */
export interface TaskRunInfo {
  task_id?: string
  kind?: string
  status?: string
  verdict?: string
  tokens_used?: number
  head_sha?: string
  trace_id?: string
  /** 最新 attempt（usage_events 保序去重末位；artifact 兜底）。 */
  attempt_id?: string
  /** 全部 attempt（首现序）。 */
  attempts?: string[]
  /** 逐调用实销账聚合（usage_events；不含预算预估）。 */
  usage?: {
    calls?: number
    input?: number
    output?: number
    cached?: number
    cost_usd?: number
  }
  workflow_slug?: string
  workflow_version?: string
  workflow_summary?: string
  delegated_mode?: string
  harness_usage?: HarnessUsageReported
  harness_profile?: string
  /** ReviewPlanSnapshot 冻结计划（workflow/bot/profile 版本口径）。 */
  plan_snapshot?: Record<string, unknown>
  /** 任务创建/更新时间（unix 秒；#24）。 */
  created_at?: number
  updated_at?: number
  /** 工作流步骤执行摘要（步骤状态/耗时/成本/起止时间；#24）。 */
  workflow?: WorkflowRunInfo
  /** attempt 级起止跨度（#24 瀑布图数据面）。 */
  attempt_spans?: AttemptSpan[]
  /** 逐调用事件（末 200 条；#24 瀑布图数据面）。 */
  call_events?: CallEvent[]
  /** 调用事件总数（超出 call_events 上限时存在；#24）。 */
  call_events_total?: number
}

/**
 * 统一将后端 unix 秒时间戳转为带 Z 的完整 ISO-8601 UTC 串，交由 dayjs 按浏览器本地时区渲染
 * （修复此前截掉尾 Z 导致国内时区静默早 8 小时的缺陷）。
 */
export function tsText(v: unknown): string | undefined {
  if (typeof v === 'number' && v > 0) {
    return new Date(v * 1000).toISOString()
  }
  if (typeof v === 'string' && v !== '') return v
  return undefined
}

/** 服务端任务行的线上形态：thrift camelCase 与 snake_case 混流，边界处归一。 */
type WireTask = {
  taskId?: string
  task_id?: string
  id?: string
  createdAt?: string | number
  created_at?: string | number
  updatedAt?: string | number
  updated_at?: string | number
  headSha?: string
  head_sha?: string
  fixStatus?: string
  fix_status?: string
  tokensUsed?: number
  tokens_used?: number
  replyState?: string
  reply_state?: string
  failReason?: string
  fail_reason?: string
  silencedFloor?: number
  silenced_floor?: number
  silencedCap?: number
  silenced_cap?: number
} & Partial<TaskRow>

function normalizeTask(raw: WireTask | null | undefined): TaskRow {
  if (!raw) return (raw ?? {}) as TaskRow
  const id = raw.taskId ?? raw.task_id ?? raw.id
  const created = tsText(raw.createdAt ?? raw.created_at)
  return {
    ...raw,
    id,
    task_id: id,
    head_sha: raw.headSha ?? raw.head_sha,
    created_at: created,
    updated_at: tsText(raw.updatedAt ?? raw.updated_at) ?? created,
    fix_status: raw.fixStatus ?? raw.fix_status,
    tokens_used: raw.tokensUsed ?? raw.tokens_used,
    reply_state: raw.replyState ?? raw.reply_state,
    fail_reason: raw.failReason ?? raw.fail_reason,
    silenced_floor: raw.silencedFloor ?? raw.silenced_floor,
    silenced_cap: raw.silencedCap ?? raw.silenced_cap,
  }
}

/** 意见治理行（GET /findings；finding_prints 跨 PR 视图）。 */
export interface FindingRow {
  platform: string
  owner: string
  repo: string
  number: string
  fingerprint: string
  file?: string
  line?: number
  severity?: string
  comment?: string
  status?: string
  plugin?: string
  times_seen?: number
  regret_count?: number
  first_seen_at?: number
  last_seen_at?: number
  /** 增量重审（G1）：open=本轮复现 / stale=本轮未复现（待人工确认，不等于已修复）。 */
  staleness?: string
  /** 最近一次复现该意见的审查轮 head SHA。 */
  anchor_sha?: string
}

/** 按仓聚合（storage.RepoStats；GET /stats/overview 的 repos[] 行）。 */
/** GET /findings 的计数块。 */
export interface FindingCounts {
  total: number
  open: number
  suppressed: number
  /** 增量重审（G1）：本轮未复现、待人工确认的条数。 */
  stale?: number
}

export interface RepoStatsRow {
  platform: string
  owner: string
  repo: string
  tasks_done: number
  verdict_approve: number
  verdict_comment: number
  verdict_request_changes: number
  tokens_used: number
  findings_suppressed: number
  reply_throttled: number
  silenced_floor: number
  silenced_cap: number
}

/** GET /stats/overview（service_impl_core.go 聚合面）。 */
export interface StatsOverview {
  window_days: number
  generated_at: string
  repos: RepoStatsRow[]
  repo_count: number
  tasks_done: number
  verdicts: { approve: number; comment: number; request_changes: number }
  tokens_used: number
  findings_suppressed: number
  reply_throttled: number
  silenced_floor: number
  silenced_cap: number
}

/** 月度 token 账本行（storage.RepoTokenUsage）。 */
export interface RepoTokenUsage {
  platform: string
  owner: string
  repo: string
  tokens: number
  tasks: number
}

/** GET /usage/monthly（三账本：quota=done / real=实销 / reserved=在途预留）。 */
export interface UsageMonthly {
  month: string
  total: number
  budget: number
  repos: RepoTokenUsage[]
  real_total: number
  real_budget: number
  real_repos: RepoTokenUsage[]
  reserved_total: number
  reserved_repos: RepoTokenUsage[]
}

/** 成本与配额·仓库维度行（GET /usage/cost；三账 + 成本 + 预算参数）。 */
export interface CostRepoRow {
  platform: string
  owner: string
  repo: string
  tasks: number
  quota_tokens: number
  real_tokens: number
  reserved_tokens: number
  cost_usd: number
  calls: number
  quota_budget: number
  real_budget: number
}

/** 成本与配额·Bot 维度行（多 Bot 任务按 wf_step 成本权重分摊三账）。 */
export interface CostBotRow {
  slug: string
  tasks: number
  quota_tokens: number
  real_tokens: number
  reserved_tokens: number
  cost_usd: number
  calls: number
}

/** 成本与配额·工作流步骤维度行（wf_step 成本归因 + 三账分摊）。 */
export interface CostStepRow {
  workflow: string
  workflow_version: number
  step: string
  bot: string
  runs: number
  completed: number
  failed: number
  skipped: number
  duration_ms: number
  step_tokens_used: number
  step_cost_usd: number
  quota_tokens: number
  real_tokens: number
  reserved_tokens: number
  calls: number
}

/** GET /usage/cost（按仓库 / Bot / 工作流步骤展示成本与预算占用）。 */
export interface UsageCost {
  month: string
  quota_budget: number
  real_budget: number
  quota_total: number
  real_total: number
  reserved_total: number
  cost_usd: number
  calls: number
  repos: CostRepoRow[]
  bots: CostBotRow[]
  workflow_steps: CostStepRow[]
}

export interface GateCheck {
  code: string
  ok: boolean
  message: string
}

export interface MergeEligibility {
  eligible: boolean
  head_sha?: string
  merge_status?: string
  review_task_id?: string
  review_verdict?: string
  ci_status?: string
  blocking_findings: number
  checks: GateCheck[]
}

/** GET /system/info：前后端版本口径 + 运行时占用 + 依赖健康（v9.11.0）。 */
export interface SystemInfo {
  version: string
  build_commit?: string
  build_branch?: string
  build_time?: string
  start_time?: string
  uptime?: string
  frontend?: { note?: string }
  usage?: {
    work_root?: string
    work_bytes?: number
    work_files?: number
    work_human?: string
    work_note?: string
    data_root?: string
    data_bytes?: number
    data_files?: number
    data_human?: string
    data_note?: string
    heap_in_use?: number
    heap_human?: string
    sys_memory?: number
    sys_human?: string
    gc_num?: number
    goroutines?: number
  }
  runtime?: {
    go_version?: string
    os?: string
    arch?: string
    num_cpu?: number
  }
  deps?: { db?: string; llm?: string }
}

/** GET /console/merge-decision-basis：评论/回复/意见处置聚合（人类辅助合并决策）。 */
export interface MergeDecisionBasis {
  platform: string
  owner: string
  repo: string
  number: string
  review_task_id?: string
  review_verdict?: string
  counts: {
    total: number
    open: number
    suppressed: number
    ignored: number
    addressed: number
    stale: number
    blocking_open: number
    non_blocking_open: number
  }
  findings: {
    fingerprint: string
    file: string
    line: number
    severity: string
    comment: string
    status: string
    staleness: string
    resolution: string
    plugin: string
    times_seen: number
    human_disposition: string
    first_seen_at: number
    last_seen_at: number
  }[]
  human_signals: {
    kind: string
    fingerprint?: string
    summary: string
    at?: number
  }[]
  qa_turns: { question: string; answer: string; at: number }[]
  advice: string
}

export interface FixTicket {
  id: string
  platform: string
  owner: string
  repo: string
  number: string
  head_sha?: string
  print?: string
  file?: string
  severity?: string
  status: string
  reason?: string
  created_at: number
  decided_at?: number
}

/** 受控推送就绪态预览（GET /fix-push/preview）。 */
export interface FixPushPreview {
  task_id?: string
  head_sha?: string
  fix_status?: string
  ready: boolean
  message: string
  pending_approvals: number
  mode?: string
}

/** 受控推送确认结果（POST /fix-push/confirm）。 */
export interface FixPushResult {
  status: string
  message: string
  task_id?: string
  head_sha?: string
  fix_status?: string
}

/** 实例成员（GET /auth/members，admin 面，无凭证字段）。 */
export interface MemberRow {
  username: string
  role: string
  disabled?: boolean
  created_at?: number
  updated_at?: number
}

/** 审计日志条目（GET /console/audits，admin / auditor 面）。 */
export interface AuditEntry {
  id: number
  action: string
  tenant: string
  operator: string
  operator_role?: string
  operator_fp?: string
  client_ip?: string
  user_agent?: string
  detail: string
  created_at: number
}

export interface AuditListRes {
  entries: AuditEntry[]
  has_more: boolean
  next_before_id: number
}

/** 仓库 PR/MR 行（GET /repos/crs，v8.8.1；平台 ChangeRequest 面）。 */
export interface RepoCR {
  number: string
  title: string
  state?: string
  draft?: boolean
  source_branch?: string
  target_branch?: string
  author?: string
  head_sha?: string
  web_url?: string
}

/** 仓库分支清单（GET /repos/branches，v8.8.0；平台 SDK 分支面）。 */
export interface RepoBranches {
  default_branch?: string
  branches: string[]
}

/** 邀请历史行（GET /auth/invites/history，v8.8.2；无 token 字段）。 */
export interface InviteRow {
  invite_id: string
  role: string
  status: string
  username?: string
  created_by?: string
  created_at?: number
  expires_at?: number
  used_at?: number
}

/** 插件清单行（GET /agents；kind/protocol 为 IDL 枚举数值）。 */
export interface AgentManifest {
  name: string
  kind?: number
  skills?: string[]
  /** 生效值（装配 ∧ 覆盖；v9.4.0 起含控制台覆盖层）。 */
  enabled: boolean
  cost?: string
  timeoutMs?: number
  version?: string
  protocol?: number
  needs?: string[]
  triggerPaths?: string[]
  triggerLabels?: string[]
  /** 覆盖层值（无覆盖行省略；v9.4.0 /agents 能力开关）。 */
  override?: boolean
  /** 装配期不可用原因（可用插件省略；开关置灰依据）。 */
  unavailableReason?: string
}

/** ReviewBot 配置 schema v1（POST/PUT /bots 的原始 JSON body）。 */
export interface BotConfig {
  schema_version: string
  slug: string
  name: string
  description?: string
  role: string
  harness: string
  execution_mode?: string
  gate_mode?: string
  instructions?: string
  skill_refs?: string[]
  triggers?: { paths?: string[]; labels?: string[]; events?: string[]; match?: string }
  execution?: { timeout_seconds?: number; sandbox?: string; max_review_n?: number }
  model?: string
  /** 引用 HarnessProfile slug（V13.3）：非空时执行画像以 profile 为准。 */
  harness_profile?: string
}

/** ReviewBot 服务端投影（状态/版本由服务端维护）。 */
export interface ReviewBot extends BotConfig {
  id: string
  status: string
  current_version: number
  dirty: boolean
  created_by?: string
  updated_by?: string
  created_at?: number
  updated_at?: number
}

export interface ReviewBotVersion {
  version: number
  note?: string
  config_json?: string
  created_by?: string
  created_at?: number
}

export interface ReviewBotBinding {
  id: string
  bot_id: string
  platform: string
  owner: string
  repo: string
  enabled: boolean
  priority: number
  created_at?: number
}

export interface BotTemplate {
  key: string
  name: string
  description?: string
  role: string
  gate_mode: string
  instructions?: string
  skill_refs?: string[]
  triggers?: { paths?: string[]; labels?: string[]; events?: string[]; match?: string }
}

/** —— V13 Review Workflow Studio —— */

/** 步骤条件（V13-c：match=all|any + min_impact_risk 影响面风险下限）。 */
export interface WorkflowWhen {
  paths?: string[]
  labels?: string[]
  events?: string[]
  match?: string
  min_impact_risk?: string
}

export interface WorkflowStep {
  id: string
  bot: string
  /** 0/缺省 = 跟随 Bot current_version。 */
  bot_version?: number
  mode?: string
  needs?: string[]
  /** 仅 cross_review：读取哪些步骤的 findings。 */
  input_from?: string[]
  when?: WorkflowWhen
}

export interface WorkflowLimits {
  max_parallel?: number
  /** 单步 token 预算（V13-c；0/缺省 = 不限制）。 */
  max_tokens_per_step?: number
}

/** Workflow 配置 schema v1（POST/PUT /workflows 的原始 JSON body）。 */
export interface WorkflowConfig {
  schema_version: string
  slug: string
  name: string
  description?: string
  steps: WorkflowStep[]
  limits?: WorkflowLimits
}

/** Workflow 服务端投影（状态/版本由服务端维护）。 */
export interface ReviewWorkflow {
  id: string
  slug: string
  name: string
  description?: string
  status: string
  schema_version: string
  current_version: number
  dirty: boolean
  config_json?: string
  created_by?: string
  updated_by?: string
  created_at?: number
  updated_at?: number
}

export interface ReviewWorkflowVersion {
  id: string
  workflow_id: string
  version: number
  note?: string
  config_json?: string
  created_by?: string
  created_at?: number
}

export interface ReviewWorkflowBinding {
  id: string
  workflow_id: string
  platform: string
  owner: string
  repo: string
  enabled: boolean
  priority: number
  created_by?: string
  created_at?: number
}

export interface WorkflowTemplate {
  slug: string
  name: string
  description?: string
  config_json: string
}

/** —— V13.3 HarnessProfile Studio —— */

export interface HarnessProfileConfig {
  schema_version: string
  slug: string
  name: string
  description?: string
  harness: string
  execution?: { timeout_seconds?: number; sandbox?: string; max_review_n?: number }
  /** 协议保留位：V13 未接线，非空会被后端拒绝。 */
  model?: string
}

/** HarnessProfile 服务端投影（状态/版本由服务端维护）。 */
export interface HarnessProfile extends HarnessProfileConfig {
  id: string
  status: string
  current_version: number
  dirty: boolean
  execution_json?: string
  created_by?: string
  updated_by?: string
  created_at?: number
  updated_at?: number
}

export interface HarnessProfileVersion {
  id: string
  profile_id: string
  version: number
  note?: string
  config_json?: string
  created_by?: string
  created_at?: number
}

/** .reviewagents.yaml 生效视图（三参全传时返回）。 */
export interface RepoConfigView {
  loaded: boolean
  use?: string[]
  disable?: string[]
  routing?: { paths?: string[]; labels?: string[]; use?: string[] }[]
  warnings?: string[]
  plugins?: { name: string; repoEffect?: string; routedBy?: string; note?: string }[]
}

/** —— #16 后半 ReviewPolicy Studio —— */

export interface ReviewPolicyConfig {
  schema_version: string
  slug: string
  name: string
  description?: string
  severity_floor?: string
  findings_cap?: number
  min_impact_risk?: string
  advisory?: boolean
  report_mode?: string
  report_template?: string
}

/** ReviewPolicy 服务端投影（状态/版本由服务端维护）。 */
export interface ReviewPolicy extends ReviewPolicyConfig {
  id: string
  status: string
  current_version: number
  dirty: boolean
  config_json?: string
  created_by?: string
  updated_by?: string
  created_at?: number
  updated_at?: number
}

export interface ReviewPolicyVersion {
  id: string
  policy_id: string
  version: number
  note?: string
  config_json?: string
  created_by?: string
  created_at?: number
}

/** ReviewPolicy 仓库坐标绑定投影。 */
export interface ReviewPolicyBinding {
  id: string
  policy_id: string
  platform: string
  owner: string
  repo: string
  created_by?: string
  created_at?: number
}

/** 任务进度事件（SSE /events data 载荷；字段与服务端 progress.Event 对账）。 */
export interface TaskEvent {
  type?: string
  task_id?: string
  status?: string
  verdict?: string
  stage?: string
  platform?: string
  owner?: string
  repo?: string
  number?: string
  at?: string
}

/** 控制台选项聚合面（GET /console/options，v8.7.0）：下拉单源数据。 */
export interface ConsoleOptions {
  platforms: string[]
  /** 本部署真实装配且有凭证的平台（后端 requirePlatform 同判据；后端 v8.10.2 起）。 */
  deployed_platforms?: string[]
  /** IDL TaskKind 数值码（CreateTask wire 面直接可用）+ canonical 词表名。 */
  kinds: { value: number; name: string }[]
  statuses: string[]
  /** tenant_repos 登记面（服务端已按租户 + token 仓库约束行过滤）。 */
  repos: { platform: string; owner: string; repo: string }[]
}

/** 表单默认平台：优先本部署装配面首个（空集 = 无可用平台），旧服务端回退注册全集。 */
export function defaultPlatform(opts?: ConsoleOptions | null): string {
  if (opts?.deployed_platforms) return opts.deployed_platforms[0] || ''
  return opts?.platforms?.[0] || ''
}

/**
 * 下拉可选平台：优先 deployed_platforms（本部署已装配 ∩ 当前租户准入，
 * v9.7.0 起由 /console/options 过滤），回退注册全集（旧服务端兼容）。
 */
export function selectablePlatforms(opts?: ConsoleOptions | null): string[] {
  if (!opts) return []
  return opts.deployed_platforms ?? opts.platforms ?? []
}

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || ''
}
export function setToken(tok: string): void {
  if (tok) {
    localStorage.setItem(TOKEN_KEY, tok)
  } else {
    localStorage.removeItem(TOKEN_KEY)
    // 退出/401 时重置 SSE 游标并断开旧连接，避免同标签页换账号登录后携带旧租户 Last-Event-ID。
    sseLastEventId = ''
    stopSharedSSE()
  }
}
export function getCachedUser(): Me | null {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || 'null') as Me | null
  } catch {
    return null
  }
}
export function setCachedUser(u: Me | null): void {
  if (u) localStorage.setItem(USER_KEY, JSON.stringify(u))
  else localStorage.removeItem(USER_KEY)
}

const tenantCacheResets = new Set<() => void>()

/** 注册租户级内存缓存清理回调（供 RepoPicker/PRPicker 等模块级缓存接入，避免 AuthContext 反向导入成环）。 */
export function registerTenantCacheReset(fn: () => void): void {
  tenantCacheResets.add(fn)
}

/** 退出/401/切换账号时清空所有已注册的租户级内存缓存。 */
export function resetTenantCaches(): void {
  for (const fn of tenantCacheResets) {
    try {
      fn()
    } catch {
      /* 单个缓存清理异常不影响其余缓存 */
    }
  }
}

const unauthorizedListeners = new Set<() => void>()

/** 订阅全局 401 会话失效通知（由 AuthProvider 注册，避免页面停留在满屏 401 报错态）。 */
export function onUnauthorized(cb: () => void): () => void {
  unauthorizedListeners.add(cb)
  return () => {
    unauthorizedListeners.delete(cb)
  }
}

function notifyUnauthorized(): void {
  for (const cb of unauthorizedListeners) {
    try {
      cb()
    } catch {
      /* 单 listener 异常不影响其余通知 */
    }
  }
}

export class ApiError extends Error {
  status: number
  code?: number
  traceId?: string
  constructor(status: number, code: number | undefined, message: string, traceId?: string) {
    super(message || `HTTP ${status}`)
    this.status = status
    this.code = code
    this.traceId = traceId
  }
}

/** 把 unknown 异常收窄为 ApiError（页面统一 `catch (e) { ... }` 后调用）。 */
export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError
}

/** 异常 → 面向用户的清晰中文文案（屏蔽 Failed to fetch / 原始网关码，保留可复制追踪号）。 */
export function errMsg(e: unknown, fallback: string): string {
  if (isApiError(e)) {
    const suffix = e.traceId ? `（追踪号 ${e.traceId}）` : ''
    if (e.status === 401) return `登录状态已过期，请重新登录${suffix}`
    if (e.status === 403 && /^HTTP\s+403$/i.test(e.message)) {
      return `当前账号无权执行该操作${suffix}`
    }
    if (e.status === 429 && /^HTTP\s+429$/i.test(e.message)) {
      return `请求过于频繁，请稍后重试${suffix}`
    }
    if (e.status === 502 || e.status === 503 || e.status === 504) {
      return `服务暂时不可达（HTTP ${e.status}），请稍后重试${suffix}`
    }
    if (/^HTTP\s+\d+$/i.test(e.message)) {
      return `${fallback}（HTTP ${e.status}）${suffix}`
    }
    return `${e.message}${suffix}`
  }
  if (e instanceof Error) {
    if (e.name === 'TimeoutError' || e.name === 'AbortError') {
      return `${fallback}（请求超时，请检查网络或稍后重试）`
    }
    if (/failed to fetch|networkerror|load failed/i.test(e.message)) {
      return `${fallback}（网络连接异常或服务不可达）`
    }
    if (e.message) return e.message
  }
  return fallback
}

const DEFAULT_REQUEST_TIMEOUT_MS = 30_000

function buildApiUrl(
  path: string,
  query?: Record<string, string | number | boolean | undefined | null>,
): string {
  const url = new URL(API_BASE + path, window.location.origin)
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
    }
  }
  return url.toString()
}

function buildApiHeaders(hasBody: boolean, accept = 'application/json'): Record<string, string> {
  const headers: Record<string, string> = { Accept: accept }
  const tok = getToken()
  if (tok) headers.Authorization = `Bearer ${tok}`
  if (hasBody) headers['Content-Type'] = 'application/json'
  return headers
}

interface ApiEnvelopeLike {
  code?: number
  data?: unknown
  message?: string
  trace_id?: string
}

function parseJsonSafe(text: string): unknown {
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function extractApiErrorMessage(
  json: unknown,
  payload: ApiEnvelopeLike | null,
  status: number,
): string {
  const errKey = (json as { error?: unknown } | null)?.error
  return (
    payload?.message ||
    (typeof errKey === 'string' && errKey.trim() ? errKey.trim() : `HTTP ${status}`)
  )
}

function parseApiEnvelope<T>(res: Response, text: string, path: string): T {
  const json = parseJsonSafe(text)
  const payload = json as ApiEnvelopeLike | null
  const traceId = payload?.trace_id || res.headers.get('X-Trace-Id') || undefined
  if (!res.ok) {
    if (
      res.status === 401 &&
      path !== '/auth/login' &&
      path !== '/auth/accept-invite' &&
      getToken()
    ) {
      notifyUnauthorized()
    }
    throw new ApiError(
      res.status,
      payload?.code,
      extractApiErrorMessage(json, payload, res.status),
      traceId,
    )
  }
  if (payload && typeof payload === 'object' && 'code' in payload && 'data' in payload) {
    if (payload.code !== 0 && payload.code !== 200) {
      throw new ApiError(res.status, payload.code, payload.message || '请求失败', traceId)
    }
    return payload.data as T
  }
  return json as T
}

async function request<T>(
  path: string,
  opts: {
    method?: string
    body?: unknown
    query?: Record<string, string | number | boolean | undefined | null>
    timeoutMs?: number
  } = {},
): Promise<T> {
  const url = buildApiUrl(path, opts.query)
  const hasBody = opts.body !== undefined
  const headers = buildApiHeaders(hasBody)
  const ctrl = new AbortController()
  const timer = setTimeout(
    () => ctrl.abort(new DOMException('timeout', 'TimeoutError')),
    opts.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS,
  )
  let res: Response
  let text: string
  try {
    res = await fetch(url, {
      method: opts.method || 'GET',
      headers,
      body: hasBody ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal,
    })
    // 超时必须覆盖到 body 读完：只等 headers 的话，服务端发完头再停会永远挂住
    text = await res.text()
  } finally {
    clearTimeout(timer)
  }
  return parseApiEnvelope<T>(res, text, path)
}

/** 拉取附件（Bearer 鉴权，令牌不进 URL），带超时与统一 401/traceId 错误解析。 */
async function fetchAttachment(
  path: string,
  query: Record<string, string | undefined>,
  fallbackName: string,
): Promise<{ blob: Blob; filename: string }> {
  const url = new URL(API_BASE + path, window.location.origin)
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
  }
  const headers: Record<string, string> = {}
  const tok = getToken()
  if (tok) headers.Authorization = `Bearer ${tok}`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 120_000)
  try {
    const res = await fetch(url.toString(), { method: 'GET', headers, signal: ctrl.signal })
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      const json = parseJsonSafe(text)
      const payloadObj = json as ApiEnvelopeLike | null
      const msg =
        extractApiErrorMessage(json, payloadObj, res.status) || `导出失败（HTTP ${res.status}）`
      const traceId = payloadObj?.trace_id || res.headers.get('X-Trace-Id') || undefined
      if (res.status === 401 && tok) {
        notifyUnauthorized()
      }
      throw new ApiError(res.status, payloadObj?.code, msg, traceId)
    }
    const cd = res.headers.get('Content-Disposition') || ''
    const m = cd.match(/filename="([^"]+)"/)
    return { blob: await res.blob(), filename: m ? m[1] : fallbackName }
  } finally {
    clearTimeout(timer)
  }
}

export const api = {
  login: (username: string, password: string) =>
    request<LoginRes>('/auth/login', { method: 'POST', body: { username, password } }),
  /** 企业 SSO 公开状态探测（零密钥外泄，登录页据此决定是否渲染 SSO 按钮）。 */
  ssoConfig: () =>
    request<{ enabled: boolean; provider?: string; display_name?: string }>('/auth/sso/config'),
  /** SSO 登录回调一次性换票（真实会话令牌绝不暴露在 URL 中）。 */
  ssoExchange: (code: string) =>
    request<LoginRes>('/auth/sso/exchange', { method: 'POST', body: { code } }),
  /** 获取 SSO 登录入口地址（站内相对回跳路径作为 redirect 参数）。 */
  ssoLoginUrl: (redirect?: string) => {
    const q = redirect ? `?redirect=${encodeURIComponent(redirect)}` : ''
    return `${API_BASE}/auth/sso/login${q}`
  },
  logout: () => request<{ revoked: boolean }>('/auth/logout', { method: 'POST', body: {} }),
  me: () => request<Me>('/auth/me'),
  createInvite: (payload: { role: string; username?: string; ttl_hours?: number }) =>
    request<{ invite_id: string; token: string; role: string; expires_at: number }>(
      '/auth/invites',
      { method: 'POST', body: payload },
    ),
  acceptInvite: (payload: { token: string; username: string; password: string }) =>
    request<{ username: string; role: string; created: boolean }>('/auth/accept-invite', {
      method: 'POST',
      body: payload,
    }),

  listTasks: async (query?: {
    status?: string
    limit?: number
    /** v8.8.2 控制台筛选面：仓库三元组 / 类型 / 关键词。 */
    platform?: string
    owner?: string
    repo?: string
    kind?: string
    q?: string
  }) => {
    const res = await request<{ tasks?: TaskRow[] } | TaskRow[]>('/tasks', { query: query })
    const arr = Array.isArray(res) ? res : (res?.tasks ?? [])
    return arr.map(normalizeTask)
  },
  /** 控制台真分页任务列表（GET /console/tasks，返回精确 total 与分页任务）。 */
  listTasksPaged: async (query?: {
    status?: string
    limit?: number
    offset?: number
    platform?: string
    owner?: string
    repo?: string
    kind?: string
    q?: string
  }) => {
    const res = await request<{
      tasks?: TaskRow[]
      total?: number
      limit?: number
      offset?: number
    }>('/console/tasks', { query })
    return {
      tasks: (res?.tasks ?? []).map(normalizeTask),
      total: res?.total ?? 0,
      limit: res?.limit ?? query?.limit ?? 20,
      offset: res?.offset ?? query?.offset ?? 0,
    }
  },
  /** 批量抑制误报意见（单批 ≤ 100 条）。 */
  batchSuppressFindings: (
    items: {
      platform: string
      owner: string
      repo: string
      number: string
      fingerprint: string
      comment?: string
    }[],
  ) =>
    request<{ total: number; matched: number; skipped: number }>(
      '/console/findings/batch-suppress',
      {
        method: 'POST',
        body: { items },
      },
    ),
  /** 批量裁决高危修复审批单（单批 ≤ 50 张）。 */
  batchDecideFixApprovals: (payload: {
    ids: string[]
    decision: 'approved' | 'rejected'
    reason?: string
  }) =>
    request<{ total: number; decided: number; skipped: number }>(
      '/console/fix-approvals/batch-decide',
      {
        method: 'POST',
        body: payload,
      },
    ),
  getTask: async (id: string) =>
    normalizeTask(await request<TaskRow>(`/tasks/${encodeURIComponent(id)}`)),
  getTaskStages: (id: string) =>
    request<{
      task_id?: string
      status?: string
      verdict?: string
      stages?: { stage: string; done: boolean }[]
    }>(`/tasks/${encodeURIComponent(id)}/stages`),
  /** 统一执行观测读面（V12 观测工作台）：Run/Attempt/用量/冻结计划画像。 */
  getTaskRun: (id: string) => request<TaskRunInfo>(`/tasks/${encodeURIComponent(id)}/run`),
  /** 任务影响面数据面（#23/#230）：GET /tasks/:id/impact?format=json。 */
  getTaskImpact: (id: string) =>
    request<ImpactSnapshot>(`/tasks/${encodeURIComponent(id)}/impact`, {
      query: { format: 'json' },
    }),
  /** 任务影响面 Archify Architecture IR 下载（#230 导出面，Bearer 拉取 Blob）。 */
  exportTaskImpactIR: (id: string) =>
    fetchAttachment(
      `/tasks/${encodeURIComponent(id)}/impact`,
      { format: 'archify' },
      'argus-impact.architecture.json',
    ),
  /** 仓库代码地图数据面（#23/#230）：GET /repos/map?format=json（克隆+扫描较慢）。 */
  getRepoMap: (q: { platform?: string; owner: string; repo: string }) =>
    request<ImpactSnapshot>('/repos/map', {
      query: { platform: q.platform, owner: q.owner, repo: q.repo, format: 'json' },
      timeoutMs: 120000,
    }),
  /** 仓库代码地图 Archify Architecture IR 下载（#23/#230）。 */
  exportRepoMapIR: (q: { platform?: string; owner: string; repo: string }) =>
    fetchAttachment(
      '/repos/map',
      { platform: q.platform, owner: q.owner, repo: q.repo, format: 'archify' },
      'argus-repo-map.architecture.json',
    ),
  createTask: (payload: {
    kind?: number
    platform: string
    owner: string
    repo: string
    number: string
  }) =>
    request<{ taskId?: string; status?: string; duplicated?: boolean }>('/tasks', {
      method: 'POST',
      body: payload,
    }),
  statsOverview: (query?: { days?: number; platform?: string; owner?: string; repo?: string }) =>
    request<StatsOverview>('/stats/overview', { query: query }),
  usageMonthly: () => request<UsageMonthly>('/usage/monthly'),
  usageCost: (month?: string) =>
    request<UsageCost>('/usage/cost', { query: month ? { month } : undefined }),
  /** 控制台下拉选项单源（platforms/kinds/statuses/repos；v8.7.0）。 */
  consoleOptions: () => request<ConsoleOptions>('/console/options'),
  /** 实例成员清单（admin；含 disabled 启停态）。 */
  members: () => request<{ members?: MemberRow[] }>('/auth/members'),
  /** 邀请历史（admin；v8.8.2）。 */
  inviteHistory: () => request<{ invites?: InviteRow[] }>('/auth/invites/history'),
  /** 当前会话用户修改自身密码（同时吊销其他活跃会话）。 */
  changeOwnPassword: (payload: { old_password: string; new_password: string }) =>
    request<{ changed: boolean; username: string }>('/auth/password', {
      method: 'POST',
      body: payload,
    }),
  /** 管理员停用或恢复成员账号（停用即刻强踢全部活跃会话）。 */
  setMemberDisabled: (username: string, disabled: boolean) =>
    request<{ username: string; disabled: boolean; revoked_sessions: number }>(
      `/auth/members/${encodeURIComponent(username)}/status`,
      { method: 'PUT', body: { disabled } },
    ),
  /** 管理员修改成员角色（同时强踢活跃会话刷新权限）。 */
  updateMemberRole: (username: string, role: string) =>
    request<{ username: string; role: string; revoked_sessions: number }>(
      `/auth/members/${encodeURIComponent(username)}/role`,
      { method: 'PUT', body: { role } },
    ),
  /** 管理员重置成员密码（留空由服务端生成 16 位高强度随机密码并一次性回显）。 */
  resetMemberPassword: (username: string, new_password?: string) =>
    request<{ username: string; reset: boolean; temporary_password?: string }>(
      `/auth/members/${encodeURIComponent(username)}/reset-password`,
      { method: 'POST', body: new_password ? { new_password } : {} },
    ),
  /** 管理员强制踢出成员全部活跃会话。 */
  revokeMemberSessions: (username: string) =>
    request<{ username: string; revoked_sessions: number }>(
      `/auth/members/${encodeURIComponent(username)}/revoke-sessions`,
      { method: 'POST', body: {} },
    ),
  /** 管理员撤销未使用的待接受邀请。 */
  revokeInvite: (inviteId: string) =>
    request<{ invite_id: string; revoked: boolean }>(
      `/auth/invites/${encodeURIComponent(inviteId)}`,
      { method: 'DELETE' },
    ),
  /** 企业审计日志查询（支持游标翻页与关键字检索；admin / auditor 可读）。 */
  listAudits: (query?: {
    action?: string
    keyword?: string
    since?: number
    until?: number
    before_id?: number
    limit?: number
  }) => request<AuditListRes>('/console/audits', { query }),
  /** 合规审计日志导出（携带 Bearer 鉴权拉取文件 Blob，避免把令牌拼进 URL）。 */
  exportAuditsBlob: (query: {
    format: 'csv' | 'json'
    action?: string
    keyword?: string
    since?: number
    until?: number
  }): Promise<{ blob: Blob; filename: string }> =>
    fetchAttachment(
      '/console/audits/export',
      {
        format: query.format,
        action: query.action,
        keyword: query.keyword,
        since: query.since != null ? String(query.since) : undefined,
        until: query.until != null ? String(query.until) : undefined,
      },
      `argus-audit.${query.format}`,
    ),
  /** 插件清单（可选仓库三元组；三参全传附 .reviewagents.yaml 生效视图）。 */
  listAgents: (query?: { platform?: string; owner?: string; repo?: string }) =>
    request<{ agents?: AgentManifest[]; repo_config?: RepoConfigView }>('/agents', {
      query: query,
    }),
  /** 插件能力开关（admin；v9.4.0——effective=装配∧覆盖，立即生效重启不丢）。 */
  setAgentEnabled: (payload: { name: string; enabled: boolean; note?: string }) =>
    request<{ name: string; enabled: boolean }>('/agents/set-enabled', {
      method: 'POST',
      body: payload,
    }),

  // —— V12 ReviewBot Studio ——
  listBots: (query?: {
    status?: string
    role?: string
    harness?: string
    q?: string
    limit?: number
    offset?: number
  }) => request<{ bots?: ReviewBot[]; total?: number }>('/bots', { query }),
  getBot: (id: string) =>
    request<{ bot: ReviewBot }>(`/bots/${encodeURIComponent(id)}`).then((r) => r.bot),
  createBot: (cfg: BotConfig) =>
    request<{ bot: ReviewBot }>('/bots', { method: 'POST', body: cfg }),
  updateBot: (id: string, cfg: BotConfig) =>
    request<{ bot: ReviewBot }>(`/bots/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: cfg,
    }),
  deleteBot: (id: string) =>
    request<{ deleted: boolean }>(`/bots/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  publishBot: (id: string, note?: string) =>
    request<{ bot: ReviewBot; version: ReviewBotVersion }>(
      `/bots/${encodeURIComponent(id)}/publish`,
      { method: 'POST', query: { note } },
    ),
  rollbackBot: (id: string, version: number, note?: string) =>
    request<{ bot: ReviewBot; version: ReviewBotVersion }>(
      `/bots/${encodeURIComponent(id)}/rollback`,
      { method: 'POST', query: { version, note } },
    ),
  cloneBot: (id: string, slug: string, name?: string) =>
    request<{ bot: ReviewBot }>(`/bots/${encodeURIComponent(id)}/clone`, {
      method: 'POST',
      query: { slug, name },
    }),
  exportBot: (id: string) =>
    request<{ config_json: string; current_version: number; exported_at?: number }>(
      `/bots/${encodeURIComponent(id)}/export`,
    ),
  importBot: (cfg: BotConfig, slug?: string, name?: string) =>
    request<{ bot: ReviewBot }>('/bots/import', {
      method: 'POST',
      body: cfg,
      query: { slug, name },
    }),
  listBotTemplates: () => request<{ templates?: BotTemplate[] }>('/bot-templates'),
  listBotVersions: (id: string, query?: { limit?: number; offset?: number }) =>
    request<{ versions?: ReviewBotVersion[]; total?: number }>(
      `/bots/${encodeURIComponent(id)}/versions`,
      { query },
    ),
  bindBot: (
    id: string,
    payload: { platform: string; owner: string; repo: string; priority?: number },
  ) =>
    request<{ binding: ReviewBotBinding }>(`/bots/${encodeURIComponent(id)}/bind`, {
      method: 'POST',
      query: payload,
    }),
  unbindBot: (id: string, payload: { platform: string; owner: string; repo: string }) =>
    request<{ deleted: boolean }>(`/bots/${encodeURIComponent(id)}/bind`, {
      method: 'DELETE',
      query: payload,
    }),
  listBotBindings: (id: string) =>
    request<{ bindings?: ReviewBotBinding[] }>(`/bots/${encodeURIComponent(id)}/bindings`),
  dryRunBot: (
    id: string,
    payload: { platform: string; owner: string; repo: string; number: string },
  ) =>
    request<{ task_id: string; status: string; dry_run: boolean }>(
      `/bots/${encodeURIComponent(id)}/dry-run`,
      { method: 'POST', query: payload },
    ),

  // —— V13 Review Workflow Studio ——
  listWorkflows: (query?: { status?: string; q?: string; limit?: number; offset?: number }) =>
    request<{ workflows?: ReviewWorkflow[]; total?: number }>('/workflows', { query }),
  getWorkflow: (id: string) =>
    request<{ workflow: ReviewWorkflow }>(`/workflows/${encodeURIComponent(id)}`).then(
      (r) => r.workflow,
    ),
  createWorkflow: (cfg: WorkflowConfig) =>
    request<{ workflow: ReviewWorkflow }>('/workflows', { method: 'POST', body: cfg }),
  updateWorkflow: (id: string, cfg: WorkflowConfig) =>
    request<{ workflow: ReviewWorkflow }>(`/workflows/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: cfg,
    }),
  deleteWorkflow: (id: string) =>
    request<{ deleted: boolean }>(`/workflows/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  publishWorkflow: (id: string, note?: string) =>
    request<{ workflow: ReviewWorkflow; version: ReviewWorkflowVersion }>(
      `/workflows/${encodeURIComponent(id)}/publish`,
      { method: 'POST', query: { note } },
    ),
  rollbackWorkflow: (id: string, version: number, note?: string) =>
    request<{ workflow: ReviewWorkflow; version: ReviewWorkflowVersion }>(
      `/workflows/${encodeURIComponent(id)}/rollback`,
      { method: 'POST', query: { version, note } },
    ),
  cloneWorkflow: (id: string, slug: string, name?: string) =>
    request<{ workflow: ReviewWorkflow }>(`/workflows/${encodeURIComponent(id)}/clone`, {
      method: 'POST',
      query: { slug, name },
    }),
  exportWorkflow: (id: string) =>
    request<{ config_json: string }>(`/workflows/${encodeURIComponent(id)}/export`),
  importWorkflow: (cfg: WorkflowConfig, slug?: string, name?: string) =>
    request<{ workflow: ReviewWorkflow }>('/workflows/import', {
      method: 'POST',
      body: cfg,
      query: { slug, name },
    }),
  listWorkflowTemplates: () => request<{ templates?: WorkflowTemplate[] }>('/workflow-templates'),
  listWorkflowVersions: (id: string, query?: { limit?: number; offset?: number }) =>
    request<{ versions?: ReviewWorkflowVersion[]; total?: number }>(
      `/workflows/${encodeURIComponent(id)}/versions`,
      { query },
    ),
  bindWorkflow: (
    id: string,
    payload: { platform: string; owner: string; repo: string; priority?: number },
  ) =>
    request<{ binding: ReviewWorkflowBinding }>(`/workflows/${encodeURIComponent(id)}/bind`, {
      method: 'POST',
      query: payload,
    }),
  unbindWorkflow: (id: string, payload: { platform: string; owner: string; repo: string }) =>
    request<{ deleted: boolean }>(`/workflows/${encodeURIComponent(id)}/bind`, {
      method: 'DELETE',
      query: payload,
    }),
  listWorkflowBindings: (id: string) =>
    request<{ bindings?: ReviewWorkflowBinding[] }>(
      `/workflows/${encodeURIComponent(id)}/bindings`,
    ),
  dryRunWorkflow: (
    id: string,
    payload: { platform: string; owner: string; repo: string; number: string },
  ) =>
    request<{ task_id: string; status: string; dry_run: boolean }>(
      `/workflows/${encodeURIComponent(id)}/dry-run`,
      { method: 'POST', query: payload },
    ),

  // —— V13.3 HarnessProfile Studio ——
  listHarnessProfiles: (query?: {
    status?: string
    harness?: string
    q?: string
    limit?: number
    offset?: number
  }) => request<{ profiles?: HarnessProfile[]; total?: number }>('/harness-profiles', { query }),
  getHarnessProfile: (id: string) =>
    request<{ profile: HarnessProfile }>(`/harness-profiles/${encodeURIComponent(id)}`).then(
      (r) => r.profile,
    ),
  createHarnessProfile: (cfg: HarnessProfileConfig) =>
    request<{ profile: HarnessProfile }>('/harness-profiles', { method: 'POST', body: cfg }),
  updateHarnessProfile: (id: string, cfg: HarnessProfileConfig) =>
    request<{ profile: HarnessProfile }>(`/harness-profiles/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: cfg,
    }),
  deleteHarnessProfile: (id: string) =>
    request<{ deleted: boolean }>(`/harness-profiles/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  publishHarnessProfile: (id: string, note?: string) =>
    request<{ profile: HarnessProfile; version: HarnessProfileVersion }>(
      `/harness-profiles/${encodeURIComponent(id)}/publish`,
      { method: 'POST', query: { note } },
    ),
  rollbackHarnessProfile: (id: string, version: number, note?: string) =>
    request<{ profile: HarnessProfile; version: HarnessProfileVersion }>(
      `/harness-profiles/${encodeURIComponent(id)}/rollback`,
      { method: 'POST', query: { version, note } },
    ),
  listHarnessProfileVersions: (id: string, query?: { limit?: number; offset?: number }) =>
    request<{ versions?: HarnessProfileVersion[]; total?: number }>(
      `/harness-profiles/${encodeURIComponent(id)}/versions`,
      { query },
    ),
  // —— #16 后半 ReviewPolicy Studio ——
  listReviewPolicies: (query?: { status?: string; q?: string; limit?: number; offset?: number }) =>
    request<{ items?: ReviewPolicy[]; total?: number }>('/review-policies', { query }),
  getReviewPolicy: (id: string) =>
    request<{ policy: ReviewPolicy }>(`/review-policies/${encodeURIComponent(id)}`).then(
      (r) => r.policy,
    ),
  createReviewPolicy: (cfg: ReviewPolicyConfig) =>
    request<{ policy: ReviewPolicy }>('/review-policies', { method: 'POST', body: cfg }),
  updateReviewPolicy: (id: string, cfg: ReviewPolicyConfig) =>
    request<{ policy: ReviewPolicy }>(`/review-policies/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: cfg,
    }),
  deleteReviewPolicy: (id: string) =>
    request<{ deleted: boolean }>(`/review-policies/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  publishReviewPolicy: (id: string, note?: string) =>
    request<{ policy: ReviewPolicy; version: ReviewPolicyVersion }>(
      `/review-policies/${encodeURIComponent(id)}/publish`,
      { method: 'POST', query: { note } },
    ),
  rollbackReviewPolicy: (id: string, version: number, note?: string) =>
    request<{ policy: ReviewPolicy; version: ReviewPolicyVersion }>(
      `/review-policies/${encodeURIComponent(id)}/rollback`,
      { method: 'POST', query: { version, note } },
    ),
  listReviewPolicyVersions: (id: string, query?: { limit?: number; offset?: number }) =>
    request<{ items?: ReviewPolicyVersion[]; total?: number }>(
      `/review-policies/${encodeURIComponent(id)}/versions`,
      { query },
    ),
  /** 仓库坐标绑定策略（同坐标覆盖换绑；未发布策略后端 409 拒绑）。 */
  upsertReviewPolicyBinding: (payload: {
    platform: string
    owner: string
    repo: string
    policy_id: string
  }) =>
    request<{ binding: ReviewPolicyBinding }>('/repo-policy-binding', {
      method: 'PUT',
      body: payload,
    }),
  getReviewPolicyBinding: (query: { platform: string; owner: string; repo: string }) =>
    request<{ binding?: ReviewPolicyBinding }>('/repo-policy-binding', { query }),
  deleteReviewPolicyBinding: (query: { platform: string; owner: string; repo: string }) =>
    request<{ deleted?: boolean }>('/repo-policy-binding', {
      method: 'DELETE',
      query,
    }),
  listReviewPolicyBindings: (query: { policy_id: string; limit?: number; offset?: number }) =>
    request<{ items?: ReviewPolicyBinding[]; total?: number }>('/repo-policy-bindings', {
      query,
    }),

  /** 仓库分支清单 + 默认分支（v8.8.0）。 */
  repoBranches: (query: { platform: string; owner: string; repo: string }) =>
    request<RepoBranches>('/repos/branches', { query: query }),
  /** 仓库 PR/MR 列表（v8.8.1；默认 opened，供 PR 号下拉）。 */
  repoCRs: (query: {
    platform: string
    owner: string
    repo: string
    state?: string
    limit?: number
  }) => request<{ items?: RepoCR[] }>('/repos/crs', { query: query }),

  listFixApprovals: (query: { platform: string; owner: string; repo: string; number: string }) =>
    request<{ tickets: FixTicket[]; pending_count?: number; head_sha?: string }>('/fix-approvals', {
      query: query,
    }),
  decideFixApproval: (payload: { id: string; decision: string; reason?: string }) =>
    request<{ id: string; status: string; changed: boolean; message?: string }>(
      '/fix-approvals/decide',
      { method: 'POST', body: payload },
    ),

  mergeEligibility: (query: { platform: string; owner: string; repo: string; number: string }) =>
    request<{ eligibility: MergeEligibility }>('/merges/eligibility', { query: query }),
  /** 合并人工决策依据（意见 + 人工处置 + 问答聚合；read 档）。 */
  mergeDecisionBasis: (query: { platform: string; owner: string; repo: string; number: string }) =>
    request<MergeDecisionBasis>('/console/merge-decision-basis', { query }),
  /** 系统信息：版本 / 占用 / 依赖（Bearer）。 */
  systemInfo: () => request<SystemInfo>('/system/info'),
  mergePreview: (payload: { platform: string; owner: string; repo: string; number: string }) =>
    request<{
      op_id: string
      eligible: boolean
      expected_remote_head: string
      reject_code?: string
      eligibility: MergeEligibility
    }>('/merges/preview', { method: 'POST', body: payload }),
  mergeConfirm: (payload: { op_id: string; expected_remote_head: string }) =>
    request<{ op_id: string; status: string; message?: string; merged_sha?: string }>(
      '/merges/confirm',
      { method: 'POST', body: payload },
    ),
  mergeReconcile: (payload: { op_id: string }) =>
    request<{ status: string; message?: string }>('/merges/reconcile', {
      method: 'POST',
      body: payload,
    }),

  fixPushPreview: (query: { platform: string; owner: string; repo: string; number: string }) =>
    request<FixPushPreview>('/fix-push/preview', { query: query }),
  fixPushConfirm: (payload: { task_id: string; expected_remote_head: string }) =>
    request<FixPushResult>('/fix-push/confirm', { method: 'POST', body: payload }),

  // Q&A（Assistant 页；与 MCP ask_argus 同源 ReviewQA）
  ask: (payload: {
    platform: string
    owner: string
    repo: string
    number: string
    question?: string
  }) =>
    request<{ ok: boolean; answer?: string; review?: Record<string, string>; message: string }>(
      '/ask',
      { method: 'POST', body: payload },
    ),
  askLatest: (query: { platform: string; owner: string; repo: string; number: string }) =>
    request<{ ok: boolean; answer?: string; review?: Record<string, string>; message: string }>(
      '/ask/review',
      { query: query },
    ),
  /** 控制台问答会话历史回灌（v9.5.0；按当前登录用户 × PR 隔离）。 */
  askHistory: (query: { platform: string; owner: string; repo: string; number: string }) =>
    request<AskHistoryRes>('/ask/history', { query }),
  /** 控制台清空当前用户该 PR 的问答会话（v9.5.0；真删 qa_sessions 行）。 */
  askClear: (payload: { platform: string; owner: string; repo: string; number: string }) =>
    request<{ cleared: boolean; message: string }>('/ask/session/clear', {
      method: 'POST',
      body: payload,
    }),
  /** 控制台流式问答（v9.5.0；POST /ask/stream SSE，支持 AbortSignal 停止生成）。 */
  askStream: (
    payload: {
      platform: string
      owner: string
      repo: string
      number: string
      question: string
    },
    opts: {
      signal?: AbortSignal
      onFrame: (frame: AskStreamFrame) => void
    },
  ) => streamAsk(payload, opts),

  // ---- 仓库设置（/repo-settings；写档 admin，仓库维度授权） ----
  listRepoSettings: () => request<{ settings?: RepoSettingRow[] }>('/repo-settings'),
  getRepoSettings: (platform: string, owner: string, repo: string) =>
    request<RepoSettingRow>(
      `/repo-settings/${encodeURIComponent(platform)}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    ),
  putRepoSettings: (platform: string, owner: string, repo: string, settings: RepoSettingsValues) =>
    request<RepoSettingRow>(
      `/repo-settings/${encodeURIComponent(platform)}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      { method: 'PUT', body: settings },
    ),
  deleteRepoSettings: (platform: string, owner: string, repo: string) =>
    request<{ deleted: boolean }>(
      `/repo-settings/${encodeURIComponent(platform)}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      { method: 'DELETE' },
    ),

  // ---- 平台账户（/platforms；v8.11.0 管理面 admin 档，凭据 write-only；
  // v9.7.0 实例级 + 合并视图） ----
  listPlatformAccounts: () =>
    request<{ platforms?: PlatformAccountView[]; total?: number }>('/platforms'),
  createPlatformAccount: (input: PlatformAccountInput) =>
    request<PlatformAccountSaveResult>('/platforms', { method: 'POST', body: input }),
  updatePlatformAccount: (key: string, input: PlatformAccountInput) =>
    request<PlatformAccountSaveResult>(`/platforms/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: input,
    }),
  deletePlatformAccount: (key: string) =>
    request<{
      deleted?: boolean
      restored_env?: boolean
      runtime_applied?: boolean
      hint?: string
    }>(`/platforms/${encodeURIComponent(key)}`, { method: 'DELETE' }),
  testPlatformAccount: (key: string) =>
    request<PlatformAccountTestResult>(`/platforms/${encodeURIComponent(key)}/test`, {
      method: 'POST',
    }),

  // ---- 租户平台准入（/console/tenants + /console/tenant-platforms；v9.7.0） ----
  listTenants: () => request<{ tenants?: TenantInfo[]; total?: number }>('/console/tenants'),
  tenantPlatformMatrix: () => request<TenantPlatformMatrix>('/console/tenant-platforms'),
  setTenantPlatform: (tenant: string, platform: string, enabled: boolean) =>
    request<{ tenant?: string; platform?: string; enabled?: boolean }>(
      `/console/tenant-platforms/${encodeURIComponent(tenant)}/${encodeURIComponent(platform)}`,
      { method: 'PUT', body: { enabled } },
    ),
  resetTenantPlatform: (tenant: string, platform: string) =>
    request<{ tenant?: string; platform?: string; deleted?: boolean }>(
      `/console/tenant-platforms/${encodeURIComponent(tenant)}/${encodeURIComponent(platform)}`,
      { method: 'DELETE' },
    ),

  // ---- 平台仓库发现（/console/platform-repos；v9.3.0 关联批，admin 档） ----
  /** 平台账户凭据拉平台侧可访问仓库（≤200，投影白名单+排序）。 */
  platformRepos: (platform: string) =>
    request<{ platform: string; repos: PlatformRepoView[]; total: number }>(
      '/console/platform-repos',
      { query: { platform } },
    ),
  /** 批量登记 tenant_repos 路由表（登记即独占：同坐标换租户=覆盖）。 */
  registerPlatformRepos: (input: { platform: string; repos: { owner: string; repo: string }[] }) =>
    request<{ registered: number; tenant: string }>('/console/platform-repos:register', {
      method: 'POST',
      body: input,
    }),

  // ---- 意见治理（/findings）：清单 read 档，抑制/恢复 admin 档 ----
  listFindings: (query: {
    platform: string
    owner: string
    repo: string
    status?: string
    limit?: number
  }) =>
    request<{
      findings?: FindingRow[]
      counts?: FindingCounts
      /** v8.5.2：严重度分布（仓内全量，非当前页）。 */
      severity_counts?: Record<string, number>
      /** v8.5.2：噪声最高文件（按出现次数降序，最多 10 条）。 */
      top_files?: { file: string; total: number; suppressed: number }[]
      limit?: number
    }>('/findings', { query: query }),
  suppressFinding: (payload: {
    platform: string
    owner: string
    repo: string
    number: string
    fingerprint: string
  }) =>
    request<{ matched: boolean; fingerprint: string }>('/findings/suppress', {
      method: 'POST',
      body: payload,
    }),
  // fp 为历史字段名、fingerprint 为规范名（与 suppress 对齐）：双名都发，
  // 新旧后端通吃（旧后端只认 fp，新后端二选一）。
  restoreFinding: (payload: {
    platform: string
    owner: string
    repo: string
    number: string
    fp: string
  }) =>
    request<{ matched: boolean }>('/findings/restore', {
      method: 'POST',
      body: { ...payload, fingerprint: payload.fp },
    }),
}

/** 仓库设置值集（与后端 reposettings.Settings JSON 契约一致；缺省=继承全局）。 */
export interface RepoSettingsValues {
  monthly_token_budget?: number
  task_token_budget?: number
  max_diff_chars?: number
  report_template?: string
  report_mode?: string
  comment_throttle_minutes?: number
  findings_cap?: number
  severity_floor?: string
  ocr_delegate_enabled?: boolean
}

export interface RepoSettingRow {
  platform: string
  owner: string
  repo: string
  settings?: RepoSettingsValues
  settings_json?: string
  updated_by?: string
  updated_at?: string
}

/** 平台账户读侧视图（v8.11.0）：凭据 write-only——只出 has_* 布尔，绝无明文。 */
export interface PlatformAccountView {
  key: string
  name: string
  type: string
  base_url?: string
  token_style?: string
  skip_tls?: boolean
  is_default?: boolean
  /** account=DB 账户行（可编辑/删除）；env=仅 env 装配（只读可测试）。 */
  source?: 'account' | 'env'
  /** 同名 env 装配是否存在（账户卡片显示「继承 env」）。 */
  env_present?: boolean
  has_token?: boolean
  has_write_token?: boolean
  has_secret?: boolean
  last_test_at?: string
  last_test_result?: string
  updated_at?: string
}

/** 平台账户写后回执：runtime_applied=false 时 warning 说明运行时未生效原因。 */
export interface PlatformAccountSaveResult {
  platform?: PlatformAccountView
  runtime_applied?: boolean
  warning?: string
  /** 新平台默认对租户关闭的提示（基线快照语义）。 */
  notice?: string
}

/** 平台账户写侧入参：凭据字段留空=保持原值（新建 token 必填；env 已有凭证时可留空继承）。 */
export interface PlatformAccountInput {
  key?: string
  name: string
  base_url?: string
  token?: string
  write_token?: string
  secret?: string
  token_style?: string
  skip_tls?: boolean
  is_default?: boolean
}

/** 连接测试结果（能力面实测）。 */
export interface PlatformAccountTestResult {
  connected?: boolean
  message?: string
  user_name?: string
  can_list_repos?: boolean
  can_read_cr?: boolean
  can_write_cr?: boolean
  can_webhook?: boolean
}

/** 租户平台准入矩阵（v9.7.0）：profile 强制 > 显式开关 > 基线快照。 */
export interface TenantInfo {
  id: string
  profile?: boolean
  profile_platforms?: string[]
}

export interface TenantPlatformCell {
  enabled: boolean
  /** true=来自 tenant_platform_overrides 显式开关。 */
  explicit: boolean
  /** true=profile 强制启用（开关不可改）。 */
  forced: boolean
}

export interface TenantPlatformRow {
  id: string
  profile_platforms?: string[]
  cells: Record<string, TenantPlatformCell>
}

export interface TenantPlatformMatrix {
  platforms: string[]
  baseline: string[]
  baseline_captured: boolean
  tenants: TenantPlatformRow[]
}

/**
 * subscribeEvents —— 应用级共享单路 /events SSE 订阅（引用计数复用）。
 * - 整个浏览器标签页无论挂载多少组件只维持 1 条 SSE 长连接，避免 HTTP/1.1 占满并发池；
 * - 遇到 401 立即停止重连并广播 notifyUnauthorized()，不再每 30s 死循环轰炸服务端。
 */
const SSE_RETRY_INITIAL_MS = 1_000
const SSE_RETRY_MAX_MS = 30_000
// 空闲看门狗：静默断链（半开 TCP/NAT 超时）会令 reader.read() 永久挂起，超时后主动中止并退避重连。
const SSE_IDLE_TIMEOUT_MS = 120_000

const sseListeners = new Set<(e: TaskEvent) => void>()
let sseCtrl: AbortController | null = null
let sseActive = false
// 服务端 SSE `id:` 帧 = event_outbox 单调游标；重连回传 Last-Event-ID，
// 服务端按 oekit/pkg/sse 游标回放补断线缺口（只补状态事件，delta 不回放）。
let sseLastEventId = ''

/**
 * 通用 SSE 帧解析器（startSharedSSE 与 streamAsk 共用单源）：
 * 支持 CRLF/LF 归一化、跨 chunk 拼接、多行 data: 合并与 id: 游标提取。
 */
export function createSseParser(onFrame: (frame: { id?: string; data: string }) => void): {
  push: (chunk: string) => void
  finish: () => void
} {
  let buf = ''
  const drain = () => {
    buf = buf.replace(/\r\n/g, '\n')
    let idx = buf.indexOf('\n\n')
    while (idx >= 0) {
      const rawFrame = buf.slice(0, idx)
      buf = buf.slice(idx + 2)
      let id = ''
      const dataLines: string[] = []
      for (const line of rawFrame.split('\n')) {
        if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trimStart())
        } else if (line.startsWith('id:')) {
          id = line.slice(3).trim()
        }
      }
      const data = dataLines.join('\n').trim()
      if (data) onFrame({ id: id || undefined, data })
      idx = buf.indexOf('\n\n')
    }
  }
  return {
    push(chunk: string) {
      buf += chunk
      drain()
    },
    finish() {
      if (buf.trim()) {
        buf += '\n\n'
        drain()
      }
    },
  }
}

async function consumeSseStream(
  body: ReadableStream<Uint8Array>,
  onFrame: (frame: { id?: string; data: string }) => void,
  onActivity?: () => void,
): Promise<void> {
  const reader = body.getReader()
  const dec = new TextDecoder()
  const parser = createSseParser(onFrame)
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      onActivity?.()
      if (value?.length) parser.push(dec.decode(value, { stream: true }))
    }
    parser.push(dec.decode())
    parser.finish()
  } finally {
    reader.releaseLock()
  }
}

function dispatchSseTaskEvent(frame: { id?: string; data: string }): void {
  try {
    const ev = JSON.parse(frame.data) as TaskEvent
    if (frame.id) sseLastEventId = frame.id
    for (const fn of sseListeners) fn(ev)
  } catch {
    /* 非 JSON 帧（保活等）忽略 */
  }
}

function startSharedSSE(): void {
  if (sseActive) return
  sseActive = true
  const ctrl = new AbortController()
  sseCtrl = ctrl

  const connect = async () => {
    let retryMs = SSE_RETRY_INITIAL_MS
    while (sseActive && !ctrl.signal.aborted && sseListeners.size > 0) {
      const tok = getToken()
      if (!tok) break
      const connCtrl = new AbortController()
      const onParentAbort = () => connCtrl.abort()
      ctrl.signal.addEventListener('abort', onParentAbort, { once: true })
      let idleTimer: ReturnType<typeof setTimeout> | undefined
      const armIdle = () => {
        if (idleTimer) clearTimeout(idleTimer)
        idleTimer = setTimeout(() => connCtrl.abort(), SSE_IDLE_TIMEOUT_MS)
      }
      armIdle()
      try {
        const res = await fetch(`${API_BASE}/events`, {
          headers: {
            Accept: 'text/event-stream',
            Authorization: `Bearer ${tok}`,
            ...(sseLastEventId ? { 'Last-Event-ID': sseLastEventId } : {}),
          },
          signal: connCtrl.signal,
        })
        if (res.status === 401) {
          notifyUnauthorized()
          break
        }
        if (!res.ok || !res.body) throw new Error(`events ${res.status}`)
        await consumeSseStream(
          res.body,
          (frame) => {
            retryMs = SSE_RETRY_INITIAL_MS
            dispatchSseTaskEvent(frame)
          },
          armIdle,
        )
      } catch {
        /* abort / 空闲超时 / 网络中断：下方判断是否继续退避重连 */
      } finally {
        if (idleTimer) clearTimeout(idleTimer)
        ctrl.signal.removeEventListener('abort', onParentAbort)
      }
      if (!sseActive || ctrl.signal.aborted || sseListeners.size === 0) break
      await new Promise((resolve) => setTimeout(resolve, retryMs))
      retryMs = Math.min(retryMs * 2, SSE_RETRY_MAX_MS)
    }
    if (sseCtrl === ctrl) {
      sseActive = false
      sseCtrl = null
    }
  }
  void connect()
}

function stopSharedSSE(): void {
  sseActive = false
  if (sseCtrl) {
    sseCtrl.abort()
    sseCtrl = null
  }
}

export function subscribeEvents(onEvent: (e: TaskEvent) => void): () => void {
  sseListeners.add(onEvent)
  startSharedSSE()
  return () => {
    sseListeners.delete(onEvent)
    if (sseListeners.size === 0) stopSharedSSE()
  }
}

/** 平台侧仓库视图（v9.3.0 发现面投影；与后端 PlatformRepoView 对齐）。 */
export interface PlatformRepoView {
  platform: string
  owner: string
  repo: string
  full_name: string
  description?: string
  default_branch?: string
  private: boolean
  archived: boolean
}

/** 控制台问答历史单轮（v9.5.0 GET /ask/history）。 */
export interface AskTurn {
  question: string
  answer: string
  at?: string
}

/** 控制台问答历史响应（v9.5.0）。 */
export interface AskHistoryRes {
  ok: boolean
  turns: AskTurn[]
  summary?: string
  message: string
}

/** 控制台流式问答 SSE 帧（v9.5.0 POST /ask/stream）。 */
export type AskStreamFrame =
  | {
      type: 'delta'
      phase?: 'reasoning' | 'text'
      iteration?: number
      seq?: number
      final?: boolean
      text?: string
    }
  | {
      type: 'tool'
      tool: string
      duration_ms?: number
      error?: string
    }
  | {
      type: 'final'
      answer: string
    }
  | {
      type: 'error'
      message: string
    }

/**
 * streamAsk —— POST /ask/stream SSE 消费器（v9.5.0）。
 * 预检失败（400/403/404/503 等非 SSE 响应）抛 ApiError；
 * 正常 SSE 逐帧解析 data: JSON 回调 onFrame，支持 AbortSignal 随时中断。
 */
async function streamAsk(
  payload: {
    platform: string
    owner: string
    repo: string
    number: string
    question: string
  },
  opts: {
    signal?: AbortSignal
    onFrame: (frame: AskStreamFrame) => void
  },
): Promise<void> {
  const headers = buildApiHeaders(true, 'text/event-stream')
  const tok = getToken()
  const res = await fetch(`${API_BASE}/ask/stream`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: opts.signal,
  })
  const ct = (res.headers.get('content-type') || '').toLowerCase()
  if (!res.ok || !res.body || !ct.includes('text/event-stream')) {
    const text = await res.text().catch(() => '')
    const json = parseJsonSafe(text)
    const payloadObj = json as ApiEnvelopeLike | null
    const msg = extractApiErrorMessage(json, payloadObj, res.status)
    const rawFallback = text.trim()
    const finalMsg =
      msg || (rawFallback && !rawFallback.startsWith('<') ? rawFallback : `HTTP ${res.status}`)
    const traceId = payloadObj?.trace_id || res.headers.get('X-Trace-Id') || undefined
    if (res.status === 401 && tok) {
      notifyUnauthorized()
    }
    throw new ApiError(res.status, payloadObj?.code, finalMsg, traceId)
  }

  await consumeSseStream(res.body, (frame) => {
    try {
      opts.onFrame(JSON.parse(frame.data) as AskStreamFrame)
    } catch {
      /* 非 JSON 帧（注释/保活等）忽略 */
    }
  })
}
