/**
 * Merges —— 合并资格门工作台（v9.6.0 Master-Detail 重构）。
 * 左侧最近 PR 一键切换并自动执行资格检查；顶栏集成同 PR 视角横切条；
 * 主区聚焦 7 项资格门清单与「1. 预览候选 → 2. 确认合并 → 读回对账」受控写链。
 */
import { useCallback, useEffect, useState } from 'react'
import { Alert, App, Button, Col, Popconfirm, Row, Space, Spin, Tag, Typography } from 'antd'
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  MergeCellsOutlined,
  ReloadOutlined,
  SyncOutlined,
} from '@ant-design/icons'
import { api, errMsg, isApiError, type MergeEligibility } from '../api/client'
import { EmptyState, Panel, StatCard } from '../components/Widgets'
import { PermissionBanners, useCanDecide } from '../components/PermissionBanners'
import PRDirectoryPanel from '../components/workbench/PRDirectoryPanel'
import PRScopeTabs from '../components/workbench/PRScopeTabs'
import WorkbenchShell from '../components/workbench/WorkbenchShell'
import { PRHeaderTitle, usePRDirectory } from '../components/workbench/usePRDirectory'
import type { PRTarget } from '../components/workbench/types'
import { useApi } from '../hooks/useApi'
import { t } from '../theme/tokens'

