/**
 * RepoPicker —— 仓库坐标选择条（v8.7.0 控制台可用性迭代；v9.3.0 平台仓库发现关联）。
 *
 * 平台 Select + owner/repo 级联 AutoComplete：选项来自后端 /console/options
 * 的 repos 登记面（已按租户 + token 仓库约束行过滤），同时保留自由输入
 * ——新仓库还没登记过（尚无任务/映射）时仍可直接填写，不被下拉锁死。
 *
 * v9.3.0：新增「从平台拉取」——平台账户凭据拉平台侧可访问仓库（admin 档，
 * GET /console/platform-repos），勾选批量登记 tenant_repos（登记即独占），
 * 下拉随使用增长；登记后自动回填表单坐标。
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  App,
  AutoComplete,
  Button,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
} from 'antd'
import { CloudDownloadOutlined, SearchOutlined } from '@ant-design/icons'
import {
  api,
  defaultPlatform,
  errMsg,
  registerTenantCacheReset,
  selectablePlatforms,
  type ConsoleOptions,
  type PlatformRepoView,
} from '../api/client'
import { PLATFORMS } from '../constants/platforms'
import { platformLabel } from '../constants/vocab'
import { useAuth } from '../auth/AuthContext'
import { defer, useLatestRef } from '../hooks/async'

export interface Coords {
  platform: string
  owner: string
  repo: string
}

/** 三个下拉的默认宽度（px）。 */
const W_PLATFORM = 140
const W_OWNER = 180
const W_REPO = 200

/** 模块级缓存：同一次页面会话只拉一次选项面。**失败不入缓存**（否则一次网络抖动就把下拉锁死到会话结束）。 */
let optionsCache: Promise<ConsoleOptions> | null = null

/** 退出/切换账号时清空跨租户控制台选项缓存。 */
export function clearConsoleOptionsCache(): void {
  optionsCache = null
}

registerTenantCacheReset(clearConsoleOptionsCache)

export function loadConsoleOptions(refresh = false): Promise<ConsoleOptions> {
  if (!optionsCache || refresh) {
    const p = api.consoleOptions().catch((e) => {
      // 只清「自己这代」缓存：晚到的旧失败不得抹掉 refresh 后已成功的新缓存
      if (optionsCache === p) optionsCache = null
      throw e
    })
    optionsCache = p
  }
  return optionsCache.catch(() => ({
    platforms: [],
    kinds: [],
    statuses: [],
    repos: [],
  }))
}

/** 读取选项面（platforms/kinds/statuses/repos）；失败降级为空集，不阻断表单。 */
export function useConsoleOptions(): ConsoleOptions | null {
  const [opts, setOpts] = useState<ConsoleOptions | null>(null)
  useEffect(() => {
    let alive = true
    void loadConsoleOptions().then((o) => {
      if (alive) setOpts(o)
    })
    return () => {
      alive = false
    }
  }, [])
  return opts
}

