import { useEffect, useState } from 'react'
import {
  App,
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Space,
  Table,
  Typography,
} from 'antd'
import type { ReviewBot, ReviewBotBinding } from '../../api/client'
import { api, errMsg } from '../../api/client'
import { timeText } from './shared'

export default function BotBindingsDrawer({
  open,
  bot,
  onClose,
}: {
  open: boolean
  bot: ReviewBot | null
  onClose: () => void
}) {
  const { message } = App.useApp()
  const [rows, setRows] = useState<ReviewBotBinding[]>([])
  const [loading, setLoading] = useState(false)
  const [binding, setBinding] = useState(false)
  const [form] = Form.useForm<{
    platform: string
    owner: string
    repo: string
    priority?: number
  }>()

  const load = async () => {
    if (!bot) return
    setLoading(true)
    try {
      const res = await api.listBotBindings(bot.id)
      setRows(res.bindings || [])
    } catch (e) {
      message.error(errMsg(e, '加载绑定失败'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (open) void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bot?.id])

  const bind = async () => {
    if (!bot) return
    try {
      const v = await form.validateFields()
      setBinding(true)
      await api.bindBot(bot.id, {
        platform: v.platform.trim(),
        owner: v.owner.trim(),
        repo: v.repo.trim(),
        priority: v.priority ?? 0,
      })
      message.success('已绑定仓库')
      form.resetFields()
      await load()
    } catch (e) {
      if (e instanceof Error) message.error(errMsg(e, '绑定失败'))
    } finally {
      setBinding(false)
    }
  }

  const unbind = async (r: ReviewBotBinding) => {
    if (!bot) return
    try {
      await api.unbindBot(bot.id, { platform: r.platform, owner: r.owner, repo: r.repo })
      message.success('已解除绑定')
      await load()
    } catch (e) {
      message.error(errMsg(e, '解除绑定失败'))
    }
  }

  return (
    <Drawer title={`仓库绑定 · ${bot?.name || ''}`} open={open} width={720} onClose={onClose}>
      <Typography.Paragraph type="secondary">
        绑定后该仓库的审查只执行已发布的 Bot（无绑定则回退 .reviewagents.yaml）。同一仓库混绑 native
        与 delegated、或绑定多个 delegated Bot 会 fail-closed。
      </Typography.Paragraph>
      <Form form={form} layout="inline" style={{ marginBottom: 16, rowGap: 8 }}>
        <Form.Item name="platform" rules={[{ required: true, message: 'platform' }]}>
          <Input placeholder="platform（如 gitea）" style={{ width: 140 }} />
        </Form.Item>
        <Form.Item name="owner" rules={[{ required: true, message: 'owner' }]}>
          <Input placeholder="owner" style={{ width: 150 }} />
        </Form.Item>
        <Form.Item name="repo" rules={[{ required: true, message: 'repo' }]}>
          <Input placeholder="repo" style={{ width: 150 }} />
        </Form.Item>
        <Form.Item name="priority">
          <InputNumber placeholder="优先级" min={0} style={{ width: 90 }} />
        </Form.Item>
        <Form.Item>
          <Button type="primary" loading={binding} onClick={() => void bind()}>
            绑定
          </Button>
        </Form.Item>
      </Form>
      <Table<ReviewBotBinding>
        size="small"
        rowKey="id"
        loading={loading}
        dataSource={rows}
        pagination={false}
        locale={{ emptyText: '尚未绑定任何仓库' }}
        columns={[
          { title: 'Platform', dataIndex: 'platform', width: 110 },
          { title: 'Owner', dataIndex: 'owner' },
          { title: 'Repo', dataIndex: 'repo' },
          { title: '优先级', dataIndex: 'priority', width: 80 },
          {
            title: '绑定时间',
            dataIndex: 'created_at',
            width: 170,
            render: (v?: number) => timeText(v),
          },
          {
            title: '操作',
            width: 90,
            render: (_, r) => (
              <Popconfirm title="解除绑定" onConfirm={() => void unbind(r)}>
                <Button size="small" danger type="link">
                  解绑
                </Button>
              </Popconfirm>
            ),
          },
        ]}
      />
      <Space style={{ marginTop: 12 }}>
        <Button onClick={() => void load()} loading={loading}>
          刷新
        </Button>
      </Space>
    </Drawer>
  )
}
