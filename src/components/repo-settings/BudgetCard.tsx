/**
 * BudgetCard —— 预算与上下文上限卡（v9.6.0 重构）：
 * 用紧凑快捷档位胶囊取代原先挤成一团的「数字框 + 常用值下拉」双控件拼接。
 */
import { Col, InputNumber, Row, Space, Typography } from 'antd'
import { ThunderboltOutlined } from '@ant-design/icons'
import { t } from '../../theme/tokens'
import { Panel } from '../Widgets'
import { DIFF_CAP_PRESETS, TOKEN_BUDGET_PRESETS, type FormState } from './types'

interface Props {
  state: FormState
  patch: (p: Partial<FormState>) => void
}

function PresetPills({
  options,
  current,
  onPick,
}: {
  options: { label: string; value: number }[]
  current?: number
  onPick: (v: number | undefined) => void
}) {
  return (
    <div className="knob-pills">
      {options.map((opt) => {
        const active = opt.value === 0 ? current === undefined : current === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            className={active ? 'knob-pill active' : 'knob-pill'}
            onClick={() => onPick(opt.value > 0 ? opt.value : undefined)}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

export default function BudgetCard({ state, patch }: Props) {
  return (
    <Panel
      title={
        <Space size={t.space.sm}>
          <ThunderboltOutlined style={{ color: t.color.textMuted }} />
          <span>预算与上下文上限</span>
        </Space>
      }
      extra={<span className="meta-sm">留空即继承全局部署默认</span>}
      style={{ marginBottom: t.space.lg }}
    >
      <Row gutter={[t.space.xl, t.space.lg]}>
        <Col xs={24} md={8}>
          <div style={{ marginBottom: t.space.xs }}>
            <Typography.Text strong className="t-sm">
              月度 Token 预算
            </Typography.Text>
          </div>
          <InputNumber
            min={1}
            max={1_000_000_000}
            value={state.monthlyBudget}
            onChange={(v) => patch({ monthlyBudget: v ?? undefined })}
            placeholder="跟随全局默认"
            style={{ width: '100%' }}
          />
          <PresetPills
            options={TOKEN_BUDGET_PRESETS}
            current={state.monthlyBudget}
            onPick={(v) => patch({ monthlyBudget: v })}
          />
        </Col>

        <Col xs={24} md={8}>
          <div style={{ marginBottom: t.space.xs }}>
            <Typography.Text strong className="t-sm">
              单任务 Token 预算
            </Typography.Text>
          </div>
          <InputNumber
            min={1}
            max={1_000_000_000}
            value={state.taskBudget}
            onChange={(v) => patch({ taskBudget: v ?? undefined })}
            placeholder="跟随全局默认"
            style={{ width: '100%' }}
          />
          <PresetPills
            options={TOKEN_BUDGET_PRESETS}
            current={state.taskBudget}
            onPick={(v) => patch({ taskBudget: v })}
          />
        </Col>

        <Col xs={24} md={8}>
          <div style={{ marginBottom: t.space.xs }}>
            <Typography.Text strong className="t-sm">
              Diff 字符上限
            </Typography.Text>
          </div>
          <InputNumber
            min={1}
            max={1_000_000_000}
            value={state.maxDiffChars}
            onChange={(v) => patch({ maxDiffChars: v ?? undefined })}
            placeholder="跟随全局默认"
            style={{ width: '100%' }}
          />
          <PresetPills
            options={DIFF_CAP_PRESETS}
            current={state.maxDiffChars}
            onPick={(v) => patch({ maxDiffChars: v })}
          />
        </Col>
      </Row>
    </Panel>
  )
}
