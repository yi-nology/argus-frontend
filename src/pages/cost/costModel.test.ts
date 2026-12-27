import { describe, expect, it } from 'vitest'
import {
  COST_ATTRIBUTION_NOTE,
  botLabel,
  botRowKey,
  budgetHint,
  fmtUsd,
  repoRowKey,
  stepRowKey,
  stepStatusText,
  workflowLabel,
} from './costModel'

describe('costModel formatting', () => {
  it('fmtUsd: 0/空/NaN 显示 —（未计价不渲染 $0.0000），小值/常规值按 4 位美元', () => {
    expect(fmtUsd(undefined)).toBe('—')
    expect(fmtUsd(null)).toBe('—')
    expect(fmtUsd(Number.NaN)).toBe('—')
    expect(fmtUsd(0)).toBe('—')
    expect(fmtUsd(0.00001)).toBe('<$0.0001')
    expect(fmtUsd(0.0042)).toBe('$0.0042')
    expect(fmtUsd(1.5)).toBe('$1.5000')
  })

  it('botLabel / workflowLabel / budgetHint', () => {
    expect(botLabel('go-review')).toBe('go-review')
    expect(botLabel('')).toBe('未归因')
    expect(botLabel('  ')).toBe('未归因')
    expect(workflowLabel('wf-deep', 2)).toBe('wf-deep@v2')
    expect(workflowLabel('wf-deep', 0)).toBe('wf-deep')
    expect(workflowLabel('')).toBe('—')
    expect(budgetHint(1000)).toBe('每仓月上限 1,000')
    expect(budgetHint(0)).toBe('未设每仓月度上限')
  })

  it('stepStatusText / rowKey / attribution note', () => {
    expect(stepStatusText({ completed: 2, failed: 1, skipped: 0 })).toBe('完成 2 · 失败 1 · 跳过 0')
    expect(repoRowKey({ platform: 'gitea', owner: 'acme', repo: 'app' })).toBe('gitea/acme/app')
    expect(
      stepRowKey({
        workflow: 'wf-deep',
        workflow_version: 2,
        step: 'base',
        bot: 'go-review',
        runs: 1,
        completed: 1,
        failed: 0,
        skipped: 0,
        duration_ms: 1000,
        step_tokens_used: 60,
        step_cost_usd: 0.03,
        quota_tokens: 150,
        real_tokens: 75,
        reserved_tokens: 30,
        calls: 1,
      }),
    ).toBe('wf-deep@2/base/go-review')
    expect(
      botRowKey({
        slug: '',
        tasks: 1,
        quota_tokens: 0,
        real_tokens: 0,
        reserved_tokens: 0,
        cost_usd: 0,
        calls: 0,
      }),
    ).toBe('__unattributed__')
    expect(COST_ATTRIBUTION_NOTE).toContain('/usage/monthly')
    expect(COST_ATTRIBUTION_NOTE).toContain('wf_step')
  })
})
