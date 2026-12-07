import { useEffect, useState } from 'react'
import { App, Button, Drawer, Popconfirm, Table, Typography } from 'antd'
import type { ReviewBot, ReviewBotVersion } from '../../api/client'
import { api, errMsg } from '../../api/client'
import { timeText } from './shared'

export default function BotVersionsDrawer({
  open,
  bot,
  onClose,
  onChanged,
}: {
  open: boolean
  bot: ReviewBot | null
  onClose: () => void
  onChanged: () => void
}) {
  const { message } = App.useApp()
  const [rows, setRows] = useState<ReviewBotVersion[]>([])
  const [loading, setLoading] = useState(false)
  const [rolling, setRolling] = useState(0)

  const load = async () => {
    if (!bot) return
    setLoading(true)
    try {
      const res = await api.listBotVersions(bot.id, { limit: 50 })
      setRows(res.versions || [])
    } catch (e) {
      message.error(errMsg(e, '加载版本历史失败'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (open) void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bot?.id])

  const rollback = async (version: number) => {
    if (!bot) return
    setRolling(version)
    try {
      await api.rollbackBot(bot.id, version, 'console rollback')
      message.success(`已发布回滚版本（基于 v${version}）`)
      await load()
      onChanged()
    } catch (e) {
      message.error(errMsg(e, '回滚失败'))
    } finally {
      setRolling(0)
    }
  }

  return (
    <Drawer title={`版本历史 · ${bot?.name || ''}`} open={open} width={760} onClose={onClose}>
      <Typography.Paragraph type="secondary">
        回滚 = 取目标版本快照重新发布为新版本（历史不丢）；发布后新任务立即使用新 current_version。
      </Typography.Paragraph>
      <Table<ReviewBotVersion>
        size="small"
        rowKey="version"
        loading={loading}
        dataSource={rows}
        pagination={false}
        expandable={{
          expandedRowRender: (v) => (
            <pre className="t-xs" style={{ margin: 0, maxHeight: 260, overflow: 'auto' }}>
              {v.config_json || '—'}
            </pre>
          ),
        }}
        columns={[
          { title: '版本', dataIndex: 'version', width: 80, render: (v: number) => `v${v}` },
          { title: '说明', dataIndex: 'note', render: (v?: string) => v || '—' },
          {
            title: '发布人',
            dataIndex: 'created_by',
            width: 150,
            render: (v?: string) => v || '—',
          },
          {
            title: '发布时间',
            dataIndex: 'created_at',
            width: 180,
            render: (v?: number) => timeText(v),
          },
          {
            title: '操作',
            width: 110,
            render: (_, v) => (
              <Popconfirm
                title={`回滚到 v${v.version}`}
                description="将以该快照发布一个新版本，当前工作副本会被覆盖。"
                onConfirm={() => void rollback(v.version)}
              >
                <Button size="small" type="link" loading={rolling === v.version}>
                  回滚
                </Button>
              </Popconfirm>
            ),
          },
        ]}
      />
      <Button style={{ marginTop: 12 }} onClick={() => void load()} loading={loading}>
        刷新
      </Button>
    </Drawer>
  )
}
