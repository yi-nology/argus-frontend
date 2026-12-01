/**
 * ReplyControlCard —— 回复策略与降噪核心卡（v9.6.0 重构）：
 * 3 张场景预设选卡 + 频次/数量/级别三列精排（快捷档位胶囊替代笨重 Slider）+
 * 策略语义实时预览与近 30 天真实生效 KPI 同屏对照。
 */
import { Col, InputNumber, Row, Select, Space, Tooltip, Typography } from 'antd'
import { CommentOutlined, EyeOutlined, InfoCircleOutlined } from '@ant-design/icons'
import type { RepoStatsRow } from '../../api/client'
import { SEVERITY_FLOOR_OPTIONS, fmtNum } from '../../constants/vocab'
import { t } from '../../theme/tokens'
import { Panel } from '../Widgets'
import { PRESETS, previewText, type FormState } from './types'

const THROTTLE_PILLS = [
  { label: '不节流', value: 0 },
  { label: '30分', value: 30 },
  { label: '1小时', value: 60 },
  { label: '4小时', value: 240 },
  { label: '24小时', value: 1440 },
]

const CAP_PILLS = [
  { label: '不封顶', value: 0 },
  { label: '5 条', value: 5 },
  { label: '10 条', value: 10 },
  { label: '20 条', value: 20 },
]

interface Props {
  state: FormState
  effect: RepoStatsRow | null | undefined
  patch: (p: Partial<FormState>) => void
}

export default function ReplyControlCard({ state, effect, patch }: Props) {
  const preview = previewText(state)

  return (
    <Panel
      title={
        <Space size={t.space.sm}>
          <CommentOutlined style={{ color: t.color.textMuted }} />
          <span>回复策略与降噪</span>
        </Space>
      }
      extra={<span className="meta-sm">修改对下一个审查任务生效</span>}
      style={{ marginBottom: t.space.lg }}
    >
      {/* 场景预设选卡 */}
      <div style={{ marginBottom: t.space.lg }}>
        <div className="meta-sm" style={{ marginBottom: t.space.sm }}>
          场景预设（点击一键应用下方三项旋钮）
        </div>
        <div className="preset-grid">
          {PRESETS.map((p) => {
            const matched =
              state.throttle === (p.values.throttle ?? 0) &&
              state.cap === (p.values.cap ?? 0) &&
              state.floor === (p.values.floor ?? '')
            return (
              <button
                key={p.label}
                type="button"
                className={matched ? 'preset-card active' : 'preset-card'}
                aria-pressed={matched}
                onClick={() => patch(p.values)}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: t.space.xs,
                  }}
                >
                  <span className="t-sm t-semibold">{p.label}</span>
                  {matched && <span className="sev sev-accent">当前匹配</span>}
                </div>
                <span className="meta-sm">{p.desc}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 三列旋钮 */}
      <Row gutter={[t.space.xl, t.space.lg]}>
        <Col xs={24} md={8}>
          <div style={{ marginBottom: t.space.xs }}>
            <Typography.Text strong className="t-sm">
              回复频次节流
            </Typography.Text>
            <Tooltip title="同一 MR 在该时间窗内不重复回帖（审查与报告照常生成，仅不回帖）。0 = 不节流。">
              <InfoCircleOutlined style={{ marginLeft: t.space.xs, color: t.color.textSubtle }} />
            </Tooltip>
          </div>
          <InputNumber
            min={0}
            max={1440}
            value={state.throttle}
            onChange={(v) => patch({ throttle: v ?? 0 })}
            suffix="分钟"
            style={{ width: '100%' }}
          />
          <div className="knob-pills">
            {THROTTLE_PILLS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={state.throttle === opt.value ? 'knob-pill active' : 'knob-pill'}
                onClick={() => patch({ throttle: opt.value })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </Col>

        <Col xs={24} md={8}>
          <div style={{ marginBottom: t.space.xs }}>
            <Typography.Text strong className="t-sm">
              单报告回复数量上限
            </Typography.Text>
            <Tooltip title="单份报告最多回帖的意见条数，超出按严重度取 top N，其余以计数行略去。0 = 不封顶。">
              <InfoCircleOutlined style={{ marginLeft: t.space.xs, color: t.color.textSubtle }} />
            </Tooltip>
          </div>
          <InputNumber
            min={0}
            max={50}
            value={state.cap}
            onChange={(v) => patch({ cap: v ?? 0 })}
            suffix="条 / 报告"
            style={{ width: '100%' }}
          />
          <div className="knob-pills">
            {CAP_PILLS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={state.cap === opt.value ? 'knob-pill active' : 'knob-pill'}
                onClick={() => patch({ cap: opt.value })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </Col>

        <Col xs={24} md={8}>
          <div style={{ marginBottom: t.space.xs }}>
            <Typography.Text strong className="t-sm">
              最低回帖严重级
            </Typography.Text>
            <Tooltip title="只回帖该级别及以上的意见；更低级别静默，报告中保留计数。">
              <InfoCircleOutlined style={{ marginLeft: t.space.xs, color: t.color.textSubtle }} />
            </Tooltip>
          </div>
          <Select
            value={state.floor}
            onChange={(v) => patch({ floor: v })}
            options={SEVERITY_FLOOR_OPTIONS}
            style={{ width: '100%' }}
          />
          <div className="meta-sm" style={{ marginTop: t.space.sm }}>
            低于地板的意见静默不上行内评论，仍在报告尾注留痕
          </div>
        </Col>
      </Row>

      {/* 策略预览 + 近 30 天生效对照条 */}
      <div className="setting-summary-band">
        <div style={{ flex: '1 1 280px', minWidth: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: t.space.xs,
              marginBottom: t.space.xs,
            }}
          >
            <EyeOutlined style={{ color: t.color.accent }} />
            <span className="t-xs t-semibold">生效规则预览</span>
          </div>
          <div className="t-sm" style={{ color: t.color.textMuted }}>
            {preview}
          </div>
        </div>

        <div className="setting-kpi-strip">
          <div className="setting-kpi-cell">
            <span className="meta-sm">30天任务</span>
            <span className="num t-md t-semibold">{fmtNum(effect?.tasks_done ?? 0)}</span>
          </div>
          <div className="setting-kpi-cell">
            <span className="meta-sm">节流跳过</span>
            <span
              className="num t-md t-semibold"
              style={{ color: (effect?.reply_throttled ?? 0) > 0 ? t.color.attention : undefined }}
            >
              {fmtNum(effect?.reply_throttled ?? 0)} 次
            </span>
          </div>
          <div className="setting-kpi-cell">
            <span className="meta-sm">级别静默</span>
            <span className="num t-md t-semibold">{fmtNum(effect?.silenced_floor ?? 0)} 条</span>
          </div>
          <div className="setting-kpi-cell">
            <span className="meta-sm">上限静默</span>
            <span className="num t-md t-semibold">{fmtNum(effect?.silenced_cap ?? 0)} 条</span>
          </div>
        </div>
      </div>
    </Panel>
  )
}
