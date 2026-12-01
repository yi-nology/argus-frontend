/**
 * useAskStream —— 审查问答会话与 SSE 流式状态机（v9.5.0）。
 *
 * 职责：
 * - 切 PR 时拉取 GET /ask/history 回灌当前用户×PR 历史（带代际号防竞态串台）；
 * - 发送提问走 POST /ask/stream，逐帧合并 delta / tool / final / error；
 * - 兼容旧后端：若 /ask/stream 返回 404，自动降级调用同步 POST /ask；
 * - 支持 stop() 随时中断生成（AbortController → 服务端取消且不落库）；
 * - 支持 clear() 调用 POST /ask/session/clear 真删会话。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errMsg, isApiError } from '../../api/client'
import { applyAskFrame, targetKey, type ChatMessage, type PRTarget } from './types'

export { applyAskFrame }

export interface UseAskStreamResult {
  messages: ChatMessage[]
  summary: string
  loadingHistory: boolean
  streaming: boolean
  clearing: boolean
  send: (question: string) => Promise<void>
  stop: () => void
  clear: () => Promise<boolean>
  retryLast: () => void
}

export function useAskStream(
  target: PRTarget | null,
  onErrorToast?: (msg: string) => void,
): UseAskStreamResult {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [summary, setSummary] = useState('')
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [streaming, setStreaming] = useState(false)
  const [clearing, setClearing] = useState(false)

  const idRef = useRef(0)
  const toolSeqRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  // 代际号：每次切 PR 递增，丢弃旧目标晚到的历史或流式事件。
  const genRef = useRef(0)
  const toastRef = useRef(onErrorToast)
  toastRef.current = onErrorToast

  const tKey = targetKey(target)

  // 切 PR：中断未完成流 + 加载新目标的持久化会话历史。
  useEffect(() => {
    abortRef.current?.abort()
    abortRef.current = null
    const gen = ++genRef.current
    setStreaming(false)
    setMessages([])
    setSummary('')

    if (!target || !tKey) {
      setLoadingHistory(false)
      return
    }

    setLoadingHistory(true)
    api
      .askHistory({
        platform: target.platform,
        owner: target.owner,
        repo: target.repo,
        number: String(target.number),
      })
      .then((res) => {
        if (genRef.current !== gen) return
        const restored: ChatMessage[] = []
        for (const turn of res.turns ?? []) {
          restored.push({
            id: `h-u-${++idRef.current}`,
            role: 'user',
            content: turn.question,
            at: turn.at,
          })
          restored.push({
            id: `h-a-${++idRef.current}`,
            role: 'assistant',
            content: turn.answer,
            at: turn.at,
          })
        }
        setMessages(restored)
        setSummary(res.summary || '')
      })
      .catch((e) => {
        if (genRef.current !== gen) return
        // 404 兼容旧后端（尚未上 /ask/history）：静默从空会话开始。
        if (isApiError(e) && e.status === 404) return
        toastRef.current?.(errMsg(e, '加载历史会话失败'))
      })
      .finally(() => {
        if (genRef.current === gen) setLoadingHistory(false)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tKey])

  // 组件卸载时中止在途请求。
  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const stop = useCallback(() => {
    if (!abortRef.current) return
    abortRef.current.abort()
    abortRef.current = null
    setStreaming(false)
    setMessages((prev) =>
      prev.map((m) =>
        m.streaming
          ? {
              ...m,
              streaming: false,
              stopped: true,
              _iterText: undefined,
              _iterReasoning: undefined,
            }
          : m,
      ),
    )
  }, [])

  const send = useCallback(
    async (rawQuestion: string) => {
      const q = rawQuestion.trim()
      if (!q || !target || streaming) return

      const gen = genRef.current
      const uid = `u-${++idRef.current}`
      const aid = `a-${++idRef.current}`
      const now = new Date().toISOString()

      setMessages((prev) => [
        ...prev,
        { id: uid, role: 'user', content: q, at: now },
        { id: aid, role: 'assistant', content: '', tools: [], streaming: true, at: now },
      ])

      const ctrl = new AbortController()
      abortRef.current = ctrl
      setStreaming(true)

      let gotTerminal = false
      const updateAssistant = (fn: (m: ChatMessage) => ChatMessage) => {
        if (genRef.current !== gen) return
        setMessages((prev) => prev.map((m) => (m.id === aid ? fn(m) : m)))
      }

      try {
        await api.askStream(
          {
            platform: target.platform,
            owner: target.owner,
            repo: target.repo,
            number: String(target.number),
            question: q,
          },
          {
            signal: ctrl.signal,
            onFrame: (frame) => {
              if (frame.type === 'final' || frame.type === 'error') gotTerminal = true
              const seq = ++toolSeqRef.current
              updateAssistant((m) => applyAskFrame(m, frame, seq))
            },
          },
        )
        // 流正常结束但未收到 final 帧（兜底收敛）
        if (!gotTerminal && !ctrl.signal.aborted) {
          updateAssistant((m) => ({
            ...m,
            streaming: false,
            content: m.content || '（本次流式响应已结束，但未返回正文）',
            _iterText: undefined,
            _iterReasoning: undefined,
          }))
        }
      } catch (e) {
        if (ctrl.signal.aborted || genRef.current !== gen) return
        // 兼容未升级到 v9.5.0 的旧后端：404 自动回落同步 POST /ask。
        if (isApiError(e) && e.status === 404) {
          try {
            const fallback = await api.ask({
              platform: target.platform,
              owner: target.owner,
              repo: target.repo,
              number: String(target.number),
              question: q,
            })
            const ans = fallback.answer || fallback.message || '（报告尚未生成或内容为空）'
            updateAssistant((m) => ({
              ...m,
              content: ans,
              streaming: false,
              _iterText: undefined,
              _iterReasoning: undefined,
            }))
          } catch (fe) {
            const msg = errMsg(fe, '请求失败')
            toastRef.current?.(msg)
            updateAssistant((m) => ({ ...m, error: msg, streaming: false }))
          }
        } else {
          const msg = errMsg(e, '问答请求失败')
          toastRef.current?.(msg)
          updateAssistant((m) => ({
            ...m,
            error: msg,
            streaming: false,
            _iterText: undefined,
            _iterReasoning: undefined,
          }))
        }
      } finally {
        if (abortRef.current === ctrl) {
          abortRef.current = null
        }
        if (genRef.current === gen) {
          setStreaming(false)
        }
      }
    },
    [target, streaming],
  )

  const clear = useCallback(async () => {
    if (!target) return false
    abortRef.current?.abort()
    abortRef.current = null
    setStreaming(false)
    setClearing(true)
    try {
      await api.askClear({
        platform: target.platform,
        owner: target.owner,
        repo: target.repo,
        number: String(target.number),
      })
      setMessages([])
      setSummary('')
      return true
    } catch (e) {
      // 兼容旧后端 404：至少清本地状态
      if (isApiError(e) && e.status === 404) {
        setMessages([])
        setSummary('')
        return true
      }
      toastRef.current?.(errMsg(e, '清空会话失败'))
      return false
    } finally {
      setClearing(false)
    }
  }, [target])

  const retryLast = useCallback(() => {
    if (streaming) return
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        void send(messages[i].content)
        return
      }
    }
  }, [messages, streaming, send])

  return {
    messages,
    summary,
    loadingHistory,
    streaming,
    clearing,
    send,
    stop,
    clear,
    retryLast,
  }
}
