// @vitest-environment jsdom
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PRTarget } from './types'
import { useAskStream, type UseAskStreamResult } from './useAskStream'

const askHistoryMock = vi.fn()
const askStreamMock = vi.fn()
const askClearMock = vi.fn()
const askSyncMock = vi.fn()

vi.mock('../../api/client', () => ({
  api: {
    askHistory: (...args: unknown[]) => askHistoryMock(...args),
    askStream: (...args: unknown[]) => askStreamMock(...args),
    askClear: (...args: unknown[]) => askClearMock(...args),
    ask: (...args: unknown[]) => askSyncMock(...args),
  },
  errMsg: (_e: unknown, fallback: string) => fallback,
  isApiError: () => false,
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const targetA: PRTarget = { platform: 'github', owner: 'o', repo: 'r', number: 1 }
const targetB: PRTarget = { platform: 'github', owner: 'o', repo: 'r', number: 2 }

describe('useAskStream reliability', () => {
  beforeEach(() => {
    askHistoryMock.mockReset().mockResolvedValue({ turns: [], summary: '' })
    askStreamMock.mockReset()
    askClearMock.mockReset().mockResolvedValue(undefined)
    askSyncMock.mockReset()
  })

  it('blocks synchronous double-send before state flushes', async () => {
    let resolveStream!: () => void
    askStreamMock.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveStream = resolve
        }),
    )

    let latest!: UseAskStreamResult
    function Harness() {
      latest = useAskStream(targetA)
      return null
    }

    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => {
      root.render(<Harness />)
    })

    await act(async () => {
      // 同步连发两次：inFlightRef 必须在重渲染前挡住第二次。
      const p1 = latest.send('first')
      const p2 = latest.send('second')
      expect(askStreamMock).toHaveBeenCalledTimes(1)
      resolveStream()
      await Promise.all([p1, p2])
    })

    expect(latest.messages.filter((m) => m.role === 'user')).toHaveLength(1)
    await act(async () => root.unmount())
    el.remove()
  })

  it('retryLast replaces last assistant reply in place without duplicating user bubble', async () => {
    askStreamMock.mockImplementationOnce(async () => {
      throw new Error('gateway timeout')
    })
    askStreamMock.mockImplementationOnce(
      async (_req: unknown, opts: { onFrame: (f: unknown) => void }) => {
        opts.onFrame({ type: 'final', answer: 'recovered answer' })
      },
    )

    let latest!: UseAskStreamResult
    function Harness() {
      latest = useAskStream(targetA)
      return null
    }

    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => {
      root.render(<Harness />)
    })

    await act(async () => {
      await latest.send('explain this PR')
    })
    expect(latest.messages).toHaveLength(2)
    expect(latest.messages[1].error).toBe('问答请求失败')

    await act(async () => {
      latest.retryLast()
    })
    expect(latest.messages.filter((m) => m.role === 'user')).toHaveLength(1)
    expect(latest.messages).toHaveLength(2)
    expect(latest.messages[1].content).toBe('recovered answer')
    expect(latest.messages[1].error).toBeUndefined()

    await act(async () => root.unmount())
    el.remove()
  })

  it('clear ignores stale completion after switching PR', async () => {
    let resolveClear!: () => void
    askClearMock.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveClear = resolve
        }),
    )
    askHistoryMock.mockImplementation((q: { number: string }) =>
      Promise.resolve({
        turns: q.number === '2' ? [{ question: 'q2', answer: 'a2', at: '2026-01-01' }] : [],
        summary: '',
      }),
    )

    let latest!: UseAskStreamResult
    function Harness({ target }: { target: PRTarget }) {
      latest = useAskStream(target)
      return null
    }

    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => {
      root.render(<Harness target={targetA} />)
    })

    let clearPromise!: Promise<boolean>
    await act(async () => {
      clearPromise = latest.clear()
    })

    // 在 askClear 未返回前切到 PR #2，等 PR #2 历史载入后，PR #1 的 clear 完成不得清空 PR #2。
    await act(async () => {
      root.render(<Harness target={targetB} />)
    })
    expect(latest.messages.some((m) => m.content === 'a2')).toBe(true)

    await act(async () => {
      resolveClear()
      await clearPromise
    })
    expect(latest.messages.some((m) => m.content === 'a2')).toBe(true)

    await act(async () => root.unmount())
    el.remove()
  })
})
