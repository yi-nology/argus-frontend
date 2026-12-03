import { App as AntApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { XProvider } from '@ant-design/x'
import type { ReactNode } from 'react'
import { AuthProvider } from './auth/AuthContext'
import ErrorBoundary from './components/ErrorBoundary'
import { themeFor } from './theme/theme'
import { ThemeProvider, useThemeMode } from './theme/useThemeMode'
import './telemetry' // D8：window 级错误遥测（模块副作用安装监听）
import './theme/global.css'

/**
 * 全局 Provider 栈（Umi rootContainer）：主题偏好 → antd App → XProvider → 错误边界 → 会话。
 */
function ThemedShell({ children }: { children: ReactNode }) {
  const mode = useThemeMode()
  return (
    <ConfigProvider theme={themeFor(mode)} locale={zhCN}>
      <AntApp>
        <XProvider>
          <ErrorBoundary area="Argus 工作台">
            <AuthProvider>{children}</AuthProvider>
          </ErrorBoundary>
        </XProvider>
      </AntApp>
    </ConfigProvider>
  )
}

function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <ThemedShell>{children}</ThemedShell>
    </ThemeProvider>
  )
}

export function rootContainer(container: React.ReactNode) {
  return <Providers>{container}</Providers>
}
