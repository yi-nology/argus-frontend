/**
 * ReportOutputCard —— 报告输出与预检卡（v9.6.0 合并）：
 * 把原先各自独占一整张卡片的「报告模式」「报告模板」以及错放在回复卡里的「OCR 预检」
 * 收口到同一张紧凑双列卡内，信息密度翻倍且职责归位。
 */
import { Col, Row, Select, Space, Switch, Tooltip, Typography } from 'antd'
import { FileTextOutlined, InfoCircleOutlined } from '@ant-design/icons'
import { t } from '../../theme/tokens'
import { Panel } from '../Widgets'
import { REPORT_MODES, REPORT_TEMPLATES, type FormState } from './types'

interface Props {
  state: FormState
  patch: (p: Partial<FormState>) => void
}

export default function ReportOutputCard({ state, patch }: Props) {
  return (
    <Panel
      title={
        <Space size={t.space.sm}>
          <FileTextOutlined style={{ color: t.color.textMuted }} />
          <span>报告输出与预检</span>
        </Space>
      }
      style={{ marginBottom: t.space.lg }}
    >
      <Row gutter={[t.space.xl, t.space.lg]}>
        <Col xs={24} md={12}>
          <div style={{ marginBottom: t.space.xs }}>
            <Typography.Text strong className="t-sm">
              报告模式
            </Typography.Text>
            <Tooltip title="控制评审产出形态：simple=合入决策简报；detailed=深度报告；both=简报+深度报告高低搭配。">
              <InfoCircleOutlined style={{ marginLeft: t.space.xs, color: t.color.textSubtle }} />
            </Tooltip>
          </div>
          <Select
            value={state.reportMode}
            onChange={(v) => patch({ reportMode: v })}
            options={REPORT_MODES}
            style={{ width: '100%' }}
          />
          <div className="meta-sm" style={{ marginTop: t.space.xs }}>
            裁决链：本设置 &gt; 实例 env（ARGUS_REPORT_MODE）&gt; detailed
          </div>
          <div className="meta-sm" style={{ marginTop: t.space.xs }}>
            简报结论图例：<b>Go</b> 无未解决意见可合入 · <b>有条件 Go</b> 须完成必做清单 ·{' '}
            <b>No-Go</b> 禁止合入
          </div>
        </Col>

        <Col xs={24} md={12}>
          <div style={{ marginBottom: t.space.xs }}>
            <Typography.Text strong className="t-sm">
              报告模板
            </Typography.Text>
            <Tooltip title="覆盖部署默认的 Markdown 报告章节结构。">
              <InfoCircleOutlined style={{ marginLeft: t.space.xs, color: t.color.textSubtle }} />
            </Tooltip>
          </div>
          <Select
            value={state.reportTemplate}
            onChange={(v) => patch({ reportTemplate: v })}
            options={REPORT_TEMPLATES}
            style={{ width: '100%' }}
          />
          <div className="meta-sm" style={{ marginTop: t.space.xs }}>
            裁决链：任务级 &gt; 本设置 &gt; 仓库 yaml &gt; 部署默认
          </div>
        </Col>
      </Row>

      <div
        style={{
          marginTop: t.space.lg,
          paddingTop: t.space.md,
          borderTop: `1px solid ${t.color.borderMuted}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: t.space.md,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <Typography.Text strong className="t-sm">
            OCR 预检（文件分诊与规则注入）
          </Typography.Text>
          <div className="meta-sm" style={{ marginTop: 2 }}>
            服务端点由部署环境变量锁定（安全红线）；此处仅控制本仓库是否启用
          </div>
        </div>
        <Switch
          checked={state.ocrEnabled}
          onChange={(v) => patch({ ocrEnabled: v })}
          checkedChildren="启用"
          unCheckedChildren="关闭"
        />
      </div>
    </Panel>
  )
}
