/**
 * Assistant —— 控制台审查问答三栏工作台（/assistant，v9.5.0）。
 *
 * 布局与职责（docs/design/console-ask-workbench-design.md）：
 * - 左栏 PRListPanel：最近审查 PR 一键切换 + 搜索/粘贴坐标直达 + 手动坐标弹窗；
 * - 中栏 ChatPanel：全高独立滚动流式对话 + 取证过程 TraceBlock + 用户×PR 多轮持久；
 * - 右栏 ContextPanel：审查结论 / 待处置意见（带入追问）/ 合并资格门 + 折叠态记忆；
 * - 响应式：<1200px 右栏转 Drawer，<768px 左栏同步转 Drawer。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { App, Button, Drawer, Grid, Tooltip } from 'antd'
import { MenuFoldOutlined, ReloadOutlined } from '@ant-design/icons'
import { useSearchParams } from '@umijs/max'
import { api, errMsg, type FindingRow, type MergeEligibility } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import { useConsoleOptions } from '../../components/RepoPicker'
import { useSseRefresh } from '../../hooks/useSseRefresh'
import { t } from '../../theme/tokens'
import ChatPanel from './ChatPanel'
import ContextPanel, { type ReviewContextData } from './ContextPanel'
import PRListPanel from './PRListPanel'
import { dedupeTasksByPR, sameTarget, targetKey, type PRSummaryItem, type PRTarget } from './types'
import { useAskStream } from './useAskStream'

const CTX_COLLAPSED_KEY = 'argus.assistant.ctxCollapsed'

function readInitialCollapsed(): boolean {
  try {
    return localStorage.getItem(CTX_COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

function parseTargetFromParams(params: URLSearchParams): PRTarget | null {
  const platform = (params.get('platform') || '').trim()
  const owner = (params.get('owner') || '').trim()
  const repo = (params.get('repo') || '').trim()
  const num = Number(params.get('number') || '')
  if (!platform || !owner || !repo || !num || num <= 0) return null
  return { platform, owner, repo, number: num }
}

const EMPTY_CTX: ReviewContextData = {
  loading: false,
  hasReview: false,
  findings: [],
  eligibility: null,
}

export default function Assistant() {
  const { message } = App.useApp()
  const { user, can } = useAuth()
  const [params, setParams] = useSearchParams()
  const opts = useConsoleOptions()
  const screens = Grid.useBreakpoint()

  // 首帧 screens={} → 桌面三栏优先，断点命中后再折叠（同 AppLayout 纪律防首帧闪烁）。
  const narrowList = screens.md === false
  const narrowContext = screens.xl === false && Object.keys(screens).length > 0

  const canSeeMergeGate = !user?.permissions || can('decide_review')

  const [prItems, setPrItems] = useState<PRSummaryItem[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [selected, setSelected] = useState<PRTarget | null>(() => parseTargetFromParams(params))
  const [draft, setDraft] = useState('')
  const [ctxCollapsed, setCtxCollapsed] = useState<boolean>(readInitialCollapsed)
  const [listDrawerOpen, setListDrawerOpen] = useState(false)
  const [ctxDrawerOpen, setCtxDrawerOpen] = useState(false)
  const [reviewCtx, setReviewCtx] = useState<ReviewContextData>(EMPTY_CTX)

  const autoPickedRef = useRef(false)
  const selectedRef = useRef(selected)
  useEffect(() => {
    selectedRef.current = selected
  }, [selected])
  const ctxGenRef = useRef(0)
  const prListGenRef = useRef(0)

  const selectTarget = useCallback(
    (next: PRTarget) => {
      setSelected((prev) => (sameTarget(prev, next) ? prev : next))
      setParams(
        {
          platform: next.platform,
          owner: next.owner,
          repo: next.repo,
          number: String(next.number),
        },
        { replace: true },
      )
      setListDrawerOpen(false)
    },
    [setParams],
  )

  // 响应外部深链导航变化（如从其他页面带 query 跳入）。
  const paramTarget = useMemo(() => parseTargetFromParams(params), [params])
  useEffect(() => {
    if (paramTarget && !sameTarget(paramTarget, selected)) {
      setSelected(paramTarget)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramTarget])

  // 加载最近审查 PR 列表；若 URL 未指定目标，自动默认定位最新一条 PR 实现零点击即用。
  const loadPRList = useCallback(
    (silent = false) => {
      const gen = ++prListGenRef.current
      if (!silent) setLoadingList(true)
      api
        .listTasks({ limit: 60 })
        .then((rows) => {
          if (prListGenRef.current !== gen) return
          const list = dedupeTasksByPR(rows)
          setPrItems(list)
          if (!autoPickedRef.current && list.length > 0) {
            autoPickedRef.current = true
            const first = list[0].target
            // 副作用（路由参数）不进 setState updater——updater 必须纯
            if (!selectedRef.current) {
              setSelected(first)
              setParams(
                {
                  platform: first.platform,
                  owner: first.owner,
                  repo: first.repo,
                  number: String(first.number),
                },
                { replace: true },
              )
            }
          }
        })
        .catch((e) => {
          if (prListGenRef.current !== gen) return
          message.error(errMsg(e, '加载最近审查列表失败'))
        })
        .finally(() => {
          if (prListGenRef.current === gen && !silent) setLoadingList(false)
        })
    },
    [message, setParams],
  )

  useEffect(() => {
    loadPRList()
  }, [loadPRList])

  // 加载当前 PR 的右侧审查上下文（结论 + 待处置意见 + 合并资格门）。
  const selectedKey = targetKey(selected)
  const loadContext = useCallback(
    (options?: { silent?: boolean }) => {
      const gen = ++ctxGenRef.current
      const cur = selectedRef.current
      const curKey = targetKey(cur)
      if (!cur || !curKey) {
        setReviewCtx(EMPTY_CTX)
        return
      }
      if (!options?.silent) {
        setReviewCtx((prev) => ({ ...prev, loading: true }))
      }
      const q = {
        platform: cur.platform,
        owner: cur.owner,
        repo: cur.repo,
        number: String(cur.number),
      }

      const latestP = api.askLatest(q).catch(() => null)
      const findingsP = api
        .listFindings({
          platform: cur.platform,
          owner: cur.owner,
          repo: cur.repo,
          status: 'open',
          limit: 100,
        })
        .catch(() => null)
      const gateP: Promise<{ eligibility: MergeEligibility } | { _err: string } | null> =
        canSeeMergeGate
          ? api.mergeEligibility(q).catch((e) => ({ _err: errMsg(e, '资格门暂不可用') }))
          : Promise.resolve(null)

      void Promise.all([latestP, findingsP, gateP]).then(([latestRes, findingsRes, gateRes]) => {
        if (ctxGenRef.current !== gen) return
        const rev = latestRes?.ok ? latestRes.review : undefined
        const allOpen: FindingRow[] = findingsRes?.findings ?? []
        const prFindings = allOpen.filter((f) => String(f.number) === String(cur.number))

        let eligibility: MergeEligibility | null = null
        let eligibilityError: string | undefined
        if (gateRes && '_err' in gateRes) {
          eligibilityError = gateRes._err
        } else if (gateRes && 'eligibility' in gateRes) {
          eligibility = gateRes.eligibility
        }

        setReviewCtx({
          loading: false,
          hasReview: !!rev,
          reviewMessage: latestRes?.message,
          taskId: rev?.task_id,
          verdict: rev?.verdict,
          finishedAt: rev?.finished_at,
          changeSummary: rev?.change_summary,
          report: rev?.report,
          findings: prFindings,
          eligibility,
          eligibilityError,
        })
      })
    },
    [canSeeMergeGate],
  )

  useEffect(() => {
    loadContext()
  }, [loadContext, selectedKey])

  // SSE 实时联动：后台任务完成时静默刷新左栏列表，仅当事件命中当前选中 PR 时静默刷新右栏上下文。
  useSseRefresh(
    (ev) => ev.type === 'task.finished' || ev.type === 'task.created',
    (ev) => {
      loadPRList(true)
      const cur = selectedRef.current
      if (!cur) return
      const matchesSelected =
        ev?.platform === cur.platform &&
        ev?.owner === cur.owner &&
        ev?.repo === cur.repo &&
        (!ev?.number || String(ev.number) === String(cur.number))
      if (matchesSelected) {
        loadContext({ silent: true })
      }
    },
    1200,
  )

  const toastError = useCallback(
    (msg: string) => {
      message.error(msg)
    },
    [message],
  )

  const stream = useAskStream(selected, toastError)

  const toggleCtxCollapsed = (next: boolean) => {
    setCtxCollapsed(next)
    try {
      localStorage.setItem(CTX_COLLAPSED_KEY, next ? '1' : '0')
    } catch {
      /* 隐私模式忽略 */
    }
  }

  const handleAskPromptFromContext = (promptText: string) => {
    setDraft(promptText)
    setCtxDrawerOpen(false)
    message.info('已带入输入框，可直接编辑或按 Enter 发送')
  }

  const handleClear = () => {
    void stream.clear().then((ok) => {
      if (ok) message.success('已清空当前 PR 会话')
    })
  }

  const renderPRList = (inDrawer: boolean) => (
    <PRListPanel
      items={prItems}
      loading={loadingList}
      selected={selected}
      options={opts}
      onSelect={selectTarget}
      onRefresh={() => loadPRList()}
      inDrawer={inDrawer}
    />
  )

  const renderContext = (inDrawer: boolean) => (
    <ContextPanel
      target={selected}
      ctx={reviewCtx}
      canSeeMergeGate={canSeeMergeGate}
      onAskPrompt={handleAskPromptFromContext}
      onCollapse={() => toggleCtxCollapsed(true)}
      showCollapseBtn={!narrowContext}
      inDrawer={inDrawer}
    />
  )

  return (
    <div className="assistant-workbench">
      {/* 左栏：PR 列表（桌面常驻；<768px 转抽屉） */}
      {!narrowList && <aside className="assistant-sider">{renderPRList(false)}</aside>}

      <Drawer
        title="选择审查 PR"
        placement="left"
        open={narrowList && listDrawerOpen}
        onClose={() => setListDrawerOpen(false)}
        size={300}
        extra={
          <Button
            size="small"
            type="text"
            aria-label="刷新 PR 列表"
            icon={<ReloadOutlined spin={loadingList} />}
            onClick={() => loadPRList()}
          />
        }
        styles={{ body: { padding: 0, background: t.color.surface } }}
      >
        {renderPRList(true)}
      </Drawer>

      {/* 中栏：全高对话工作台 */}
      <ChatPanel
        target={selected}
        ctx={reviewCtx}
        username={user?.username}
        messages={stream.messages}
        summary={stream.summary}
        loadingHistory={stream.loadingHistory}
        streaming={stream.streaming}
        clearing={stream.clearing}
        draft={draft}
        onDraftChange={setDraft}
        onSend={(q) => void stream.send(q)}
        onStop={stream.stop}
        onClear={handleClear}
        onRetryLast={stream.retryLast}
        showListTrigger={narrowList}
        onOpenList={() => setListDrawerOpen(true)}
        showContextTrigger={narrowContext}
        onOpenContext={() => setCtxDrawerOpen(true)}
      />

      {/* 右栏：审查上下文（>=1200px 常驻且可折叠；<1200px 转抽屉） */}
      {!narrowContext &&
        (ctxCollapsed ? (
          <aside className="assistant-context-collapsed">
            <Tooltip title="展开审查上下文" placement="left">
              <Button
                size="small"
                type="text"
                aria-label="展开审查上下文"
                icon={<MenuFoldOutlined />}
                onClick={() => toggleCtxCollapsed(false)}
              />
            </Tooltip>
          </aside>
        ) : (
          <aside className="assistant-context">{renderContext(false)}</aside>
        ))}

      <Drawer
        title="审查上下文"
        placement="right"
        open={narrowContext && ctxDrawerOpen}
        onClose={() => setCtxDrawerOpen(false)}
        size={340}
        styles={{ body: { padding: 0, background: t.color.surface } }}
      >
        {renderContext(true)}
      </Drawer>
    </div>
  )
}
