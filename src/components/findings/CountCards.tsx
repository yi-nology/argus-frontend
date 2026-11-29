import { Col, Row } from 'antd'
import type { FindingCounts } from '../../api/client'
import { StatCard } from '../Widgets'
import { fmtNum } from '../../constants/vocab'
import { t } from '../../theme/tokens'

/** 指纹账本计数卡：总数 / 未抑制 / 已抑制 / 本轮未复现（stale≠已修复）。 */
export default function CountCards({ counts }: { counts: FindingCounts | null }) {
  return (
    <Row gutter={[16, 16]} style={{ marginBottom: t.space.lg }}>
      <Col xs={12} md={6}>
        <StatCard label="指纹总数" value={fmtNum(counts?.total ?? 0)} />
      </Col>
      <Col xs={12} md={6}>
        <StatCard
          label="未抑制"
          value={fmtNum(counts?.open ?? 0)}
          tone={counts?.open ? 'attention' : 'default'}
        />
      </Col>
      <Col xs={12} md={6}>
        <StatCard label="已抑制" value={fmtNum(counts?.suppressed ?? 0)} />
      </Col>
      <Col xs={12} md={6}>
        <StatCard
          label="本轮未复现"
          value={fmtNum(counts?.stale ?? 0)}
          hint="历史报过、最近一轮没再出现；待人工确认（不等于已修复）"
          tone={counts?.stale ? 'attention' : 'default'}
        />
      </Col>
    </Row>
  )
}