export default function RepoPicker({
  value,
  onChange,
  platformWidth = W_PLATFORM,
  ownerWidth = W_OWNER,
  repoWidth = W_REPO,
  disabled,
}: {
  value: Coords
  onChange: (v: Coords) => void
  platformWidth?: number
  ownerWidth?: number
  repoWidth?: number
  disabled?: boolean
}) {
  // 本地持有 opts（v9.3.0）：登记成功后需强刷选项缓存并即时反映到下拉，
  // hook 形态只管 mount 一次拉取，刷新职责收在本组件。
  const [opts, setOpts] = useState<ConsoleOptions | null>(null)
  const { user, can } = useAuth()
  const { message } = App.useApp()
  const canDiscover = !user?.permissions || can('manage_instance')
  useEffect(() => {
    let alive = true
    void loadConsoleOptions().then((o) => {
      if (alive) setOpts(o)
    })
    return () => {
      alive = false
    }
  }, [])

  // `?? []` 每次渲染都是新数组会让下游 useMemo 恒失效，这里单独 memo 收口。
  const repos = useMemo(() => opts?.repos ?? [], [opts?.repos])
  const platforms = opts ? selectablePlatforms(opts) : [...PLATFORMS]

  // 选项面晚于页面挂载到达时回填默认平台（否则父级坐标一直缺 platform，
  // 用户看似选了平台却校验不过）。回调/坐标走 ref 取最新值，effect 只跟
  // 首选平台与 platform 值变化走，无需禁用 lint。
  //
  // 只用**真实选项**的第一个平台回填：静态 PLATFORMS 只作下拉展示兜底，
  // 若用它回填，会在 /console/options 到达前把 platform 抢先写成 gitea，
  // 真实选项到达后 value.platform 已非空而被 return，永远纠不回来。
  const changeRef = useLatestRef(onChange)
  const valueRef = useLatestRef(value)
  const firstPlatform = defaultPlatform(opts)
  useEffect(() => {
    if (!firstPlatform) return
    if (value.platform) return
    // 回填经 continuation 执行（effect 体不做同步状态写入）。
    defer(() => {
      const v = valueRef.current
      changeRef.current({ platform: firstPlatform, owner: v.owner, repo: v.repo })
    })
  }, [firstPlatform, value.platform, changeRef, valueRef])

  const ownerOptions = useMemo(() => {
    const set = new Set<string>()
    for (const r of repos) {
      if (value.platform && r.platform !== value.platform) continue
      set.add(r.owner)
    }
    return [...set].sort().map((o) => ({ value: o }))
  }, [repos, value.platform])

  const repoOptions = useMemo(() => {
    const set = new Set<string>()
    for (const r of repos) {
      if (value.platform && r.platform !== value.platform) continue
      if (value.owner && r.owner !== value.owner) continue
      set.add(r.repo)
    }
    return [...set].sort().map((r) => ({ value: r }))
  }, [repos, value.platform, value.owner])

  const filter = (input: string, opt?: { value?: string | number }) =>
    String(opt?.value ?? '')
      .toLowerCase()
      .includes(input.toLowerCase())

  // ---- v9.3.0 平台仓库发现 ----
  const [discoverOpen, setDiscoverOpen] = useState(false)
  const [discoverPlatform, setDiscoverPlatform] = useState('')
  const [discoverLoading, setDiscoverLoading] = useState(false)
  const [discoverRows, setDiscoverRows] = useState<PlatformRepoView[]>([])
  const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([])
  const [registering, setRegistering] = useState(false)
  const [keyword, setKeyword] = useState('')
  const discoverGenRef = useRef(0)

  const registeredSet = useMemo(() => {
    const set = new Set<string>()
    const plat = discoverPlatform || value.platform
    for (const r of repos) {
      if (r.platform === plat) set.add(`${r.owner}/${r.repo}`.toLowerCase())
    }
    return set
  }, [repos, discoverPlatform, value.platform])

  const openDiscover = async () => {
    if (!value.platform) {
      message.warning('请先选择平台')
      return
    }
    const requestedPlatform = value.platform
    const gen = ++discoverGenRef.current
    setDiscoverOpen(true)
    setDiscoverPlatform(requestedPlatform)
    setDiscoverLoading(true)
    setDiscoverRows([])
    setSelectedKeys([])
    setKeyword('')
    try {
      const res = await api.platformRepos(requestedPlatform)
      if (discoverGenRef.current !== gen || valueRef.current.platform !== requestedPlatform) return
      setDiscoverRows(res.repos ?? [])
    } catch (e) {
      if (discoverGenRef.current !== gen) return
      message.error(errMsg(e, '拉取失败'))
      setDiscoverOpen(false)
    } finally {
      if (discoverGenRef.current === gen) setDiscoverLoading(false)
    }
  }

  const registerSelected = async () => {
    const targetPlatform = discoverPlatform || value.platform
    if (!targetPlatform || selectedKeys.length === 0) return
    setRegistering(true)
    const picked = discoverRows.filter((r) => selectedKeys.includes(`${r.owner}/${r.repo}`))
    try {
      const res = await api.registerPlatformRepos({
        platform: targetPlatform,
        repos: picked.map((r) => ({ owner: r.owner, repo: r.repo })),
      })
      message.success(`已登记 ${res.registered} 个仓库`)
      setDiscoverOpen(false)
      // 强刷选项面（登记后下拉即时可见），并回填首个选中坐标。
      const fresh = await loadConsoleOptions(true)
      setOpts(fresh)
      const first = picked[0]
      if (first)
        changeRef.current({ platform: targetPlatform, owner: first.owner, repo: first.repo })
    } catch (e) {
      message.error(errMsg(e, '登记失败'))
    } finally {
      setRegistering(false)
    }
  }

  const shownRows = useMemo(() => {
    const kw = keyword.trim().toLowerCase()
    if (!kw) return discoverRows
    return discoverRows.filter(
      (r) =>
        r.full_name.toLowerCase().includes(kw) || (r.description ?? '').toLowerCase().includes(kw),
    )
  }, [discoverRows, keyword])

  return (
    <Space wrap size={8}>
      <Select
        showSearch
        value={value.platform || undefined}
        style={{ width: platformWidth }}
        placeholder="平台"
        optionFilterProp="label"
        disabled={disabled}
        onChange={(p: string) => onChange({ platform: p, owner: '', repo: '' })}
        options={platforms.map((p) => ({ value: p, label: platformLabel(p) }))}
      />
      <AutoComplete
        value={value.owner}
        style={{ width: ownerWidth }}
        placeholder="owner / 组织"
        disabled={disabled}
        options={ownerOptions}
        filterOption={filter}
        onChange={(o: string) =>
          onChange({ ...value, owner: o, repo: o !== value.owner ? '' : value.repo })
        }
      />
      <AutoComplete
        value={value.repo}
        style={{ width: repoWidth }}
        placeholder="仓库名"
        disabled={disabled}
        options={repoOptions}
        filterOption={filter}
        onChange={(r: string) => onChange({ ...value, repo: r })}
      />
      {canDiscover && (
        <Tooltip title="从平台拉取可访问仓库并登记（admin）：登记后即可从下拉选择">
          <Button
            icon={<CloudDownloadOutlined />}
            disabled={disabled}
            onClick={() => void openDiscover()}
          >
            从平台拉取
          </Button>
        </Tooltip>
      )}

      <Modal
        title={`从 ${platformLabel(discoverPlatform || value.platform)} 拉取可访问仓库`}
        open={discoverOpen}
        onCancel={() => setDiscoverOpen(false)}
        width={720}
        footer={
          <Space>
            <Button onClick={() => setDiscoverOpen(false)}>关闭</Button>
            <Button
              type="primary"
              loading={registering}
              disabled={selectedKeys.length === 0}
              onClick={() => void registerSelected()}
            >
              登记所选（{selectedKeys.length}）
            </Button>
          </Space>
        }
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          title={`所选仓库将登记归属至当前租户「${user?.tenant || 'default'}」（同一仓库仅归属单一租户，重复登记会覆盖原归属）。`}
        />
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="搜索 owner / 仓库名 / 描述"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          style={{ marginBottom: 12, width: '100%' }}
        />
        <Table
          size="small"
          loading={discoverLoading}
          dataSource={shownRows}
          rowKey={(r) => `${r.owner}/${r.repo}`}
          pagination={{ pageSize: 8, showSizeChanger: false }}
          rowSelection={{ selectedRowKeys: selectedKeys, onChange: setSelectedKeys }}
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
    </Space>
  )
}
