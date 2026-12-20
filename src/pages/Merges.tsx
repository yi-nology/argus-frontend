/**
 * Merges —— 合并资格门工作台（v9.6.0 Master-Detail 重构 · v9.11.0 决策依据）。
 * 左侧最近 PR 一键切换并自动执行资格检查；顶栏集成同 PR 视角横切条；
 * 主区：①人工决策依据（审查意见 + 人工回复/处置 + 问答）②7 项资格门清单
 * ③「1. 预览候选 → 2. 确认合并 → 读回对账」受控写链。
 *
 * 产品语义：评论与人工回复（suppress/restore/ignore/QA）是人类辅助决策合并的
 * **重要依据**——先读依据，再看门禁，最后点合并。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert,
  App,
  Button,
  Col,
  Collapse,
  List,
  Popconfirm,
  Row,
  Space,
  Spin,
  Tag,
  Typography,
} from 'antd'
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  CommentOutlined,
  MergeCellsOutlined,
  ReloadOutlined,
  SyncOutlined,
  ToolOutlined,
} from '@ant-design/icons'
import {
  api,
  errMsg,
  isApiError,
  type MergeDecisionBasis,
  type MergeEligibility,
} from '../api/client'
import {
  EmptyState,
  EmptyHint,
  Panel,
  SeverityBadge,
  StatCard,
  VerdictBadge,
} from '../components/Widgets'
import { PermissionBanners, useCanDecide } from '../components/PermissionBanners'
import PRDirectoryPanel from '../components/workbench/PRDirectoryPanel'
import PRScopeTabs from '../components/workbench/PRScopeTabs'
import WorkbenchShell from '../components/workbench/WorkbenchShell'
import { PRHeaderTitle, usePRDirectory } from '../components/workbench/usePRDirectory'
import type { PRTarget } from '../components/workbench/types'
import { useApi } from '../hooks/useApi'
import { t } from '../theme/tokens'

/** 人工处置徽章（决策视角词表，与后端 human_disposition 对齐）。 */
function DispositionTag({ value }: { value: string }) {
  const map: Record<string, { text: string; color: string }> = {
    pending: { text: '待处理', color: 'orange' },
    suppressed: { text: '已标误报', color: 'green' },
    ignored: { text: '已忽略', color: 'default' },
    addressed: { text: '已修复', color: 'blue' },
    stale: { text: '待确认', color: 'gold' },
  }
  const m = map[value] || { text: value || '—', color: 'default' }
  return (
    <Tag color={m.color} style={{ marginInlineEnd: 0 }}>
      {m.text}
    </Tag>
  )
}

const SIGNAL_KIND: Record<string, string> = {
  suppress: '误报抑制',
  restore: '恢复上报',
  ignore: '明确忽略',
  qa: '问答回复',
}

function mergeTargetKey(target: PRTarget): string {
  return `${target.platform}/${target.owner}/${target.repo}#${target.number}`
}

