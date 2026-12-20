import type { RepoSettingsValues } from '../../api/client'
import type { Coords } from '../RepoPicker'
import type { FormState } from './types'

export function parseRepoFromParams(params: URLSearchParams): Coords | null {
  const platform = (params.get('platform') || '').trim()
  const owner = (params.get('owner') || '').trim()
  const repo = (params.get('repo') || '').trim()
  if (!owner || !repo) return null
  return { platform, owner, repo }
}

export function resolveDefaultPlatform(
  opts?: { deployed_platforms?: string[]; platforms?: string[] } | null,
): string {
  return opts?.deployed_platforms?.[0] || opts?.platforms?.[0] || ''
}

export function parseRepoSettingsValues(
  row?: {
    settings?: RepoSettingsValues | null
    settings_json?: string
  } | null,
): RepoSettingsValues {
  if (row?.settings) return row.settings
  if (row?.settings_json) return JSON.parse(row.settings_json) as RepoSettingsValues
  return {}
}

export function buildRepoSettingsPayload(state: FormState): RepoSettingsValues {
  return {
    comment_throttle_minutes: state.throttle > 0 ? state.throttle : undefined,
    findings_cap: state.cap > 0 ? state.cap : undefined,
    severity_floor: state.floor || undefined,
    ocr_delegate_enabled: state.ocrEnabled ? undefined : false,
    monthly_token_budget: state.monthlyBudget,
    task_token_budget: state.taskBudget,
    max_diff_chars: state.maxDiffChars,
    report_template: state.reportTemplate || undefined,
    report_mode: state.reportMode || undefined,
  }
}

export function hasRepoSettingsOverride(body: RepoSettingsValues): boolean {
  return Object.values(body).some((v) => v !== undefined)
}
