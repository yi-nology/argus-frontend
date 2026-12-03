import { useEffect, useRef, useState } from 'react'
import { Button, Tag } from 'antd'
import { t } from '../theme/tokens'

/**
 * 前端版本守望：检测部署更新后提示刷新；用户点击「稍后」静默 30 分钟，避免频繁骚扰。
 */
const POLL_MS = 60_000
const SNOOZE_MS = 30 * 60_000

function currentBundleSrc(): string {
  const el = document.querySelector('script[src*="/umi."]')
  return el?.getAttribute('src') ?? ''
}

async function latestBundleSrc(): Promise<string | null> {
  const res = await fetch(`/index.html?t=${Date.now()}`, { cache: 'no-store' })
  if (!res.ok) return null
  const html = await res.text()
  const m = html.match(/<script[^>]+src="([^"]*\/umi\.[^"]*\.js)"/)
  return m ? m[1] : null
}

export default function VersionGuard() {
  const [stale, setStale] = useState(false)
  const snoozedUntilRef = useRef(0)

  useEffect(() => {
    const mine = currentBundleSrc()
    if (!mine) return
    let stopped = false
    const check = async () => {
      if (stopped || document.visibilityState !== 'visible') return
      if (Date.now() < snoozedUntilRef.current) return
      try {
        const latest = await latestBundleSrc()
        if (latest && latest !== mine) setStale(true)
      } catch {
        /* 网络抖动：本轮跳过 */
      }
    }
    void check()
    const timer = setInterval(check, POLL_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  if (!stale) return null
  return (
    <div
      style={{
        position: 'fixed',
        right: t.space.xxl,
        bottom: t.space.xxl,
        zIndex: 1000,
        maxWidth: 360,
        padding: t.space.lg,
        background: t.color.surface,
        border: `1px solid ${t.color.borderMuted}`,
        borderRadius: t.radius.lg,
        boxShadow: t.shadow.md,
        display: 'flex',
        flexDirection: 'column',
        gap: t.space.sm,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm }}>
        <Tag color="orange" style={{ marginInlineEnd: 0 }}>
          版本更新
        </Tag>
        <strong style={{ fontSize: t.font.md, color: t.color.text }}>系统已发布新版本</strong>
      </div>
      <div style={{ fontSize: t.font.sm, color: t.color.textMuted }}>
        当前页面运行的是旧版控制台资源，刷新即可体验最新功能与修复。
      </div>
      <div style={{ display: 'flex', gap: t.space.sm, justifyContent: 'flex-end' }}>
        <Button
          size="small"
          onClick={() => {
            snoozedUntilRef.current = Date.now() + SNOOZE_MS
            setStale(false)
          }}
        >
          稍后提醒
        </Button>
        <Button size="small" type="primary" onClick={() => window.location.reload()}>
          立即刷新
        </Button>
      </div>
    </div>
  )
}
