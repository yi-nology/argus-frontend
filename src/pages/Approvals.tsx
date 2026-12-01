/**
 * Approvals —— 修复审批工作台（v9.6.0 Master-Detail 重构）。
 * 左侧最近 PR 一键切换即查审批票；顶栏集成同 PR 视角横切条；
 * 保留 critical / high 逐票批准、带原因拒绝与 head 过期自动失效语义。
 */
import { useCallback, useEffect, useState } from 'react'
import { App, Button, Input, Modal, Popconfirm, Space, Table, Tag, Typography } from 'antd'
import { CheckOutlined, CloseOutlined, ReloadOutlined } from '@ant-design/icons'
import { api, errMsg, isApiError, type FixTicket } from '../api/client'
import { EmptyState, LoadError, Panel, SeverityBadge, StatusDot } from '../components/Widgets'
import { PermissionBanners, useCanDecide } from '../components/PermissionBanners'
import PRDirectoryPanel from '../components/workbench/PRDirectoryPanel'
import PRScopeTabs from '../components/workbench/PRScopeTabs'
import WorkbenchShell from '../components/workbench/WorkbenchShell'
import { PRHeaderTitle, usePRDirectory } from '../components/workbench/usePRDirectory'
import type { PRTarget } from '../components/workbench/types'
import { fmtTime } from '../constants/vocab'
import { useApi } from '../hooks/useApi'
import { t } from '../theme/tokens'

const STATUS_TEXT: Record<string, string> = {
  approved: '已批准',
  rejected: '已拒绝',
  stale: '已过期（head 变更）',
  pending: '待裁决',
}

