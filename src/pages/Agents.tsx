/**
 * 插件能力（v8.8.2）：/agents 清单页——运维视角看启用了哪些插件、
 * 触发条件、运行约束（needs），以及按仓 .reviewagents.yaml 的生效视图。
 * v9.4.0：操作列插件开关（admin 档；effective=装配∧覆盖，立即生效重启不丢）。
 */
import { useState } from 'react'
import {
  Alert,
  App,
  Button,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import { AppstoreOutlined, ReloadOutlined } from '@ant-design/icons'
import { api, errMsg, type AgentManifest } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useConsoleOptions } from '../components/RepoPicker'
import { EmptyHint, Panel } from '../components/Widgets'
import { useApi } from '../hooks/useApi'
import { t } from '../theme/tokens'

/** 插件类型（page vocab；中性 Tag，不用彩色混色系）。 */
const KIND_LABEL: Record<number, string> = {
  0: '内置',
  1: '命令行',
  2: '远程',
}

const PROTOCOL_LABEL: Record<number, string> = { 0: '—', 1: 'A2A', 2: 'MCP' }

/** 仓库生效词表（与后端 repoEffect 词表一致）。 */
const EFFECT_LABEL: Record<string, string> = {
  default: '默认启用',
  selected: '显式启用',
  routed: '路由启用',
  excluded_by_use: '未被 use 选中',
  disabled: '显式停用',
  locked: '协议锁定',
}

/** repoEffect → sev 色档（启用=low/info 蓝、停用=info 灰、锁定=medium 黄）。 */
const EFFECT_TONE: Record<string, string> = {
  default: 'low',
  selected: 'low',
  routed: 'low',
  excluded_by_use: 'info',
  disabled: 'info',
  locked: 'medium',
}

const listTags = (items?: string[]) =>
  items && items.length > 0 ? (
    <Space size={4} wrap>
      {items.map((x) => (
        <Tag key={x} style={{ marginInlineEnd: 0 }}>
          {x}
        </Tag>
      ))}
    </Space>
  ) : (
    <Typography.Text type="secondary">—</Typography.Text>
  )

/** 启用/停用（StatusDot 视觉语言：色点 + 中文标签）。 */
function EnabledDot({ enabled }: { enabled: boolean }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap' }}>
      <span className={`dot ${enabled ? 'ok' : 'mute'}`} />
      <span className="t-sm">{enabled ? '启用' : '停用'}</span>
    </span>
  )
}

/**
 * 插件开关（v9.4.0）：admin 可操作；unavailable（装配期不可用）与非 admin
 * 置灰——前者 Tooltip 展示装配期原因，后者提示需要 admin 权限。
 * 关闭方向二次确认（停用影响在线审查面）；开启直接切。
 */
function EnabledSwitch({
  checked,
  unavailable,
  reason,
  disabled,
  busy,
  onChange,
}: {
  checked: boolean
  unavailable: boolean
  reason?: string
  disabled: boolean
  busy: boolean
  onChange: (next: boolean) => void
}) {
  const sw = (
    <Switch
      size="small"
      checked={checked}
      loading={busy}
      disabled={disabled || unavailable}
      onChange={(v) => {
        // v9.4.2 修复：关闭方向不在此直调——Switch 点击会同时触发 onChange 与
        // Popconfirm 弹出，此前 onChange 直通导致确认框形同虚设（操作先行生效，
        // 弹层被 refresh 顶掉）。关闭只认 Popconfirm 的 onConfirm；开启直接切。
        if (v) onChange(true)
      }}
    />
  )
  if (unavailable) {
    return (
      <Tooltip title={reason || '装配期不可用'}>
        <span>{sw}</span>
      </Tooltip>
    )
  }
  if (checked) {
    // 关闭二次确认（Popconfirm 包裹；确认才落开关）
    return (
      <Popconfirm
        title="停用插件"
        description="停用后立即生效，重启不丢失；影响所有仓库的审查派发。"
        okText="停用"
        cancelText="取消"
        onConfirm={() => onChange(false)}
      >
        {sw}
      </Popconfirm>
    )
  }
  return sw
}

