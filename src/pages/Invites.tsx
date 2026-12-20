import { useState } from 'react'
import {
  Alert,
  App,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import {
  ReloadOutlined,
  CopyOutlined,
  KeyOutlined,
  LinkOutlined,
  LogoutOutlined,
  StopOutlined,
  UserAddOutlined,
} from '@ant-design/icons'
import { api, errMsg, type InviteRow, type MemberRow } from '../api/client'
import { fmtTime } from '../constants/vocab'
import { useAuth } from '../auth/AuthContext'
import { copyToClipboard } from '../hooks/useClipboard'
import { useApi } from '../hooks/useApi'
import { Panel } from '../components/Widgets'
import { t } from '../theme/tokens'

const ROLE_OPTIONS = [
  { value: 'viewer', label: '只读成员（viewer）' },
  { value: 'auditor', label: '合规审计员（auditor）' },
  { value: 'operator', label: '任务发起员（operator）' },
  { value: 'maintainer', label: '代码审批人（maintainer）' },
]

/** 有效期预设（小时）；邀请默认 3 天。 */
const TTL_OPTIONS = [
  { value: 24, label: '1 天' },
  { value: 72, label: '3 天' },
  { value: 168, label: '7 天' },
  { value: 720, label: '30 天' },
]

const ROLE_LABEL: Record<string, string> = {
  viewer: '只读成员',
  auditor: '合规审计员',
  operator: '任务发起员',
  maintainer: '代码审批人',
  admin: '管理员',
}

const INVITE_STATUS: Record<string, { text: string; dot: string }> = {
  pending: { text: '待接受', dot: 'run' },
  used: { text: '已使用', dot: 'ok' },
  expired: { text: '已过期', dot: 'mute' },
}

interface InviteResult {
  invite_id: string
  token: string
  role: string
  expires_at: number
}

interface CreateInviteValues {
  role: string
  username?: string
  ttl_hours: number
}

function RoleTag({ role }: { role: string }) {
  return (
    <Tag>
      {ROLE_LABEL[role] || role}
      <Typography.Text type="secondary"> · {role}</Typography.Text>
    </Tag>
  )
}

function InviteStatusDot({ status }: { status: string }) {
  const st = INVITE_STATUS[status] || { text: status, dot: 'mute' }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap' }}>
      <span className={`dot ${st.dot}`} />
      <span className="t-sm">{st.text}</span>
    </span>
  )
}