export default function Approvals() {
  const { message } = App.useApp()
  const canDecide = useCanDecide()
  const dir = usePRDirectory({ autoSelect: canDecide })

  const [forbidden, setForbidden] = useState(false)
  const [rejecting, setRejecting] = useState<FixTicket | null>(null)
  const [rejectReason, setRejectReason] = useState('工作台拒绝')

  const {
    data,
    loading,
    errorText,
    run: runQuery,
    reset: resetQuery,
  } = useApi(
    (target: PRTarget) =>
      api.listFixApprovals({
        platform: target.platform,
        owner: target.owner,
        repo: target.repo,
        number: String(target.number),
      }),
    {
      manual: true,
      errorFallback: '查询审批票失败',
      onError: (e) => {
        if (isApiError(e) && e.status === 403) {
          setForbidden(true)
          message.warning('无业务裁定权限：当前账号不能查询/裁决审批票')
        }
      },
    },
  )

  const tickets = data?.tickets ?? []
  const pending =
    (data?.pending_count ?? 0) || tickets.filter((row) => row.status === 'pending').length
  const loadErr = forbidden ? '' : errorText

  const query = useCallback(
    (target: PRTarget | null = dir.selected) => {
      if (!target || !canDecide) return
      setForbidden(false)
      void runQuery(target)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dir.selected, canDecide],
  )

  useEffect(() => {
    if (dir.selected && dir.selectedKey && canDecide) {
      query(dir.selected)
    } else {
      resetQuery()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dir.selectedKey, canDecide])

  const { run: decide } = useApi(
    (id: string, decision: 'approved' | 'rejected', reason: string) =>
      api.decideFixApproval({ id, decision, reason }),
    {
      manual: true,
      onSuccess: (r, [, decision]) => {
        message.success(r.message || (decision === 'approved' ? '已批准' : '已拒绝'))
        query()
      },
      onError: (e) => message.error(errMsg(e, '裁决失败')),
    },
  )

  return (
    <WorkbenchShell
      siderTitle="最近 PR"
      siderTriggerLabel="PR 列表"
      siderOpen={dir.siderOpen}
      onSiderOpenChange={dir.setSiderOpen}
      onSiderRefresh={dir.refresh}
      siderRefreshing={dir.loading}
      renderSider={(inDrawer) => (
        <PRDirectoryPanel
          title="修复审批"
          items={dir.items}
          loading={dir.loading}
          selected={dir.selected}
          options={dir.options}
          disabled={!canDecide}
          onSelect={dir.select}
          onRefresh={dir.refresh}
          inDrawer={inDrawer}
        />
      )}
      headerLeft={
        <>
          <PRHeaderTitle target={dir.selected} fallback="修复审批" />
          {dir.selected && data && (
            <span
              className={pending > 0 ? 'sev sev-attention' : 'sev sev-success'}
              style={{ flex: 'none' }}
            >
              待裁决 {pending}
            </span>
          )}
        </>
      }
      headerRight={
        <>
          <PRScopeTabs target={dir.selected} />
          {dir.selected && canDecide && (
            <Button
              size="small"
              icon={<ReloadOutlined />}
              loading={loading}
              onClick={() => query()}
            >
              刷新
            </Button>
          )}
        </>
      }
    >
      <PermissionBanners canDecide={canDecide} forbidden={forbidden} />
      <LoadError error={loadErr} onRetry={() => query()} />

      {!dir.selected ? (
        <div className="panel">
          <EmptyState
            title="从左侧选择一个 PR 查看修复审批票"
            description="critical / high 级修复需要逐票批准；缺票视为未批准，head 变更后旧票自动过期。"
          />
        </div>
      ) : (
        <Panel
          title={
            <Space size={t.space.sm}>
              <span>审批票列表</span>
              <Tag style={{ marginInlineEnd: 0 }}>共 {tickets.length} 张</Tag>
              {data?.head_sha && (
                <span className="mono meta-sm">head {data.head_sha.slice(0, 10)}</span>
              )}
            </Space>
          }
          extra={<span className="meta-sm">每票批准后方可推送，head 变更自动过期</span>}
        >
          <Table<FixTicket>
            rowKey="id"
            loading={loading}
            dataSource={tickets}
            scroll={{ x: 760 }}
            pagination={{
              pageSize: 20,
              showSizeChanger: false,
              showTotal: (total) => `共 ${total} 条`,
            }}
            columns={[
              {
                title: '级别',
                dataIndex: 'severity',
                width: 78,
                render: (v: string) => <SeverityBadge severity={v} />,
              },
              {
                title: '文件',
                dataIndex: 'file',
                ellipsis: true,
                render: (v: string) => <span className="mono t-sm">{v || '—'}</span>,
              },
              {
                title: '票据 / 指纹',
                width: 150,
                render: (_, r) => (
                  <div>
                    <div className="mono t-xs">{r.id.slice(0, 14)}</div>
                    {r.print && <div className="mono meta-sm">{r.print.slice(0, 12)}</div>}
                  </div>
                ),
              },
              {
                title: '状态',
                dataIndex: 'status',
                width: 128,
                render: (s: string) => (
                  <Space size={t.space.xs}>
                    <StatusDot status={s} withLabel={false} />
                    <Tag style={{ marginInlineEnd: 0 }}>{STATUS_TEXT[s] || s}</Tag>
                  </Space>
                ),
              },
              {
                title: '创建时间',
                dataIndex: 'created_at',
                width: 132,
                render: (v: number) => <span className="mono t-xs">{fmtTime(v)}</span>,
              },
              {
                title: '操作',
                width: 152,
                render: (_, ticket) => {
                  if (ticket.status !== 'pending') {
                    return (
                      <span className="meta-sm">
                        {ticket.reason || STATUS_TEXT[ticket.status] || ticket.status}
                      </span>
                    )
                  }
                  if (!canDecide) {
                    return <span className="meta-sm">无裁定权限</span>
                  }
                  return (
                    <Space size={t.space.xs}>
                      <Popconfirm
                        title="批准该修复票？"
                        description="批准后该修复可进入受控推送；head 变更后本票自动过期。"
                        okText="批准"
                        cancelText="取消"
                        onConfirm={() => decide(ticket.id, 'approved', '工作台批准')}
                      >
                        <Button size="small" type="primary" icon={<CheckOutlined />}>
                          批准
                        </Button>
                      </Popconfirm>
                      <Button
                        size="small"
                        danger
                        icon={<CloseOutlined />}
                        onClick={() => {
                          setRejecting(ticket)
                          setRejectReason('工作台拒绝')
                        }}
                      >
                        拒绝
                      </Button>
                    </Space>
                  )
                },
              },
            ]}
          />
        </Panel>
      )}

      <Modal
        centered
        open={!!rejecting}
        title="拒绝修复票"
        okText="确认拒绝"
        okButtonProps={{ danger: true }}
        cancelText="取消"
        onCancel={() => setRejecting(null)}
        onOk={async () => {
          if (!rejecting) return
          await decide(rejecting.id, 'rejected', rejectReason.trim() || '工作台拒绝')
          setRejecting(null)
        }}
      >
        <Typography.Paragraph type="secondary" className="meta-sm">
          拒绝原因会记入审批票，可在票列表中回溯。
        </Typography.Paragraph>
        <Input
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          placeholder="拒绝原因"
          maxLength={200}
        />
      </Modal>
    </WorkbenchShell>
  )
}
