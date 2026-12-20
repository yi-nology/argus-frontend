/**
 * Approvals —— 修复审批工作台（v9.6.0 Master-Detail 重构）。
 * 左侧最近 PR 一键切换即查审批票；顶栏集成同 PR 视角横切条；
 * 保留 critical / high 逐票批准、带原因拒绝与 head 过期自动失效语义。
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { App, Button, Input, Modal, Popconfirm, Space, Table, Tag, Typography } from 'antd'
import { CheckOutlined, CloseOutlined, ReloadOutlined } from '@ant-design/icons'
import { api, errMsg, isApiError, type FindingRow, type FixTicket } from '../api/client'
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
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [batchBusy, setBatchBusy] = useState(false)

  const {
    data,
    loading,
    errorText,
    run: runQuery,
    reset: resetQuery,
  } = useApi(
    async (target: PRTarget) => {
      const [approvals, findingsRes] = await Promise.all([
        api.listFixApprovals({
          platform: target.platform,
          owner: target.owner,
          repo: target.repo,
          number: String(target.number),
        }),
        api
          .listFindings({
            platform: target.platform,
            owner: target.owner,
            repo: target.repo,
            limit: 200,
          })
          .catch(() => ({ findings: [] as FindingRow[] })),
      ])
      return { approvals, findings: findingsRes.findings ?? [] }
    },
    {
      manual: true,
      errorFallback: '查询审批单失败',
      onError: (e) => {
        if (isApiError(e) && e.status === 403) {
          setForbidden(true)
          message.warning('无业务裁定权限：当前账号不能查询或裁决审批单')
        }
      },
    },
  )

  const tickets = data?.approvals.tickets ?? []
  const findingByPrint = useMemo(() => {
    const map = new Map<string, FindingRow>()
    for (const f of data?.findings ?? []) {
      if (f.fingerprint) map.set(f.fingerprint, f)
    }
    return map
  }, [data?.findings])
  const pending =
    (data?.approvals.pending_count ?? 0) || tickets.filter((row) => row.status === 'pending').length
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
    setSelectedIds([])
    setRejecting(null)
    if (dir.selected && dir.selectedKey && canDecide) {
      query(dir.selected)
    } else {
      resetQuery()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dir.selectedKey, canDecide])

  const { run: decide, loading: deciding } = useApi(
    (id: string, decision: 'approved' | 'rejected', reason: string) =>
      api.decideFixApproval({ id, decision, reason }),
    {
      manual: true,
      onSuccess: (r, [, decision]) => {
        message.success(r.message || (decision === 'approved' ? '已批准' : '已拒绝'))
        setSelectedIds([])
        if (decision === 'rejected') {
          setRejecting(null)
        }
        query()
      },
      onError: (e) => message.error(errMsg(e, '裁决失败')),
    },
  )

  const handleBatchDecide = async (decision: 'approved' | 'rejected') => {
    if (selectedIds.length === 0) return
    setBatchBusy(true)
    try {
      const res = await api.batchDecideFixApprovals({ ids: selectedIds, decision })
      message.success(
        `批量${decision === 'approved' ? '批准' : '拒绝'}完成：成功 ${res.decided} 项${res.skipped ? `，跳过 ${res.skipped} 项` : ''}`,
      )
      setSelectedIds([])
      query()
    } catch (e) {
      message.error(errMsg(e, '批量裁决失败'))
    } finally {
      setBatchBusy(false)
    }
  }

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
              <span>高危修复审批清单</span>
              <Tag style={{ marginInlineEnd: 0 }}>共 {tickets.length} 项</Tag>
              {data?.approvals.head_sha && (
                <span className="mono meta-sm">提交 {data.approvals.head_sha.slice(0, 10)}</span>
              )}
            </Space>
          }
          extra={
            canDecide && selectedIds.length > 0 ? (
              <Space size={t.space.xs}>
                <span className="meta-sm">已选 {selectedIds.length} 项</span>
                <Popconfirm
                  title={`确认批量批准所选 ${selectedIds.length} 项修复？`}
                  okText="批量批准"
                  cancelText="取消"
                  onConfirm={() => void handleBatchDecide('approved')}
                >
                  <Button size="small" type="primary" loading={batchBusy} icon={<CheckOutlined />}>
                    批量批准
                  </Button>
                </Popconfirm>
                <Popconfirm
                  title={`确认批量拒绝所选 ${selectedIds.length} 项修复？`}
                  okText="批量拒绝"
                  okButtonProps={{ danger: true }}
                  cancelText="取消"
                  onConfirm={() => void handleBatchDecide('rejected')}
                >
                  <Button size="small" danger loading={batchBusy} icon={<CloseOutlined />}>
                    批量拒绝
                  </Button>
                </Popconfirm>
              </Space>
            ) : (
              <span className="meta-sm">请先核对问题上下文再批准，代码新提交后审批单自动过期</span>
            )
          }
        >
          <Table<FixTicket>
            rowKey="id"
            loading={loading}
            dataSource={tickets}
            scroll={{ x: 880 }}
            rowSelection={
              canDecide
                ? {
                    selectedRowKeys: selectedIds,
                    onChange: (keys) => setSelectedIds(keys.map(String)),
                    getCheckboxProps: (r) => ({ disabled: r.status !== 'pending' }),
                  }
                : undefined
            }
            expandable={{
              expandedRowRender: (r) => {
                const detail = r.print ? findingByPrint.get(r.print) : undefined
                return (
                  <div style={{ padding: t.space.sm }}>
                    <Typography.Paragraph style={{ marginBottom: t.space.xs }}>
                      <strong>问题描述：</strong>
                      {detail?.comment ||
                        '暂无关联审查意见文本，请前往「意见治理」或对应任务详情核对'}
                    </Typography.Paragraph>
                    <Space size={t.space.md} wrap className="mono meta-sm">
                      <span>
                        位置：{r.file || detail?.file || '—'}
                        {detail?.line ? `:${detail.line}` : ''}
                      </span>
                      {detail?.plugin ? <span>来源插件：{detail.plugin}</span> : null}
                      <span>审批单：{r.id}</span>
                      {r.print ? <span>意见指纹：{r.print}</span> : null}
                    </Space>
                  </div>
                )
              },
            }}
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
                title: '位置与问题摘要',
                dataIndex: 'file',
                render: (v: string, r) => {
                  const detail = r.print ? findingByPrint.get(r.print) : undefined
                  return (
                    <div>
                      <div className="mono t-sm file-loc">
                        {v || detail?.file || '—'}
                        {detail?.line ? `:${detail.line}` : ''}
                      </div>
                      <div className="meta-sm" style={{ marginTop: 2 }}>
                        {detail?.comment
                          ? detail.comment.slice(0, 120) + (detail.comment.length > 120 ? '…' : '')
                          : `指纹 ${r.print ? r.print.slice(0, 12) : r.id.slice(0, 12)}（展开核对）`}
                      </div>
                    </div>
                  )
                },
              },
              {
                title: '状态',
                dataIndex: 'status',
                width: 136,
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
                width: 145,
                render: (v: number) => <span className="mono t-xs">{fmtTime(v)}</span>,
              },
              {
                title: '操作',
                width: 160,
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
                        title="批准该高危修复？"
                        description="批准后允许进入受控推送流程；PR 产生新提交后本审批单自动失效。"
                        okText="批准"
                        cancelText="取消"
                        onConfirm={() => decide(ticket.id, 'approved', '工作台批准')}
                      >
                        <Button
                          size="small"
                          type="primary"
                          loading={deciding}
                          icon={<CheckOutlined />}
                        >
                          批准
                        </Button>
                      </Popconfirm>
                      <Button
                        size="small"
                        danger
                        disabled={deciding}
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
        title="拒绝修复审批单"
        okText="确认拒绝"
        okButtonProps={{ danger: true }}
        confirmLoading={deciding}
        cancelText="取消"
        onCancel={() => setRejecting(null)}
        onOk={() => {
          if (!rejecting) return
          // 仅在 onSuccess 内关闭弹窗：失败时保留弹窗并展示错误提示，避免用户输入与上下文丢失。
          void decide(rejecting.id, 'rejected', rejectReason.trim() || '工作台拒绝')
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
