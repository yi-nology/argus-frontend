/**
 * D8 客户端遥测：window.error / unhandledrejection / ErrorBoundary 样本
 * → POST /telemetry/client（后端只结构化留痕 + 计数，载荷 16KB 上限与字段
 * 钳制在服务端，见 argus-service service_telemetry_routes.go）。
 *
 * 纪律：上报失败永不抛、不阻塞业务路径；客户端侧节流（每分钟上限）防崩溃
 * 循环刷爆后端限流。模块副作用安装监听（app.tsx 顶层 import 一次）。
 */

type TelemetryKind = 'error' | 'unhandledrejection' | 'boundary' | 'resource'

interface TelemetryPayload {
  kind: TelemetryKind
  message: string
  stack?: string
  url?: string
}

const API_BASE = (__ARGUS_API_BASE__ || '/api').replace(/\/$/, '')

/** 客户端节流：每分钟最多 N 条（崩溃循环不至于把日志/限流面打穿）。 */
const RATE_WINDOW_MS = 60_000
const RATE_MAX = 20
let sentInWindow = 0
let windowStartedAt = 0

/** 单条消息/栈钳制（后端也会再钳一次，这里防超大载荷直接被 413 拒收）。 */
const MSG_MAX = 2048
const STACK_MAX = 8192

function rateLimited(): boolean {
  const now = Date.now()
  if (now - windowStartedAt > RATE_WINDOW_MS) {
    windowStartedAt = now
    sentInWindow = 0
  }
  if (sentInWindow >= RATE_MAX) return true
  sentInWindow++
  return false
}

/** 上报一条客户端错误样本（fire-and-forget；任何失败静默）。 */
export function reportClientError(
  kind: TelemetryKind,
  message: string,
  stack?: string,
  url?: string,
): void {
  if (rateLimited()) return
  const payload: TelemetryPayload = {
    kind,
    message: message.slice(0, MSG_MAX),
    url: url ?? window.location.href,
  }
  if (stack) payload.stack = stack.slice(0, STACK_MAX)
  try {
    void fetch(`${API_BASE}/telemetry/client`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // keepalive：页面卸载途中的错误（如刷新时抛错）仍能送出。
      keepalive: true,
      body: JSON.stringify(payload),
    }).catch(() => {
      /* 上报失败不打扰用户 */
    })
  } catch {
    /* fetch 本身抛错（极端环境）静默 */
  }
}

let installed = false

/**
 * 安装 window 级监听（幂等）。app.tsx 顶层 import 本模块即触发。
 * - error：JS 运行时错误 + 资源加载失败（ErrorEvent 无 error 实体时归 resource）
 * - unhandledrejection：未捕获的 Promise 拒绝（此前这类失败完全静默）
 */
export function installTelemetry(): void {
  if (installed) return
  installed = true

  window.addEventListener(
    'error',
    (e) => {
      if (e.error instanceof Error) {
        reportClientError('error', e.error.message, e.error.stack, window.location.href)
        return
      }
      // 资源加载失败（script/link/img…）：无 error 实体，带目标标签归 resource。
      const target = e.target as HTMLElement | undefined
      const tag = target && target.tagName ? target.tagName.toLowerCase() : 'unknown'
      const src = (target as HTMLScriptElement | undefined)?.src || ''
      reportClientError('resource', `${tag} load failed${src ? `: ${src}` : ''}`)
    },
    true,
  )

  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason
    if (reason instanceof Error) {
      reportClientError('unhandledrejection', reason.message, reason.stack)
    } else {
      reportClientError('unhandledrejection', String(reason))
    }
  })
}

// 模块副作用：随 app.tsx 加载即安装。
installTelemetry()
