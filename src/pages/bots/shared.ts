import type { AgentManifest, BotConfig, BotTemplate, ReviewBot } from '../../api/client'

/** 审查角色词表（与后端 bot.RoleKeys 同序）。 */
export const ROLE_OPTIONS = [
  { value: 'general', label: '通用审查' },
  { value: 'security', label: '安全审计' },
  { value: 'architecture', label: '架构审查' },
  { value: 'correctness', label: '正确性审查' },
  { value: 'performance', label: '性能审查' },
  { value: 'requirement', label: '需求验收' },
  { value: 'go-concurrency', label: 'Go 并发' },
  { value: 'database', label: '数据库' },
  { value: 'kubernetes', label: 'Kubernetes' },
  { value: 'api-contract', label: 'API 契约' },
  { value: 'test', label: '测试' },
  { value: 'distributed', label: '分布式系统' },
  { value: 'dependency', label: '依赖审计' },
  { value: 'release', label: '发布审计' },
  { value: 'custom', label: '自定义' },
]

export const ROLE_LABEL: Record<string, string> = Object.fromEntries(
  ROLE_OPTIONS.map((o) => [o.value, o.label]),
)

export const MODE_OPTIONS = [
  { value: 'native', label: 'native · 参与 R4 专家审查' },
  { value: 'delegated', label: 'delegated · 单 Harness 全量审查' },
]

export const GATE_OPTIONS = [
  { value: 'advisory', label: 'Advisory · 仅建议，不阻断' },
  { value: 'blocking', label: 'Blocking · 进入 R5 否决面' },
]

export const SANDBOX_OPTIONS = [
  { value: 'readonly', label: 'readonly（当前支持）' },
  // 设计 §10.3：sandbox 只能收窄；写/网络权限尚未接线，后端 fail-closed 拒绝。
  { value: 'write', label: 'write（未接线，后端拒绝）', disabled: true },
  { value: 'network', label: 'network（未接线，后端拒绝）', disabled: true },
]

export const EVENT_OPTIONS = [
  { value: 'cr.opened', label: 'cr.opened' },
  { value: 'cr.synchronize', label: 'cr.synchronize' },
  { value: 'cr.synchronized', label: 'cr.synchronized' },
  { value: 'cr.reopened', label: 'cr.reopened' },
]

export const STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  published: '已发布',
  disabled: '已停用',
}

export const STATUS_TONE: Record<string, string> = {
  draft: 'info',
  published: 'low',
  disabled: 'medium',
}

/** 新建 Bot 的默认配置（schema v1）。 */
export function emptyBotConfig(): BotConfig {
  return {
    schema_version: 'argus.bot/v1',
    slug: '',
    name: '',
    description: '',
    role: 'general',
    harness: '',
    execution_mode: 'native',
    gate_mode: 'advisory',
    instructions: '',
    skill_refs: [],
    triggers: { paths: [], labels: [], events: [] },
    execution: { timeout_seconds: 900, sandbox: 'readonly', max_review_n: 1 },
    model: '',
  }
}

/** 服务端 Bot → 可提交配置。 */
export function botToConfig(b: ReviewBot): BotConfig {
  return {
    schema_version: b.schema_version || 'argus.bot/v1',
    slug: b.slug,
    name: b.name,
    description: b.description || '',
    role: b.role,
    harness: b.harness,
    execution_mode: b.execution_mode || 'native',
    gate_mode: b.gate_mode || 'advisory',
    instructions: b.instructions || '',
    skill_refs: b.skill_refs || [],
    triggers: {
      paths: b.triggers?.paths || [],
      labels: b.triggers?.labels || [],
      events: b.triggers?.events || [],
    },
    execution: {
      timeout_seconds: b.execution?.timeout_seconds ?? 900,
      sandbox: b.execution?.sandbox || 'readonly',
      max_review_n: b.execution?.max_review_n ?? 1,
    },
    model: b.model || '',
  }
}

/** 模板 → 配置建议值（harness 由用户选择）。 */
export function templateToConfig(t: BotTemplate): Partial<BotConfig> {
  return {
    role: t.role,
    gate_mode: t.gate_mode,
    instructions: t.instructions || '',
    skill_refs: t.skill_refs || [],
    triggers: {
      paths: t.triggers?.paths || [],
      labels: t.triggers?.labels || [],
      events: t.triggers?.events || [],
    },
  }
}

/** 已启用插件（harness 候选）。 */
export function harnessOptions(agents: AgentManifest[]) {
  return agents
    .filter((a) => a.enabled && !a.unavailableReason)
    .map((a) => ({
      value: a.name,
      label: `${a.name}${a.kind === 0 ? ' · 内置' : a.kind === 1 ? ' · CLI' : ' · 远程'}`,
    }))
}

/** Unix 秒 → 本地时间文本。 */
export function timeText(v?: number): string {
  if (!v) return '—'
  return new Date(v * 1000).toLocaleString()
}
