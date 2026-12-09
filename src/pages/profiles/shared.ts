import type { AgentManifest, HarnessProfile, HarnessProfileConfig } from '../../api/client'

/** HarnessProfile 状态词表（与后端 hprofile.Status* 同源）。 */
export const PROFILE_STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  published: '已发布',
  disabled: '已停用',
}

export const PROFILE_STATUS_TONE: Record<string, string> = {
  draft: 'info',
  published: 'low',
  disabled: 'medium',
}

/** 沙箱档位：当前部署仅 readonly（写/网络未接线，后端 fail-closed）。 */
export const PROFILE_SANDBOX_OPTIONS = [
  { value: 'readonly', label: 'readonly（当前支持）' },
  { value: 'write', label: 'write（未接线，后端拒绝）', disabled: true },
  { value: 'network', label: 'network（未接线，后端拒绝）', disabled: true },
]

/** 新建 profile 的默认配置（schema v1）。 */
export function emptyProfileConfig(): HarnessProfileConfig {
  return {
    schema_version: 'argus.harness_profile/v1',
    slug: '',
    name: '',
    description: '',
    harness: '',
    execution: { timeout_seconds: 900, sandbox: 'readonly', max_review_n: 1 },
    model: '',
  }
}

/** 服务端投影 → 可提交配置（JSON 列缺失回落缺省）。 */
export function profileToConfig(hp: HarnessProfile): HarnessProfileConfig {
  let exec = hp.execution
  if (!exec && hp.execution_json) {
    try {
      exec = JSON.parse(hp.execution_json)
    } catch {
      exec = undefined
    }
  }
  return {
    schema_version: hp.schema_version || 'argus.harness_profile/v1',
    slug: hp.slug,
    name: hp.name,
    description: hp.description || '',
    harness: hp.harness,
    execution: {
      timeout_seconds: exec?.timeout_seconds ?? 900,
      sandbox: exec?.sandbox || 'readonly',
      max_review_n: exec?.max_review_n ?? 1,
    },
    model: '',
  }
}

/** 已启用插件（harness 候选；与 Bot Studio 同源过滤）。 */
export function profileHarnessOptions(agents: AgentManifest[]) {
  return agents
    .filter((a) => a.enabled && !a.unavailableReason)
    .map((a) => ({
      value: a.name,
      label: `${a.name}${a.kind === 0 ? ' · 内置' : a.kind === 1 ? ' · CLI' : ' · 远程'}`,
    }))
}

/** Unix 秒 → 本地时间文本。 */
export function profileTimeText(v?: number): string {
  if (!v) return '—'
  return new Date(v * 1000).toLocaleString()
}
