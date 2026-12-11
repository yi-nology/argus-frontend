/**
 * ReviewPolicy Studio 共享词表与助手（#16 后半批次 3）：
 * 与后端 internal/severity / internal/rpolicy 词表单源对齐。
 */

/** 策略状态词表（与后端 draft/published/disabled 同源）。 */
export const POLICY_STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  published: '已发布',
  disabled: '已删除',
}

export const POLICY_STATUS_TONE: Record<string, string> = {
  draft: 'default',
  published: 'green',
  disabled: 'red',
}

/** severity 地板词表（升序；后端 severity.Vocab 单源）。 */
export const SEVERITY_VOCAB = ['low', 'medium', 'high', 'critical']

/** 影响风险词表（升序；与 workflow when.min_impact_risk 同域）。 */
export const RISK_VOCAB = ['low', 'medium', 'high']

/** 报告形态词表（与后端 reportmode 同域）。 */
export const REPORT_MODE_VOCAB = ['simple', 'detailed', 'both']

/** 报告模板词表（与后端 reporttmpl 契约同源）。 */
export const REPORT_TEMPLATE_VOCAB = ['standard', 'smooth', 'minimal']

/** findings_cap 合法区间（与后端 rpolicy 契约同源）。 */
export const FINDINGS_CAP_MIN = 1
export const FINDINGS_CAP_MAX = 50

/** 策略值摘要（列表列展示）：各维度一行逗号串；全空 = 「默认（全维度不限）」。 */
export function policySummaryText(cfg: {
  severity_floor?: string
  findings_cap?: number
  min_impact_risk?: string
  advisory?: boolean
  report_mode?: string
  report_template?: string
}): string {
  const parts: string[] = []
  if (cfg.severity_floor) parts.push(`地板 ${cfg.severity_floor}`)
  if (cfg.findings_cap) parts.push(`封顶 ${cfg.findings_cap}`)
  if (cfg.min_impact_risk) parts.push(`风险≥${cfg.min_impact_risk}`)
  if (cfg.advisory) parts.push('advisory')
  if (cfg.report_mode) parts.push(`报告 ${cfg.report_mode}`)
  if (cfg.report_template) parts.push(`模板 ${cfg.report_template}`)
  return parts.length ? parts.join(' · ') : '默认（全维度不限）'
}

/** 时间文本（unix 秒 → 本地串；空值落 —）。 */
export function policyTimeText(unix?: number): string {
  if (!unix) return '—'
  return new Date(unix * 1000).toLocaleString()
}
