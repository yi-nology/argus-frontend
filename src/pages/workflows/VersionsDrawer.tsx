/**
 * Workflow 版本抽屉：发布历史 + 回滚（回滚=发布一条指向历史快照的新版本）。
 */
import { Alert, App, Button, Drawer, Input, Table, Tag, Typography } from 'antd'
import { useEffect, useState } from 'react'
import type { ReviewWorkflow, ReviewWorkflowVersion } from '../../api/client'
import { api, errMsg } from '../../api/client'
import { timeText } from './shared'

export default function WorkflowVersionsDrawer({
  open,
  workflow,
  onClose,
  onRolledBack,
}: {
  open: boolean
  workflow: ReviewWorkflow | null
  onClose: () => void
  onRolledBack: () => void
}) {
  const { message } = App.useApp()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(0)
  const [rows, setRows] = useState<ReviewWorkflowVersion[]>([])
  const [loadedFor, setLoadedFor] = useState('')
  const [loadingRows, setLoadingRows] = useState(false)
  const [loadErr, setLoadErr] = useState('')

  const load = async (id: string) => {
    setLoadingRows(true)
    setLoadErr('')
    try {
      const res = await api.listWorkflowVersions(id, { limit: 50 })
      setRows(res.versions ?? [])
      setLoadedFor(id)
    } catch (e) {
      setRows([])
      setLoadedFor(id)
      setLoadErr(errMsg(e, '读取版本历史失败'))
    } finally {
      setLoadingRows(false)
    }
  }

  useEffect(() => {
    if (open && workflow) void load(workflow.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, workflow?.id])

  const doRollback = async (v: ReviewWorkflowVersion) => {
    setBusy(v.version)
    try {
      await api.rollbackWorkflow(workflow!.id, v.version, note.trim() || undefined)
      message.success(`已回滚到 v${v.version} 并发布为新版本`)
      setNote('')
      await load(workflow!.id)
      onRolledBack()
    } catch (e) {
      message.error(errMsg(e, '回滚失败'))
    } finally {
      setBusy(0)
    }
  }

  return (
    <Drawer
      title={`版本历史 · ${workflow?.name || ''}`}
      open={open}
      width={720}
      onClose={onClose}
      extra={
        <Input
          style={{ width: 180 }}
          placeholder="回滚备注（可选）"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={128}
        />
      }
    >
      <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
        回滚会把目标版本的快照发布为新版本（current_version 前进，可审计可再回滚）。
      </Typography.Paragraph>
      {loadErr && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          title={loadErr}
          action={
            workflow ? (
              <Button size="small" onClick={() => void load(workflow.id)}>
                重试
              </Button>
            ) : undefined
          }
        />
      )}
      <Table
        size="small"
        rowKey="id"
        loading={open && (loadingRows || loadedFor !== (workflow?.id || ''))}
        dataSource={rows}
        pagination={false}
        columns={[
          {
            title: '版本',
            width: 80,
            render: (_: unknown, v: ReviewWorkflowVersion) => (
              <Tag color={v.version === workflow?.current_version ? 'green' : 'default'}>
                v{v.version}
              </Tag>
            ),
          },
          { title: '备注', dataIndex: 'note', ellipsis: true },
          { title: '操作人', dataIndex: 'created_by', width: 110, ellipsis: true },
          {
            title: '时间',
            width: 160,
            render: (_: unknown, v: ReviewWorkflowVersion) => timeText(v.created_at),
          },
          {
            title: '操作',
            width: 90,
            render: (_: unknown, v: ReviewWorkflowVersion) => (
              <Button
                size="small"
                loading={busy === v.version}
                disabled={v.version === workflow?.current_version}
                onClick={() => void doRollback(v)}
              >
                回滚
              </Button>
            ),
          },
        ]}
      />
    </Drawer>
  )
}
