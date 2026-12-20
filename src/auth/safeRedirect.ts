/**
 * 登录后回跳路径白名单校验（站内相对路径，防开放重定向）。
 * 拒绝反斜杠与 ASCII 控制字符，防止 `/\evil.com` 在浏览器归一化后跳出同源。
 */
function hasControlOrBackslash(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i)
    if (code === 0x5c || code < 0x20 || code === 0x7f) return true
  }
  return false
}

export function safeRedirectTarget(
  state: unknown,
  fromQuery?: string | null,
  origin?: string,
): string {
  const candidates = [fromQuery, (state as { from?: unknown } | null)?.from]
  const baseOrigin =
    origin || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost')
  for (const from of candidates) {
    if (typeof from !== 'string' || !from.startsWith('/') || from.startsWith('//')) continue
    if (hasControlOrBackslash(from)) continue
    try {
      const parsed = new URL(from, baseOrigin)
      if (parsed.origin !== baseOrigin) continue
      if (parsed.pathname.startsWith('/login') || parsed.pathname.startsWith('/accept-invite')) {
        continue
      }
      return `${parsed.pathname}${parsed.search}${parsed.hash}`
    } catch {
      continue
    }
  }
  return '/dashboard'
}
