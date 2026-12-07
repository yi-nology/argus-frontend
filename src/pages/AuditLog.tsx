import { useCallback, useEffect, useRef, useState } from 'react'
import { App, Button, Input, Select, Space, Table, Tag, Typography } from 'antd'
import { DownloadOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons'
import { api, errMsg, type AuditEntry } from '../api/client'
import { fmtTime } from '../constants/vocab'
import { useAuth } from '../auth/AuthContext'
import { Panel } from '../components/Widgets'
import { t } from '../theme/tokens'

/** 审计动作中文词表（未登记动作原样透出并保留代码标识供合规核对）。 */
const ACTION_LABELS: Record<string, string> = {
  'auth.login': '账号登录',
  'auth.login_locked': '登录爆破锁定',
  'auth.password_changed': '个人修改密码',
  'auth.password_reset': '管理员重置密码',
  'auth.member_status': '成员启停变更',
  'auth.member_role': '成员角色变更',
  'auth.sessions_revoked': '强制踢出会话',
  'auth.invite_created': '创建成员邀请',
  'auth.invite_accepted': '受邀完成注册',
  'auth.invite_revoked': '撤销成员邀请',
  'platform.create': '新增平台账户',
  'platform.update': '更新平台账户',
  'platform.delete': '删除平台账户',
  'tenant.platform.toggle': '租户平台开关',
  'tenant.platform.reset': '恢复租户平台默认',
  'repo_settings.updated': '更新仓库设置',
  'repo_settings.deleted': '恢复仓库默认',
  'task.create': '创建审查任务',
  'task.cancel': '终止审查任务',
  'finding.suppress': '抑制误报意见',
  'finding.restore': '恢复意见展示',
  'fixapproval.decide': '审批高危修复',
  'fixpush.confirm': '确认推送修复',
  'merge.confirm': '确认受控合并',
  'share.revoked': '撤销外链分享',
  'audit.exported': '导出审计日志',
}

const ACTION_OPTIONS = [
  { value: '', label: '全部操作类型' },
  ...Object.entries(ACTION_LABELS).map(([value, label]) => ({
    value,
    label: `${label} (${value})`,
  })),
]

const RANGE_OPTIONS = [
  { value: '24h', label: '近 24 小时' },
  { value: '7d', label: '近 7 天' },
  { value: '30d', label: '近 30 天' },
  { value: 'all', label: '全部时间' },
]

function rangeToSince(range: string): number | undefined {
  const now = Math.floor(Date.now() / 1000)
  if (range === '24h') return now - 86400
  if (range === '7d') return now - 7 * 86400
  if (range === '30d') return now - 30 * 86400
  return undefined
}

function formatDetailSummary(detail: string): string {
  if (!detail) return '—'
  try {
    const obj = JSON.parse(detail) as Record<string, unknown>
    const hidden = new Set([
      'tenant',
      'operator',
      'operator_role',
      'operator_fp',
      'client_ip',
      'user_agent',
    ])
    const parts = Object.entries(obj)
      .filter(([k]) => !hidden.has(k))
      .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
    return parts.length > 0 ? parts.join(' · ') : '—'
  } catch {
    return detail
  }
}

export default function AuditLog() {
  const { can, user } = useAuth()
  const { message } = App.useApp()
  const allowed = !user?.permissions || can('read_audit')

  const [action, setAction] = useState('')
  const [keyword, setKeyword] = useState('')
  // 输入防抖：keyword 直接进 fetch 依赖会每键一发，且乱序回包会盖掉新筛选结果
  const [keywordDebounced, setKeywordDebounced] = useState('')
  const loadGenRef = useRef(0)
  const [range, setRange] = useState('7d')
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [nextBeforeId, setNextBeforeId] = useState<number>(0)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [exporting, setExporting] = useState<'csv' | 'json' | null>(null)
  const [errorText, setErrorText] = useState<string | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setKeywordDebounced(keyword), 300)
    return () => clearTimeout(t)
  }, [keyword])

  const loadPage = useCallback(
    async (append: boolean, cursor?: number) => {
      if (!allowed) return
      const gen = ++loadGenRef.current
      if (append) setLoadingMore(true)
      else setLoading(true)
      setErrorText(null)
      try {
        const res = await api.listAudits({
          action: action || undefined,
          keyword: keywordDebounced.trim() || undefined,
          since: rangeToSince(range),
          before_id: append ? cursor : undefined,
          limit: 50,
        })
        if (gen !== loadGenRef.current) return // 乱序回包丢弃
        setEntries((prev) => (append ? [...prev, ...(res.entries ?? [])] : (res.entries ?? [])))
        setHasMore(Boolean(res.has_more))
        setNextBeforeId(res.next_before_id || 0)
      } catch (e) {
        if (gen !== loadGenRef.current) return
        setErrorText(errMsg(e, '审计日志加载失败'))
      } finally {
        if (gen === loadGenRef.current) {
          setLoading(false)
          setLoadingMore(false)
        }
      }
    },
    [allowed, action, keywordDebounced, range],
  )

  useEffect(() => {
    void loadPage(false)
  }, [loadPage])

  const handleExport = async (format: 'csv' | 'json') => {
    setExporting(format)
    try {
      const { blob, filename } = await api.exportAuditsBlob({
        format,
        action: action || undefined,
        keyword: keyword.trim() || undefined,
        since: rangeToSince(range),
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      message.success(`已导出 ${filename}`)
    } catch (e) {
      message.error(errMsg(e, '审计日志导出失败'))
    } finally {
      setExporting(null)
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Typography.Title level={3} className="page-title">
            审计日志
          </Typography.Title>
          <Typography.Paragraph className="page-sub">
            记录租户内的身份登录、成员权限变更、平台凭据维护与受控变更操作，支持游标翻页检索与合规导出。
          </Typography.Paragraph>
        </div>
        {allowed && (
          <Space>
            <Button
              icon={<ReloadOutlined />}
              loading={loading}
              onClick={() => void loadPage(false)}
            >
              刷新
            </Button>
            <Button
              icon={<DownloadOutlined />}
              loading={exporting === 'csv'}
              onClick={() => void handleExport('csv')}
            >
              导出 CSV
            </Button>
            <Button
              icon={<DownloadOutlined />}
              loading={exporting === 'json'}
              onClick={() => void handleExport('json')}
            >
              导出 JSON
            </Button>
          </Space>
        )}
      </div>

      {!allowed ? (
        <Panel>
          <Typography.Text type="warning">
            仅管理员（admin）与审计员（auditor）可查阅审计日志。
          </Typography.Text>
        </Panel>
      ) : (
        <Panel title={`审计流水（已加载 ${entries.length} 条）`}>
          <Space wrap style={{ marginBottom: t.space.md }}>
            <Select
              style={{ width: 220 }}
              value={action}
              onChange={setAction}
              options={ACTION_OPTIONS}
              showSearch
              optionFilterProp="label"
            />
            <Select
              style={{ width: 130 }}
              value={range}
              onChange={setRange}
              options={RANGE_OPTIONS}
            />
            <Input.Search
              style={{ width: 260 }}
              allowClear
              placeholder="搜索操作人 / 来源 IP / 目标关键词"
              prefix={<SearchOutlined />}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onSearch={() => void loadPage(false)}
            />
          </Space>

          {errorText ? (
            <Typography.Text type="danger">{errorText}</Typography.Text>
          ) : (
            <>
              <Table<AuditEntry>
                size="small"
                rowKey="id"
                loading={loading}
                dataSource={entries}
                pagination={false}
                scroll={{ x: 980 }}
                expandable={{
                  expandedRowRender: (r) => (
                    <div
                      className="mono t-xs"
                      style={{ padding: t.space.sm, whiteSpace: 'pre-wrap' }}
                    >
                      {r.detail || '—'}
                      {r.user_agent ? `\nUser-Agent: ${r.user_agent}` : ''}
                    </div>
                  ),
                }}
                columns={[
                  {
                    title: '时间',
                    dataIndex: 'created_at',
                    width: 160,
                    render: (v: number) => <span className="mono meta-sm">{fmtTime(v)}</span>,
                  },
                  {
                    title: '操作类型',
                    dataIndex: 'action',
                    width: 200,
                    render: (v: string) => (
                      <div>
                        <div className="t-sm">{ACTION_LABELS[v] || v}</div>
                        <div className="mono meta-sm">{v}</div>
                      </div>
                    ),
                  },
                  {
                    title: '操作人',
                    dataIndex: 'operator',
                    width: 170,
                    render: (v: string, r) => (
                      <Space size={t.space.xs} wrap>
                        <span className="mono t-sm">{v || '—'}</span>
                        {r.operator_role ? <Tag>{r.operator_role}</Tag> : null}
                      </Space>
                    ),
                  },
                  {
                    title: '来源 IP',
                    dataIndex: 'client_ip',
                    width: 130,
                    render: (v?: string) => <span className="mono meta-sm">{v || '—'}</span>,
                  },
                  {
                    title: '租户',
                    dataIndex: 'tenant',
                    width: 110,
                    render: (v: string) => <Tag>{v}</Tag>,
                  },
                  {
                    title: '变更摘要',
                    dataIndex: 'detail',
                    ellipsis: true,
                    render: (v: string) => (
                      <span className="mono t-xs">{formatDetailSummary(v)}</span>
                    ),
                  },
                ]}
              />
              {hasMore && (
                <div style={{ marginTop: t.space.md, textAlign: 'center' }}>
                  <Button loading={loadingMore} onClick={() => void loadPage(true, nextBeforeId)}>
                    加载更早记录
                  </Button>
                </div>
              )}
            </>
          )}
        </Panel>
      )}
    </div>
  )
}
