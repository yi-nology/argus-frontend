/**
 * PRScopeTabs —— 同 PR 跨工作台一键横切条（v9.6.0）。
 * 选中 PR 后可在「问答 / 意见 / 审批 / 合并门 / 推送」之间带着坐标无缝跳转，
 * 告别每次换治理视角重新选目标。
 */
import { useLocation, useNavigate } from '@umijs/max'
import { useAuth } from '../../auth/AuthContext'
import { scopeQuery } from '../../hooks/useDeepLink'
import type { PRTarget } from './types'

interface TabItem {
  path: string
  label: string
  decideOnly?: boolean
  repoOnly?: boolean
}

const TABS: TabItem[] = [
  { path: '/assistant', label: '问答' },
  { path: '/findings', label: '意见', repoOnly: true },
  { path: '/approvals', label: '审批', decideOnly: true },
  { path: '/merges', label: '合并门', decideOnly: true },
  { path: '/fix-push', label: '推送', decideOnly: true },
]

export default function PRScopeTabs({ target }: { target: PRTarget | null }) {
  const nav = useNavigate()
  const loc = useLocation()
  const { user, can } = useAuth()
  const canDecide = !user?.permissions || can('decide_review')

  if (!target) return null

  const visible = TABS.filter((item) => !item.decideOnly || canDecide)

  return (
    <nav className="wb-scope-tabs" aria-label="同 PR 视角切换">
      {visible.map((item) => {
        const active = loc.pathname === item.path
        const q = scopeQuery(
          { platform: target.platform, owner: target.owner, repo: target.repo },
          item.repoOnly ? undefined : target.number,
        )
        return (
          <button
            key={item.path}
            type="button"
            className={active ? 'wb-scope-tab active' : 'wb-scope-tab'}
            aria-current={active ? 'page' : undefined}
            onClick={() => {
              if (!active) nav(`${item.path}${q}`)
            }}
          >
            {item.label}
          </button>
        )
      })}
    </nav>
  )
}
