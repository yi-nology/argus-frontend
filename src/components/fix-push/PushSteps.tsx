import { Col, Row, Space, Typography } from 'antd'
import { Panel } from '../Widgets'
import { t } from '../../theme/tokens'

const STEPS = [
  { title: '预览就绪态', desc: '只读校验任务、当前 head 与待审批高危票，不写远端。' },
  { title: '高危审批', desc: 'critical / high 逐票批准（maintainer），缺票不可推送。' },
  { title: '确认推送', desc: '绑定 expected_remote_head；head 变更后拒绝，可读回对账。' },
]

/** 三步引导卡（未预览时的空态）：预览 → 审批 → 确认。 */
export default function PushSteps() {
  return (
    <Row gutter={[t.space.md, t.space.md]}>
      {STEPS.map((s, i) => (
        <Col xs={24} md={8} key={s.title}>
          <Panel bodyStyle={{ padding: t.space.md }} style={{ height: '100%' }}>
            <Space align="start" size={t.space.md}>
              <span
                className="t-xs"
                style={{
                  flex: `0 0 ${t.space.xxl}px`,
                  width: t.space.xxl,
                  height: t.space.xxl,
                  borderRadius: t.radius.xl,
                  display: 'grid',
                  placeItems: 'center',
                  fontWeight: t.weight.semibold,
                  color: t.color.surface,
                  background: t.color.accent,
                }}
              >
                {i + 1}
              </span>
              <div>
                <Typography.Text strong>{s.title}</Typography.Text>
                <div
                  className="meta-sm"
                  style={{ marginTop: t.space.xs, lineHeight: t.line.normal }}
                >
                  {s.desc}
                </div>
              </div>
            </Space>
          </Panel>
        </Col>
      ))}
    </Row>
  )
}
