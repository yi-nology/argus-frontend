import { fmtNum } from '../../constants/vocab'
import type { CostBotRow, CostRepoRow, CostStepRow } from '../../api/client'

/** 成本展示：0 = 未计价（与报告口径一致，不渲染 $0.0000 造成已计价假象）。 */
export function fmtUsd(v?: number | null): string {
  if (v === undefined || v === null || Number.isNaN(v)) return '—'
  if (v <= 0) return '—'
  if (v < 0.00005) return '<$0.0001'
  return `$${v.toFixed(4)}`
}

/** Bot 身份展示：空 slug = 存量/无冻结 Bot 身份任务的未归因桶。 */
export function botLabel(slug?: string): string {
  const s = (slug ?? '').trim()
  return s || '未归因'
}

/** 工作流 + 版本标签（版本缺失退 slug）。 */
export function workflowLabel(slug?: string, version?: number): string {
  const s = (slug ?? '').trim()
  if (!s) return '—'
  return version && version > 0 ? `${s}@v${version}` : s
}

/** 每仓月度预算提示（0 = 未设限，避免误读成 0 额度）。 */
export function budgetHint(budget?: number): string {
  return budget && budget > 0 ? `每仓月上限 ${fmtNum(budget)}` : '未设每仓月度上限'
}

/** 步骤状态计数摘要（带文字，不做纯色暗示）。 */
export function stepStatusText(row: Pick<CostStepRow, 'completed' | 'failed' | 'skipped'>): string {
  return `完成 ${fmtNum(row.completed)} · 失败 ${fmtNum(row.failed)} · 跳过 ${fmtNum(row.skipped)}`
}

export function repoRowKey(row: Pick<CostRepoRow, 'platform' | 'owner' | 'repo'>): string {
  return `${row.platform}/${row.owner}/${row.repo}`
}

export function stepRowKey(row: CostStepRow): string {
  return `${row.workflow}@${row.workflow_version}/${row.step}/${row.bot}`
}

export function botRowKey(row: CostBotRow): string {
  return row.slug || '__unattributed__'
}

/** 归因口径说明（页面常驻提示，与后端 service_cost.go 注释同源）。 */
export const COST_ATTRIBUTION_NOTE =
  '三账口径与 /usage/monthly 一致：配额账=窗口内已完成任务 tokens、实销=逐调用 usage_events、活跃预留=当前有效预留（不随月份回溯）；多 Bot 工作流按 wf_step 成本权重分摊任务级三账，无冻结 Bot 身份的任务归入「未归因」。'
