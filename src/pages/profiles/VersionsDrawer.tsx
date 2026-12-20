/**
 * HarnessProfile 版本抽屉：发布历史 + 回滚（回滚=发布一条指向历史快照的新版本）。
 */
import { Alert, App, Button, Drawer, Input, Table, Tag, Typography } from 'antd'
import { useEffect, useState } from 'react'
import type { HarnessProfile, HarnessProfileVersion } from '../../api/client'
import { api, errMsg } from '../../api/client'
import { profileTimeText } from './shared'

export default function ProfileVersionsDrawer({
  open,
  profile,
  onClose,
  onRolledBack,
}: {
  open: boolean
  profile: HarnessProfile | null
  onClose: () => void
  onRolledBack: () => void
}) {
  const { message } = App.useApp()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(0)
  const [rows, setRows] = useState<HarnessProfileVersion[]>([])
  const [loadedFor, setLoadedFor] = useState('')
  const [loadingRows, setLoadingRows] = useState(false)
  const [loadErr, setLoadErr] = useState('')

  const load = async (id: string) => {
    setLoadingRows(true)
    setLoadErr('')
    try {
      const res = await api.listHarnessProfileVersions(id, { limit: 50 })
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
    if (open && profile) void load(profile.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, profile?.id])

  const doRollback = async (v: HarnessProfileVersion) => {
    setBusy(v.version)
    try {
      await api.rollbackHarnessProfile(profile!.id, v.version, note.trim() || undefined)
      message.success(`已回滚到 v${v.version} 并发布为新版本`)
      setNote('')
      await load(profile!.id)
      onRolledBack()
    } catch (e) {
      message.error(errMsg(e, '回滚失败'))
    } finally {
      setBusy(0)
    }
  }

  return (
    <Drawer
      title={`版本历史 · ${profile?.name || ''}`}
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
        回滚会把目标版本的快照发布为新版本；引用该 profile 的 Bot 在下次解析时按新版本生效
        （同任务重试由计划快照冻结）。
      </Typography.Paragraph>
      {loadErr && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          title={loadErr}
          action={
            profile ? (
              <Button size="small" onClick={() => void load(profile.id)}>
                重试
              </Button>
            ) : undefined
          }
        />
      )}
      <Table
        size="small"
        rowKey="id"
        loading={open && (loadingRows || loadedFor !== (profile?.id || ''))}
        dataSource={rows}
        pagination={false}
        columns={[
          {
            title: '版本',
            width: 80,
            render: (_: unknown, v: HarnessProfileVersion) => (
              <Tag color={v.version === profile?.current_version ? 'green' : 'default'}>
                v{v.version}
              </Tag>
            ),
          },
          { title: '备注', dataIndex: 'note', ellipsis: true },
          { title: '操作人', dataIndex: 'created_by', width: 110, ellipsis: true },
          {
            title: '时间',
            width: 160,
            render: (_: unknown, v: HarnessProfileVersion) => profileTimeText(v.created_at),
          },
          {
            title: '操作',
            width: 90,
            render: (_: unknown, v: HarnessProfileVersion) => (
              <Button
                size="small"
                loading={busy === v.version}
                disabled={v.version === profile?.current_version}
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
