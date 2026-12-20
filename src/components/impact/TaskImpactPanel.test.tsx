// @vitest-environment jsdom
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { TaskImpactPanel } from './TaskImpactPanel'

const getTaskImpactMock = vi.fn()

vi.mock('@umijs/max', () => ({
  useNavigate: () => vi.fn(),
}))

vi.mock('../../api/client', () => ({
  api: {
    getTaskImpact: (...args: unknown[]) => getTaskImpactMock(...args),
    exportTaskImpactIR: vi.fn(),
  },
  errMsg: (_e: unknown, fallback: string) => fallback,
  isApiError: (e: unknown) => Boolean((e as { status?: number })?.status),
}))

vi.mock('../impact/ImpactGraph', () => ({
  default: () => <div data-testid="impact-graph">ok</div>,
}))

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

describe('TaskImpactPanel', () => {
  it('hides silently on 404 and exposes error + retry on non-404 error', async () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)

    getTaskImpactMock.mockRejectedValueOnce({ status: 404, message: 'not found' })
    await act(async () => {
      root.render(<TaskImpactPanel taskId="t-1" />)
    })
    expect(el.textContent).toBe('')

    getTaskImpactMock.mockRejectedValueOnce({ status: 500, message: 'boom' })
    await act(async () => {
      root.render(<TaskImpactPanel taskId="t-2" />)
    })
    expect(el.textContent).toContain('影响面加载失败')
    expect(el.textContent).toContain('重试')

    await act(async () => root.unmount())
    el.remove()
  })
})
