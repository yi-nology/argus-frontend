/**
 * HarnessProfile Studio（V13.3）：执行画像列表 / 创建编辑 / 发布回滚 / 版本 /
 * 删除。写操作仅 admin（后端 canManage 二次校验）；Bot 通过 harness_profile
 * slug 引用，执行画像整体以 profile 为准。
 */
import { useState } from 'react'
import {
  Alert,
  App,
  Button,
  Dropdown,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd'
import { MoreOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import type { AgentManifest, HarnessProfile } from '../api/client'
import { api, errMsg } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { EmptyHint, Panel } from '../components/Widgets'
import { useApi } from '../hooks/useApi'
import ProfileFormDrawer from './profiles/ProfileFormDrawer'
import ProfileVersionsDrawer from './profiles/VersionsDrawer'
import { PROFILE_STATUS_LABEL, PROFILE_STATUS_TONE, profileTimeText } from './profiles/shared'

export default function Profiles() {
  const { message } = App.useApp()
  const { user } = useAuth()
  const canWrite = user?.scope === 'admin' || user?.role === 'admin'

  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [busyId, setBusyId] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<HarnessProfile | null>(null)

  const [versionsHp, setVersionsHp] = useState<HarnessProfile | null>(null)

  const { data, loading, errorText, refresh } = useApi(
    async () => {
      const [profilesRes, agentsRes] = await Promise.all([
        api.listHarnessProfiles({
          status: status || undefined,
          q: q || undefined,
          limit: 100,
        }),
        api.listAgents(),
      ])
      return {
        profiles: profilesRes.profiles ?? [],
        total: profilesRes.total ?? 0,
        agents: agentsRes.agents ?? [],
      }
    },
    { refreshDeps: [status, q], errorFallback: '执行画像列表加载失败' },
  )
  const profiles = data?.profiles ?? []
  const agents: AgentManifest[] = data?.agents ?? []

  const doPublish = async (hp: HarnessProfile) => {
    setBusyId(hp.id)
    try {
      await api.publishHarnessProfile(hp.id)
      message.success(`${hp.name} 已发布新版本`)
      await refresh()
    } catch (e) {
      message.error(errMsg(e, '发布失败'))
    } finally {
      setBusyId('')
    }
  }

  const doDelete = async (hp: HarnessProfile) => {
    setBusyId(hp.id)
    try {
      await api.deleteHarnessProfile(hp.id)
      message.success('执行画像已删除（软删除；引用它的 Bot 将 fail-closed）')
      await refresh()
    } catch (e) {
      message.error(errMsg(e, '删除失败'))
    } finally {
      setBusyId('')
    }
  }

  const execSummary = (hp: HarnessProfile) => {
    let exec = hp.execution
    if (!exec && hp.execution_json) {
      try {
        exec = JSON.parse(hp.execution_json)
      } catch {
        exec = undefined
      }
    }
    if (!exec) return '—'
    return `超时 ${exec.timeout_seconds ?? 900}s · 采样 ${exec.max_review_n ?? 1}`
  }

  const columns = [
    {
      title: '执行画像',
      render: (_: unknown, hp: HarnessProfile) => (
        <div>
          <div>
            <Typography.Text strong>{hp.name}</Typography.Text>
            <Typography.Text type="secondary" className="t-xs" style={{ marginLeft: 8 }}>
              {hp.slug}
            </Typography.Text>
          </div>
          {hp.description ? (
            <Typography.Text type="secondary" className="t-xs">
              {hp.description}
            </Typography.Text>
          ) : null}
        </div>
      ),
    },
    { title: 'Harness', dataIndex: 'harness', width: 130 },
    {
      title: '状态',
      width: 120,
      render: (_: unknown, hp: HarnessProfile) => (
        <Tag color={PROFILE_STATUS_TONE[hp.status] || 'default'}>
          {PROFILE_STATUS_LABEL[hp.status] || hp.status}
          {hp.dirty ? ' · 有改动' : ''}
        </Tag>
      ),
    },
    {
      title: '当前版本',
      dataIndex: 'current_version',
      width: 100,
      render: (v: number) => (v > 0 ? `v${v}` : '—'),
    },
    {
      title: '执行画像值',
      width: 180,
      render: (_: unknown, hp: HarnessProfile) => execSummary(hp),
    },
    {
      title: '更新时间',
      width: 170,
      render: (_: unknown, hp: HarnessProfile) => profileTimeText(hp.updated_at),
    },
    {
      title: '操作',
      width: 150,
      render: (_: unknown, hp: HarnessProfile) => (
        <Space size={4}>
          <Button
            size="small"
            onClick={() => {
              setEditing(hp)
              setFormOpen(true)
            }}
            disabled={!canWrite}
          >
            编辑
          </Button>
          <Button
            size="small"
            type="primary"
            ghost
            loading={busyId === hp.id}
            disabled={!canWrite}
            onClick={() => void doPublish(hp)}
          >
            发布
          </Button>
          <Dropdown
            menu={{
              items: [
                { key: 'versions', label: '版本 / 回滚' },
                { key: 'delete', label: '删除', danger: true },
              ],
              onClick: ({ key }) => {
                if (key === 'versions') setVersionsHp(hp)
                if (key === 'delete') {
                  Modal.confirm({
                    title: `删除执行画像 ${hp.name}？`,
                    content:
                      '软删除；引用它的 Bot 会在解析时 fail-closed（任务失败并给出可读原因）。',
                    okButtonProps: { danger: true },
                    onOk: () => doDelete(hp),
                  })
                }
              },
            }}
          >
            <Button size="small" icon={<MoreOutlined />} disabled={!canWrite} />
          </Dropdown>
        </Space>
      ),
    },
  ]

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Typography.Title level={3} className="page-title">
            执行画像
          </Typography.Title>
          <Typography.Paragraph className="page-sub">
            同一 Harness 的多套执行画像（超时/采样/沙箱）：在 Bot 表单里用 harness_profile
            引用；引用后 Bot 自身的 execution 整体忽略，重试口径由任务快照冻结。
          </Typography.Paragraph>
        </div>
        <Space wrap>
          <Select
            style={{ width: 140 }}
            placeholder="状态"
            allowClear
            value={status || undefined}
            onChange={(v) => setStatus(v || '')}
            options={Object.entries(PROFILE_STATUS_LABEL).map(([value, label]) => ({
              value,
              label,
            }))}
          />
          <Input
            style={{ width: 180 }}
            placeholder="搜索 slug/名称"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            allowClear
          />
          <Button icon={<ReloadOutlined />} onClick={() => void refresh()} loading={loading}>
            刷新
          </Button>
          <Button
            icon={<PlusOutlined />}
            type="primary"
            onClick={() => {
              setEditing(null)
              setFormOpen(true)
            }}
            disabled={!canWrite}
          >
            新建执行画像
          </Button>
        </Space>
      </div>

      <Panel>
        {errorText ? (
          <Alert type="error" showIcon message={errorText} style={{ marginBottom: 12 }} />
        ) : null}
        {profiles.length === 0 && !loading ? (
          <EmptyHint description="还没有执行画像——新建后发布，即可在 Bot 表单里引用" />
        ) : (
          <Table
            rowKey="id"
            size="small"
            loading={loading}
            dataSource={profiles}
            columns={columns}
          />
        )}

        <ProfileFormDrawer
          open={formOpen}
          profile={editing}
          preset={null}
          agents={agents}
          onClose={() => setFormOpen(false)}
          onSaved={() => void refresh()}
        />
        <ProfileVersionsDrawer
          open={!!versionsHp}
          profile={versionsHp}
          onClose={() => setVersionsHp(null)}
          onRolledBack={() => void refresh()}
        />
      </Panel>
    </div>
  )
}
