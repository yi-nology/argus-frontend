/**
 * ReviewPolicy Studio（#16 后半批次 3）：审查策略列表 / 创建编辑 / 发布回滚 /
 * 版本 / 软删 / 仓库绑定管理。写操作仅 admin（后端 canManage 二次校验）。
 * 层级：实例默认 < 绑定 policy@version < repo_settings KV 覆盖（信任分层）。
 */
import { useEffect, useState } from 'react'
import {
  Alert,
  App,
  Button,
  Drawer,
  Dropdown,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd'
import { MoreOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import type { ReviewPolicy, ReviewPolicyBinding } from '../api/client'
import { api, errMsg } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { EmptyHint, Panel } from '../components/Widgets'
import { useApi } from '../hooks/useApi'
import PolicyFormDrawer from './policies/PolicyFormDrawer'
import PolicyVersionsDrawer from './policies/VersionsDrawer'
import {
  POLICY_STATUS_LABEL,
  POLICY_STATUS_TONE,
  policySummaryText,
  policyTimeText,
} from './policies/shared'

/** 绑定管理抽屉（策略维度：列出本策略的绑定坐标 + 绑新坐标 + 解绑）。 */
function BindingDrawer({
  open,
  policy,
  onClose,
  onChanged,
}: {
  open: boolean
  policy: ReviewPolicy | null
  onClose: () => void
  onChanged: () => void
}) {
  const { message } = App.useApp()
  const [form] = Form.useForm<{ platform: string; owner: string; repo: string }>()
  const [rows, setRows] = useState<ReviewPolicyBinding[]>([])
  const [loadedFor, setLoadedFor] = useState('')
  const [loadingRows, setLoadingRows] = useState(false)
  const [loadErr, setLoadErr] = useState('')
  const [busy, setBusy] = useState('')

  const load = async (id: string) => {
    setLoadingRows(true)
    setLoadErr('')
    try {
      const res = await api.listReviewPolicyBindings({ policy_id: id, limit: 100 })
      setRows(res.items ?? [])
      setLoadedFor(id)
    } catch (e) {
      setRows([])
      setLoadedFor(id)
      setLoadErr(errMsg(e, '读取绑定失败'))
    } finally {
      setLoadingRows(false)
    }
  }

  useEffect(() => {
    if (open && policy) void load(policy.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, policy?.id])

  const doBind = async () => {
    if (!policy) return
    let v: { platform: string; owner: string; repo: string }
    try {
      v = await form.validateFields()
    } catch {
      return
    }
    setBusy('bind')
    try {
      await api.upsertReviewPolicyBinding({
        platform: v.platform.trim(),
        owner: v.owner.trim(),
        repo: v.repo.trim(),
        policy_id: policy.id,
      })
      message.success('已绑定（同坐标重复绑定=换绑覆盖）')
      form.resetFields()
      await load(policy.id)
      onChanged()
    } catch (e) {
      message.error(errMsg(e, '绑定失败'))
    } finally {
      setBusy('')
    }
  }

  const doUnbind = async (b: ReviewPolicyBinding) => {
    setBusy(b.id)
    try {
      await api.deleteReviewPolicyBinding({
        platform: b.platform,
        owner: b.owner,
        repo: b.repo,
      })
      message.success('已解绑')
      if (policy) await load(policy.id)
      onChanged()
    } catch (e) {
      message.error(errMsg(e, '解绑失败'))
    } finally {
      setBusy('')
    }
  }

  const columns = [
    { title: '平台', dataIndex: 'platform', width: 90 },
    { title: 'Owner', dataIndex: 'owner', width: 140, ellipsis: true },
    { title: '仓库', dataIndex: 'repo', width: 160, ellipsis: true },
    { title: '绑定时间', dataIndex: 'created_at', width: 150, render: policyTimeText },
    {
      title: '操作',
      width: 80,
      render: (_: unknown, b: ReviewPolicyBinding) => (
        <Button size="small" danger loading={busy === b.id} onClick={() => doUnbind(b)}>
          解绑
        </Button>
      ),
    },
  ]

  return (
    <Drawer title={`仓库绑定：${policy?.slug ?? ''}`} width={640} open={open} onClose={onClose}>
      <Form form={form} layout="inline" style={{ marginBottom: 12 }}>
        <Form.Item name="platform" rules={[{ required: true }]} style={{ marginBottom: 8 }}>
          <Select
            style={{ width: 110 }}
            placeholder="平台"
            options={['gitea', 'github', 'gitlab'].map((v) => ({ value: v, label: v }))}
          />
        </Form.Item>
        <Form.Item name="owner" rules={[{ required: true }]} style={{ marginBottom: 8 }}>
          <Input placeholder="owner" style={{ width: 130 }} />
        </Form.Item>
        <Form.Item name="repo" rules={[{ required: true }]} style={{ marginBottom: 8 }}>
          <Input placeholder="repo" style={{ width: 150 }} />
        </Form.Item>
        <Button
          type="primary"
          loading={busy === 'bind'}
          onClick={doBind}
          style={{ marginBottom: 8 }}
        >
          绑定
        </Button>
      </Form>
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
        <Tag>层级</Tag> 实例默认 &lt; 绑定 policy@version &lt; repo_settings
        覆盖（仓库级热修优先）。
      </Typography.Paragraph>
    </Drawer>
  )
}

export default function Policies() {
  const { message } = App.useApp()
  const { user } = useAuth()
  const canWrite = user?.scope === 'admin' || user?.role === 'admin'

  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [busyId, setBusyId] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ReviewPolicy | null>(null)
  const [versionsP, setVersionsP] = useState<ReviewPolicy | null>(null)
  const [bindingP, setBindingP] = useState<ReviewPolicy | null>(null)

  const { data, loading, errorText, refresh } = useApi(
    async () => {
      const res = await api.listReviewPolicies({
        status: status || undefined,
        q: q || undefined,
        limit: 100,
      })
      return { policies: res.items ?? [], total: res.total ?? 0 }
    },
    { refreshDeps: [status, q], errorFallback: '审查策略列表加载失败' },
  )
  const policies = data?.policies ?? []

  const doPublish = async (p: ReviewPolicy) => {
    setBusyId(p.id)
    try {
      const res = await api.publishReviewPolicy(p.id)
      message.success(`${p.name} 已发布 v${res.version.version}`)
      await refresh()
    } catch (e) {
      message.error(errMsg(e, '发布失败'))
    } finally {
      setBusyId('')
    }
  }

  const doDelete = async (p: ReviewPolicy) => {
    setBusyId(p.id)
    try {
      await api.deleteReviewPolicy(p.id)
      message.success('审查策略已删除（软删除；绑定需先解绑）')
      await refresh()
    } catch (e) {
      message.error(errMsg(e, '删除失败'))
    } finally {
      setBusyId('')
    }
  }

  const columns = [
    {
      title: '审查策略',
      render: (_: unknown, p: ReviewPolicy) => (
        <div>
          <div>
            <Typography.Text strong>{p.name}</Typography.Text>
            <Typography.Text type="secondary" className="t-xs" style={{ marginLeft: 8 }}>
              {p.slug}
            </Typography.Text>
          </div>
          {p.description ? (
            <Typography.Text type="secondary" className="t-xs">
              {p.description}
            </Typography.Text>
          ) : null}
        </div>
      ),
    },
    {
      title: '策略值',
      ellipsis: true,
      render: (_: unknown, p: ReviewPolicy) => (
        <Typography.Text className="t-xs">{policySummaryText(p)}</Typography.Text>
      ),
    },
    {
      title: '状态',
      width: 110,
      render: (_: unknown, p: ReviewPolicy) => (
        <Tag color={POLICY_STATUS_TONE[p.status] || 'default'}>
          {POLICY_STATUS_LABEL[p.status] || p.status}
          {p.dirty ? ' · 有改动' : ''}
        </Tag>
      ),
    },
    { title: '版本', dataIndex: 'current_version', width: 70, render: (v: number) => `v${v}` },
    {
      title: '更新时间',
      dataIndex: 'updated_at',
      width: 150,
      render: policyTimeText,
    },
    {
      title: '操作',
      width: 100,
      render: (_: unknown, p: ReviewPolicy) => (
        <Dropdown
          menu={{
            items: [
              { key: 'edit', label: '编辑', disabled: !canWrite },
              {
                key: 'publish',
                label: '发布新版本',
                disabled: !canWrite || p.status === 'disabled',
              },
              { key: 'versions', label: '版本 / 回滚' },
              { key: 'binding', label: '仓库绑定' },
              { type: 'divider' as const },
              {
                key: 'delete',
                label: '删除',
                danger: true,
                disabled: !canWrite || p.status === 'disabled',
              },
            ],
            onClick: ({ key }) => {
              if (key === 'edit') {
                setEditing(p)
                setFormOpen(true)
              } else if (key === 'publish') {
                void doPublish(p)
              } else if (key === 'versions') {
                setVersionsP(p)
              } else if (key === 'binding') {
                setBindingP(p)
              } else if (key === 'delete') {
                Modal.confirm({
                  title: `删除审查策略 ${p.slug}？`,
                  content: '软删除（slug 历史保留）；有仓库绑定时会被拒绝（先解绑）。',
                  okButtonProps: { danger: true },
                  onOk: () => doDelete(p),
                })
              }
            },
          }}
        >
          <Button size="small" loading={busyId === p.id}>
            <MoreOutlined />
          </Button>
        </Dropdown>
      ),
    },
  ]

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Typography.Title level={3} className="page-title">
            审查策略
          </Typography.Title>
          <Typography.Paragraph className="page-sub">
            ReviewPolicy 版本化配置：严重级门槛 / taskKnobs /
            完备性缺省。绑定到仓库后对任务生效；优先级为实例默认、绑定策略、repo_settings 覆盖。
          </Typography.Paragraph>
        </div>
        <Space wrap>
          <Select
            style={{ width: 120 }}
            placeholder="状态"
            allowClear
            value={status || undefined}
            onChange={(v) => setStatus(v || '')}
            options={['draft', 'published', 'disabled'].map((v) => ({
              value: v,
              label: POLICY_STATUS_LABEL[v],
            }))}
          />
          <Input.Search
            placeholder="搜索 slug / 名称"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            allowClear
            style={{ width: 220 }}
          />
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void refresh()}>
            刷新
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={!canWrite}
            onClick={() => {
              setEditing(null)
              setFormOpen(true)
            }}
          >
            新建策略
          </Button>
        </Space>
      </div>

      <Panel>
        {errorText ? (
          <Alert type="error" showIcon message={errorText} style={{ marginBottom: 12 }} />
        ) : null}
        {policies.length === 0 && !loading ? (
          <EmptyHint description="尚无审查策略——创建后绑定到仓库坐标即可对任务生效（实例默认 < 绑定策略 < repo_settings 覆盖）" />
        ) : null}
        <Table rowKey="id" size="small" loading={loading} dataSource={policies} columns={columns} />
        <PolicyFormDrawer
          open={formOpen}
          policy={editing}
          onClose={() => setFormOpen(false)}
          onSaved={() => void refresh()}
        />
        <PolicyVersionsDrawer
          open={!!versionsP}
          policy={versionsP}
          onClose={() => setVersionsP(null)}
          onRolledBack={() => void refresh()}
        />
        <BindingDrawer
          open={!!bindingP}
          policy={bindingP}
          onClose={() => setBindingP(null)}
          onChanged={() => void refresh()}
        />
      </Panel>
    </div>
  )
}
