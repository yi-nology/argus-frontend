/**
 * 主题状态管理：支持「跟随系统 / 浅色 / 深色」手动切换并持久化 localStorage，
 * 切换时同步更新 :root 调色板与 data-theme 属性，保障 antd、CSS 与 Mermaid 同步换肤。
 */
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { applyPalette, currentThemeMode, paletteFor, type ThemeMode } from './tokens'

export type ThemePreference = 'system' | 'light' | 'dark'

const THEME_PREF_KEY = 'argus.theme.pref'

export function readThemePreference(): ThemePreference {
  try {
    const v = localStorage.getItem(THEME_PREF_KEY)
    if (v === 'light' || v === 'dark' || v === 'system') return v
  } catch {
    /* 禁用 storage 场景回落 system */
  }
  return 'system'
}

export function writeThemePreference(pref: ThemePreference): void {
  try {
    localStorage.setItem(THEME_PREF_KEY, pref)
  } catch {
    /* 忽略 storage 写入受限 */
  }
}

interface ThemeCtxValue {
  preference: ThemePreference
  mode: ThemeMode
  setPreference: (pref: ThemePreference) => void
  cyclePreference: () => void
}

const ThemeCtx = createContext<ThemeCtxValue | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPrefState] = useState<ThemePreference>(() => readThemePreference())
  const [sysMode, setSysMode] = useState<ThemeMode>(() => currentThemeMode())

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!mq) return
    const onChange = () => setSysMode(currentThemeMode())
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const mode: ThemeMode = preference === 'system' ? sysMode : preference

  useEffect(() => {
    applyPalette(paletteFor(mode))
    document.documentElement.dataset.theme = mode
  }, [mode])

  const setPreference = useCallback((pref: ThemePreference) => {
    setPrefState(pref)
    writeThemePreference(pref)
  }, [])

  const cyclePreference = useCallback(() => {
    setPrefState((prev) => {
      const next: ThemePreference =
        prev === 'system' ? 'light' : prev === 'light' ? 'dark' : 'system'
      writeThemePreference(next)
      return next
    })
  }, [])

  const value = useMemo(
    () => ({ preference, mode, setPreference, cyclePreference }),
    [preference, mode, setPreference, cyclePreference],
  )
  return createElement(ThemeCtx.Provider, { value }, children)
}

export function useThemePreference(): ThemeCtxValue {
  const ctx = useContext(ThemeCtx)
  if (!ctx) {
    return {
      preference: 'system',
      mode: currentThemeMode(),
      setPreference: () => {},
      cyclePreference: () => {},
    }
  }
  return ctx
}

export function useThemeMode(): ThemeMode {
  return useThemePreference().mode
}
