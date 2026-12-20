// @vitest-environment jsdom
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from './AuthContext'
import { ApiError } from '../api/client'

const meMock = vi.fn()
const loginMock = vi.fn()
const logoutMock = vi.fn()

vi.mock('../api/client', () => {
  let token = ''
  let cachedUser: unknown = null
  const listeners = new Set<() => void>()
  return {
    api: {
      me: (...args: unknown[]) => meMock(...args),
      login: (...args: unknown[]) => loginMock(...args),
      ssoExchange: vi.fn(),
      logout: (...args: unknown[]) => logoutMock(...args),
    },
    getToken: () => token,
    setToken: (t: string) => {
      token = t
    },
    getCachedUser: () => cachedUser,
    setCachedUser: (u: unknown) => {
      cachedUser = u
    },
    resetTenantCaches: vi.fn(),
    isApiError: (e: unknown) =>
      Boolean(e && typeof e === 'object' && typeof (e as { status?: unknown }).status === 'number'),
    onUnauthorized: (cb: () => void) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    ApiError: class ApiError extends Error {
      status: number
      constructor(status: number, _code: number | undefined, message: string) {
        super(message)
        this.status = status
      }
    },
  }
})

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('AuthContext race protection', () => {
  beforeEach(() => {
    localStorage.clear()
    meMock.mockReset()
    loginMock.mockReset()
    logoutMock.mockReset().mockResolvedValue({ revoked: true })
  })

  it('stale refresh() 401 does not wipe a newly completed login()', async () => {
    const { getToken, setToken } = await import('../api/client')
    setToken('old-token')
    let rejectOldMe!: (e: unknown) => void
    let callCount = 0
    meMock.mockImplementation(() => {
      callCount++
      if (callCount === 1) {
        return new Promise((_res, rej) => {
          rejectOldMe = rej
        })
      }
      return Promise.resolve({ username: 'alice', role: 'admin', scope: 'admin' })
    })
    loginMock.mockResolvedValue({
      token: 'new-token',
      username: 'alice',
      role: 'admin',
      scope: 'admin',
    })

    let auth!: ReturnType<typeof useAuth>
    function Probe() {
      auth = useAuth()
      return null
    }

    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    try {
      await act(async () => {
        root.render(
          <AuthProvider>
            <Probe />
          </AuthProvider>,
        )
      })
      expect(callCount).toBe(1)

      // 用户完成新登录
      await act(async () => {
        await auth.login('alice', 'secret')
      })
      expect(auth.user?.username).toBe('alice')

      // 旧 refresh 晚到 401：必须被代际守卫忽略，不得清空 alice 会话
      await act(async () => {
        rejectOldMe(new ApiError(401, undefined, 'unauthorized'))
      })
      expect(auth.user?.username).toBe('alice')
      expect(getToken()).toBe('new-token')
    } finally {
      await act(async () => root.unmount())
      el.remove()
    }
  })

  it('login() failing me() with 401 does not leave a ghost cached user', async () => {
    const { getToken, setToken } = await import('../api/client')
    setToken('')
    loginMock.mockResolvedValue({
      token: 'bad-token',
      username: 'ghost',
      role: 'viewer',
      scope: 'read',
    })
    meMock.mockRejectedValue(new ApiError(401, undefined, 'invalid session'))

    let auth!: ReturnType<typeof useAuth>
    function Probe() {
      auth = useAuth()
      return null
    }

    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    try {
      await act(async () => {
        root.render(
          <AuthProvider>
            <Probe />
          </AuthProvider>,
        )
      })
      await act(async () => {
        await expect(auth.login('ghost', 'pw')).rejects.toThrow('invalid session')
      })
      expect(auth.user).toBeNull()
      expect(getToken()).toBe('')
      expect(localStorage.getItem('argus.token')).toBeNull()
      expect(localStorage.getItem('argus.user')).toBeNull()
    } finally {
      await act(async () => root.unmount())
      el.remove()
    }
  })
})
