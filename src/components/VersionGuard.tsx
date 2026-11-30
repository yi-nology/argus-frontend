import { useEffect, useState } from 'react'
import { Button, Tag } from 'antd'
import { t } from '../theme/tokens'

/**
 * 前端版本守望：SPA 部署新 bundle 后，已打开的标签页不会自己更新——用户会
 * 一直跑旧代码（v8.6.5/v8.10.x 两次踩坑：「修复了怎么还在」）。这里以当前
 * 会话加载的 umi.<hash>.js 为锚点，轮询 index.html（no-store 破缓存）比对
 * hash：发现新版本就在页面上给出强制刷新提示卡。
 *
 * fail-silent：锚点找不到（形态变化/SSR/测试环境）或网络抖动时静默跳过，
 * 不影响业务页面。
 */
const POLL_MS = 60_000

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

  useEffect(() => {
    const mine = currentBundleSrc()
    if (!mine) return
    let stopped = false
    const check = async () => {
      // 后台标签页不轮询，回到前台（visibilitychange）立即补查一次。
      if (stopped || document.visibilityState !== 'visible') return
      try {
        const latest = await latestBundleSrc()
        if (latest && latest !== mine) setStale(true)
      } catch {
        /* 网络抖动：本轮跳过，下轮再试 */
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
        right: 24,
        bottom: 24,
        zIndex: 1000,
        maxWidth: 360,
        padding: t.space.lg,
        background: t.color.surface,
        border: `1px solid ${t.color.borderMuted}`,
        borderRadius: 10,
        boxShadow: '0 8px 28px rgba(15, 23, 42, 0.18)',
        display: 'flex',
        flexDirection: 'column',
        gap: t.space.sm,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm }}>
        <Tag color="orange" style={{ marginInlineEnd: 0 }}>
          版本更新
        </Tag>
        <strong style={{ fontSize: t.font.md, color: t.color.text }}>
          系统已发布新版本
        </strong>
      </div>
      <div style={{ fontSize: t.font.sm, color: t.color.textMuted }}>
        当前页面运行的是旧版前端，可能出现样式错乱或功能缺失。刷新后即可使用最新版。
      </div>
      <div style={{ display: 'flex', gap: t.space.sm, justifyContent: 'flex-end' }}>
        <Button size="small" onClick={() => setStale(false)}>
          稍后
        </Button>
        <Button size="small" type="primary" onClick={() => window.location.reload()}>
          立即刷新
          {''}
        </Button>
      </div>
    </div>
  )
}