export default function Invites() {
  const { can, user } = useAuth()
  const { message } = App.useApp()
  const [result, setResult] = useState<InviteResult | null>(null)
  const [form] = Form.useForm()
  const [inviteStatus, setInviteStatus] = useState('')
  const [busyUser, setBusyUser] = useState<string | null>(null)
  const [roleTarget, setRoleTarget] = useState<MemberRow | null>(null)
  const [nextRole, setNextRole] = useState<string>('viewer')
  const [resetResult, setResetResult] = useState<{ username: string; password: string } | null>(
    null,
  )

  const allowed = !user?.permissions || can('manage_membership')

  const {
    data: members = [],
    loading: membersLoading,
    errorText: membersErr,
    refresh: loadMembers,
  } = useApi(
    async () => {
      if (!allowed) return []
      const res = await api.members()
      return res?.members ?? []
    },
    { refreshDeps: [allowed], errorFallback: '成员清单加载失败' },
  )

  const {
    data: invites = [],
    loading: invitesLoading,
    errorText: invitesErr,
    refresh: loadInvites,
  } = useApi(
    async () => {
      if (!allowed) return []
      const res = await api.inviteHistory()
      return res?.invites ?? []
    },
    { refreshDeps: [allowed], errorFallback: '邀请历史加载失败' },
  )

  const visibleInvites = inviteStatus ? invites.filter((i) => i.status === inviteStatus) : invites

  const { run: onCreate, loading: busy } = useApi(
    (v: CreateInviteValues) =>
      api.createInvite({ role: v.role, username: v.username || undefined, ttl_hours: v.ttl_hours }),
    {
      manual: true,
      onSuccess: (r) => {
        setResult(r)
        form.resetFields()
        message.success('邀请链接已生成，请立即复制发送给受邀者')
        void loadInvites()
      },
      onError: (e) => message.error(errMsg(e, '创建邀请失败')),
    },
  )

  const acceptUrl = result
    ? `${window.location.origin}/accept-invite?token=${encodeURIComponent(result.token)}`
    : ''

  const copy = async (text: string) => {
    const ok = await copyToClipboard(text)
    if (ok) message.success('已复制到剪贴板')
    else message.warning('自动复制失败，请手动选中复制')
  }

  const handleToggleDisabled = async (row: MemberRow) => {
    const nextDisabled = !row.disabled
    setBusyUser(row.username)
    try {
      const res = await api.setMemberDisabled(row.username, nextDisabled)
      message.success(
        nextDisabled
          ? `已停用 ${row.username}（强制下线 ${res.revoked_sessions} 个活跃会话）`
          : `已恢复启用 ${row.username}`,
      )
      void loadMembers()
    } catch (e) {
      message.error(errMsg(e, '更新成员状态失败'))
    } finally {
      setBusyUser(null)
    }
  }

  const handleConfirmRole = async () => {
    if (!roleTarget) return
    setBusyUser(roleTarget.username)
    try {
      await api.updateMemberRole(roleTarget.username, nextRole)
      message.success(
        `已将 ${roleTarget.username} 角色调整为 ${ROLE_LABEL[nextRole] || nextRole}，对方需重新登录`,
      )
      setRoleTarget(null)
      void loadMembers()
    } catch (e) {
      message.error(errMsg(e, '修改角色失败'))
    } finally {
      setBusyUser(null)
    }
  }

  const handleResetPassword = async (row: MemberRow) => {
    setBusyUser(row.username)
    try {
      const res = await api.resetMemberPassword(row.username)
      if (res.temporary_password) {
        setResetResult({ username: row.username, password: res.temporary_password })
      }
      message.success(`已重置 ${row.username} 的密码并强制下线其全部会话`)
    } catch (e) {
      message.error(errMsg(e, '重置密码失败'))
    } finally {
      setBusyUser(null)
    }
  }

  const handleRevokeSessions = async (row: MemberRow) => {
    setBusyUser(row.username)
    try {
      const res = await api.revokeMemberSessions(row.username)
      message.success(`已强制下线 ${row.username} 的 ${res.revoked_sessions} 个活跃会话`)
    } catch (e) {
      message.error(errMsg(e, '踢出会话失败'))
    } finally {
      setBusyUser(null)
    }
  }

  const handleRevokeInvite = async (inviteId: string) => {
    try {
      await api.revokeInvite(inviteId)
      message.success('已撤销该待接受邀请')
      void loadInvites()
    } catch (e) {
      message.error(errMsg(e, '撤销邀请失败'))
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Typography.Title level={3} className="page-title">
            成员与邀请
          </Typography.Title>
          <Typography.Paragraph className="page-sub">
            管理租户成员的账号启停、角色变更、密码重置、会话强踢与一次性入驻邀请。指定预定用户名后，受邀者必须使用该用户名完成注册。
          </Typography.Paragraph>
        </div>
        {allowed && (
          <Button
            icon={<ReloadOutlined />}
            loading={membersLoading}
            onClick={() => void loadMembers()}
          >
            刷新成员
          </Button>
        )}
      </div>

      {!allowed ? (
        <Panel>
          <Typography.Text type="warning">仅管理员（admin）可管理成员与邀请。</Typography.Text>
        </Panel>
      ) : (
        <Panel title="邀请新成员">
          <Form form={form} layout="vertical" onFinish={onCreate} style={{ maxWidth: 420 }}>
            <Form.Item name="role" initialValue="maintainer" label="授予角色">
              <Select options={ROLE_OPTIONS} />
            </Form.Item>
            <Form.Item name="username" label="锁定用户名（可选）">
              <Input placeholder="填写后受邀者仅能以该用户名注册；留空则自定" />
            </Form.Item>
            <Form.Item name="ttl_hours" initialValue={72} label="链接有效期">
              <Select options={TTL_OPTIONS} />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={busy} icon={<UserAddOutlined />}>
              生成一次性邀请链接
            </Button>
          </Form>

          {result && (
            <div style={{ marginTop: t.space.lg }}>
              <Alert
                type="success"
                showIcon
                title="邀请链接已生成（仅展示一次，请立即复制）"
                description={
                  <Space orientation="vertical" style={{ width: '100%' }} size={t.space.sm}>
                    <div
                      className="panel"
                      style={{
                        padding: t.space.sm,
                        display: 'flex',
                        gap: t.space.sm,
                        alignItems: 'center',
                      }}
                    >
                      <LinkOutlined style={{ color: t.color.accent }} />
                      <span className="mono t-xs" style={{ wordBreak: 'break-all' }}>
                        {acceptUrl}
                      </span>
                    </div>
                    <Space wrap>
                      <Button
                        size="small"
                        type="primary"
                        icon={<CopyOutlined />}
                        onClick={() => copy(acceptUrl)}
                      >
                        复制邀请链接
                      </Button>
                      <Button
                        size="small"
                        icon={<CopyOutlined />}
                        onClick={() => copy(result.token)}
                      >
                        仅复制邀请码
                      </Button>
                      <Typography.Text type="secondary" className="meta-sm">
                        角色：{ROLE_LABEL[result.role] || result.role} · 过期：
                        {fmtTime(result.expires_at)}
                      </Typography.Text>
                    </Space>
                  </Space>
                }
              />
            </div>
          )}
        </Panel>
      )}

      {allowed && (
        <Panel
          className="section"
          title={`成员列表（${members.length}）`}
          extra={
            <Button size="small" onClick={() => void loadMembers()} loading={membersLoading}>
              刷新
            </Button>
          }
        >
          {membersErr ? (
            <Typography.Text type="danger">{membersErr}</Typography.Text>
          ) : (
            <Table<MemberRow>
              size="small"
              rowKey="username"
              loading={membersLoading}
              dataSource={members}
              pagination={false}
              scroll={{ x: 860 }}
              columns={[
                {
                  title: '用户名',
                  dataIndex: 'username',
                  render: (v: string) => (
                    <Space size={t.space.xs}>
                      <span className="mono">{v}</span>
                      {v === user?.username ? <Tag>当前账号</Tag> : null}
                    </Space>
                  ),
                },
                {
                  title: '角色',
                  dataIndex: 'role',
                  width: 170,
                  render: (v: string) => <RoleTag role={v} />,
                },
                {
                  title: '账号状态',
                  dataIndex: 'disabled',
                  width: 110,
                  render: (disabled?: boolean) => (
                    <span
                      style={{ display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap' }}
                    >
                      <span className={`dot ${disabled ? 'err' : 'ok'}`} />
                      <span className="t-sm">{disabled ? '已停用' : '正常'}</span>
                    </span>
                  ),
                },
                {
                  title: '创建时间',
                  dataIndex: 'created_at',
                  width: 160,
                  render: (v?: number) => <span className="mono meta-sm">{fmtTime(v)}</span>,
                },
                {
                  title: '账号操作',
                  key: 'actions',
                  width: 310,
                  render: (_, row) => {
                    const isSelf = row.username === user?.username
                    const loadingRow = busyUser === row.username
                    return (
                      <Space size={t.space.xs} wrap>
                        <Tooltip title={isSelf ? '不能修改当前登录账号的角色' : undefined}>
                          <Button
                            size="small"
                            disabled={isSelf || loadingRow}
                            onClick={() => {
                              setRoleTarget(row)
                              setNextRole(row.role === 'admin' ? 'maintainer' : row.role)
                            }}
                          >
                            改角色
                          </Button>
                        </Tooltip>
                        <Popconfirm
                          title={`确认重置 ${row.username} 的密码？`}
                          description="系统将自动生成 16 位随机临时密码，并立即强制下线该账号全部活跃会话。"
                          okText="确认重置"
                          cancelText="取消"
                          onConfirm={() => void handleResetPassword(row)}
                        >
                          <Button size="small" icon={<KeyOutlined />} loading={loadingRow}>
                            重置密码
                          </Button>
                        </Popconfirm>
                        <Popconfirm
                          title={`强制下线 ${row.username} 的全部会话？`}
                          okText="强制下线"
                          cancelText="取消"
                          onConfirm={() => void handleRevokeSessions(row)}
                        >
                          <Button size="small" icon={<LogoutOutlined />} loading={loadingRow}>
                            踢下线
                          </Button>
                        </Popconfirm>
                        <Tooltip title={isSelf ? '不能停用当前登录的管理员账号' : undefined}>
                          <Popconfirm
                            title={
                              row.disabled
                                ? `确认恢复启用 ${row.username}？`
                                : `确认停用 ${row.username}？`
                            }
                            description={
                              row.disabled
                                ? '恢复后该成员可重新使用原密码登录。'
                                : '停用后将立即强制下线其全部活跃会话，禁止继续登录。'
                            }
                            okText={row.disabled ? '恢复启用' : '确认停用'}
                            okButtonProps={{ danger: !row.disabled }}
                            cancelText="取消"
                            disabled={isSelf}
                            onConfirm={() => void handleToggleDisabled(row)}
                          >
                            <Button
                              size="small"
                              danger={!row.disabled}
                              disabled={isSelf}
                              loading={loadingRow}
                              icon={<StopOutlined />}
                            >
                              {row.disabled ? '启用' : '停用'}
                            </Button>
                          </Popconfirm>
                        </Tooltip>
                      </Space>
                    )
                  },
                },
              ]}
            />
          )}
        </Panel>
      )}

      {allowed && (
        <Panel
          className="section"
          title={`邀请历史（${visibleInvites.length}）`}
          extra={
            <Space>
              <Select
                size="small"
                style={{ width: 120 }}
                value={inviteStatus}
                onChange={setInviteStatus}
                options={[
                  { value: '', label: '全部状态' },
                  { value: 'pending', label: '待接受' },
                  { value: 'used', label: '已使用' },
                  { value: 'expired', label: '已过期' },
                ]}
              />
              <Button size="small" onClick={() => void loadInvites()} loading={invitesLoading}>
                刷新
              </Button>
            </Space>
          }
        >
          {invitesErr ? (
            <Typography.Text type="danger">{invitesErr}</Typography.Text>
          ) : (
            <Table<InviteRow>
              size="small"
              rowKey="invite_id"
              loading={invitesLoading}
              dataSource={visibleInvites}
              pagination={{
                pageSize: 20,
                showSizeChanger: false,
                showTotal: (total) => `共 ${total} 条`,
              }}
              scroll={{ x: 1020 }}
              columns={[
                {
                  title: '角色',
                  dataIndex: 'role',
                  width: 150,
                  render: (v: string) => <RoleTag role={v} />,
                },
                {
                  title: '状态',
                  dataIndex: 'status',
                  width: 100,
                  render: (v: string) => <InviteStatusDot status={v} />,
                },
                {
                  title: '锁定用户名',
                  dataIndex: 'username',
                  width: 140,
                  render: (v?: string) =>
                    v || <Typography.Text type="secondary">—</Typography.Text>,
                },
                {
                  title: '创建者',
                  dataIndex: 'created_by',
                  width: 120,
                  render: (v?: string) => v || '—',
                },
                {
                  title: '创建时间',
                  dataIndex: 'created_at',
                  width: 150,
                  render: (v?: number) => <span className="mono meta-sm">{fmtTime(v)}</span>,
                },
                {
                  title: '到期时间',
                  dataIndex: 'expires_at',
                  width: 150,
                  render: (v?: number) => <span className="mono meta-sm">{fmtTime(v)}</span>,
                },
                {
                  title: '使用时间',
                  dataIndex: 'used_at',
                  width: 150,
                  render: (v?: number) => (
                    <span className="mono meta-sm">{v ? fmtTime(v) : '—'}</span>
                  ),
                },
                {
                  title: '操作',
                  key: 'op',
                  width: 90,
                  render: (_, row) =>
                    row.status === 'pending' ? (
                      <Popconfirm
                        title="确认撤销该邀请？"
                        description="撤销后原邀请链接将立即失效。"
                        okText="确认撤销"
                        okButtonProps={{ danger: true }}
                        cancelText="取消"
                        onConfirm={() => void handleRevokeInvite(row.invite_id)}
                      >
                        <Button size="small" danger>
                          撤销
                        </Button>
                      </Popconfirm>
                    ) : (
                      <Typography.Text type="secondary">—</Typography.Text>
                    ),
                },
              ]}
            />
          )}
        </Panel>
      )}

      <Modal
        open={Boolean(roleTarget)}
        title={`修改成员角色 · ${roleTarget?.username || ''}`}
        okText="确认修改"
        cancelText="取消"
        confirmLoading={Boolean(roleTarget && busyUser === roleTarget.username)}
        onOk={() => void handleConfirmRole()}
        onCancel={() => setRoleTarget(null)}
      >
        <Space orientation="vertical" style={{ width: '100%' }} size={t.space.md}>
          <Typography.Text type="secondary">
            修改角色后将自动吊销对方全部活跃会话，需重新登录使新权限生效。
          </Typography.Text>
          <Select
            style={{ width: '100%' }}
            value={nextRole}
            onChange={setNextRole}
            options={ROLE_OPTIONS}
          />
        </Space>
      </Modal>

      <Modal
        open={Boolean(resetResult)}
        title={`临时密码已生成 · ${resetResult?.username || ''}`}
        footer={
          <Space>
            <Button
              type="primary"
              icon={<CopyOutlined />}
              onClick={() => resetResult && void copy(resetResult.password)}
            >
              复制临时密码
            </Button>
            <Button onClick={() => setResetResult(null)}>我已保存并关闭</Button>
          </Space>
        }
        onCancel={() => setResetResult(null)}
      >
        <Space orientation="vertical" style={{ width: '100%' }} size={t.space.md}>
          <Typography.Text type="secondary">
            以下随机高强度临时密码仅展示一次，请通过安全渠道交付成员，并提醒其登录后立即在「个人权限与安全」修改密码：
          </Typography.Text>
          <div className="panel mono" style={{ padding: t.space.md, userSelect: 'all' }}>
            {resetResult?.password}
          </div>
        </Space>
      </Modal>
    </div>
  )
}
