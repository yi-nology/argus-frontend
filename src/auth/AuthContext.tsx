import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  api,
  getCachedUser,
  getToken,
  isApiError,
  onUnauthorized,
  resetTenantCaches,
  setCachedUser,
  setToken,
  type Me,
  type PermissionBits,
} from '../api/client'
import { defer } from '../hooks/async'

interface AuthCtx {
  user: Me | null
  loading: boolean
  login: (username: string, password: string) => Promise<void>
  loginWithSSOCode: (code: string) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
  can: (key: keyof PermissionBits) => boolean
}

const Ctx = createContext<AuthCtx | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(getCachedUser())
  const [loading, setLoading] = useState(!!getToken())
  // 会话代际号：每次 login / SSO / logout / onUnauthorized 递增，
  // 防止旧的 refresh() 晚到 401 误清新登录态。
  const epochRef = useRef(0)

  const refresh = useCallback(async () => {
    const startToken = getToken()
    const epoch = epochRef.current
    if (!startToken) {
      setUser(null)
      setCachedUser(null)
      return
    }
    setLoading(true)
    try {
      const me = await api.me()
      if (epochRef.current !== epoch || getToken() !== startToken) return
      setUser(me)
      setCachedUser(me)
    } catch (e) {
      if (epochRef.current !== epoch || getToken() !== startToken) return
      // 只有「明确未认证」才销毁会话。429（限流）/ 5xx（后端重启）/ 网络抖动
      // 都是瞬时故障——把用户踢下线是二次伤害，这里保留 token 与缓存用户，
      // 页面继续可用，下次 refresh 自愈。真 401 才走登录页。
      if (isApiError(e) && e.status === 401) {
        epochRef.current++
        setToken('')
        resetTenantCaches()
        setUser(null)
        setCachedUser(null)
      }
    } finally {
      if (epochRef.current === epoch) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    // 状态写入经 continuation：effect 体不直接调用 setState 动作。
    defer(() => void refresh())
  }, [refresh])

  // 全局 401 会话过期自动清理本地态，引导回登录页并停止 SSE 空转。
  useEffect(() => {
    return onUnauthorized(() => {
      epochRef.current++
      setToken('')
      resetTenantCaches()
      setUser(null)
      setCachedUser(null)
      setLoading(false)
    })
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const res = await api.login(username, password)
    epochRef.current++
    setToken(res.token)
    resetTenantCaches()
    try {
      const me = await api.me()
      setUser(me)
      setCachedUser(me)
    } catch (e) {
      if (isApiError(e) && e.status === 401) {
        setToken('')
        resetTenantCaches()
        setUser(null)
        setCachedUser(null)
        throw e
      }
      // permissions 留 undefined（≠ {}）：页面判权是 `!user?.permissions || can(x)`，
      // 空对象会被当成「权限已知且全无」，一次 me() 失败就把所有入口锁死
      const fallback: Me = {
        username: res.username,
        role: res.role,
        scope: res.scope,
      }
      setUser(fallback)
      setCachedUser(fallback)
    }
  }, [])

  const loginWithSSOCode = useCallback(async (code: string) => {
    const res = await api.ssoExchange(code)
    epochRef.current++
    setToken(res.token)
    resetTenantCaches()
    try {
      const me = await api.me()
      setUser(me)
      setCachedUser(me)
    } catch (e) {
      if (isApiError(e) && e.status === 401) {
        setToken('')
        resetTenantCaches()
        setUser(null)
        setCachedUser(null)
        throw e
      }
      const fallback: Me = {
        username: res.username,
        role: res.role,
        scope: res.scope,
      }
      setUser(fallback)
      setCachedUser(fallback)
    }
  }, [])

  const logout = useCallback(async () => {
    epochRef.current++
    try {
      await api.logout()
    } catch {
      /* 本地清理优先 */
    }
    setToken('')
    resetTenantCaches()
    setUser(null)
    setCachedUser(null)
    setLoading(false)
  }, [])

  const can = useCallback(
    (key: keyof PermissionBits) => !!(user?.permissions && user.permissions[key]),
    [user],
  )

  const value = useMemo(
    () => ({ user, loading, login, loginWithSSOCode, logout, refresh, can }),
    [user, loading, login, loginWithSSOCode, logout, refresh, can],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth must be used within AuthProvider')
  return v
}
