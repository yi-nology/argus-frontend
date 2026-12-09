import { describe, expect, it } from 'vitest'
import { configToFormValues, formValuesToConfig, parseWorkflowConfig, stepsSummary } from './shared'

describe('workflow shared helpers', () => {
  it('config ↔ form values 往返保持语义（含 when 全字段）', () => {
    const cfg = {
      schema_version: 'argus.workflow/v1',
      slug: 'wf',
      name: 'WF',
      description: '',
      steps: [
        {
          id: 'base',
          bot: 'go-expert',
          mode: 'review',
          needs: [],
          input_from: [],
          when: {
            paths: ['**/*.go'],
            labels: [],
            events: [],
            match: 'all',
            min_impact_risk: 'high',
          },
        },
        {
          id: 'cross',
          bot: 'adv',
          bot_version: 2,
          mode: 'cross_review',
          needs: ['base'],
          input_from: ['base'],
          when: { match: 'any' },
        },
      ],
      limits: { max_parallel: 2, max_tokens_per_step: 5000 },
    }
    const back = formValuesToConfig(configToFormValues(cfg))
    expect(back.steps[0].when).toEqual(cfg.steps[0].when)
    // 省略的 when 维度被表单规范化为空集合/缺省值（与后端 Normalize 口径一致）。
    expect(back.steps[1].when).toEqual({
      paths: [],
      labels: [],
      events: [],
      match: 'any',
      min_impact_risk: '',
    })
    expect(back.steps[1].needs).toEqual(['base'])
    expect(back.limits).toEqual(cfg.limits)
  })

  it('parseWorkflowConfig：非法/缺步骤返回 null，合法补 when 默认值', () => {
    expect(parseWorkflowConfig(undefined)).toBeNull()
    expect(parseWorkflowConfig('{')).toBeNull()
    expect(parseWorkflowConfig('{"steps":[]}')).not.toBeNull()
    const cfg = parseWorkflowConfig('{"steps":[{"id":"a","bot":"b"}]}')
    expect(cfg?.steps[0].when?.match).toBe('all')
    expect(cfg?.steps[0].mode).toBe('review')
  })

  it('stepsSummary 标注 delegated Bot 与钉定版本', () => {
    const cfg = parseWorkflowConfig(
      '{"steps":[{"id":"a","bot":"del-bot"},{"id":"b","bot":"n","bot_version":3,"mode":"cross_review"}]}',
    )
    const text = stepsSummary(cfg, { 'del-bot': 'delegated' })
    expect(text).toContain('a=del-bot(review/del)')
    expect(text).toContain('b=n@v3(cross)')
  })
})
