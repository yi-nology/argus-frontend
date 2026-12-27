// @vitest-environment jsdom
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { UsageCost } from '../../api/client'
import { CostQuotaView } from './CostQuotaView'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

window.matchMedia = vi.fn().mockImplementation((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  dispatchEvent: vi.fn(),
}))

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
;(globalThis as unknown as { ResizeObserver?: unknown }).ResizeObserver = ResizeObserverStub

const sample: UsageCost = {
  month: '2026-12',
  quota_budget: 1000,
  real_budget: 2000,
  quota_total: 370,
  real_total: 250,
  reserved_total: 340,
  cost_usd: 0.08,
  calls: 3,
  repos: [
    {
      platform: 'gitea',
      owner: 'acme',
      repo: 'app',
      tasks: 2,
      quota_tokens: 320,
      real_tokens: 250,
      reserved_tokens: 340,
      cost_usd: 0.08,
      calls: 3,
      quota_budget: 1000,
      real_budget: 2000,
    },
  ],
  bots: [
    {
      slug: 'go-review',
      tasks: 3,
      quota_tokens: 270,
      real_tokens: 225,
      reserved_tokens: 330,
      cost_usd: 0.0675,
      calls: 3,
    },
    {
      slug: '',
      tasks: 1,
      quota_tokens: 50,
      real_tokens: 0,
      reserved_tokens: 0,
      cost_usd: 0,
      calls: 0,
    },
  ],
  workflow_steps: [
    {
      workflow: 'wf-deep',
      workflow_version: 2,
      step: 'base',
      bot: 'go-review',
      runs: 1,
      completed: 1,
      failed: 0,
      skipped: 0,
      duration_ms: 1000,
      step_tokens_used: 60,
      step_cost_usd: 0.03,
      quota_tokens: 150,
      real_tokens: 75,
      reserved_tokens: 30,
      calls: 1,
    },
  ],
}

async function renderView(props: Partial<React.ComponentProps<typeof CostQuotaView>>) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  await act(async () => {
    root.render(
      <CostQuotaView
        data={undefined}
        loading={false}
        errorText=""
        month="2026-12"
        onMonthChange={() => {}}
        onRefresh={() => {}}
        {...props}
      />,
    )
  })
  return {
    el,
    text: () => el.textContent || '',
    unmount: async () => {
      await act(async () => root.unmount())
      el.remove()
    },
  }
}

describe('CostQuotaView', () => {
  it('renders KPI and repo/bot/workflow-step dimensions', async () => {
    const { text, unmount } = await renderView({ data: sample })
    const body = text()
    expect(body).toContain('成本与配额')
    expect(body).toContain('配额账 tokens（2026-12）')
    expect(body).toContain('370')
    expect(body).toContain('250')
    expect(body).toContain('340')
    expect(body).toContain('$0.0800')
    expect(body).toContain('gitea:acme/app')
    expect(body).toContain('go-review')
    expect(body).toContain('未归因')
    expect(body).toContain('wf-deep@v2')
    expect(body).toContain('完成 1 · 失败 0 · 跳过 0')
    expect(body).toContain('150 / 75 / 30')
    expect(body).toContain('1.0s')
    await unmount()
  })

  it('renders empty states for all three dimensions', async () => {
    const { text, unmount } = await renderView({
      data: { ...sample, repos: [], bots: [], workflow_steps: [] },
    })
    const body = text()
    expect(body).toContain('该月窗口内暂无仓库用量')
    expect(body).toContain('该月窗口内暂无 Bot 归因数据')
    expect(body).toContain('该月窗口内无工作流步骤数据')
    await unmount()
  })

  it('renders error state with retry without crashing', async () => {
    const { text, el, unmount } = await renderView({
      data: undefined,
      loading: false,
      errorText: '成本与配额加载失败',
    })
    const body = text()
    expect(body).toContain('成本与配额加载失败')
    expect(body.replace(/\s+/g, '')).toContain('重试')
    // 错误态下三维区域给空态，不误报数据。
    expect(body).toContain('该月窗口内暂无仓库用量')
    const retryBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      (b.textContent || '').replace(/\s+/g, '').includes('重试'),
    )
    expect(retryBtn).toBeTruthy()
    await unmount()
  })

  it('renders loading skeleton before first data', async () => {
    const { text, unmount } = await renderView({ data: undefined, loading: true })
    const body = text()
    expect(body).toContain('成本与配额')
    expect(body).not.toContain('该月窗口内暂无仓库用量')
    await unmount()
  })
})
