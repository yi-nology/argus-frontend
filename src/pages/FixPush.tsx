/**
 * FixPush —— 受控推送工作台（v9.6.0 Master-Detail 重构）。
 * 左侧最近 PR 一键切换即自动预览就绪态；顶栏集成同 PR 视角横切条；
 * 保留「预览 → 高危审批 → 绑定 head 确认推送」完整安全闭环与结果回显。
 */
import { useCallback, useEffect, useState } from 'react'
import {
  Alert,
  App,
  Button,
  Col,
  Descriptions,
  Input,
  Popconfirm,
  Row,
  Space,
  Spin,
  Tag,
  Typography,
} from 'antd'
import {
  AuditOutlined,
  CheckCircleFilled,
  CheckCircleOutlined,
  CloseCircleFilled,
  ReloadOutlined,
  SendOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import { useNavigate } from '@umijs/max'
import { api, errMsg, isApiError, type FixPushPreview, type FixPushResult } from '../api/client'
import { EmptyState, Panel, StatCard } from '../components/Widgets'
import { PermissionBanners, useCanDecide } from '../components/PermissionBanners'
import PRDirectoryPanel from '../components/workbench/PRDirectoryPanel'
import PRScopeTabs from '../components/workbench/PRScopeTabs'
import WorkbenchShell from '../components/workbench/WorkbenchShell'
import { PRHeaderTitle, usePRDirectory } from '../components/workbench/usePRDirectory'
import type { PRTarget } from '../components/workbench/types'
import { scopeQuery } from '../hooks/useDeepLink'
import { useApi } from '../hooks/useApi'
import { t } from '../theme/tokens'

const OK_STATUS = new Set(['pushed', 'pr_created', 'cr_existed'])

const FIX_STATUS_LABELS: Record<string, string> = {
  await_approval: '待审批',
  patch_ready: '补丁就绪',
  pushed: '已推送',
  pr_created: '已建 PR',
  cr_existed: 'PR 已存在',
  failed: '失败',
}

type PreviewQuery = { platform: string; owner: string; repo: string; number: string }

const STEPS = [
  { title: '1. 预览就绪态', desc: '只读校验任务、当前 head 与待审批高危票，不写远端。' },
  { title: '2. 高危审批', desc: 'critical / high 逐票批准（maintainer），缺票不可推送。' },
  { title: '3. 确认推送', desc: '绑定 expected_remote_head；head 变更后拒绝，可读回对账。' },
]

export default function FixPush() {
  const { message } = App.useApp()
  const canDecide = useCanDecide()
  const nav = useNavigate()
  const dir = usePRDirectory({ autoSelect: canDecide })

  const [prev, setPrev] = useState<FixPushPreview | null>(null)
  const [result, setResult] = useState<FixPushResult | null>(null)
  const [forbidden, setForbidden] = useState(false)

  const {
    loading: previewing,
    errorText,
    run: runPreview,
  } = useApi(api.fixPushPreview, {
    manual: true,
    errorFallback: '预览失败',
    onSuccess: (r) => setPrev(r),
    onError: (e) => {
      setPrev(null)
      if (isApiError(e) && e.status === 403) {
        setForbidden(true)
        message.warning('无业务裁定权限：需要 maintainer 角色')
      }
    },
  })

  const previewErr = forbidden ? '' : errorText

  const doPreview = useCallback(
    (target: PRTarget | null = dir.selected) => {
      if (!target || !canDecide) return
      setForbidden(false)
      setResult(null)
      void runPreview({
        platform: target.platform,
        owner: target.owner,
        repo: target.repo,
        number: String(target.number),
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dir.selected, canDecide],
  )

  useEffect(() => {
    if (dir.selected && dir.selectedKey && canDecide) {
      doPreview(dir.selected)
    } else {
      setPrev(null)
      setResult(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dir.selectedKey, canDecide])

  const { loading: confirming, run: runConfirm } = useApi(
    (taskId: string, headSha: string, _q: PreviewQuery) =>
      api.fixPushConfirm({ task_id: taskId, expected_remote_head: headSha }),
    {
      manual: true,
      onSuccess: (r, [taskId, headSha, q]) => {
        setResult({
          status: r.status,
          message: r.message,
          task_id: taskId,
          head_sha: r.head_sha || headSha,
          fix_status: r.fix_status,
        })
        if (OK_STATUS.has(r.status)) {
          message.success(`推送完成：${r.status} — ${r.message}`)
        } else {
          message.warning(`未推送：${r.status} — ${r.message}`)
        }
        void api
          .fixPushPreview(q)
          .then(setPrev)
          .catch(() => setPrev(null))
      },
      onError: (e) => message.error(errMsg(e, '确认失败')),
    },
  )

  const busy = previewing || confirming
  const knownTaskId = prev?.task_id || dir.selectedItem?.taskId
  const knownHead = prev?.head_sha || dir.selectedItem?.headSha
  const confirmable = !!prev?.ready && prev.mode === 'confirm' && !!prev.task_id && !!prev.head_sha

  const checks = prev
    ? [
        { ok: !!knownTaskId, label: '任务存在' },
        { ok: !!knownHead, label: 'head 已绑定' },
        { ok: prev.mode === 'confirm', label: `推送模式 ${prev.mode || '—'}` },
        {
          ok: !!knownTaskId && (prev.pending_approvals ?? 0) === 0,
          label: `高危审批齐备（${prev.pending_approvals ?? 0} 待批）`,
        },
        { ok: prev.ready, label: '后端判定就绪' },
      ]
    : []

  const approvalsUrl = dir.selected
    ? `/approvals${scopeQuery(
        {
          platform: dir.selected.platform,
          owner: dir.selected.owner,
          repo: dir.selected.repo,
        },
        dir.selected.number,
      )}`
    : '/approvals'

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
          title="受控推送"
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
          <PRHeaderTitle target={dir.selected} fallback="受控推送" />
          {prev && (
            <span
              className={confirmable ? 'sev sev-success' : 'sev sev-attention'}
              style={{ flex: 'none' }}
            >
              {confirmable ? '可推送' : '不可推送'}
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
              loading={busy}
              onClick={() => doPreview()}
            >
              重新预览
            </Button>
          )}
        </>
      }
    >
      <PermissionBanners canDecide={canDecide} forbidden={forbidden} noun="推送" />

      {previewErr && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: t.space.lg }}
          title="预览就绪态失败"
          description={previewErr}
          action={
            <Button size="small" onClick={() => doPreview()}>
              重试
            </Button>
          }
        />
      )}

      {result && (
        <Panel
          bodyStyle={{ padding: t.space.md }}
          style={{ marginBottom: t.space.lg }}
          title={
            <Space>
              <span>推送结果</span>
              <Tag color={OK_STATUS.has(result.status) ? 'success' : 'warning'}>
                {result.status}
              </Tag>
            </Space>
          }
          extra={
            result.task_id && (
              <Button size="small" onClick={() => nav(`/tasks/${result.task_id}`)}>
                查看任务
              </Button>
            )
          }
        >
          <Space orientation="vertical" size={t.space.xs}>
            <Typography.Text>{result.message}</Typography.Text>
            <Typography.Text type="secondary" className="mono meta-sm">
              task {result.task_id || '—'} · head {(result.head_sha || '').slice(0, 16) || '—'} ·
              fix_status {result.fix_status || '—'}
            </Typography.Text>
          </Space>
        </Panel>
      )}

      {!dir.selected ? (
        <div className="panel">
          <EmptyState
            title="从左侧选择一个 PR 预览修复推送就绪态"
            description="预览 → 审批 → 确认三步受控写：确认前须高危审批票全部通过，并绑定当前 expected_remote_head。"
          />
        </div>
      ) : (
        <Spin spinning={busy}>
          {prev ? (
            <>
              <Row gutter={[t.space.md, t.space.md]} style={{ marginBottom: t.space.lg }}>
                <Col xs={12} md={6}>
                  <StatCard
                    label="就绪判定"
                    value={confirmable ? '可推送' : '暂不可推'}
                    tone={confirmable ? 'success' : 'attention'}
                    hint={`推送模式：${prev.mode || '—'}`}
                  />
                </Col>
                <Col xs={12} md={6}>
                  <StatCard
                    label="待审批高危票"
                    value={prev.pending_approvals ?? 0}
                    tone={prev.pending_approvals ? 'attention' : 'success'}
                    hint="全部批准方可推送"
                  />
                </Col>
                <Col xs={12} md={6}>
                  <StatCard
                    label="修复状态"
                    value={
                      prev.fix_status ? FIX_STATUS_LABELS[prev.fix_status] || prev.fix_status : '—'
                    }
                    hint={knownTaskId ? `task ${knownTaskId.slice(0, 12)}` : '无任务'}
                  />
                </Col>
                <Col xs={24} md={6}>
                  <StatCard
                    label="绑定 Head"
                    value={<span className="mono">{(knownHead || '—').slice(0, 10)}</span>}
                    hint="head 变更自动拒绝"
                  />
                </Col>
              </Row>

              <Panel
                title="就绪检查与确认"
                extra={
                  knownTaskId ? (
                    <Button size="small" type="link" onClick={() => nav(`/tasks/${knownTaskId}`)}>
                      查看任务详情
                    </Button>
                  ) : null
                }
                style={{ marginBottom: t.space.lg }}
              >
                <Space wrap size={[t.space.sm, t.space.sm]} style={{ marginBottom: t.space.lg }}>
                  {checks.map((c) => (
                    <Tag
                      key={c.label}
                      color={c.ok ? 'success' : 'error'}
                      icon={c.ok ? <CheckCircleFilled /> : <CloseCircleFilled />}
                      style={{ marginInlineEnd: 0 }}
                    >
                      {c.label}
                    </Tag>
                  ))}
                </Space>

                <Descriptions
                  size="small"
                  column={{ xs: 1, md: 2 }}
                  colon={false}
                  style={{ marginBottom: t.space.lg }}
                  items={[
                    {
                      key: 'task',
                      label: '任务 ID',
                      children: <span className="mono">{knownTaskId || '—'}</span>,
                    },
                    {
                      key: 'head',
                      label: '远端 Head',
                      children: (
                        <span className="mono">{(knownHead || '').slice(0, 16) || '—'}</span>
                      ),
                    },
                  ]}
                />

                <Alert
                  showIcon
                  type={confirmable ? 'success' : 'warning'}
                  icon={confirmable ? <CheckCircleOutlined /> : <WarningOutlined />}
                  title={confirmable ? '审批齐备，可确认推送' : '暂不可确认推送'}
                  description={prev.message}
                  action={
                    prev.pending_approvals > 0 ? (
                      <Button
                        size="small"
                        icon={<AuditOutlined />}
                        onClick={() => nav(approvalsUrl)}
                      >
                        去审批
                      </Button>
                    ) : undefined
                  }
                />

                {confirmable && (
                  <div style={{ marginTop: t.space.lg }}>
                    <Row gutter={[t.space.lg, t.space.md]}>
                      <Col xs={24} md={12}>
                        <div className="meta-sm" style={{ marginBottom: t.space.xs }}>
                          task_id（来自预览，只读）
                        </div>
                        <Input className="mono" readOnly value={prev.task_id} />
                      </Col>
                      <Col xs={24} md={12}>
                        <div className="meta-sm" style={{ marginBottom: t.space.xs }}>
                          expected_remote_head（来自预览，只读）
                        </div>
                        <Input className="mono" readOnly value={prev.head_sha} />
                      </Col>
                    </Row>
                    <Space style={{ marginTop: t.space.lg }} wrap>
                      <Popconfirm
                        title="确认推送？该操作不可撤销"
                        description="后端会再次校验审批票与 expected_remote_head；head 变更会拒绝。"
                        okText="确认推送"
                        okButtonProps={{ danger: true }}
                        cancelText="取消"
                        onConfirm={() => {
                          if (!prev.task_id || !prev.head_sha || !dir.selected) return
                          void runConfirm(prev.task_id, prev.head_sha, {
                            platform: dir.selected.platform,
                            owner: dir.selected.owner,
                            repo: dir.selected.repo,
                            number: String(dir.selected.number),
                          })
                        }}
                      >
                        <Button danger type="primary" icon={<SendOutlined />} loading={busy}>
                          确认推送
                        </Button>
                      </Popconfirm>
                      <span className="meta-sm">
                        推送目标为当前 head 对应的修复分支；失败会返回明确状态。
                      </span>
                    </Space>
                  </div>
                )}
              </Panel>

              <Row gutter={[t.space.md, t.space.md]}>
                {STEPS.map((s) => (
                  <Col xs={24} md={8} key={s.title}>
                    <Panel bodyStyle={{ padding: t.space.md }} style={{ height: '100%' }}>
                      <Typography.Text strong className="t-sm">
                        {s.title}
                      </Typography.Text>
                      <div className="meta-sm" style={{ marginTop: t.space.xs }}>
                        {s.desc}
                      </div>
                    </Panel>
                  </Col>
                ))}
              </Row>
            </>
          ) : null}
        </Spin>
      )}
    </WorkbenchShell>
  )
}
