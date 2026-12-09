/**
 * Workflow 仓库绑定抽屉：绑定/解绑/列表。与 Bot 绑定互斥（后端 fail-closed）。
 */
import { useEffect, useState } from 'react'
import { App, Button, Drawer, Form, Input, InputNumber, Popconfirm, Table, Typography } from 'antd'
import type { ReviewWorkflow, ReviewWorkflowBinding } from '../../api/client'
import { api, errMsg } from '../../api/client'
import { timeText } from './shared'

export default function WorkflowBindingsDrawer({
  open,
  workflow,
  onClose,
  onMutated,
}: {
  open: boolean
  workflow: ReviewWorkflow | null
  onClose: () => void
  /** 绑定变化后通知列表刷新（互斥语义影响 Bot 列表提示）。 */
  onMutated?: () => void
}) {
  const { message } = App.useApp()
  const [rows, setRows] = useState<ReviewWorkflowBinding[]>([])
  const [loading, setLoading] = useState(false)
  const [binding, setBinding] = useState(false)
  const [form] = Form.useForm<{
    platform: string
    owner: string
    repo: string
    priority?: number
  }>()

  const load = async () => {
    if (!workflow) return
    setLoading(true)
    try {
      const res = await api.listWorkflowBindings(workflow.id)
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
  }, [open, workflow?.id])

  const bind = async () => {
    if (!workflow) return
    try {
      const v = await form.validateFields()
      setBinding(true)
      await api.bindWorkflow(workflow.id, {
        platform: v.platform.trim(),
        owner: v.owner.trim(),
        repo: v.repo.trim(),
        priority: v.priority ?? 0,
      })
      message.success('已绑定仓库（Bot 绑定与工作流绑定互斥）')
      form.resetFields()
      await load()
      onMutated?.()
    } catch (e) {
      message.error(errMsg(e, '绑定失败'))
    } finally {
      setBinding(false)
    }
  }

  const unbind = async (r: ReviewWorkflowBinding) => {
    if (!workflow) return
    try {
      await api.unbindWorkflow(workflow.id, {
        platform: r.platform,
        owner: r.owner,
        repo: r.repo,
      })
      message.success('已解除绑定')
      await load()
      onMutated?.()
    } catch (e) {
      message.error(errMsg(e, '解除绑定失败'))
    }
  }

  return (
    <Drawer title={`仓库绑定 · ${workflow?.name || ''}`} open={open} width={720} onClose={onClose}>
      <Typography.Paragraph type="secondary">
        绑定后该仓库的审查按此工作流编排（步骤条件不命中时显式 skipped）。同一仓库绑定工作流与 Bot
        互斥——先解绑另一类才能绑定（后端 fail-closed）。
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
      <Table<ReviewWorkflowBinding>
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
    </Drawer>
  )
}