export default function Merges() {
  const { message } = App.useApp()
  const canDecide = useCanDecide()
  // 决策依据对全部登录角色可读；列表自动选中不再绑 decide。
  const dir = usePRDirectory({ autoSelect: true })

  const [elig, setElig] = useState<MergeEligibility | null>(null)
  const [basis, setBasis] = useState<MergeDecisionBasis | null>(null)
  const [op, setOp] = useState<{
    op_id?: string
    eligible?: boolean
    expected_remote_head?: string
  } | null>(null)
  const [forbidden, setForbidden] = useState(false)
  const activeTargetKeyRef = useRef('')

  const {
    loading: checking,
    errorText,
    run: runCheck,
    reset: resetCheck,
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

  const {
    loading: basisLoading,
    run: runBasis,
    reset: resetBasis,
  } = useApi(
    (target: PRTarget) =>
      api.mergeDecisionBasis({
        platform: target.platform,
        owner: target.owner,
        repo: target.repo,
        number: String(target.number),
      }),
    {
      manual: true,
      errorFallback: '决策依据加载失败',
      onSuccess: (r) => setBasis(r),
      onError: () => setBasis(null),
    },
  )

  const checkErr = forbidden ? '' : errorText

  const check = useCallback(
    (target: PRTarget | null = dir.selected, preserveOp = false) => {
      if (!target) return
      activeTargetKeyRef.current = mergeTargetKey(target)
      setForbidden(false)
      if (!preserveOp) setOp(null)
      // 换 PR 先清旧值：useApi 是 last-good 快照，不清会把上个 PR 的
      // 资格/决策依据挂到新 PR 头上展示
      setElig(null)
      setBasis(null)
      resetCheck()
      resetBasis()
      void runCheck(target)
      void runBasis(target)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dir.selected],
  )

  const {
    loading: previewing,
    run: runPreview,
    reset: resetPreview,
  } = useApi(
    (target: PRTarget) =>
      api.mergePreview({
        platform: target.platform,
        owner: target.owner,
        repo: target.repo,
        number: String(target.number),
      }),
    {
      manual: true,
      onSuccess: (r, [target]) => {
        if (activeTargetKeyRef.current !== mergeTargetKey(target)) return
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

  const {
    loading: confirming,
    run: runConfirm,
    reset: resetConfirm,
  } = useApi(
    (op_id: string, expected_remote_head: string, _target: PRTarget) =>
      api.mergeConfirm({ op_id, expected_remote_head }),
    {
      manual: true,
      onSuccess: (r, [, , target]) => {
        if (activeTargetKeyRef.current !== mergeTargetKey(target)) return
        message.info(`合并确认结果：${r.status}${r.message ? ` — ${r.message}` : ''}`)
        // merged 终态清空 op 立即禁用二次确认；uncertain 保留 op_id 以便对账
        check(target, r.status !== 'merged')
      },
      onError: (e) => message.error(errMsg(e, '确认失败')),
    },
  )

  const {
    loading: reconciling,
    run: runReconcile,
    reset: resetReconcile,
  } = useApi((op_id: string, _target: PRTarget) => api.mergeReconcile({ op_id }), {
    manual: true,
    onSuccess: (r, [, target]) => {
      if (activeTargetKeyRef.current !== mergeTargetKey(target)) return
      message.info(`对账：${r.status} — ${r.message || ''}`)
      if (r.status === 'merged') {
        check(target, false)
      }
    },
    onError: (e) => message.error(errMsg(e, '对账失败')),
  })

  useEffect(() => {
    resetPreview()
    resetConfirm()
    resetReconcile()
    if (dir.selected && dir.selectedKey) {
      check(dir.selected)
    } else {
      activeTargetKeyRef.current = ''
      setElig(null)
      setBasis(null)
      setOp(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dir.selectedKey])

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
          disabled={false}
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
          {dir.selected && (
            <Button
              size="small"
              icon={<ReloadOutlined />}
              loading={checking || basisLoading}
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

              {/* 人工决策依据：评论/回复/意见处置 —— 合并前必读材料 */}
              <Panel
                title={
                  <span>
                    <ToolOutlined style={{ marginInlineEnd: 6 }} />
                    人工决策依据
                    {basis && (
                      <Tag
                        color={basis.counts.blocking_open > 0 ? 'red' : 'green'}
                        style={{ marginInlineStart: 8, marginInlineEnd: 0 }}
                      >
                        阻断 {basis.counts.blocking_open} · 已处置{' '}
                        {basis.counts.suppressed + basis.counts.ignored + basis.counts.addressed}
                      </Tag>
                    )}
                  </span>
                }
                extra={
                  <span className="meta-sm">
                    审查评论与人工回复（suppress / restore / 问答）是合并决策的重要依据
                    {basisLoading ? ' · 加载中…' : ''}
                  </span>
                }
                style={{ marginBottom: t.space.lg }}
              >
                {basis ? (
                  <>
                    <Alert
                      type={basis.counts.blocking_open > 0 ? 'warning' : 'info'}
                      showIcon
                      style={{ marginBottom: t.space.md }}
                      title={basis.counts.blocking_open > 0 ? '存在未处理高危意见' : '人工处置摘要'}
                      description={basis.advice}
                    />

                    <Row gutter={[t.space.sm, t.space.sm]} style={{ marginBottom: t.space.md }}>
                      <Col xs={8} md={4}>
                        <StatCard
                          label="待处理"
                          value={basis.counts.open}
                          tone={basis.counts.open ? 'attention' : 'success'}
                          hint="open 意见"
                        />
                      </Col>
                      <Col xs={8} md={4}>
                        <StatCard
                          label="已标误报"
                          value={basis.counts.suppressed}
                          tone="success"
                          hint="人工 suppress"
                        />
                      </Col>
                      <Col xs={8} md={4}>
                        <StatCard label="已忽略" value={basis.counts.ignored} hint="人工明确忽略" />
                      </Col>
                      <Col xs={8} md={4}>
                        <StatCard
                          label="已修复"
                          value={basis.counts.addressed}
                          tone="success"
                          hint="后续提交归因"
                        />
                      </Col>
                      <Col xs={8} md={4}>
                        <StatCard
                          label="待确认"
                          value={basis.counts.stale}
                          tone={basis.counts.stale ? 'attention' : 'default'}
                          hint="本轮未复现"
                        />
                      </Col>
                      <Col xs={8} md={4}>
                        <StatCard
                          label="审查结论"
                          value={<VerdictBadge verdict={basis.review_verdict} />}
                          hint={basis.review_task_id || '—'}
                        />
                      </Col>
                    </Row>

                    {basis.findings.length > 0 ? (
                      <Collapse
                        ghost
                        items={[
                          {
                            key: 'findings',
                            label: (
                              <span>
                                <CommentOutlined style={{ marginInlineEnd: 6 }} />
                                审查意见清单（{basis.findings.length} 条 · 按处置优先排序）
                              </span>
                            ),
                            children: (
                              <List
                                size="small"
                                dataSource={basis.findings}
                                renderItem={(f) => {
                                  const blocking =
                                    f.human_disposition === 'pending' &&
                                    (f.severity === 'critical' || f.severity === 'high')
                                  return (
                                    <List.Item
                                      style={{
                                        alignItems: 'flex-start',
                                        borderInlineStart: `3px solid ${
                                          blocking ? t.color.danger : t.color.borderMuted
                                        }`,
                                        paddingInlineStart: t.space.md,
                                        marginBottom: t.space.sm,
                                      }}
                                    >
                                      <Space align="start" size={t.space.md}>
                                        <div style={{ minWidth: 160 }}>
                                          <Space size={4} wrap>
                                            <SeverityBadge severity={f.severity} />
                                            <DispositionTag value={f.human_disposition} />
                                          </Space>
                                          <div
                                            className="mono meta-sm"
                                            style={{ marginTop: 4, wordBreak: 'break-all' }}
                                          >
                                            {f.file}:{f.line}
                                          </div>
                                          <div className="mono meta-sm">
                                            fp:{f.fingerprint.slice(0, 8)}
                                          </div>
                                        </div>
                                        <div style={{ flex: '1 1 auto' }}>
                                          <Typography.Paragraph style={{ marginBottom: 4 }}>
                                            {f.comment || '（无正文）'}
                                          </Typography.Paragraph>
                                          <Typography.Text type="secondary" className="meta-sm">
                                            {f.plugin ? `插件 ${f.plugin} · ` : ''}
                                            出现 {f.times_seen} 次
                                            {f.status === 'suppressed' ? ' · 已抑制上报' : ''}
                                            {f.staleness === 'stale' ? ' · 本轮未复现' : ''}
                                          </Typography.Text>
                                        </div>
                                      </Space>
                                    </List.Item>
                                  )
                                }}
                              />
                            ),
                          },
                          ...(basis.human_signals.length > 0
                            ? [
                                {
                                  key: 'signals',
                                  label: `人工回复与处置留痕（${basis.human_signals.length}）`,
                                  children: (
                                    <List
                                      size="small"
                                      dataSource={basis.human_signals}
                                      renderItem={(s, i) => (
                                        <List.Item key={`${s.kind}-${s.fingerprint || i}`}>
                                          <Space align="start" size={t.space.md}>
                                            <Tag style={{ marginInlineEnd: 0, minWidth: 72 }}>
                                              {SIGNAL_KIND[s.kind] || s.kind}
                                            </Tag>
                                            <Typography.Text>{s.summary}</Typography.Text>
                                          </Space>
                                        </List.Item>
                                      )}
                                    />
                                  ),
                                },
                              ]
                            : []),
                          ...(basis.qa_turns.length > 0
                            ? [
                                {
                                  key: 'qa',
                                  label: `评论区问答记录（${basis.qa_turns.length} 轮）`,
                                  children: (
                                    <List
                                      size="small"
                                      dataSource={basis.qa_turns}
                                      renderItem={(turn, i) => (
                                        <List.Item key={i} style={{ display: 'block' }}>
                                          <Typography.Text strong>
                                            问：{turn.question}
                                          </Typography.Text>
                                          <Typography.Paragraph
                                            type="secondary"
                                            className="meta-sm"
                                            style={{
                                              whiteSpace: 'pre-wrap',
                                              marginTop: 4,
                                              marginBottom: 0,
                                            }}
                                          >
                                            答：{turn.answer}
                                          </Typography.Paragraph>
                                        </List.Item>
                                      )}
                                    />
                                  ),
                                },
                              ]
                            : []),
                        ]}
                      />
                    ) : (
                      <EmptyHint description="该 PR 暂无审查意见记录" />
                    )}
                  </>
                ) : (
                  <EmptyHint
                    description={
                      basisLoading
                        ? '正在加载决策依据…'
                        : '暂无决策依据（选择 PR 后自动加载审查意见与人工处置）'
                    }
                  />
                )}
              </Panel>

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
                    disabled={!canDecide || !dir.selected}
                    onClick={() => {
                      if (dir.selected) void runPreview(dir.selected)
                    }}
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
                      if (op?.op_id && op?.expected_remote_head && dir.selected) {
                        void runConfirm(op.op_id, op.expected_remote_head, dir.selected)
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
                      if (op?.op_id && dir.selected) void runReconcile(op.op_id, dir.selected)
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
