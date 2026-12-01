/**
 * WorkbenchShell —— 全站统一的全高左右分栏工作台外壳（v9.6.0）。
 *
 * - 桌面端（>=768px）：左 276px 目录栏 + 右 52px 固定顶栏 + 独立滚动内容区；
 * - 移动端（<768px）：左栏自动转 Drawer，顶栏自动紧凑双行，零横向溢出。
 */
import type { ReactNode } from 'react'
import { Button, Drawer, Grid, Space } from 'antd'
import { ReloadOutlined, UnorderedListOutlined } from '@ant-design/icons'
import { t } from '../../theme/tokens'

export default function WorkbenchShell({
  siderTitle,
  siderTriggerLabel = '切换目标',
  siderOpen,
  onSiderOpenChange,
  onSiderRefresh,
  siderRefreshing,
  renderSider,
  headerLeft,
  headerRight,
  subbar,
  children,
}: {
  siderTitle: string
  siderTriggerLabel?: string
  siderOpen: boolean
  onSiderOpenChange: (open: boolean) => void
  onSiderRefresh?: () => void
  siderRefreshing?: boolean
  renderSider: (inDrawer: boolean) => ReactNode
  headerLeft: ReactNode
  headerRight?: ReactNode
  subbar?: ReactNode
  children: ReactNode
}) {
  const screens = Grid.useBreakpoint()
  const compact = screens.md === false

  return (
    <div className="wb-shell">
      {!compact && <aside className="wb-sider">{renderSider(false)}</aside>}

      <Drawer
        title={siderTitle}
        placement="left"
        open={compact && siderOpen}
        onClose={() => onSiderOpenChange(false)}
        size={300}
        extra={
          onSiderRefresh ? (
            <Button
              size="small"
              type="text"
              aria-label={`刷新${siderTitle}`}
              icon={<ReloadOutlined spin={siderRefreshing} />}
              onClick={onSiderRefresh}
            />
          ) : undefined
        }
        styles={{ body: { padding: 0, background: t.color.surface } }}
      >
        {renderSider(true)}
      </Drawer>

      <div className="wb-main">
        <header className={compact ? 'wb-header compact' : 'wb-header'}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: t.space.sm,
              flex: compact ? '1 1 100%' : '1 1 0',
              minWidth: 0,
              flexWrap: compact ? 'wrap' : 'nowrap',
            }}
          >
            {headerLeft}
          </div>
          <Space
            size={t.space.xs}
            wrap={compact}
            style={{ flex: compact ? '1 1 100%' : 'none', maxWidth: '100%' }}
          >
            {compact && (
              <Button
                size="small"
                icon={<UnorderedListOutlined />}
                onClick={() => onSiderOpenChange(true)}
              >
                {siderTriggerLabel}
              </Button>
            )}
            {headerRight}
          </Space>
        </header>

        {subbar && <div className="wb-subbar">{subbar}</div>}

        <div className="wb-scroll">
          <div className="wb-content">{children}</div>
        </div>
      </div>
    </div>
  )
}
