import { useState } from 'react'
import { Tag, Typography, Space, Button, Avatar, Dropdown, Drawer, Grid } from 'antd'
import {
  ControlOutlined,
  BarChartOutlined,
  RocketOutlined,
  SafetyCertificateOutlined,
  MergeCellsOutlined,
  SendOutlined,
  QuestionCircleOutlined,
  UserAddOutlined,
  IdcardOutlined,
  LogoutOutlined,
  PlusOutlined,
  BugOutlined,
  AppstoreOutlined,
  RobotOutlined,
  PartitionOutlined,
  ProfileOutlined,
  DashboardOutlined,
  MenuOutlined,
  CloudServerOutlined,
  TeamOutlined,
  AuditOutlined,
  BulbOutlined,
  DesktopOutlined,
} from '@ant-design/icons'
import { Link, Outlet, useLocation, useNavigate } from '@umijs/max'
import { useAuth } from '../auth/AuthContext'
import { t } from '../theme/tokens'
import { useThemePreference, type ThemePreference } from '../theme/useThemeMode'
import ErrorBoundary from './ErrorBoundary'
import VersionGuard from './VersionGuard'
import type { PermissionBits } from '../api/client'

const ROLE_DISPLAY: Record<string, string> = {
  admin: '管理员',
  maintainer: '代码审批人',
  operator: '任务发起员',
  auditor: '合规审计员',
  viewer: '只读成员',
  token: 'API 令牌',
}

const THEME_LABEL: Record<ThemePreference, string> = {
  system: '跟随系统',
  light: '浅色主题',
  dark: '深色主题',
}

/**
 * 侧栏导航：纯语义 nav + Umi Link，**不依赖 antd Menu**。
 * antd Menu 的 .ant-menu-title-content 是折叠态样式（width:0/opacity:0）的
 * 承载层，部分浏览器下整层不可见（图标在、文字消失），v8.6.4 与 v9.0.1 两轮
 * 折叠兜底均复发——导航是全站骨架，不再赌组件内部测量/折叠路径。这里是
 * ul/li/Link + token 显式样式：没有宽度测量、没有折叠态、没有 cssinjs 依赖，
 * 文字可见性只由本文件的样式决定。Link 保留真锚点（中键新开/右键复制）。
 */
interface NavItem {
  key: string
  icon: React.ReactNode
  label: string
  /** 可见所需权限（缺省=所有登录用户可见，与后端 read 档对齐）。 */
  perm?: keyof PermissionBits
  /** 导航分组。 */
  group: 'workspace' | 'review' | 'govern' | 'admin'
}

const NAV: NavItem[] = [
  { key: '/dashboard', icon: <DashboardOutlined />, label: '总览', group: 'workspace' },
  { key: '/quality', icon: <BarChartOutlined />, label: '质量运营', group: 'workspace' },
  { key: '/tasks', icon: <RocketOutlined />, label: '审查任务', group: 'review' },
  { key: '/assistant', icon: <QuestionCircleOutlined />, label: '审查问答', group: 'review' },
  { key: '/agents', icon: <AppstoreOutlined />, label: '插件能力', group: 'review' },
  { key: '/bots', icon: <RobotOutlined />, label: '审查 Bots', group: 'review' },
  { key: '/workflows', icon: <PartitionOutlined />, label: '审查工作流', group: 'review' },
  { key: '/profiles', icon: <ProfileOutlined />, label: '执行画像', group: 'review' },
  { key: '/policies', icon: <SafetyCertificateOutlined />, label: '审查策略', group: 'review' },
  { key: '/findings', icon: <BugOutlined />, label: '意见治理', group: 'govern' },
  // 治理三页对全部登录角色可见（决策依据可读）；写操作仍由服务端 decide_review 二次判定。
  // 此前 perm:decide_review 把 admin 整页藏掉——admin 看不到合并决策材料，易用性硬伤。
  {
    key: '/approvals',
    icon: <SafetyCertificateOutlined />,
    label: '修复审批',
    group: 'govern',
  },
  {
    key: '/merges',
    icon: <MergeCellsOutlined />,
    label: '合并资格门',
    group: 'govern',
  },
  {
    key: '/fix-push',
    icon: <SendOutlined />,
    label: '受控推送',
    group: 'govern',
  },
  { key: '/settings/repos', icon: <ControlOutlined />, label: '仓库设置', group: 'admin' },
  {
    key: '/invites',
    icon: <UserAddOutlined />,
    label: '成员与邀请',
    perm: 'manage_membership',
    group: 'admin',
  },
  {
    key: '/audit',
    icon: <AuditOutlined />,
    label: '审计日志',
    perm: 'read_audit',
    group: 'admin',
  },
  {
    key: '/settings/platforms',
    icon: <CloudServerOutlined />,
    label: '平台账户',
    perm: 'manage_instance',
    group: 'admin',
  },
  {
    key: '/settings/tenants',
    icon: <TeamOutlined />,
    label: '租户平台',
    perm: 'manage_instance',
    group: 'admin',
  },
  { key: '/me', icon: <IdcardOutlined />, label: '我的权限', group: 'admin' },
  { key: '/system', icon: <DesktopOutlined />, label: '系统信息', group: 'admin' },
]

