import {
  Alert,
  Button,
  Col,
  Descriptions,
  Input,
  Popconfirm,
  Row,
  Space,
  Statistic,
  Tag,
  Typography,
} from 'antd'
import {
  AuditOutlined,
  CheckCircleFilled,
  CheckCircleOutlined,
  CloseCircleFilled,
  ReloadOutlined,
  SendOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import type { FixPushPreview } from '../../api/client'
import { Panel } from '../Widgets'
import { t } from '../../theme/tokens'

interface Props {
  prev: FixPushPreview
  knownTaskId?: string
  knownHead?: string
  confirmable: boolean
  busy: boolean
  onRefresh: () => void
  onViewTask: (taskId: string) => void
  onGoApprovals: () => void
  onConfirm: () => void
}

/**
 * 就绪态卡：五项检查徽章 + 任务/head 元信息 + 可推送判定提示 + 确认表单。
 * 确认是不可撤销写操作（Popconfirm 二次确认 + 后端 expected_remote_head 绑定）。
 */
export default function ReadinessCard({
  prev,
  knownTaskId,
  knownHead,
  confirmable,
  busy,
  onRefresh,
  onViewTask,
  onGoApprovals,
  onConfirm,
}: Props) {
  const checks = [
    { ok: !!knownTaskId, label: '任务存在' },
    { ok: !!knownHead, label: 'head 已绑定' },
    { ok: prev.mode === 'confirm', label: `推送模式 ${prev.mode || '—'}` },
    {
      ok: !!knownTaskId && (prev.pending_approvals ?? 0) === 0,
      label: `高危审批齐备（${prev.pending_approvals ?? 0} 待批）`,
    },
    { ok: prev.ready, label: '后端判定就绪' },
  ]

  return (
    <Panel
      title={
        <Space>
          就绪态
          <Tag color={confirmable ? 'success' : 'warning'}>
            {confirmable ? '可推送' : '不可推送'}
          </Tag>
          {prev.mode && <Tag>mode: {prev.mode}</Tag>}
        </Space>
      }
      extra={
        <Space>
          {knownTaskId && (
            <Button size="small" onClick={() => onViewTask(knownTaskId)}>
              任务详情
            </Button>
          )}
          <Button size="small" icon={<ReloadOutlined />} onClick={onRefresh}>
            刷新
          </Button>
        </Space>
      }
    >
      <Space wrap size={[t.space.sm, t.space.sm]} style={{ marginBottom: t.space.lg }}>
        {checks.map((c) => (
          <Tag
            key={c.label}
            color={c.ok ? 'success' : 'error'}
            icon={c.ok ? <CheckCircleFilled /> : <CloseCircleFilled />}
          >
            {c.label}
          </Tag>
        ))}
      </Space>

      <Row gutter={[t.space.xxl, t.space.md]} style={{ marginBottom: t.space.lg }}>
        <Col xs={12} md={5}>
          <Statistic
            title="待审批高危票"
            value={prev.pending_approvals ?? 0}
            styles={{
              content: { color: prev.pending_approvals ? t.color.attention : undefined },
            }}
          />
        </Col>
        <Col xs={24} md={19}>
          <Descriptions
            size="small"
            column={{ xs: 1, md: 2 }}
            colon={false}
            items={[
              {
                key: 'task',
                label: '任务',
                children: <span className="mono">{knownTaskId || '—'}</span>,
              },
              {
                key: 'head',
                label: 'head',
                children: <span className="mono">{(knownHead || '').slice(0, 16) || '—'}</span>,
              },
              {
                key: 'fix',
                label: '修复状态',
                children: <Tag>{prev.fix_status || '—'}</Tag>,
              },
              { key: 'mode', label: '推送模式', children: <Tag>{prev.mode || '—'}</Tag> },
            ]}
          />
        </Col>
      </Row>

      <Alert
        showIcon
        type={confirmable ? 'success' : 'warning'}
        icon={confirmable ? <CheckCircleOutlined /> : <WarningOutlined />}
        title={confirmable ? '审批齐备，可确认推送' : '暂不可确认'}
        description={prev.message}
        action={
          (prev.pending_approvals ?? 0) > 0 ? (
            <Button size="small" icon={<AuditOutlined />} onClick={onGoApprovals}>
              去审批
            </Button>
          ) : undefined
        }
      />

      {confirmable && (
        <div style={{ marginTop: t.space.lg }}>
          <Row gutter={[t.space.lg, t.space.md]}>
            <Col xs={24} md={12}>
              <Typography.Text type="secondary">task_id（来自预览，只读）</Typography.Text>
              <Input className="mono" readOnly value={prev.task_id} />
            </Col>
            <Col xs={24} md={12}>
              <Typography.Text type="secondary">
                expected_remote_head（来自预览，只读）
              </Typography.Text>
              <Input className="mono" readOnly value={prev.head_sha} />
            </Col>
          </Row>
          <Space style={{ marginTop: t.space.lg }} wrap>
            <Popconfirm
              title="确认推送？该操作不可撤销"
              description="后端会再次校验审批票与 expected_remote_head；head 变更会拒绝。"
              okText="确认推送"
              okButtonProps={{ danger: true }}
              cancelText="取消"
              onConfirm={onConfirm}
            >
              <Button danger type="primary" icon={<SendOutlined />} loading={busy}>
                确认推送
              </Button>
            </Popconfirm>
            <Typography.Text type="secondary" className="meta-sm">
              推送目标为当前 head 对应的修复分支；失败会返回明确状态。
            </Typography.Text>
          </Space>
        </div>
      )}
    </Panel>
  )
}