export default function Merges() {
  const { message } = App.useApp()
  const canDecide = useCanDecide()
  const dir = usePRDirectory({ autoSelect: canDecide })

  const [elig, setElig] = useState<MergeEligibility | null>(null)
  const [op, setOp] = useState<{
    op_id?: string
    eligible?: boolean
    expected_remote_head?: string
  } | null>(null)
  const [forbidden, setForbidden] = useState(false)

  const {
    loading: checking,
    errorText,
    run: runCheck,
  } = useApi(
    (target: PRTarget) =>
      api.mergeEligibility({
        platform: target.platform,
        owner: target.owner,
        repo: target.repo,
        number: String(target.number),
      }),
    {
      manual: true,
      errorFallback: '资格检查失败',
      onSuccess: (r) => setElig(r.eligibility),
      onError: (e) => {
        setElig(null)
        if (isApiError(e) && e.status === 403) {
          setForbidden(true)
          message.warning('无业务裁定权限：需要 maintainer 角色')
        }
      },
    },
  )

  const checkErr = forbidden ? '' : errorText

  const check = useCallback(
    (target: PRTarget | null = dir.selected, preserveOp = false) => {
      if (!target || !canDecide) return
      setForbidden(false)
      if (!preserveOp) setOp(null)
      void runCheck(target)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dir.selected, canDecide],
  )

  useEffect(() => {
    if (dir.selected && dir.selectedKey && canDecide) {
      check(dir.selected)
    } else {
      setElig(null)
      setOp(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dir.selectedKey, canDecide])

  const { loading: previewing, run: runPreview } = useApi(
    () => {
      const s = dir.selected!
      return api.mergePreview({
        platform: s.platform,
        owner: s.owner,
        repo: s.repo,
        number: String(s.number),
      })
    },
    {
      manual: true,
      onSuccess: (r) => {
        setOp(r)
        setElig(r.eligibility)
        message.info(
          r.eligible
            ? `候选已创建（op ${r.op_id.slice(0, 10)}）`
            : `预检未通过：${r.reject_code || '资格门'}`,
        )
      },
      onError: (e) => message.error(errMsg(e, '预检失败')),
    },
  )

  const { loading: confirming, run: runConfirm } = useApi(
    (op_id: string, expected_remote_head: string) =>
      api.mergeConfirm({ op_id, expected_remote_head }),
    {
      manual: true,
      onSuccess: (r) => {
        message.info(`合并确认结果：${r.status}${r.message ? ` — ${r.message}` : ''}`)
        // 保留 op_id 以便 uncertain 态点击「状态对账」核对远端实际合并结果
        check(dir.selected, true)
      },
      onError: (e) => message.error(errMsg(e, '确认失败')),
    },
  )

  const { loading: reconciling, run: runReconcile } = useApi(
    (op_id: string) => api.mergeReconcile({ op_id }),
    {
      manual: true,
      onSuccess: (r) => message.info(`对账：${r.status} — ${r.message || ''}`),
      onError: (e) => message.error(errMsg(e, '对账失败')),
    },
  )

  const checks = elig?.checks ?? []
  const passedCount = checks.filter((c) => c.ok).length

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
          title="合并资格门"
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
          <PRHeaderTitle target={dir.selected} fallback="合并资格门" />
          {elig && (
            <span
              className={elig.eligible ? 'sev sev-success' : 'sev sev-danger'}
              style={{ flex: 'none' }}
            >
              {elig.eligible
                ? `可合并 ${passedCount}/${checks.length}`
                : `阻塞 ${passedCount}/${checks.length}`}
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
              loading={checking}
              onClick={() => check()}
            >
              重检
            </Button>
          )}
        </>
      }
    >
      <PermissionBanners canDecide={canDecide} forbidden={forbidden} />

      {checkErr && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: t.space.lg }}
          title="资格检查失败"
          description={checkErr}
          action={
            <Button size="small" onClick={() => check()}>
              重试
            </Button>
          }
        />
      )}

      {!dir.selected ? (
        <div className="panel">
          <EmptyState
            title="从左侧选择一个 PR 查看合并资格门"
            description="七项检查全部通过才允许合并；预览与确认绑定同一 head，head 变更后需重新预检。"
          />
        </div>
      ) : (
        <Spin spinning={checking}>
          {elig && (
            <>
              <Row gutter={[t.space.md, t.space.md]} style={{ marginBottom: t.space.lg }}>
                <Col xs={12} md={6}>
                  <StatCard
                    label="资格判定"
                    value={elig.eligible ? '可合并' : '不可合并'}
                    tone={elig.eligible ? 'success' : 'danger'}
                    hint={`通过 ${passedCount} / ${checks.length} 项检查`}
                  />
                </Col>
                <Col xs={12} md={6}>
                  <StatCard
                    label="阻断意见数"
                    value={elig.blocking_findings}
                    tone={elig.blocking_findings ? 'danger' : 'success'}
                    hint="critical / high 未关闭"
                  />
                </Col>
                <Col xs={12} md={6}>
                  <StatCard
                    label="CI 流水线"
                    value={
                      elig.ci_status === 'success'
                        ? '已通过'
                        : elig.ci_status === 'failed'
                          ? '未通过'
                          : elig.ci_status || '—'
                    }
                    tone={elig.ci_status === 'success' ? 'success' : 'attention'}
                    hint={`审查结论：${
                      elig.review_verdict === 'approve'
                        ? '通过'
                        : elig.review_verdict === 'request_changes'
                          ? '需修改'
                          : elig.review_verdict === 'comment'
                            ? '建议修改'
                            : elig.review_verdict || '—'
                    }`}
                  />
                </Col>
                <Col xs={12} md={6}>
                  <StatCard
                    label="绑定提交"
                    value={<span className="mono">{(elig.head_sha || '—').slice(0, 10)}</span>}
                    hint={`合并状态：${elig.merge_status === 'blocked' ? '受阻' : elig.merge_status || '—'}`}
                  />
                </Col>
              </Row>

              <Panel
                title="合入准入检查明细"
                extra={
                  <span className="meta-sm">
                    预览与确认锁定同一代码提交，期间有新推送将自动拦截
                  </span>
                }
                style={{ marginBottom: t.space.lg }}
              >
                {checks.map((c) => {
                  const CHECK_LABELS: Record<string, string> = {
                    review_verdict: '审查结论门禁',
                    blocking_findings: '高危阻断意见',
                    head_freshness: '审查版本时效',
                    ci_status: 'CI 流水线状态',
                    merge_conflicts: '分支冲突检查',
                  }
                  return (
                    <div key={c.code} className={`gate-row ${c.ok ? 'ok' : 'err'}`}>
                      <div className="code">
                        {c.ok ? (
                          <CheckCircleOutlined
                            style={{ color: t.color.success, marginRight: t.space.sm }}
                          />
                        ) : (
                          <CloseCircleOutlined
                            style={{ color: t.color.danger, marginRight: t.space.sm }}
                          />
                        )}
                        {CHECK_LABELS[c.code] || c.code}
                      </div>
                      <div className="msg">{c.message}</div>
                    </div>
                  )
                })}
              </Panel>

              <Panel
                title="受控合并操作"
                extra={
                  op?.op_id ? (
                    <Tag className="mono" style={{ marginInlineEnd: 0 }}>
                      预检单 {op.op_id.slice(0, 12)} · 提交{' '}
                      {(op.expected_remote_head || '').slice(0, 10)}
                    </Tag>
                  ) : null
                }
              >
                <Space wrap size={t.space.md}>
                  <Button
                    icon={<MergeCellsOutlined />}
                    disabled={!canDecide}
                    onClick={() => void runPreview()}
                    loading={previewing}
                  >
                    1. 预检并锁定版本
                  </Button>
                  <Popconfirm
                    title="确认合并该 PR？"
                    description="该操作不可撤销；服务端会再次复核资格门与当前代码提交。"
                    okText="确认合并"
                    okButtonProps={{ danger: true }}
                    cancelText="取消"
                    onConfirm={() => {
                      if (op?.op_id && op?.expected_remote_head) {
                        void runConfirm(op.op_id, op.expected_remote_head)
                      }
                    }}
                  >
                    <Button
                      type="primary"
                      danger
                      disabled={!canDecide || !op?.op_id || !op?.eligible}
                      loading={confirming}
                    >
                      2. 确认合并
                    </Button>
                  </Popconfirm>
                  <Button
                    icon={<SyncOutlined />}
                    disabled={!op?.op_id}
                    loading={reconciling}
                    onClick={() => {
                      if (op?.op_id) void runReconcile(op.op_id)
                    }}
                  >
                    远端状态对账
                  </Button>
                </Space>
                <Typography.Paragraph
                  className="meta-sm"
                  style={{ marginTop: t.space.sm, marginBottom: 0 }}
                >
                  先点击「1. 预检并锁定版本」生成本次合并凭证，所有门禁通过后解锁「2.
                  确认合并」；若网络异常结果不明，可点「远端状态对账」核实最终状态。
                </Typography.Paragraph>
              </Panel>
            </>
          )}
        </Spin>
      )}
    </WorkbenchShell>
  )
}
