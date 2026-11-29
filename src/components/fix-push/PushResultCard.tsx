import { Button, Space, Tag, Typography } from 'antd'
import type { FixPushResult } from '../../api/client'
import { Panel } from '../Widgets'
import { t } from '../../theme/tokens'

/** 推送成功状态词：镜像后端 FixPushConfirmResponse.status（pushed / pr_created / cr_existed）。 */
export const OK_STATUS = new Set(['pushed', 'pr_created', 'cr_existed'])

interface Props {
  result: FixPushResult
  onViewTask: (taskId: string) => void
}

/** 推送结果卡：状态徽章 + 消息 + task/head/fix_status 元信息。 */
export default function PushResultCard({ result, onViewTask }: Props) {
  return (
    <Panel
      bodyStyle={{ padding: t.space.md }}
      style={{ marginBottom: t.space.lg }}
      title={
        <Space>
          推送结果
          <Tag color={OK_STATUS.has(result.status) ? 'success' : 'warning'}>{result.status}</Tag>
        </Space>
      }
      extra={
        result.task_id && (
          <Button size="small" onClick={() => onViewTask(result.task_id!)}>
            查看任务
          </Button>
        )
      }
    >
      <Space orientation="vertical" size={t.space.sm}>
        <Typography.Text>{result.message}</Typography.Text>
        <Typography.Text type="secondary" className="mono meta-sm">
          task {result.task_id || '—'} · head {(result.head_sha || '').slice(0, 16) || '—'} ·
          fix_status {result.fix_status || '—'}
        </Typography.Text>
      </Space>
    </Panel>
  )
}
