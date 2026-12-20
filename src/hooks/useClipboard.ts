/**
 * 跨环境剪贴板复制（兼容非 HTTPS 内网 HTTP 部署）。
 * 优先使用 navigator.clipboard.writeText；在非安全上下文或权限受限时，
 * 自动回退到离屏 textarea + document.execCommand('copy')，永不抛未捕获异常。
 */
function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.setAttribute('aria-hidden', 'true')
  ta.style.position = 'fixed'
  ta.style.top = '-9999px'
  ta.style.left = '-9999px'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  try {
    ta.focus()
    ta.select()
    const ok = typeof document.execCommand === 'function' && document.execCommand('copy')
    return Boolean(ok)
  } catch {
    return false
  } finally {
    ta.remove()
    if (active) {
      try {
        active.focus()
      } catch {
        /* 元素可能已卸载 */
      }
    }
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // 非 HTTPS 或被浏览器策略拒绝时继续走回退路径
    }
  }
  return legacyCopy(text)
}
