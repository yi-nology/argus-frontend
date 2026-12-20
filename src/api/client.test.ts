import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, createSseParser, errMsg, setToken, subscribeEvents, tsText } from './client'
import { fmtTime } from '../constants/vocab'

describe('client timestamp & error translation', () => {
  it('tsText preserves UTC Z suffix so fmtTime matches dayjs.unix in local timezone', () => {
    const unixSec = 1764662400 // 2025-12-02T08:00:00Z
    const iso = tsText(unixSec)
    expect(iso).toBe('2025-12-02T08:00:00.000Z')
    // 任务字符串时间与审批/邀请 unix 数字时间必须完全一致（无 8 小时偏差）
    expect(fmtTime(iso)).toBe(fmtTime(unixSec))
  })

  it('errMsg translates Failed to fetch, 502, 401 and appends traceId', () => {
    expect(errMsg(new TypeError('Failed to fetch'), '加载失败')).toContain('网络连接异常')
    expect(errMsg(new ApiError(502, undefined, 'HTTP 502', 'tr-99'), '加载失败')).toContain(
      '追踪号 tr-99',
    )
    expect(errMsg(new ApiError(401, 401, 'unauthorized'), '加载失败')).toContain('登录状态已过期')
  })
})

// ---- subscribeEvents：R5 SSE 游标回放接线（后端 event_outbox 单调游标 + Last-Event-ID 回放）----

/** 构造 SSE 响应：chunks 逐块下发后关流；hang=true 时保持挂起（模拟长连接，供断言重连头）。 */
function makeSSEResponse(chunks: string[], hang = false): Response {
  const enc = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(ctrl) {
      for (const c of chunks) ctrl.enqueue(enc.encode(c))
      if (!hang) ctrl.close()
    },
  })
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

describe('subscribeEvents SSE 游标接线', () => {
  let unsub: (() => void) | null = null

  beforeEach(() => {
    // node 测试环境无 localStorage；client.ts 的 token/游标为模块单例，逐用例给干净底座。
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string): string | null => store.get(k) ?? null,
      setItem: (k: string, v: string): void => {
        store.set(k, v)
      },
      removeItem: (k: string): void => {
        store.delete(k)
      },
    })
    setToken('')
    setToken('tok-1')
  })

  afterEach(() => {
    unsub?.()
    unsub = null
    vi.unstubAllGlobals()
  })

  it('id: 帧入游标，重连回传 Last-Event-ID；保活/坏帧不推进游标', async () => {
    const goodEv = JSON.stringify({ type: 'task.updated', task_id: 't-1', status: 'running' })
    const calls: string[] = []
    const fetchMock = vi.fn(
      async (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        calls.push((init?.headers as Record<string, string> | undefined)?.['Last-Event-ID'] ?? '')
        if (fetchMock.mock.calls.length === 1) {
          // 首连：保活帧、坏 JSON 帧（id=5）、好帧（id=6）——只有好帧推进游标并派发
          return makeSSEResponse([
            ': keepalive\n\n',
            'id: 5\ndata: oops\n\n',
            `id: 6\ndata: ${goodEv}\n\n`,
          ])
        }
        // 重连：挂起长连接，供断言重连头后由 afterEach 摘除
        return makeSSEResponse([], true)
      },
    )
    vi.stubGlobal('fetch', fetchMock)

    const got: Array<{ task_id?: string }> = []
    unsub = subscribeEvents((e) => got.push(e))

    await vi.waitFor(() => expect(got.length).toBe(1))
    expect(got[0]?.task_id).toBe('t-1')
    expect(calls[0]).toBe('')

    await vi.waitFor(() => expect(fetchMock.mock.calls.length).toBe(2), { timeout: 4000 })
    // 断线重连必须携带最后一条成功消费帧的游标；坏帧 id=5 不得顶掉好帧 id=6 的游标
    expect(calls[1]).toBe('6')
  })

  it('createSseParser 统一支持 CRLF/LF、跨分片、多行 data 与无尾分隔帧', () => {
    const frames: Array<{ id?: string; data: string }> = []
    const parser = createSseParser((f) => frames.push(f))
    parser.push(': keepalive\r\n\r\nid: 10\r\ndata: hello\r\n')
    parser.push('data: world\r\n\r\ndata: tail')
    parser.finish()
    expect(frames).toEqual([
      { id: '10', data: 'hello\nworld' },
      { id: undefined, data: 'tail' },
    ])
  })

  it('401 停止重连并广播会话失效', async () => {
    const fetchMock = vi.fn(async (): Promise<Response> => {
      return new Response(null, { status: 401 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const onUnauth = vi.fn()
    const { onUnauthorized } = await import('./client')
    onUnauthorized(onUnauth)

    unsub = subscribeEvents(() => {})
    await vi.waitFor(() => expect(onUnauth).toHaveBeenCalled())
    // 401 后不再重连轰炸：静置 1.2s 后仍只调过一次
    await new Promise((r) => setTimeout(r, 1200))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('setToken("") resets Last-Event-ID across account switches', async () => {
    setToken('') // 清理上一用例残留游标，模拟全新标签页登录用户 A
    setToken('user-a')
    const calls: string[] = []
    const goodEv = JSON.stringify({ type: 'task.finished', task_id: 't-a' })
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit): Promise<Response> => {
      const hdrs = (init?.headers || {}) as Record<string, string>
      calls.push(hdrs['Last-Event-ID'] || '')
      if (calls.length === 1) {
        return makeSSEResponse([`id: 99\ndata: ${goodEv}\n\n`], true)
      }
      return makeSSEResponse([], true)
    })
    vi.stubGlobal('fetch', fetchMock)

    unsub = subscribeEvents(() => {})
    await vi.waitFor(() => expect(calls.length).toBe(1))
    expect(calls[0]).toBe('')

    // 切换账号：先退出（清空令牌与游标），再以用户 B 登录重连 → Last-Event-ID 必须为空。
    setToken('')
    unsub()
    setToken('user-b')
    unsub = subscribeEvents(() => {})
    await vi.waitFor(() => expect(calls.length).toBe(2))
    expect(calls[1]).toBe('')
  })

  it('exportAuditsBlob and streamAsk notifyUnauthorized on 401 and preserve traceId', async () => {
    const { api, onUnauthorized, setToken, isApiError } = await import('./client')
    vi.stubGlobal('window', { location: { origin: 'http://localhost' } })
    setToken('expired-token')
    const onUnauth = vi.fn()
    const off = onUnauthorized(onUnauth)
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ code: 40101, msg: 'token expired', trace_id: 'tr-401' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json', 'X-Trace-Id': 'tr-401' },
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(api.exportAuditsBlob({ format: 'csv' })).rejects.toSatisfy(
      (e: unknown) => isApiError(e) && e.status === 401 && e.traceId === 'tr-401',
    )
    await expect(
      api.askStream(
        { platform: 'github', owner: 'o', repo: 'r', number: '1', question: 'hi' },
        { onFrame: () => {} },
      ),
    ).rejects.toSatisfy((e: unknown) => isApiError(e) && e.status === 401 && e.traceId === 'tr-401')
    expect(onUnauth).toHaveBeenCalledTimes(2)
    off()
  })
})
