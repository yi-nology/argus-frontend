/**
 * usePRDirectory —— 合并资格门 / 修复审批 / 受控推送共享的 PR 目录与深链状态机（v9.6.0）。
 * 首次进入无 URL 坐标时自动定位最新一条 PR，实现零点击即查；切换 PR 自动同步 URL query。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Tag, Typography } from 'antd'
import { useSearchParams } from '@umijs/max'
import { api } from '../../api/client'
import { useConsoleOptions } from '../RepoPicker'
import { platformLabel } from '../../constants/vocab'
import { useSseRefresh } from '../../hooks/useSseRefresh'
import { t } from '../../theme/tokens'
import { dedupeTasksByPR, prKey, samePR, type PRSummaryItem, type PRTarget } from './types'

function parsePRFromParams(params: URLSearchParams): PRTarget | null {
  const platform = (params.get('platform') || '').trim()
  const owner = (params.get('owner') || '').trim()
  const repo = (params.get('repo') || '').trim()
  const num = Number(params.get('number') || '')
  if (!platform || !owner || !repo || !num || num <= 0) return null
  return { platform, owner, repo, number: num }
}

export function usePRDirectory(opts?: { autoSelect?: boolean }) {
  const autoSelect = opts?.autoSelect !== false
  const [params, setParams] = useSearchParams()
  const options = useConsoleOptions()
  const [items, setItems] = useState<PRSummaryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<PRTarget | null>(() => parsePRFromParams(params))
  const [siderOpen, setSiderOpen] = useState(false)
  const autoPickedRef = useRef(false)
  const refreshGenRef = useRef(0)
  const selectedRef = useRef(selected)

  const select = useCallback(
    (next: PRTarget) => {
      setSelected((prev) => (samePR(prev, next) ? prev : next))
      setParams(
        {
          platform: next.platform,
          owner: next.owner,
          repo: next.repo,
          number: String(next.number),
        },
        { replace: true },
      )
      setSiderOpen(false)
    },
    [setParams],
  )

  useEffect(() => {
    selectedRef.current = selected
  }, [selected])

  const paramTarget = useMemo(() => parsePRFromParams(params), [params])
  useEffect(() => {
    if (paramTarget && !samePR(paramTarget, selected)) {
      setSelected(paramTarget)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramTarget])

  const refresh = useCallback(() => {
    const gen = ++refreshGenRef.current
    setLoading(true)
    api
      .listTasks({ limit: 60 })
      .then((rows) => {
        if (gen !== refreshGenRef.current) return // 乱序回包丢弃（SSE 防抖+手动刷新可叠跑）
        const list = dedupeTasksByPR(rows)
        setItems(list)
        if (autoSelect && !autoPickedRef.current && list.length > 0 && !selectedRef.current) {
          autoPickedRef.current = true
          const first = list[0].target
          // 副作用（路由参数）不进 setState updater——updater 必须纯，StrictMode 双调会双导航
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
      })
      .catch(() => {
        /* 列表加载失败不阻断手动指定 PR */
      })
      .finally(() => {
        if (gen === refreshGenRef.current) setLoading(false)
      })
  }, [autoSelect, setParams])

  useEffect(() => {
    refresh()
  }, [refresh])

  useSseRefresh((ev) => ev.type === 'task.finished' || ev.type === 'task.created', refresh, 1200)

  const selectedKey = prKey(selected)
  const selectedItem = useMemo(
    () => (selected ? (items.find((x) => samePR(x.target, selected)) ?? null) : null),
    [items, selected],
  )

  return {
    items,
    loading,
    options,
    selected,
    selectedKey,
    selectedItem,
    siderOpen,
    setSiderOpen,
    select,
    refresh,
  }
}

/** 工作台 52px 顶栏的 PR 坐标锚点（仓库路径截断，#number 蓝色永不被吃掉）。 */
export function PRHeaderTitle({ target, fallback }: { target: PRTarget | null; fallback: string }) {
  if (!target) {
    return (
      <Typography.Text strong className="t-md">
        {fallback}
      </Typography.Text>
    )
  }
  return (
    <>
      <Tag style={{ marginInlineEnd: 0, flex: 'none' }}>{platformLabel(target.platform)}</Tag>
      <div
        title={`${target.owner}/${target.repo}#${target.number}`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          minWidth: 0,
          flex: '0 1 auto',
        }}
      >
        <Typography.Text
          strong
          className="mono t-md"
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            minWidth: 0,
          }}
        >
          {target.owner}/{target.repo}
        </Typography.Text>
        <Typography.Text
          strong
          className="mono t-md"
          style={{ flex: 'none', color: t.color.accent }}
        >
          #{target.number}
        </Typography.Text>
      </div>
    </>
  )
}
