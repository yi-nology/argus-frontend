/**
 * Findings —— 意见治理工作台（v9.6.0 Master-Detail 重构）。
 * 左侧 RepoDirectoryPanel 一键选仓库即加载意见指纹账本（自动定位首个活跃仓库）；
 * 右侧保留计数 KPI / 严重度分布 / 高频噪声文件 / 抑制与恢复完整能力，
 * 顶栏直连同仓「仓库设置」调整回复策略。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  App,
  AutoComplete,
  Button,
  Col,
  Popconfirm,
  Row,
  Segmented,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import { ControlOutlined, DeleteOutlined, ReloadOutlined, UndoOutlined } from '@ant-design/icons'
import { useNavigate, useSearchParams } from '@umijs/max'
import { api, errMsg, type ConsoleOptions, type FindingRow, type RepoStatsRow } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { loadConsoleOptions, type Coords } from '../components/RepoPicker'
import { EmptyState, LoadError, Panel, SeverityBadge, StatCard } from '../components/Widgets'
import RepoDirectoryPanel from '../components/workbench/RepoDirectoryPanel'
import WorkbenchShell from '../components/workbench/WorkbenchShell'
import {
  mergeRepoDirectory,
  repoKey,
  sameRepo,
  type RepoDirectoryItem,
} from '../components/workbench/types'
import { SEVERITY_OPTIONS, SEVERITY_ORDER, fmtAgo, fmtNum, platformLabel } from '../constants/vocab'
import { useApi } from '../hooks/useApi'
import { scopeQuery } from '../hooks/useDeepLink'
import { t } from '../theme/tokens'

const STATUS_OPTIONS = [
  { label: '全部', value: '' },
  { label: '未抑制', value: 'open' },
  { label: '已抑制', value: 'suppressed' },
]

const FINDINGS_LIMIT = 200
const PAGE_SIZE = 20

function parseRepoFromParams(params: URLSearchParams): Coords | null {
  const platform = (params.get('platform') || '').trim()
  const owner = (params.get('owner') || '').trim()
  const repo = (params.get('repo') || '').trim()
  if (!platform || !owner || !repo) return null
  return { platform, owner, repo }
}

export default function Findings() {
  const { message } = App.useApp()
  const nav = useNavigate()
  const { user } = useAuth()
  const canWrite = user?.scope === 'admin' || user?.role === 'admin'
  const [params, setParams] = useSearchParams()

  const [opts, setOpts] = useState<ConsoleOptions | null>(null)
  const [activeRepos, setActiveRepos] = useState<RepoStatsRow[]>([])
  const [dirLoading, setDirLoading] = useState(true)
  const [siderOpen, setSiderOpen] = useState(false)

  const [selected, setSelected] = useState<Coords | null>(() => parseRepoFromParams(params))
  const prFilter = (params.get('number') || '').trim()
  const [status, setStatus] = useState('')
  const [sev, setSev] = useState('')
  const [onlyStale, setOnlyStale] = useState(false)
  const [kw, setKw] = useState('')
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([])
  const [batchBusy, setBatchBusy] = useState(false)
  const autoPickedRef = useRef(false)
  const selectedRef = useRef(selected)

  const refreshDirectory = useCallback(() => {
    setDirLoading(true)
    void Promise.all([
      loadConsoleOptions().catch(() => null),
      api.statsOverview({ days: 30 }).catch(() => null),
    ])
      .then(([optionsRes, statsRes]) => {
        if (optionsRes) setOpts(optionsRes)
        const actives = statsRes?.repos ?? []
        setActiveRepos(actives)
        const merged = mergeRepoDirectory({
          active: actives,
          registered: optionsRes?.repos ?? [],
        })
        if (!autoPickedRef.current && merged.length > 0) {
          autoPickedRef.current = true
          const first = merged[0].coords
          // 副作用（路由参数）不进 setState updater——updater 必须纯
          if (!selectedRef.current) {
            setSelected(first)
            setParams(
              { platform: first.platform, owner: first.owner, repo: first.repo },
              { replace: true },
            )
          }
        }
      })
      .finally(() => setDirLoading(false))
  }, [setParams])

  useEffect(() => {
    refreshDirectory()
  }, [refreshDirectory])

  const dirItems: RepoDirectoryItem[] = useMemo(
    () => mergeRepoDirectory({ active: activeRepos, registered: opts?.repos ?? [] }),
    [activeRepos, opts?.repos],
  )

  useEffect(() => {
    selectedRef.current = selected
  }, [selected])

  const paramRepo = useMemo(() => parseRepoFromParams(params), [params])
  useEffect(() => {
    if (paramRepo && !sameRepo(paramRepo, selected)) {
      setSelected(paramRepo)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramRepo])

  const {
    data: res,
    loading,
    errorText: loadErr,
    run: query,
    reset: resetQuery,
  } = useApi(
    (c: Coords, st: string) =>
      api.listFindings({
        platform: c.platform,
        owner: c.owner,
        repo: c.repo,
        status: st || undefined,
        limit: FINDINGS_LIMIT,
      }),
    { manual: true, errorFallback: '意见列表加载失败，请确认账号具备该仓库查看权限' },
  )

  const selectedKey = repoKey(selected)
  const prevRepoKeyRef = useRef(selectedKey)
  useEffect(() => {
    const repoChanged = prevRepoKeyRef.current !== selectedKey
    prevRepoKeyRef.current = selectedKey
    setSelectedRowKeys([])
    if (repoChanged) {
      setSev('')
      setOnlyStale(false)
      setKw('')
    }
    if (selected && selectedKey) {
      // 换仓/换状态先清快照：否则 loading 期间仍展示上个仓的意见
      resetQuery()
      void query(selected, status)
    } else {
      resetQuery()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey, status])

  // 本地筛选条件变更时清掉勾选，避免看不见的行仍被带入批量抑制。
  useEffect(() => {
    setSelectedRowKeys([])
  }, [sev, onlyStale, kw, prFilter])

  const selectRepo = useCallback(
    (next: Coords) => {
      setSelected((prev) => (sameRepo(prev, next) ? prev : next))
      setParams({ platform: next.platform, owner: next.owner, repo: next.repo }, { replace: true })
      setSiderOpen(false)
    },
    [setParams],
  )

  const reload = () => {
    if (selected) void query(selected, status)
  }

  const { run: suppressRun } = useApi(api.suppressFinding, {
    manual: true,
    onSuccess: (r) => {
      message.success(r.matched ? '已抑制（下一轮审查起不再上报）' : '已登记抑制（下轮起生效）')
      reload()
    },
    onError: (e) => message.error(errMsg(e, '抑制失败，请确认账号具备管理员权限')),
  })

  const { run: restoreRun } = useApi(api.restoreFinding, {
    manual: true,
    onSuccess: (r) => {
      if (r.matched) message.success('已恢复（下一轮审查起重新可见）')
      else message.warning('未找到该指纹的抑制记录')
      reload()
    },
    onError: (e) => message.error(errMsg(e, '恢复失败，请确认账号具备管理员权限')),
  })

  const rows = res?.findings ?? []
  const counts = res?.counts ?? null
  const sevCounts = res?.severity_counts ?? {}
  const topFiles = res?.top_files ?? []

  const visibleRows = rows.filter((r) => {
    if (prFilter && String(r.number) !== prFilter) return false
    if (onlyStale && r.staleness !== 'stale') return false
    if (sev && (r.severity || '').toLowerCase() !== sev) return false
    if (kw) {
      const hay = `${r.file ?? ''} ${r.comment ?? ''} ${r.fingerprint}`
      if (!hay.toLowerCase().includes(kw.toLowerCase())) return false
    }
    return true
  })

  const handleBatchSuppress = async () => {
    if (!selected || selectedRowKeys.length === 0) return
    const keySet = new Set(selectedRowKeys)
    const items = visibleRows
      .filter((r) => r.status !== 'suppressed' && keySet.has(`${r.number}:${r.fingerprint}`))
      .map((r) => ({
        platform: selected.platform,
        owner: selected.owner,
        repo: selected.repo,
        number: String(r.number),
        fingerprint: r.fingerprint,
        comment: r.comment,
      }))
    if (items.length === 0) return
    setBatchBusy(true)
    try {
      const out = await api.batchSuppressFindings(items)
      message.success(
        `批量抑制完成：成功 ${out.matched} 条${out.skipped ? `，跳过 ${out.skipped} 条` : ''}`,
      )
      setSelectedRowKeys([])
      reload()
    } catch (e) {
      message.error(errMsg(e, '批量抑制失败'))
    } finally {
      setBatchBusy(false)
    }
  }

  const kwOptions = topFiles.map((f) => ({ value: f.file }))

  return (
    <WorkbenchShell
      siderTitle="仓库目录"
      siderTriggerLabel="仓库列表"
      siderOpen={siderOpen}
      onSiderOpenChange={setSiderOpen}
      onSiderRefresh={refreshDirectory}
      siderRefreshing={dirLoading}
      renderSider={(inDrawer) => (
        <RepoDirectoryPanel
          title="意见治理"
          items={dirItems}
          loading={dirLoading}
          selected={selected}
          options={opts}
          onSelect={selectRepo}
          onRefresh={refreshDirectory}
          inDrawer={inDrawer}
        />
      )}
      headerLeft={
        selected ? (
          <>
            <Tag style={{ marginInlineEnd: 0, flex: 'none' }}>
              {platformLabel(selected.platform)}
            </Tag>
            <Typography.Text
              strong
              className="mono t-md"
              title={`${selected.owner}/${selected.repo}`}
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                minWidth: 0,
              }}
            >
              {selected.owner}/{selected.repo}
            </Typography.Text>
            {counts && (
              <span
                className={counts.open ? 'sev sev-attention' : 'sev sev-success'}
                style={{ flex: 'none' }}
              >
                未抑制 {fmtNum(counts.open)}
              </span>
            )}
          </>
        ) : (
          <Typography.Text strong className="t-md">
            意见治理
          </Typography.Text>
        )
      }
      headerRight={
        selected ? (
          <>
            <Button
              size="small"
              icon={<ControlOutlined />}
              onClick={() => nav(`/settings/repos${scopeQuery(selected)}`)}
            >
              仓库设置
            </Button>
            <Button size="small" icon={<ReloadOutlined />} loading={loading} onClick={reload}>
              刷新
            </Button>
          </>
        ) : null
      }
    >
      <LoadError error={loadErr} onRetry={reload} />

      {!selected ? (
        <div className="panel">
          <EmptyState
            title="从左侧选择一个仓库查看意见指纹账本"
            description="跨 PR 浏览已上报意见：抑制误报后，后续轮次自动剔除；恢复后下一轮重新可见。"
          />
        </div>
      ) : (
        <Spin spinning={loading && !res}>
          {res && (
            <>
              <Row gutter={[t.space.md, t.space.md]} style={{ marginBottom: t.space.lg }}>
                <Col xs={12} md={6}>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-pressed={status === '' && !onlyStale}
                    onClick={() => {
                      setStatus('')
                      setOnlyStale(false)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setStatus('')
                        setOnlyStale(false)
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <StatCard label="指纹总数" value={fmtNum(counts?.total ?? 0)} />
                  </div>
                </Col>
                <Col xs={12} md={6}>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-pressed={status === 'open'}
                    onClick={() => {
                      setOnlyStale(false)
                      setStatus((prev) => (prev === 'open' ? '' : 'open'))
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setOnlyStale(false)
                        setStatus((prev) => (prev === 'open' ? '' : 'open'))
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <StatCard
                      label="未抑制"
                      value={fmtNum(counts?.open ?? 0)}
                      tone={counts?.open ? 'attention' : 'default'}
                    />
                  </div>
                </Col>
                <Col xs={12} md={6}>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-pressed={status === 'suppressed'}
                    onClick={() => {
                      setOnlyStale(false)
                      setStatus((prev) => (prev === 'suppressed' ? '' : 'suppressed'))
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setOnlyStale(false)
                        setStatus((prev) => (prev === 'suppressed' ? '' : 'suppressed'))
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <StatCard label="已抑制" value={fmtNum(counts?.suppressed ?? 0)} />
                  </div>
                </Col>
                <Col xs={12} md={6}>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-pressed={onlyStale}
                    onClick={() => setOnlyStale((v) => !v)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setOnlyStale((v) => !v)
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <StatCard
                      label="本轮未复现"
                      value={fmtNum(counts?.stale ?? 0)}
                      hint="待人工确认（点击筛选未复现）"
                      tone={counts?.stale ? 'attention' : 'default'}
                    />
                  </div>
                </Col>
              </Row>

              {(Object.keys(sevCounts).length > 0 || topFiles.length > 0) && (
                <Row gutter={[t.space.md, t.space.md]} style={{ marginBottom: t.space.lg }}>
                  <Col xs={24} md={10}>
                    <Panel
                      title="严重度分布"
                      extra={
                        sev ? (
                          <span className="meta-sm">再次点击已选项可取消筛选</span>
                        ) : (
                          <span className="meta-sm">点击级别筛选</span>
                        )
                      }
                      style={{ height: '100%' }}
                    >
                      <Space wrap size={t.space.md}>
                        {SEVERITY_ORDER.filter((k) => sevCounts[k]).map((k) => {
                          const active = sev === k
                          return (
                            <button
                              key={k}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setSev((prev) => (prev === k ? '' : k))}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: t.space.xs,
                                padding: '4px 8px',
                                borderRadius: 6,
                                cursor: 'pointer',
                                border: `1px solid ${active ? t.color.accent : 'transparent'}`,
                                background: active ? t.color.surfaceSubtle : 'transparent',
                                opacity: sev && !active ? 0.55 : 1,
                              }}
                            >
                              <SeverityBadge severity={k} />
                              <span className="num t-sm">{sevCounts[k]}</span>
                            </button>
                          )
                        })}
                      </Space>
                    </Panel>
                  </Col>
                  <Col xs={24} md={14}>
                    <Panel
                      title="高频噪声文件"
                      extra={<span className="meta-sm">点击文件名筛选</span>}
                      style={{ height: '100%' }}
                    >
                      {topFiles.length === 0 ? (
                        <span className="meta-sm">暂无</span>
                      ) : (
                        topFiles.slice(0, 5).map((f) => (
                          <div
                            key={f.file}
                            className="list-row"
                            role="button"
                            tabIndex={0}
                            onClick={() => setKw(f.file)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                setKw(f.file)
                              }
                            }}
                          >
                            <Typography.Text className="mono meta-sm" style={{ flex: 1 }} ellipsis>
                              {f.file}
                            </Typography.Text>
                            <span className="meta-sm num" style={{ whiteSpace: 'nowrap' }}>
                              共 {f.total} · 抑制 {f.suppressed}
                            </span>
                          </div>
                        ))
                      )}
                    </Panel>
                  </Col>
                </Row>
              )}

              <Panel
                title={
                  <Space size={t.space.sm}>
                    <span>意见指纹清单</span>
                    {prFilter && (
                      <Tag
                        closable
                        onClose={() => {
                          if (selected) {
                            setParams(
                              {
                                platform: selected.platform,
                                owner: selected.owner,
                                repo: selected.repo,
                              },
                              { replace: true },
                            )
                          }
                        }}
                      >
                        仅看 PR #{prFilter}
                      </Tag>
                    )}
                    {onlyStale && (
                      <Tag closable onClose={() => setOnlyStale(false)}>
                        仅看本轮未复现
                      </Tag>
                    )}
                    {canWrite && selectedRowKeys.length > 0 && (
                      <Popconfirm
                        title={`确认批量抑制已选的 ${selectedRowKeys.length} 条意见？`}
                        description="抑制后下一轮审查起不再重复上报；随时可恢复。"
                        okText="确认抑制"
                        okButtonProps={{ danger: true }}
                        cancelText="取消"
                        onConfirm={() => void handleBatchSuppress()}
                      >
                        <Button size="small" danger loading={batchBusy}>
                          批量抑制（{selectedRowKeys.length}）
                        </Button>
                      </Popconfirm>
                    )}
                  </Space>
                }
                extra={
                  <Space wrap size={t.space.sm}>
                    <Segmented
                      size="small"
                      value={status}
                      onChange={(v) => setStatus(v as string)}
                      options={STATUS_OPTIONS}
                    />
                    <Select
                      size="small"
                      style={{ width: 136 }}
                      value={sev}
                      onChange={setSev}
                      options={SEVERITY_OPTIONS}
                    />
                    <AutoComplete
                      size="small"
                      allowClear
                      placeholder="搜索文件 / 意见 / 指纹"
                      style={{ width: 200 }}
                      value={kw}
                      options={kwOptions}
                      filterOption={(input, opt) =>
                        String(opt?.value ?? '')
                          .toLowerCase()
                          .includes(input.toLowerCase())
                      }
                      onChange={(v: string) => setKw(v)}
                    />
                  </Space>
                }
              >
                {(() => {
                  const expected =
                    status === 'open'
                      ? counts?.open
                      : status === 'suppressed'
                        ? counts?.suppressed
                        : counts?.total
                  if (!counts || (expected ?? 0) <= rows.length) return null
                  return (
                    <div className="meta-sm" style={{ marginBottom: t.space.sm }}>
                      仅显示最近 {rows.length} 条（共 {expected} 条）；可用状态过滤缩小范围。
                    </div>
                  )
                })()}
                <Table<FindingRow>
                  rowKey={(r) => `${r.number}:${r.fingerprint}`}
                  loading={loading}
                  dataSource={visibleRows}
                  scroll={{ x: 880 }}
                  rowSelection={
                    canWrite
                      ? {
                          selectedRowKeys,
                          onChange: (keys) => setSelectedRowKeys(keys.map(String)),
                          getCheckboxProps: (r) => ({ disabled: r.status === 'suppressed' }),
                        }
                      : undefined
                  }
                  pagination={{
                    pageSize: PAGE_SIZE,
                    showSizeChanger: false,
                    showTotal: (total) => `共 ${total} 条`,
                  }}
                  columns={[
                    {
                      title: '级别',
                      width: 76,
                      sorter: (a, b) => {
                        const order: Record<string, number> = {
                          critical: 4,
                          high: 3,
                          medium: 2,
                          low: 1,
                          info: 0,
                        }
                        return (
                          (order[(a.severity || '').toLowerCase()] ?? 0) -
                          (order[(b.severity || '').toLowerCase()] ?? 0)
                        )
                      },
                      render: (_, r) => (
                        <SeverityBadge severity={(r.severity || '').toLowerCase()} />
                      ),
                    },
                    {
                      title: '位置',
                      width: 220,
                      render: (_, r) => (
                        <div>
                          <div className="mono meta-sm file-loc">
                            {r.file ? `${r.file}:${r.line ?? 0}` : '—'}
                          </div>
                          {r.plugin && <div className="meta-sm">插件：{r.plugin}</div>}
                        </div>
                      ),
                    },
                    {
                      title: '意见',
                      render: (_, r) => (
                        <Typography.Paragraph
                          style={{ marginBottom: 0, maxWidth: 360 }}
                          ellipsis={{ rows: 2, expandable: true, symbol: '展开' }}
                        >
                          {r.comment || '—'}
                        </Typography.Paragraph>
                      ),
                    },
                    {
                      title: 'PR',
                      width: 64,
                      render: (_, r) => <span className="mono">#{r.number}</span>,
                    },
                    {
                      title: '频次 / 最近',
                      width: 96,
                      render: (_, r) => (
                        <Tooltip title={`历史被反思环节剔除 ${r.regret_count ?? 0} 次`}>
                          <div>
                            <div className="num t-xs">{r.times_seen ?? 0} 次</div>
                            <div className="meta-sm">{fmtAgo(r.last_seen_at)}</div>
                          </div>
                        </Tooltip>
                      ),
                    },
                    {
                      title: '状态',
                      width: 120,
                      render: (_, r) => (
                        <Space size={4} wrap>
                          <span
                            className={
                              r.status === 'suppressed' ? 'sev sev-info' : 'sev sev-success'
                            }
                          >
                            {r.status === 'suppressed' ? '已抑制' : '未抑制'}
                          </span>
                          {r.status !== 'suppressed' && r.staleness === 'stale' && (
                            <Tooltip
                              title={`最近一轮未复现；上次复现于提交 ${r.anchor_sha || '未知'}。`}
                            >
                              <span className="sev sev-attention">未复现</span>
                            </Tooltip>
                          )}
                        </Space>
                      ),
                    },
                    {
                      title: '操作',
                      width: 88,
                      fixed: 'right',
                      render: (_, r) => {
                        if (!canWrite) {
                          return (
                            <Tooltip title="抑制/恢复需要 admin 档 token">
                              <span className="meta-sm">只读</span>
                            </Tooltip>
                          )
                        }
                        return r.status === 'suppressed' ? (
                          <Popconfirm
                            title="恢复该意见？"
                            description="下一轮审查起重新出现在报告中。"
                            okText="恢复"
                            cancelText="取消"
                            onConfirm={() =>
                              void restoreRun({
                                platform: r.platform,
                                owner: r.owner,
                                repo: r.repo,
                                number: r.number,
                                fp: r.fingerprint,
                              })
                            }
                          >
                            <Button size="small" icon={<UndoOutlined />}>
                              恢复
                            </Button>
                          </Popconfirm>
                        ) : (
                          <Popconfirm
                            title="抑制该意见？"
                            description="后续轮次自动从报告/评论中剔除；误抑制可用同页恢复。"
                            okText="抑制"
                            okButtonProps={{ danger: true }}
                            cancelText="取消"
                            onConfirm={() =>
                              void suppressRun({
                                platform: r.platform,
                                owner: r.owner,
                                repo: r.repo,
                                number: r.number,
                                fingerprint: r.fingerprint,
                              })
                            }
                          >
                            <Button size="small" danger icon={<DeleteOutlined />}>
                              抑制
                            </Button>
                          </Popconfirm>
                        )
                      },
                    },
                  ]}
                />
              </Panel>
            </>
          )}
        </Spin>
      )}
    </WorkbenchShell>
  )
}
