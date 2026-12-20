/**
 * ReviewPolicy 版本抽屉（#16 后半批次 3）：发布历史 + 回滚
 * （回滚=发布一条指向历史快照的新 head，历史不改写）。
 */
import { Alert, App, Button, Drawer, Input, Table, Tag, Typography } from 'antd'
import { useEffect, useState } from 'react'
import type { ReviewPolicy, ReviewPolicyVersion } from '../../api/client'
import { api, errMsg } from '../../api/client'
import { policyTimeText } from './shared'

export default function PolicyVersionsDrawer({
  open,
  policy,
  onClose,
  onRolledBack,
}: {
  open: boolean
  policy: ReviewPolicy | null
  onClose: () => void
  onRolledBack: () => void
}) {
  const { message } = App.useApp()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(0)
  const [rows, setRows] = useState<ReviewPolicyVersion[]>([])
  const [loadedFor, setLoadedFor] = useState('')
  const [loadingRows, setLoadingRows] = useState(false)
  const [loadErr, setLoadErr] = useState('')

  const load = async (id: string) => {
    setLoadingRows(true)
    setLoadErr('')
    try {
      const res = await api.listReviewPolicyVersions(id, { limit: 50 })
      setRows(res.items ?? [])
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
    if (open && profile_guard(policy)) void load(policy.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, policy?.id])

  const doRollback = async (v: ReviewPolicyVersion) => {
    setBusy(v.version)
    try {
      await api.rollbackReviewPolicy(policy!.id, v.version, note.trim() || undefined)
      message.success(`已回滚到 v${v.version} 并发布为新版本`)
      setNote('')
      await load(policy!.id)
      onRolledBack()
    } catch (e) {
      message.error(errMsg(e, `回滚到 v${v.version} 失败`))
    } finally {
      setBusy(0)
    }
  }

  const columns = [
    { title: '版本', dataIndex: 'version', width: 70, render: (v: number) => `v${v}` },
    { title: '备注', dataIndex: 'note', ellipsis: true },
    { title: '操作人', dataIndex: 'created_by', width: 120, ellipsis: true },
    {
      title: '时间',
      dataIndex: 'created_at',
      width: 150,
      render: policyTimeText,
    },
    {
      title: '操作',
      width: 90,
      render: (_: unknown, v: ReviewPolicyVersion) => (
        <Button size="small" loading={busy === v.version} onClick={() => doRollback(v)}>
          回滚
        </Button>
      ),
    },
  ]

  return (
    <Drawer title={`版本历史：${policy?.slug ?? ''}`} width={640} open={open} onClose={onClose}>
      <Input.Search
        placeholder="回滚备注（可选）"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        style={{ marginBottom: 12 }}
        allowClear
      />
      {loadErr && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          title={loadErr}
          action={
            policy ? (
              <Button size="small" onClick={() => void load(policy.id)}>
                重试
              </Button>
            ) : undefined
          }
        />
      )}
      <Table
        rowKey="id"
        size="small"
        loading={loadingRows || loadedFor !== policy?.id}
        dataSource={rows}
        columns={columns}
        pagination={false}
      />
      <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
        <Tag>提示</Tag> 回滚会把历史配置写回工作副本并发布为新 head（历史版本不改写）。
      </Typography.Paragraph>
    </Drawer>
  )
}

/** null 守卫（避免条件分支里 TS 报空）。 */
function profile_guard(p: ReviewPolicy | null): p is ReviewPolicy {
  return !!p
}