const GROUP_LABELS: Record<NavItem['group'], string> = {
  workspace: '工作台',
  review: '审查',
  govern: '治理',
  admin: '管理',
}

interface NavGroup {
  group: NavItem['group']
  items: NavItem[]
}

/** 侧栏导航清单：分组标题 + Link 列表。当前项按路径最长前缀命中。 */
function NavList({
  groups,
  pathname,
  onNavigate,
}: {
  groups: NavGroup[]
  pathname: string
  onNavigate?: () => void
}) {
  return (
    <nav aria-label="全局导航">
      {groups.map(({ group, items }, gi) => (
        <div
          key={group}
          style={{ borderTop: gi === 0 ? 'none' : `1px solid ${t.color.borderMuted}` }}
        >
          <div
            className="meta-sm"
            style={{ padding: `${t.space.md}px ${t.space.md}px ${t.space.xs}px` }}
          >
            {GROUP_LABELS[group]}
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: `0 ${t.space.md}px` }}>
            {items.map((n) => {
              const active = pathname === n.key || pathname.startsWith(n.key + '/')
              return (
                <li key={n.key}>
                  <Link
                    to={n.key}
                    className={active ? undefined : 'nav-link'}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: t.space.sm,
                      height: 34,
                      marginBlock: 2,
                      paddingInline: t.space.md,
                      borderRadius: t.radius.md,
                      fontSize: t.font.md,
                      lineHeight: 1,
                      textDecoration: 'none',
                      fontWeight: active ? t.weight.medium : t.weight.regular,
                      color: active ? t.color.accent : t.color.textMuted,
                      background: active ? t.color.accentSubtle : 'transparent',
                    }}
                  >
                    <span
                      aria-hidden
                      style={{ display: 'inline-flex', fontSize: t.font.lg, flex: 'none' }}
                    >
                      {n.icon}
                    </span>
                    <span
                      style={{
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {n.label}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}

export default function AppLayout() {
  const nav = useNavigate()
  const loc = useLocation()
  const { user, logout, can } = useAuth()
  const { preference, cyclePreference } = useThemePreference()
  const screens = Grid.useBreakpoint()
  const compact = screens.md === false
  const [drawerOpen, setDrawerOpen] = useState(false)

  const visible = NAV.filter((n) => {
    if (!n.perm) return true
    if (!user?.permissions) return true
    return can(n.perm)
  })

  const navGroups: NavGroup[] = (['workspace', 'review', 'govern', 'admin'] as const).flatMap(
    (g) => {
      const group = visible.filter((n) => n.group === g)
      return group.length === 0 ? [] : [{ group: g, items: group }]
    },
  )

  const canCreateReview = !user?.permissions || can('request_review')

  // 主操作置顶（GitHub/Linear 同款）：导航未撑满时不再在底部留空洞
  const newTaskBtn = canCreateReview ? (
    <div style={{ padding: `${t.space.sm}px ${t.space.md}px ${t.space.md}px` }}>
      <button
        type="button"
        className="cta-card"
        onClick={() => {
          nav('/tasks?new=1')
          setDrawerOpen(false)
        }}
      >
        <span className="cta-icon" aria-hidden>
          <PlusOutlined />
        </span>
        <span style={{ minWidth: 0 }}>
          <div className="cta-title">发起审查</div>
          <div className="cta-desc">对 PR / MR 启动 AI 审查</div>
        </span>
      </button>
    </div>
  ) : null

  return (
    <div style={{ minHeight: '100vh', background: t.color.canvas }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: t.space.md,
          padding: compact ? `0 ${t.space.md}px` : `0 ${t.space.xxl}px`,
          background: t.color.surface,
          borderBottom: `1px solid ${t.color.borderMuted}`,
          position: 'sticky',
          top: 0,
          zIndex: 20,
          height: 56,
        }}
      >
        {compact && (
          <Button
            type="text"
            aria-label="打开导航"
            icon={<MenuOutlined style={{ fontSize: t.font.lg, color: t.color.text }} />}
            onClick={() => setDrawerOpen(true)}
            style={{ flex: '0 0 auto' }}
          />
        )}
        <Link
          to="/dashboard"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: t.space.sm,
            textDecoration: 'none',
            color: t.color.text,
          }}
        >
          <Typography.Text strong style={{ fontSize: t.font.lg, letterSpacing: 0.2 }}>
            Argus
          </Typography.Text>
          {!compact && <Tag style={{ marginInlineEnd: 0 }}>审查工作台</Tag>}
        </Link>
        <div style={{ flex: 1 }} />
        <Space size={t.space.sm}>
          {user?.tenant && !compact && (
            <Tag style={{ marginInlineEnd: 0 }}>租户：{user.tenant}</Tag>
          )}
          <Button
            size="small"
            type="text"
            icon={<BulbOutlined />}
            aria-label={`切换主题（当前：${THEME_LABEL[preference]}）`}
            onClick={cyclePreference}
          >
            {compact ? null : THEME_LABEL[preference]}
          </Button>
          {!compact && (
            <>
              <Tag color="blue">
                {ROLE_DISPLAY[user?.role || ''] || user?.role || user?.scope || '—'}
              </Tag>
              <Typography.Text type="secondary">{user?.username}</Typography.Text>
            </>
          )}
          <Dropdown
            menu={{
              items: [
                {
                  key: 'me',
                  icon: <IdcardOutlined />,
                  label: '个人权限与安全',
                  onClick: () => nav('/me'),
                },
                {
                  key: 'logout',
                  icon: <LogoutOutlined />,
                  label: '退出登录',
                  onClick: async () => {
                    await logout()
                    nav('/login')
                  },
                },
              ],
            }}
          >
            <Avatar
              style={{
                background: t.color.accent,
                cursor: 'pointer',
                color: t.color.surface,
                fontWeight: t.weight.semibold,
              }}
            >
              {(user?.username || 'U').slice(0, 1).toUpperCase()}
            </Avatar>
          </Dropdown>
        </Space>
      </header>

      <div style={{ display: 'flex', alignItems: 'stretch' }}>
        {!compact && (
          <aside
            style={{
              width: 232,
              minWidth: 232,
              flex: '0 0 232px',
              position: 'sticky',
              top: 56,
              alignSelf: 'flex-start',
              height: 'calc(100vh - 56px)',
              overflowY: 'auto',
              background: t.color.surface,
              borderRight: `1px solid ${t.color.borderMuted}`,
              padding: `${t.space.md}px 0 ${t.space.lg}px`,
            }}
          >
            {newTaskBtn}
            <NavList groups={navGroups} pathname={loc.pathname} />
          </aside>
        )}

        <Drawer
          placement="left"
          open={compact && drawerOpen}
          onClose={() => setDrawerOpen(false)}
          size={260}
          styles={{ body: { padding: 0, background: t.color.surface } }}
        >
          <div style={{ paddingTop: t.space.md }}>
            {newTaskBtn}
            <NavList
              groups={navGroups}
              pathname={loc.pathname}
              onNavigate={() => setDrawerOpen(false)}
            />
          </div>
        </Drawer>

        <main style={{ flex: 1, minWidth: 0, minHeight: 360 }}>
          <ErrorBoundary area="当前页面" key={loc.pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
      <VersionGuard />
    </div>
  )
}
