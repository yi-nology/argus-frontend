import { Col, Row, Space, Typography } from 'antd'
import { Panel, SeverityBadge } from '../Widgets'
import { SEVERITY_ORDER } from '../../constants/vocab'
import { t } from '../../theme/tokens'

interface Props {
  sevCounts: Record<string, number>
  topFiles: { file: string; total: number; suppressed: number }[]
  /** 点击噪声文件名 → 填入关键词筛选。 */
  onPickFile: (file: string) => void
}

/** 严重度分布 + 高频噪声文件（点击文件名可筛选）。 */
export default function DistributionCards({ sevCounts, topFiles, onPickFile }: Props) {
  if (Object.keys(sevCounts).length === 0 && topFiles.length === 0) return null
  return (
    <Row gutter={[16, 16]} style={{ marginBottom: t.space.lg }}>
      <Col xs={24} md={10}>
        <Panel title="严重度分布">
          <Space wrap size={t.space.md}>
            {SEVERITY_ORDER.filter((k) => sevCounts[k]).map((k) => (
              <span
                key={k}
                style={{ display: 'inline-flex', alignItems: 'center', gap: t.space.xs }}
              >
                <SeverityBadge severity={k} />
                <span className="num t-sm">{sevCounts[k]}</span>
              </span>
            ))}
          </Space>
        </Panel>
      </Col>
      <Col xs={24} md={14}>
        <Panel
          title="高频噪声文件"
          extra={
            <Typography.Text type="secondary" className="meta-sm">
              点击文件名筛选
            </Typography.Text>
          }
        >
          {topFiles.length === 0 ? (
            <Typography.Text type="secondary">暂无</Typography.Text>
          ) : (
            topFiles.map((f) => (
              <div
                key={f.file}
                className="list-row"
                role="button"
                tabIndex={0}
                onClick={() => onPickFile(f.file)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onPickFile(f.file)
                  }
                }}
              >
                <Typography.Text className="mono meta-sm" style={{ flex: 1 }} ellipsis>
                  {f.file}
                </Typography.Text>
                <Typography.Text className="meta-sm" style={{ whiteSpace: 'nowrap' }}>
                  共 {f.total} · 抑制 {f.suppressed}
                </Typography.Text>
              </div>
            ))
          )}
        </Panel>
      </Col>
    </Row>
  )
}