export default function Agents() {
  const { message } = App.useApp()
  const { user } = useAuth()
  const canWrite = user?.scope === 'admin' || user?.role === 'admin' // Findings.tsx 同款门控
  const opts = useConsoleOptions()
  const [repoKey, setRepoKey] = useState('')
  const [busyName, setBusyName] = useState('') // 正在切换的插件名（Switch loading）

  const {
    data,
    loading,
    errorText: err,
    refresh,
  } = useApi(
    async () => {
      const rp = repoKey ? repoKey.split('/') : []
      return rp.length >= 3
        ? api.listAgents({ platform: rp[0], owner: rp[1], repo: rp.slice(2).join('/') })
        : api.listAgents()
    },
    {
      refreshDeps: [repoKey],
      errorFallback: '插件清单加载失败',
      onError: (e) => message.error(errMsg(e, '插件清单加载失败')),
    },
  )
  const agents = data?.agents ?? []
  const config = data?.repo_config ?? null

  /** 仓库选项（仓库过滤可选：空 = 全局清单）。 */
  const repoOptions = (opts?.repos ?? []).map((r) => ({
    label: `${r.platform}/${r.owner}/${r.repo}`,
    value: `${r.platform}/${r.owner}/${r.repo}`,
  }))

  const enabledCount = agents.filter((a) => a.enabled).length

  /** 开关切换（v9.4.0）：成功后全量刷新（后端 enabled=生效值单源，避免本地态漂移）。 */
  const handleToggle = async (name: string, next: boolean) => {
    setBusyName(name)
    try {
      await api.setAgentEnabled({ name, enabled: next })
      message.success(`插件 ${name} 已${next ? '启用' : '停用'}（立即生效，重启不丢失）`)
      await refresh()
    } catch (e) {
      message.error(errMsg(e, '插件开关失败'))
    } finally {
      setBusyName('')
    }
  }

  return (
    <div className="page">
      <Typography.Title level={3} className="page-title">
        <AppstoreOutlined style={{ marginRight: t.space.sm }} />
        插件能力
      </Typography.Title>
      <Typography.Paragraph className="page-sub">
        已装配插件（{enabledCount}/{agents.length} 启用）及其触发条件与运行约束；开关（admin）
        立即生效、重启不丢失。选择仓库可查看
        <span className="mono"> .reviewagents.yaml </span>
        的按仓生效视图（use/disable/routing 与冲突告警）。
      </Typography.Paragraph>

      <Panel bodyStyle={{ padding: t.space.md }} style={{ marginBottom: t.space.lg }}>
        <Space wrap size={t.space.md}>
          <Select
            allowClear
            showSearch
            placeholder="全部仓库（全局清单）"
            style={{ width: 300 }}
            value={repoKey || undefined}
            onChange={(v) => setRepoKey(v || '')}
            options={repoOptions}
          />
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void refresh()}>
            刷新
          </Button>
          <Typography.Text type="secondary" className="meta-sm">
            触发条件：路径/标签匹配才派发；needs 为运行前置（凭证/工具链）
          </Typography.Text>
        </Space>
      </Panel>

      {err && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: t.space.lg }}
          title="插件清单加载失败"
          description={err}
          action={
            <Button size="small" onClick={() => void refresh()}>
              重试
            </Button>
          }
        />
      )}

      {config && config.warnings && config.warnings.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: t.space.lg }}
          title="仓库配置告警（信任边界）"
          description={listTags(config.warnings)}
        />
      )}

      <Panel className="section" title="插件清单">
        {agents.length === 0 && !loading ? (
          <EmptyHint description="无已装配插件" />
        ) : (
          <Table<AgentManifest>
            size="small"
            rowKey="name"
            loading={loading}
            dataSource={agents}
            pagination={false}
            scroll={{ x: 1420 }}
            columns={[
              {
                title: '名称',
                dataIndex: 'name',
                width: 150,
                render: (v: string) => <span className="mono">{v}</span>,
              },
              {
                title: '类型',
                dataIndex: 'kind',
                width: 90,
                render: (v?: number) => <Tag>{KIND_LABEL[v ?? 0] || String(v)}</Tag>,
              },
              {
                title: '状态',
                dataIndex: 'enabled',
                width: 80,
                render: (v: boolean) => <EnabledDot enabled={v} />,
              },
              {
                title: '操作',
                width: 90,
                render: (_, a) => (
                  <EnabledSwitch
                    checked={a.enabled}
                    unavailable={Boolean(a.unavailableReason)}
                    reason={a.unavailableReason}
                    disabled={!canWrite}
                    busy={busyName === a.name}
                    onChange={(next) => void handleToggle(a.name, next)}
                  />
                ),
              },
              {
                title: '协议',
                dataIndex: 'protocol',
                width: 80,
                render: (v?: number) => PROTOCOL_LABEL[v ?? 0] || String(v),
              },
              {
                title: '版本',
                dataIndex: 'version',
                width: 100,
                render: (v?: string) => <span className="mono meta-sm">{v || '—'}</span>,
              },
              {
                title: '超时',
                dataIndex: 'timeoutMs',
                width: 90,
                render: (v?: number) => (
                  <span className="mono meta-sm">{v ? `${Math.round(v / 1000)} s` : '—'}</span>
                ),
              },
              { title: '成本', dataIndex: 'cost', width: 100, render: (v?: string) => v || '—' },
              {
                title: 'Skills',
                width: 200,
                render: (_, a) => (
                  <Tooltip title={(a.skills || []).join(' / ')}>{listTags(a.skills)}</Tooltip>
                ),
              },
              {
                title: '运行前置（needs）',
                width: 200,
                render: (_, a) => (
                  <Tooltip title={(a.needs || []).join(' / ')}>{listTags(a.needs)}</Tooltip>
                ),
              },
              {
                title: '触发条件',
                width: 240,
                render: (_, a) => {
                  const triggers = [
                    ...(a.triggerPaths || []),
                    ...(a.triggerLabels || []).map((x) => `label:${x}`),
                  ]
                  return <Tooltip title={triggers.join(' / ')}>{listTags(triggers)}</Tooltip>
                },
              },
            ]}
          />
        )}
      </Panel>

      {repoKey && config && (
        <Panel
          className="section"
          title={`仓库生效视图 · ${repoKey}`}
          extra={
            config.loaded ? (
              <span className="sev sev-low">已读取 .reviewagents.yaml</span>
            ) : (
              <span className="sev sev-info">未找到配置文件（按默认）</span>
            )
          }
        >
          <Space orientation="vertical" size={t.space.lg} style={{ width: '100%' }}>
            <Space wrap size={t.space.lg}>
              <span>
                <Typography.Text type="secondary" className="meta-sm">
                  use（显式启用）
                </Typography.Text>
                <div>{listTags(config.use)}</div>
              </span>
              <span>
                <Typography.Text type="secondary" className="meta-sm">
                  disable（显式停用）
                </Typography.Text>
                <div>{listTags(config.disable)}</div>
              </span>
            </Space>

            {config.routing && config.routing.length > 0 && (
              <div>
                <Typography.Text type="secondary" className="meta-sm">
                  routing 规则
                </Typography.Text>
                {config.routing.map((r, i) => (
                  <div key={i} style={{ padding: `${t.space.xs}px 0` }}>
                    <Space wrap size={t.space.sm}>
                      {listTags(r.paths)}
                      {listTags(r.labels?.map((x) => `label:${x}`))}
                      <Typography.Text type="secondary">→</Typography.Text>
                      {listTags(r.use)}
                    </Space>
                  </div>
                ))}
              </div>
            )}

            {config.plugins && config.plugins.length > 0 && (
              <Table
                size="small"
                rowKey="name"
                pagination={false}
                dataSource={config.plugins}
                scroll={{ x: 640 }}
                columns={[
                  {
                    title: '插件',
                    dataIndex: 'name',
                    width: 160,
                    render: (v: string) => <span className="mono">{v}</span>,
                  },
                  {
                    title: '生效',
                    dataIndex: 'repoEffect',
                    width: 140,
                    render: (v?: string) => {
                      const key = v || ''
                      const text = EFFECT_LABEL[key] || v || '—'
                      return <span className={`sev sev-${EFFECT_TONE[key] || 'info'}`}>{text}</span>
                    },
                  },
                  {
                    title: 'routedBy',
                    dataIndex: 'routedBy',
                    width: 120,
                    render: (v?: string) => v || '—',
                  },
                  { title: '备注', dataIndex: 'note', render: (v?: string) => v || '—' },
                ]}
              />
            )}
          </Space>
        </Panel>
      )}
    </div>
  )
}
