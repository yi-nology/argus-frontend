/**
 * 深链坐标自动执行：query 带齐所需坐标时触发一次回调。
 * 五个治理页（意见治理/修复审批/合并资格门/受控推送/仓库设置）共用同一语义，
 * 此前各页手抄一份 + 各自 eslint-disable；这里用回调 ref 吸收依赖，无需禁用 lint。
 *
 * 坐标完备性两种模式：
 * - 仓库域页面（意见治理/仓库设置）requireNumber: false —— 三参即触发；
 * - PR 域页面（审批/合并/推送）默认 requireNumber —— 四参才触发。
 * requirePlatform: false 时 platform 可缺省（回调里 coords.platform 为空串，
 * 由页面回退到当前选择），仓库设置的「owner/repo 齐全即加载」直通用此模式，
 * 不再需要旁挂第二条三元组深链。
 */
import { useEffect, useRef } from 'react'
import { useSearchParams } from '@umijs/max'
import type { Coords } from '../components/RepoPicker'
import { defer, useLatestRef } from './async'

export interface DeepLinkOptions {
  /**
   * 是否要求 PR 号才触发（默认 true，对齐审批/合并/推送这类 PR 域操作）。
   * 仓库域页面（意见治理/仓库设置）传 false：三参坐标即自动加载。
   */
  requireNumber?: boolean
  /**
   * 是否要求 platform（默认 true）。false 时 owner/repo 齐全即触发，
   * coords.platform 为空串由页面自行回退。
   */
  requirePlatform?: boolean
}

export function useDeepLink(
  onCoords: (coords: Coords, number: number | null) => void,
  opts: DeepLinkOptions = {},
): void {
  const requireNumber = opts.requireNumber !== false
  const requirePlatform = opts.requirePlatform !== false
  const [params] = useSearchParams()
  const cbRef = useLatestRef(onCoords)
  // 去重盒（非「最新值」语义）：记录已消费的 query key，必须保留跨渲染状态。
  const lastRef = useRef('')
  const key = params.toString()

  useEffect(() => {
    if (!key || key === lastRef.current) return
    lastRef.current = key
    const q = new URLSearchParams(key)
    const platform = q.get('platform') || ''
    const owner = q.get('owner')
    const repo = q.get('repo')
    const number = q.get('number')
    if (!owner || !repo) return
    if (requirePlatform && !platform) return
    if (requireNumber && !number) return
    // 回调（及其状态写入）经 continuation 执行：effect 体不做同步 setState。
    defer(() => {
      cbRef.current({ platform, owner, repo }, number ? Number(number) || null : null)
    })
  }, [key, requireNumber, requirePlatform, cbRef])
}

/** 治理页共用的查询参数构造（`?platform&owner&repo&number` 深链契约）。 */
export function scopeQuery(c: Coords, n?: number | null): string {
  const q = new URLSearchParams()
  if (c.platform) q.set('platform', c.platform)
  if (c.owner) q.set('owner', c.owner)
  if (c.repo) q.set('repo', c.repo)
  if (n) q.set('number', String(n))
  const s = q.toString()
  return s ? `?${s}` : ''
}
