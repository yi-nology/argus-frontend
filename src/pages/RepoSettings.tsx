/**
 * RepoSettings —— 仓库设置 Master-Detail 配置工作台（v9.6.0 重构）。
 *
 * 改造要点：
 * - 左栏 RepoDirectoryPanel：统一合并「已定制 / 近30天活跃 / 已登记」三路数据源，
 *   一点即自动加载并同步 URL 深链，首次进入默认定位首个仓库，彻底修复多级子组切分 Bug；
 * - 右栏 52px 顶栏：当前仓库坐标 + 默认分支速查 Popover + 覆盖态徽章 + 保存/恢复/放弃操作钉顶；
 * - 右栏主体：从 6 张零散卡片重组为 3 张高内聚精雕卡片（回复策略+30天生效 / 报告输出+OCR / 预算上限）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, App, Button, Spin } from 'antd'
import { useNavigate, useSearchParams } from '@umijs/max'
import { api, errMsg, isApiError, type RepoStatsRow } from '../api/client'
import { loadConsoleOptions, type Coords } from '../components/RepoPicker'
import { EmptyState } from '../components/Widgets'
import BudgetCard from '../components/repo-settings/BudgetCard'
import ReplyControlCard from '../components/repo-settings/ReplyControlCard'
import ReportOutputCard from '../components/repo-settings/ReportOutputCard'
import {
  RepoSettingsHeaderLeft,
  RepoSettingsHeaderRight,
} from '../components/repo-settings/RepoSettingsHeader'
import {
  buildRepoSettingsPayload,
  hasRepoSettingsOverride,
  parseRepoFromParams,
  parseRepoSettingsValues,
  resolveDefaultPlatform,
} from '../components/repo-settings/repoSettingsModel'
import { DEFAULTS, toFormState, type FormState } from '../components/repo-settings/types'
import RepoDirectoryPanel from '../components/workbench/RepoDirectoryPanel'
import WorkbenchShell from '../components/workbench/WorkbenchShell'
import {
  mergeRepoDirectory,
  repoKey,
  sameRepo,
  type RepoDirectoryItem,
} from '../components/workbench/types'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import { t } from '../theme/tokens'
import type { ConsoleOptions } from '../api/client'

export default function RepoSettings() {
  const { message, modal } = App.useApp()
  const { user, can } = useAuth()
  const canEdit =
    !user?.permissions ||
    user.scope === 'admin' ||
    can('manage_instance') ||
    can('manage_membership')
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()

  const [opts, setOpts] = useState<ConsoleOptions | null>(null)
  const [overrideList, setOverrideList] = useState<Coords[]>([])
  const [activeRepos, setActiveRepos] = useState<RepoStatsRow[]>([])
  const [dirLoading, setDirLoading] = useState(true)
  const [siderOpen, setSiderOpen] = useState(false)

  const [selected, setSelected] = useState<Coords | null>(() => parseRepoFromParams(params))
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [state, setState] = useState<FormState>(DEFAULTS)
  const [branchPicked, setBranchPicked] = useState('')

  const autoPickedRef = useRef(false)

  const applyInitialSelection = useCallback(
    (cur: Coords | null, merged: RepoDirectoryItem[], defaultPlat: string): Coords | null => {
      if (cur?.owner && cur?.repo) {
        return !cur.platform && defaultPlat ? { ...cur, platform: defaultPlat } : cur
      }
      if (merged.length === 0) return null
      const first = merged[0].coords
      setParams(
        { platform: first.platform, owner: first.owner, repo: first.repo },
        { replace: true },
      )
      return first
    },
    [setParams],
  )

  const refreshDirectory = useCallback(() => {
    setDirLoading(true)
    void Promise.all([
      loadConsoleOptions().catch(() => null),
      api.listRepoSettings().catch(() => null),
      api.statsOverview({ days: 30 }).catch(() => null),
    ])
      .then(([optionsRes, ovRes, statsRes]) => {
        if (optionsRes) setOpts(optionsRes)
        const ovs: Coords[] = (ovRes?.settings ?? []).map((x) => ({
          platform: x.platform,
          owner: x.owner,
          repo: x.repo,
        }))
        const actives = statsRes?.repos ?? []
        setOverrideList(ovs)
        setActiveRepos(actives)

        if (!autoPickedRef.current) {
          autoPickedRef.current = true
          const defaultPlat = resolveDefaultPlatform(optionsRes)
          const merged = mergeRepoDirectory({
            overrides: ovs,
            active: actives,
            registered: optionsRes?.repos ?? [],
          })
          setSelected((cur) => applyInitialSelection(cur, merged, defaultPlat))
        }
      })
      .finally(() => setDirLoading(false))
  }, [applyInitialSelection])

  useEffect(() => {
    refreshDirectory()
  }, [refreshDirectory])

  const dirItems: RepoDirectoryItem[] = useMemo(
    () =>
      mergeRepoDirectory({
        overrides: overrideList,
        active: activeRepos,
        registered: opts?.repos ?? [],
      }),
    [overrideList, activeRepos, opts?.repos],
  )

  // 主设置查询：404 = 全局默认，非 404 为真实错误（fail-loud）
  const settings = useApi(
    async (c: Coords) => {
      try {
        const row = await api.getRepoSettings(c.platform, c.owner, c.repo)
        return { values: toFormState(parseRepoSettingsValues(row)), isDefault: false }
      } catch (e) {
        if (isApiError(e) && e.status === 404) return { values: DEFAULTS, isDefault: true }
        throw e
      }
    },
    {
      manual: true,
      errorFallback: '加载设置失败',
      onSuccess: (d) => {
        setState(d.values)
        setDirty(false)
      },
    },
  )

  const {
    data: effect,
    run: runEffect,
    reset: resetEffect,
  } = useApi(
    async (c: Coords) => {
      const s = await api.statsOverview({
        days: 30,
        platform: c.platform,
        owner: c.owner,
        repo: c.repo,
      })
      return (s?.repos ?? [])[0] ?? null
    },
    { manual: true },
  )

  const {
    data: repoInfo,
    loading: repoInfoLoading,
    errorText: repoInfoErr,
    run: runRepoInfo,
    reset: resetRepoInfo,
  } = useApi(
    async (c: Coords) => {
      const res = await api.repoBranches({ platform: c.platform, owner: c.owner, repo: c.repo })
      return { default_branch: res?.default_branch || '', branches: res?.branches ?? [] }
    },
    { manual: true, errorFallback: '分支清单不可用' },
  )

  const selectedKey = repoKey(selected)
  const loadSelected = useCallback(
    (c: Coords | null) => {
      if (!c || !c.platform || !c.owner || !c.repo) return
      setBranchPicked('')
      settings.reset()
      resetEffect()
      resetRepoInfo()
      void settings.run(c)
      void runEffect(c)
      void runRepoInfo(c)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  useEffect(() => {
    if (selected && selectedKey) {
      loadSelected(selected)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey])

  // 响应外部深链跳转（如从质量运营 / 任务详情带坐标跳入）
  const paramRepo = useMemo(() => parseRepoFromParams(params), [params])
  useEffect(() => {
    if (!paramRepo) return
    const plat = paramRepo.platform || resolveDefaultPlatform(opts)
    if (!plat) return
    const full: Coords = { platform: plat, owner: paramRepo.owner, repo: paramRepo.repo }
    if (!sameRepo(full, selected)) setSelected(full)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramRepo, opts])

  // 未保存离开保护
  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const selectRepo = useCallback(
    (next: Coords) => {
      if (sameRepo(next, selected)) {
        setSiderOpen(false)
        return
      }
      const doSwitch = () => {
        setSelected(next)
        setDirty(false)
        setParams(
          { platform: next.platform, owner: next.owner, repo: next.repo },
          { replace: true },
        )
        setSiderOpen(false)
      }
      if (dirty) {
        modal.confirm({
          title: '放弃未保存的仓库设置？',
          content: '当前仓库仍有未保存的修改，切换后修改将丢失。',
          okText: '放弃并切换',
          okButtonProps: { danger: true },
          cancelText: '留下继续编辑',
          onOk: doSwitch,
        })
        return
      }
      doSwitch()
    },
    [selected, dirty, modal, setParams],
  )

  const patch = (p: Partial<FormState>) => {
    setState((s) => ({ ...s, ...p }))
    setDirty(true)
  }

  const save = async () => {
    if (!selected) return
    setSaving(true)
    try {
      const body = buildRepoSettingsPayload(state)
      if (!hasRepoSettingsOverride(body)) {
        await api.deleteRepoSettings(selected.platform, selected.owner, selected.repo)
        setOverrideList((prev) => prev.filter((x) => !sameRepo(x, selected)))
        message.success('已恢复全局默认（覆盖已删除）')
      } else {
        await api.putRepoSettings(selected.platform, selected.owner, selected.repo, body)
        setOverrideList((prev) =>
          prev.some((x) => sameRepo(x, selected)) ? prev : [...prev, selected],
        )
        message.success('设置已保存，下一个审查任务起生效')
      }
      setDirty(false)
    } catch (e) {
      message.error(errMsg(e, '保存失败（需要 admin 档 token 且仓库在授权范围内）'))
    } finally {
      setSaving(false)
    }
  }

  const reset = async () => {
    if (!selected) return
    try {
      await api.deleteRepoSettings(selected.platform, selected.owner, selected.repo)
      setOverrideList((prev) => prev.filter((x) => !sameRepo(x, selected)))
      setState(DEFAULTS)
      setDirty(false)
      message.success('已恢复全局默认')
    } catch (e) {
      message.error(errMsg(e, '恢复默认失败'))
    }
  }

  const loaded = settings.data !== undefined && !settings.errorText
  const hasOverride = !!selected && overrideList.some((x) => sameRepo(x, selected))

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
          title="仓库设置"
          items={dirItems}
          loading={dirLoading}
          selected={selected}
          options={opts}
          onSelect={selectRepo}
          onRefresh={refreshDirectory}
          onOptionsRefreshed={() => void loadConsoleOptions(true).then(setOpts)}
          showOverrideFilter
          allowPlatformDiscover
          inDrawer={inDrawer}
        />
      )}
      headerLeft={
        <RepoSettingsHeaderLeft
          selected={selected}
          loaded={loaded}
          hasOverride={hasOverride}
          dirty={dirty}
          repoInfo={repoInfo}
          repoInfoLoading={repoInfoLoading}
          repoInfoErr={repoInfoErr}
          branchPicked={branchPicked}
          onBranchPickedChange={setBranchPicked}
          onRefreshBranches={() => selected && void runRepoInfo(selected)}
        />
      }
      headerRight={
        <RepoSettingsHeaderRight
          selected={selected}
          loaded={loaded}
          canEdit={canEdit}
          dirty={dirty}
          hasOverride={hasOverride}
          saving={saving}
          nav={nav}
          onDiscard={() => loadSelected(selected)}
          onReset={() => void reset()}
          onSave={() => void save()}
        />
      }
    >
      {!canEdit && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: t.space.lg }}
          title="当前为只读视图（仅管理员可保存或重置仓库配置）"
        />
      )}
      {settings.errorText && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: t.space.lg }}
          title="加载设置失败"
          description={`${settings.errorText}（403=令牌无该仓管理范围；这不代表仓库没有配置）`}
          action={
            <Button size="small" onClick={() => loadSelected(selected)}>
              重试
            </Button>
          }
        />
      )}

      {!selected ? (
        <div className="panel">
          <EmptyState
            title="从左侧选择一个仓库开始配置"
            description="支持按仓定制回复节流/级别/上限、报告输出模式与模板、OCR 预检及 Token 预算。未设置项继承全局部署默认。"
          />
        </div>
      ) : !loaded && !settings.errorText ? (
        <div style={{ textAlign: 'center', padding: `${t.space.huge}px 0` }}>
          <Spin description="正在加载仓库设置…" />
        </div>
      ) : loaded ? (
        <Spin spinning={settings.loading}>
          <ReplyControlCard state={state} effect={effect} patch={patch} />
          <ReportOutputCard state={state} patch={patch} />
          <BudgetCard state={state} patch={patch} />
        </Spin>
      ) : null}
    </WorkbenchShell>
  )
}
