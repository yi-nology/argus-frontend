import { useEffect } from 'react'
import { subscribeEvents, type TaskEvent } from '../api/client'
import { useLatestRef } from './async'

/**
 * SSE 触发的去抖刷新：匹配 filter 的事件到达后，去抖 waitMs 毫秒统一触发一次
 * onRefresh（任务创建/运行/完成常成簇到达，逐事件刷新是浪费）。
 *
 * 语义：订阅期内只挂一条 SSE 连接；组件卸载即退订并清 timer。
 * onRefresh 经 ref 转发恒为最新闭包（可安全调用 useApi 的 refresh/run）。
 */
export function useSseRefresh(
  filter: (e: TaskEvent) => boolean,
  onRefresh: (ev?: TaskEvent) => void,
  waitMs = 800,
): void {
  const cbRef = useLatestRef({ filter, onRefresh })

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let lastEvent: TaskEvent | undefined
    const stop = subscribeEvents((e) => {
      const { filter: f, onRefresh: fire } = cbRef.current
      if (!f(e)) return
      lastEvent = e
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        const ev = lastEvent
        lastEvent = undefined
        fire(ev)
      }, waitMs)
    })
    return () => {
      stop()
      if (timer) clearTimeout(timer)
    }
  }, [waitMs, cbRef])
}
