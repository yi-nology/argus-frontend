// @vitest-environment jsdom
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { useApi, type UseApiResult } from './useApi'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe('useApi race protection', () => {
  it('ignores stale out-of-order responses when switching PRs rapidly', async () => {
    const reqA = deferred<string>()
    const reqB = deferred<string>()
    let call = 0
    let latest!: UseApiResult<[string], string>

    function Harness() {
      const apiState = useApi(
        async (pr: string) => {
          call++
          return pr === 'PR-A' ? reqA.promise : reqB.promise
        },
        { manual: true },
      )
      useEffect(() => {
        latest = apiState
      })
      latest = apiState
      return null
    }

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(<Harness />)
    })

    let pA!: Promise<string | undefined>
    let pB!: Promise<string | undefined>
    act(() => {
      pA = latest.run('PR-A')
      pB = latest.run('PR-B')
    })

    await act(async () => {
      reqB.resolve('DATA-OF-PR-B')
      await pB
    })
    expect(latest.data).toBe('DATA-OF-PR-B')

    await act(async () => {
      reqA.resolve('STALE-DATA-OF-PR-A')
      await pA
    })
    expect(call).toBe(2)
    expect(latest.data).toBe('DATA-OF-PR-B')

    await act(async () => {
      root.unmount()
    })
    host.remove()
  })
})
