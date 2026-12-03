import { useState } from 'react'
import {
  App,
  Button,
  Popconfirm,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  type TableColumnsType,
} from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import { api, errMsg, type TenantPlatformRow } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import { Panel } from '../components/Widgets'
import { t } from '../theme/tokens'
import { platformLabel } from '../constants/vocab'

/**
 * 租户平台准入矩阵（v9.7.0）。
 *
 * 语义：平台凭据是实例级（平台账户页）；本页只控制"哪个租户能用哪个已装配
 * 平台"。优先级 profile 强制 > 显式开关 > 基线快照（已装配默认开、新平台默认关）。
 */
export default function TenantPlatforms() {
  const { message } = App.useApp()
  const { user, can } = useAuth()
  const allowed = !user?.permissions || can('manage_instance')
  const [busy, setBusy] = useState('')

  const { data, loading, errorText, refresh } = useApi(
    async () => {
      if (!allowed) return null
      return api.tenantPlatformMatrix()
    },
    { refreshDeps: [allowed], errorFallback: '租户平台矩阵加载失败' },
  )

  const platforms = data?.platforms ?? []
  const baseline = new Set(data?.baseline ?? [])
  const baselineCaptured = data?.baseline_captured ?? false
  const tenants = data?.tenants ?? []

  const keyOf = (tenant: string, platform: string) => `${tenant}/${platform}`

  const toggle = async (tenant: string, platform: string, enabled: boolean) => {
    setBusy(keyOf(tenant, platform))
    try {
      await api.setTenantPlatform(tenant, platform, enabled)
      message.success(`${tenant} · ${platformLabel(platform)}：${enabled ? '已启用' : '已禁用'}`)
      await refresh()
    } catch (e) {
      message.error(errMsg(e, '开关写入失败'))
    } finally {
      setBusy('')
    }
  }

  const reset = async (tenant: string, platform: string) => {
    setBusy(keyOf(tenant, platform))
    try {
      await api.resetTenantPlatform(tenant, platform)
      message.success(`${tenant} · ${platformLabel(platform)}：已恢复基线默认`)
      await refresh()
    } catch (e) {
      message.error(errMsg(e, '恢复默认失败'))
    } finally {
      setBusy('')
    }
  }

  const columns: TableColumnsType<TenantPlatformRow> = [
    {
      title: '租户',
      dataIndex: 'id',
      key: 'id',
      fixed: 'left',
      width: 220,
      render: (id: string, row) => (
        <Space orientation="vertical" size={0}>
          <Typography.Text strong>{id}</Typography.Text>
          {row.profile_platforms && row.profile_platforms.length > 0 && (
            <Typography.Text type="secondary" style={{ fontSize: t.font.xs }}>
              profile 覆盖：{row.profile_platforms.map((p) => platformLabel(p)).join(' / ')}
            </Typography.Text>
          )}
        </Space>
      ),
    },
    ...platforms.map((p) => ({
      title: (
        <Space orientation="vertical" size={0}>
          <span>{platformLabel(p)}</span>
          <Typography.Text type="secondary" style={{ fontSize: t.font.xs }}>
            {baseline.has(p) ? '基线默认开' : '新平台默认关'}
          </Typography.Text>
        </Space>
      ),
      key: p,
      width: 150,
      render: (_: unknown, row: TenantPlatformRow) => {
        const cell = row.cells?.[p]
        if (!cell) return <Typography.Text type="secondary">—</Typography.Text>
        const tip = cell.forced
          ? 'profile 显式配置了该平台凭据，强制启用（开关不可改）'
          : cell.explicit
            ? '显式开关（可恢复基线默认）'
            : '跟随基线快照'
        return (
          <Space size={t.space.xs}>
            <Popconfirm
              title={`确认${cell.enabled ? '关闭' : '启用'}租户「${row.id}」对 ${platformLabel(p)} 的接入？`}
              description={
                cell.enabled
                  ? '关闭后该租户将立即停止接收该平台的审查任务与拉取操作。'
                  : '启用后该租户可使用该已配置的代码平台发起审查。'
              }
              okText={cell.enabled ? '确认关闭' : '确认启用'}
              okButtonProps={{ danger: cell.enabled }}
              cancelText="取消"
              disabled={cell.forced || busy === keyOf(row.id, p)}
              onConfirm={() => void toggle(row.id, p, !cell.enabled)}
            >
              <span>
                <Tooltip title={tip}>
                  <Switch
                    size="small"
                    checked={cell.enabled}
                    disabled={cell.forced || busy === keyOf(row.id, p)}
                  />
                </Tooltip>
              </span>
            </Popconfirm>
            {cell.forced && <Tag>配置锁定</Tag>}
            {cell.explicit && !cell.forced && (
              <Popconfirm
                title={`恢复租户「${row.id}」的 ${platformLabel(p)} 为默认策略？`}
                okText="确认恢复"
                cancelText="取消"
                onConfirm={() => void reset(row.id, p)}
              >
                <Button size="small" type="link" loading={busy === keyOf(row.id, p)}>
                  恢复
                </Button>
              </Popconfirm>
            )}
          </Space>
        )
      },
    })),
  ]

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Typography.Title level={3} className="page-title">
            租户平台
          </Typography.Title>
          <Typography.Paragraph className="page-sub">
            控制每个租户可用的已装配平台（凭据在「平台账户」页统一维护，实例级共享）。
            优先级：profile 显式凭据（强制启用）&gt; 本页显式开关 &gt; 基线快照；
            {baselineCaptured
              ? `基线为升级/首启时刻的已装配平台（${data?.baseline?.map((p) => platformLabel(p)).join(' / ') || '空'}），之后新增平台默认关闭。`
              : '基线尚未捕获，当前按旧语义全部启用。'}
          </Typography.Paragraph>
        </div>
        {allowed && (
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void refresh()}>
            刷新
          </Button>
        )}
      </div>

      {!allowed ? (
        <Panel>
          <Typography.Text type="warning">仅 admin 角色可管理租户平台准入。</Typography.Text>
        </Panel>
      ) : (
        <>
          {errorText && (
            <Panel>
              <Typography.Text type="warning">{errorText}</Typography.Text>
            </Panel>
          )}
          {platforms.length === 0 && !loading ? (
            <Panel>
              <Typography.Text type="secondary">
                暂无已装配平台。先在「平台账户」页添加账户，或在 env 配置 ARGUS_&lt;平台&gt;_*。
              </Typography.Text>
            </Panel>
          ) : (
            <Table
              rowKey="id"
              size="middle"
              loading={loading}
              columns={columns}
              dataSource={tenants}
              pagination={false}
              scroll={{ x: 'max-content' }}
              locale={{ emptyText: '暂无已知租户' }}
            />
          )}
        </>
      )}
    </div>
  )
}
