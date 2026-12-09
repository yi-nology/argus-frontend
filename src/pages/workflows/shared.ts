import type { ReviewWorkflow, WorkflowConfig, WorkflowStep } from '../../api/client'

/** 步骤模式词表（与后端 reviewflow.ModeKeys 同序）。 */
export const STEP_MODE_OPTIONS = [
  { value: 'review', label: 'review · 独立审查' },
  { value: 'cross_review', label: 'cross_review · 复核上游 findings' },
]

/** 条件组合模式（V13-c）：all=每个已配置类型都命中（存量语义）；any=任一命中。 */
export const MATCH_OPTIONS = [
  { value: 'all', label: 'all · 类型间 AND（缺省）' },
  { value: 'any', label: 'any · 类型间 OR' },
]

/** 影响面风险下限（V13-c 风险路由）。 */
export const RISK_OPTIONS = [
  { value: 'low', label: 'low' },
  { value: 'medium', label: 'medium' },
  { value: 'high', label: 'high' },
]

/** 平台事件词表（与 Bot triggers 同源）。 */
export const STEP_EVENT_OPTIONS = [
  { value: 'cr.opened', label: 'cr.opened' },
  { value: 'cr.synchronize', label: 'cr.synchronize' },
  { value: 'cr.synchronized', label: 'cr.synchronized' },
  { value: 'cr.reopened', label: 'cr.reopened' },
]

export const WORKFLOW_STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  published: '已发布',
  disabled: '已停用',
}

export const WORKFLOW_STATUS_TONE: Record<string, string> = {
  draft: 'info',
  published: 'low',
  disabled: 'medium',
}

/** 新建 Workflow 的默认配置（schema v1；一条 review 步骤便于起步）。 */
export function emptyWorkflowConfig(): WorkflowConfig {
  return {
    schema_version: 'argus.workflow/v1',
    slug: '',
    name: '',
    description: '',
    steps: [
      {
        id: 'review',
        bot: '',
        mode: 'review',
        needs: [],
        input_from: [],
        when: { paths: [], labels: [], events: [], match: 'all' },
      },
    ],
    limits: { max_parallel: 3, max_tokens_per_step: 0 },
  }
}

/** 服务端投影 → 可提交配置（补默认值，与后端 Normalize 口径一致）。 */
export function workflowToConfig(w: ReviewWorkflow): WorkflowConfig {
  const cfg = parseWorkflowConfig(w.config_json)
  return {
    schema_version: cfg?.schema_version || 'argus.workflow/v1',
    slug: w.slug,
    name: w.name,
    description: w.description || '',
    steps: (cfg?.steps || []).map((s) => normalizeStep(s)),
    limits: {
      max_parallel: cfg?.limits?.max_parallel ?? 3,
      max_tokens_per_step: cfg?.limits?.max_tokens_per_step ?? 0,
    },
  }
}

/** —— 表单值 ↔ 配置互转（步骤用扁平 when_* 字段，便于 Form.List 编辑）—— */

export interface StepFormValues {
  id: string
  bot: string
  bot_version?: number
  mode: string
  needs?: string[]
  input_from?: string[]
  when_paths?: string[]
  when_labels?: string[]
  when_events?: string[]
  when_match: string
  when_risk?: string
}

export interface WorkflowFormValues {
  name: string
  slug: string
  description?: string
  max_parallel?: number
  max_tokens_per_step?: number
  steps: StepFormValues[]
}

export function configToFormValues(cfg: WorkflowConfig): WorkflowFormValues {
  return {
    name: cfg.name,
    slug: cfg.slug,
    description: cfg.description || '',
    max_parallel: cfg.limits?.max_parallel ?? 3,
    max_tokens_per_step: cfg.limits?.max_tokens_per_step ?? 0,
    steps: (cfg.steps || []).map((s) => ({
      id: s.id || '',
      bot: s.bot || '',
      bot_version: s.bot_version || 0,
      mode: s.mode || 'review',
      needs: s.needs || [],
      input_from: s.input_from || [],
      when_paths: s.when?.paths || [],
      when_labels: s.when?.labels || [],
      when_events: s.when?.events || [],
      when_match: s.when?.match || 'all',
      when_risk: s.when?.min_impact_risk || '',
    })),
  }
}

export function formValuesToConfig(v: WorkflowFormValues): WorkflowConfig {
  return {
    schema_version: 'argus.workflow/v1',
    slug: (v.slug || '').trim(),
    name: (v.name || '').trim(),
    description: (v.description || '').trim(),
    steps: (v.steps || []).map((s) => ({
      id: (s.id || '').trim(),
      bot: s.bot,
      bot_version: s.bot_version || 0,
      mode: s.mode || 'review',
      needs: s.needs || [],
      input_from: s.input_from || [],
      when: {
        paths: s.when_paths || [],
        labels: s.when_labels || [],
        events: s.when_events || [],
        match: s.when_match || 'all',
        min_impact_risk: s.when_risk || '',
      },
    })),
    limits: {
      max_parallel: v.max_parallel ?? 3,
      max_tokens_per_step: v.max_tokens_per_step ?? 0,
    },
  }
}

export function parseWorkflowConfig(raw?: string): WorkflowConfig | null {
  if (!raw) return null
  try {
    const cfg = JSON.parse(raw) as WorkflowConfig
    if (!cfg || !Array.isArray(cfg.steps)) return null
    return { ...cfg, steps: cfg.steps.map((s) => normalizeStep(s)) }
  } catch {
    return null
  }
}

export function normalizeStep(s: WorkflowStep): WorkflowStep {
  return {
    id: s.id || '',
    bot: s.bot || '',
    bot_version: s.bot_version || 0,
    mode: s.mode || 'review',
    needs: s.needs || [],
    input_from: s.input_from || [],
    when: {
      paths: s.when?.paths || [],
      labels: s.when?.labels || [],
      events: s.when?.events || [],
      match: s.when?.match || 'all',
      min_impact_risk: s.when?.min_impact_risk || '',
    },
  }
}

/** 步骤单行摘要（列表描述列）。botModes: slug→execution_mode（delegated 标注）。 */
export function stepsSummary(
  cfg: WorkflowConfig | null,
  botModes?: Record<string, string>,
): string {
  if (!cfg || cfg.steps.length === 0) return '（无步骤）'
  return cfg.steps
    .map((s) => {
      const mode = s.mode === 'cross_review' ? 'cross' : 'review'
      const delegated = botModes?.[s.bot] === 'delegated' ? '/del' : ''
      const ver = s.bot_version ? `@v${s.bot_version}` : ''
      return `${s.id}=${s.bot}${ver}(${mode}${delegated})`
    })
    .join('、')
}

/** Unix 秒 → 本地时间文本。 */
export function timeText(v?: number): string {
  if (!v) return '—'
  return new Date(v * 1000).toLocaleString()
}
