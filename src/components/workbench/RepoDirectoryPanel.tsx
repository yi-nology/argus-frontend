/**
 * RepoDirectoryPanel —— 共享左栏仓库目录（供仓库设置 / 意见治理复用，v9.6.0）。
 *
 * 合并「已定制 / 近期活跃 / 已登记」三路数据源为单列可搜索清单，点一下直接加载；
 * 底部收口为虚线「手动指定仓库」弹窗 + 可选 admin 专属「从平台拉取仓库」（仅配置面开启）。
 */
import { useMemo, useRef, useState } from 'react'
import {
  App,
  AutoComplete,
  Button,
  Input,
  Modal,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import {
  CloudDownloadOutlined,
  EnterOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons'
import {
  api,
  defaultPlatform,
  errMsg,
  selectablePlatforms,
  type ConsoleOptions,
  type PlatformRepoView,
} from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import { PLATFORMS } from '../../constants/platforms'
import { platformLabel } from '../../constants/vocab'
import { t } from '../../theme/tokens'
import { loadConsoleOptions, type Coords } from '../RepoPicker'
import { parseRepoKey, sameRepo, type RepoDirectoryItem } from './types'

type FilterMode = 'all' | 'override' | 'active'

export default function RepoDirectoryPanel({
  title = '仓库目录',
  items,
  loading,
  selected,
  options,
  onSelect,
  onRefresh,
  onOptionsRefreshed,
  showOverrideFilter = false,
  allowPlatformDiscover = false,
  inDrawer = false,
}: {
  title?: string
  items: RepoDirectoryItem[]
  loading: boolean
  selected: Coords | null
  options: ConsoleOptions | null
  onSelect: (coords: Coords) => void
  onRefresh: () => void
  onOptionsRefreshed?: () => void
  showOverrideFilter?: boolean
  allowPlatformDiscover?: boolean
  inDrawer?: boolean
}) {
  const { message } = App.useApp()
  const { can } = useAuth()
  const canDiscover = allowPlatformDiscover && can('manage_instance')

  const [query, setQuery] = useState('')
  const [filterMode, setFilterMode] = useState<FilterMode>('all')
  const [manualOpen, setManualOpen] = useState(false)
  const [mPlatform, setMPlatform] = useState('')
  const [mOwner, setMOwner] = useState('')
  const [mRepo, setMRepo] = useState('')

  // 从平台拉取仓库（admin 专属，仅仓库配置页开启）
  const [discoverOpen, setDiscoverOpen] = useState(false)
  const [discoverPlatform, setDiscoverPlatform] = useState('')
  const [discoverLoading, setDiscoverLoading] = useState(false)
  const [discoverRows, setDiscoverRows] = useState<PlatformRepoView[]>([])
  const [discoverKeys, setDiscoverKeys] = useState<React.Key[]>([])
  const [discoverKw, setDiscoverKw] = useState('')
  const [registering, setRegistering] = useState(false)

  const fallbackPlatform = defaultPlatform(options) || 'gitlab'
  const platforms = options ? selectablePlatforms(options) : [...PLATFORMS]
  const registeredRepos = useMemo(() => options?.repos ?? [], [options?.repos])

  const overrideCount = useMemo(() => items.filter((x) => x.hasOverride).length, [items])
  const activeCount = useMemo(() => items.filter((x) => (x.tasksDone ?? 0) > 0).length, [items])

  const pastedCoords = useMemo(() => {
    const s = query.trim()
    if (!s.includes('/')) return null
    const parsed = parseRepoKey(s)
    if (parsed) return parsed
    // 支持简写 `owner/repo`（补默认平台）
    const parts = s.split('/').filter(Boolean)
    if (parts.length >= 2 && fallbackPlatform) {
      return {
        platform: fallbackPlatform,
        owner: parts.slice(0, -1).join('/'),
        repo: parts[parts.length - 1],
      }
    }
    return null
  }, [query, fallbackPlatform])

  const filtered = useMemo(() => {
    const kw = query.trim().toLowerCase()
    return items.filter((it) => {
      if (filterMode === 'override' && !it.hasOverride) return false
      if (filterMode === 'active' && !(it.tasksDone && it.tasksDone > 0)) return false
      if (!kw) return true
      return `${it.coords.platform}/${it.coords.owner}/${it.coords.repo}`.toLowerCase().includes(kw)
    })
  }, [items, filterMode, query])

  const showExternalSelected = useMemo(() => {
    if (!selected?.owner || !selected?.repo) return false
    return !items.some((it) => sameRepo(it.coords, selected))
  }, [items, selected])

  const effectivePlatform = mPlatform || fallbackPlatform

  const ownerOpts = useMemo(() => {
    const set = new Set<string>()
    for (const r of registeredRepos) {
      if (effectivePlatform && r.platform !== effectivePlatform) continue
      set.add(r.owner)
    }
    return [...set].sort().map((v) => ({ value: v }))
  }, [registeredRepos, effectivePlatform])

  const repoOpts = useMemo(() => {
    const set = new Set<string>()
    for (const r of registeredRepos) {
      if (effectivePlatform && r.platform !== effectivePlatform) continue
      if (mOwner && r.owner !== mOwner) continue
      set.add(r.repo)
    }
    return [...set].sort().map((v) => ({ value: v }))
  }, [registeredRepos, effectivePlatform, mOwner])

  const openManual = () => {
    setMPlatform(selected?.platform || fallbackPlatform)
    setMOwner(selected?.owner || '')
    setMRepo(selected?.repo || '')
    setManualOpen(true)
  }

  const submitManual = () => {
    if (!effectivePlatform || !mOwner.trim() || !mRepo.trim()) return
    onSelect({ platform: effectivePlatform, owner: mOwner.trim(), repo: mRepo.trim() })
    setManualOpen(false)
  }

  const registeredSet = useMemo(() => {
    const set = new Set<string>()
    for (const r of registeredRepos) {
      if (r.platform === discoverPlatform) set.add(`${r.owner}/${r.repo}`.toLowerCase())
    }
    return set
  }, [registeredRepos, discoverPlatform])

  const discoverGenRef = useRef(0)

  const loadDiscoverPlatform = async (plat: string) => {
    if (!plat) return
    const gen = ++discoverGenRef.current
    setDiscoverPlatform(plat)
    setDiscoverLoading(true)
    setDiscoverRows([])
    setDiscoverKeys([])
    setDiscoverKw('')
    try {
      const res = await api.platformRepos(plat)
      if (discoverGenRef.current !== gen) return
      setDiscoverRows(res.repos ?? [])
    } catch (e) {
      if (discoverGenRef.current !== gen) return
      message.error(errMsg(e, '拉取失败'))
      setDiscoverRows([])
    } finally {
      if (discoverGenRef.current === gen) setDiscoverLoading(false)
    }
  }

  const openDiscover = () => {
    const plat = selected?.platform || fallbackPlatform
    setDiscoverOpen(true)
    void loadDiscoverPlatform(plat)
  }

  const registerSelected = async () => {
    if (!discoverPlatform || discoverKeys.length === 0) return
    setRegistering(true)
    const picked = discoverRows.filter((r) => discoverKeys.includes(`${r.owner}/${r.repo}`))
    try {
      const res = await api.registerPlatformRepos({
        platform: discoverPlatform,
        repos: picked.map((r) => ({ owner: r.owner, repo: r.repo })),
      })
      message.success(`已登记 ${res.registered} 个仓库`)
      setDiscoverOpen(false)
      await loadConsoleOptions(true)
      onOptionsRefreshed?.()
      onRefresh()
      if (picked[0]) {
        onSelect({ platform: discoverPlatform, owner: picked[0].owner, repo: picked[0].repo })
      }
    } catch (e) {
      message.error(errMsg(e, '登记失败'))
    } finally {
      setRegistering(false)
    }
  }

  const shownDiscoverRows = useMemo(() => {
    const kw = discoverKw.trim().toLowerCase()
    if (!kw) return discoverRows
    return discoverRows.filter(
      (r) =>
        r.full_name.toLowerCase().includes(kw) || (r.description ?? '').toLowerCase().includes(kw),
    )
  }, [discoverRows, discoverKw])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div className="wb-sider-head">
        {!inDrawer && (
          <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm }}>
            <Typography.Text strong className="t-md" style={{ flex: 1 }}>
              {title}
            </Typography.Text>
            <Tooltip title="刷新仓库列表">
              <Button
                size="small"
                type="text"
                aria-label="刷新仓库列表"
                icon={<ReloadOutlined spin={loading} />}
                onClick={onRefresh}
              />
            </Tooltip>
          </div>
        )}

        <Input
          size="small"
          allowClear
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onPressEnter={() => {
            if (pastedCoords && filtered.length === 0) {
              onSelect(pastedCoords)
              setQuery('')
            }
          }}
          prefix={<SearchOutlined style={{ color: t.color.textSubtle }} />}
          placeholder="搜索或输入 owner/repo"
          aria-label="搜索仓库"
        />

        {(showOverrideFilter || activeCount > 0) && (
          <div className="wb-filter-pills">
            <button
              type="button"
              className={filterMode === 'all' ? 'wb-pill active' : 'wb-pill'}
              onClick={() => setFilterMode('all')}
            >
              全部 {items.length}
            </button>
            {showOverrideFilter && (
              <button
                type="button"
                className={filterMode === 'override' ? 'wb-pill active' : 'wb-pill'}
                onClick={() => setFilterMode('override')}
              >
                已定制 {overrideCount}
              </button>
            )}
            <button
              type="button"
              className={filterMode === 'active' ? 'wb-pill active' : 'wb-pill'}
              onClick={() => setFilterMode('active')}
            >
              近30天活跃 {activeCount}
            </button>
          </div>
        )}

        {pastedCoords && filtered.length === 0 && (
          <button
            type="button"
            className="wb-item active"
            onClick={() => {
              onSelect(pastedCoords)
              setQuery('')
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: t.space.xs }}>
              <EnterOutlined style={{ color: t.color.accent }} />
              <span className="t-xs t-medium" style={{ color: t.color.accent }}>
                直接打开此仓库
              </span>
            </div>
            <div className="mono t-xs" style={{ wordBreak: 'break-all' }}>
              {pastedCoords.platform}/{pastedCoords.owner}/{pastedCoords.repo}
            </div>
          </button>
        )}
      </div>

      <div className="wb-sider-list">
        {showExternalSelected && selected && (
          <div style={{ marginBottom: t.space.sm }}>
            <div className="meta-sm" style={{ padding: `0 ${t.space.xs}px ${t.space.xs}px` }}>
              当前定位
            </div>
            <button type="button" className="wb-item active" onClick={() => onSelect(selected)}>
              <div
                className="mono t-xs t-semibold"
                title={`${selected.owner}/${selected.repo}`}
                style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                {selected.repo}
              </div>
              <div
                className="meta-sm mono"
                style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                {platformLabel(selected.platform)} · {selected.owner}
              </div>
            </button>
          </div>
        )}

        {loading && items.length === 0 ? (
          <div style={{ textAlign: 'center', padding: t.space.xxl }}>
            <Spin size="small" />
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: `${t.space.xl}px ${t.space.sm}px`, textAlign: 'center' }}>
            <div className="meta-sm">{items.length === 0 ? '暂无已登记仓库' : '无匹配仓库'}</div>
            <div className="meta-sm" style={{ marginTop: t.space.xs }}>
              可输入 <span className="mono">owner/repo</span> 或点下方指定
            </div>
          </div>
        ) : (
          filtered.map((item) => {
            const active = sameRepo(selected, item.coords)
            return (
              <button
                key={item.key}
                type="button"
                className={active ? 'wb-item active' : 'wb-item'}
                aria-current={active ? 'true' : undefined}
                onClick={() => onSelect(item.coords)}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: t.space.xs,
                  }}
                >
                  <span
                    className="mono t-sm t-semibold"
                    title={`${item.coords.owner}/${item.coords.repo}`}
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      minWidth: 0,
                    }}
                  >
                    {item.coords.repo}
                  </span>
                  {item.hasOverride ? (
                    <span className="sev sev-accent">已定制</span>
                  ) : item.tasksDone ? (
                    <span className="meta-sm num" style={{ flex: 'none' }}>
                      {item.tasksDone} 次
                    </span>
                  ) : null}
                </div>
                <div
                  className="meta-sm"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: t.space.xs,
                  }}
                >
                  <span
                    className="mono"
                    title={item.coords.owner}
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      minWidth: 0,
                    }}
                  >
                    {item.coords.owner}
                  </span>
                  <span style={{ flex: 'none' }}>{platformLabel(item.coords.platform)}</span>
                </div>
              </button>
            )
          })
        )}
      </div>

      <div className="wb-sider-foot">
        <Button block size="small" type="dashed" icon={<PlusOutlined />} onClick={openManual}>
          手动指定仓库
        </Button>
        {canDiscover && (
          <Button
            block
            size="small"
            type="text"
            icon={<CloudDownloadOutlined />}
            onClick={openDiscover}
          >
            从平台拉取并登记
          </Button>
        )}
      </div>

      <Modal
        centered
        title="指定仓库坐标"
        open={manualOpen}
        onCancel={() => setManualOpen(false)}
        onOk={submitManual}
        okText="加载仓库"
        cancelText="取消"
        okButtonProps={{ disabled: !(effectivePlatform && mOwner.trim() && mRepo.trim()) }}
        width={460}
      >
        <Space
          orientation="vertical"
          size={t.space.md}
          style={{ width: '100%', marginTop: t.space.sm }}
        >
          <div>
            <div className="meta-sm" style={{ marginBottom: t.space.xs }}>
              平台
            </div>
            <Select
              style={{ width: '100%' }}
              value={effectivePlatform || undefined}
              onChange={(p) => {
                setMPlatform(p)
                setMOwner('')
                setMRepo('')
              }}
              options={platforms.map((p) => ({ value: p, label: platformLabel(p) }))}
            />
          </div>
          <div>
            <div className="meta-sm" style={{ marginBottom: t.space.xs }}>
              owner / 组织（支持多级子组）
            </div>
            <AutoComplete
              style={{ width: '100%' }}
              value={mOwner}
              options={ownerOpts}
              placeholder="例如 ops/platform"
              filterOption={(input, opt) =>
                String(opt?.value ?? '')
                  .toLowerCase()
                  .includes(input.toLowerCase())
              }
              onChange={(v) => {
                setMOwner(v)
                if (v !== mOwner) setMRepo('')
              }}
            />
          </div>
          <div>
            <div className="meta-sm" style={{ marginBottom: t.space.xs }}>
              仓库名
            </div>
            <AutoComplete
              style={{ width: '100%' }}
              value={mRepo}
              options={repoOpts}
              placeholder="例如 customer-upgrade"
              filterOption={(input, opt) =>
                String(opt?.value ?? '')
                  .toLowerCase()
                  .includes(input.toLowerCase())
              }
              onChange={setMRepo}
            />
          </div>
        </Space>
      </Modal>

      <Modal
        centered
        title="从代码平台拉取可访问仓库"
        open={discoverOpen}
        onCancel={() => setDiscoverOpen(false)}
        width={720}
        footer={
          <Space>
            <Button onClick={() => setDiscoverOpen(false)}>关闭</Button>
            <Button
              type="primary"
              loading={registering}
              disabled={discoverKeys.length === 0}
              onClick={() => void registerSelected()}
            >
              登记所选（{discoverKeys.length}）
            </Button>
          </Space>
        }
      >
        <Space style={{ marginBottom: t.space.md, width: '100%' }}>
          <Select
            style={{ width: 150 }}
            value={discoverPlatform || undefined}
            onChange={(p) => void loadDiscoverPlatform(p)}
            options={platforms.map((p) => ({ value: p, label: platformLabel(p) }))}
          />
          <Input
            allowClear
            placeholder="搜索 owner / 仓库名 / 描述"
            value={discoverKw}
            onChange={(e) => setDiscoverKw(e.target.value)}
            style={{ width: 320 }}
          />
        </Space>
        <Table
          size="small"
          loading={discoverLoading}
          dataSource={shownDiscoverRows}
          rowKey={(r) => `${r.owner}/${r.repo}`}
          pagination={{ pageSize: 8, showSizeChanger: false }}
          rowSelection={{ selectedRowKeys: discoverKeys, onChange: setDiscoverKeys }}
          columns={[
            { title: '仓库', render: (_, r: PlatformRepoView) => r.full_name },
            {
              title: '描述',
              ellipsis: true,
              render: (_, r: PlatformRepoView) => r.description || '—',
            },
            {
              title: '属性',
              width: 150,
              render: (_, r: PlatformRepoView) => (
                <Space size={4}>
                  {r.private && <Tag>私有</Tag>}
                  {r.archived && <Tag>归档</Tag>}
                  {registeredSet.has(`${r.owner}/${r.repo}`.toLowerCase()) && (
                    <Tag color="green">已登记</Tag>
                  )}
                </Space>
              ),
            },
          ]}
        />
      </Modal>
    </div>
  )
}
