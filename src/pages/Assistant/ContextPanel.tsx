/**
 * ContextPanel —— 审查问答右栏：当前 PR 的审查事实底座（三张按需卡 + 可折叠）。
 *
 * 1. 审查结论卡（GET /ask/review）：裁决、完成时间、变更摘要、报告全文弹窗与任务详情外链；
 * 2. 高危与待处置意见卡（GET /findings）：按严重度排序展示本 PR open 意见，每条支持「带入追问」；
 * 3. 合并资格门卡（GET /merges/eligibility，仅 decide_review 权限可见）：总状态 + 检查项 + 未过项追问。
 */
import { useState } from 'react'
import { Button, Modal, Space, Spin, Tag, Tooltip, Typography } from 'antd'
import {
  BugOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ExportOutlined,
  FileTextOutlined,
  MenuUnfoldOutlined,
  MessageOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons'
import { useNavigate } from '@umijs/max'
import type { FindingRow, MergeEligibility } from '../../api/client'
import ReportMarkdown from '../../components/ReportMarkdown'
import { SeverityBadge, VerdictBadge } from '../../components/Widgets'
import { SEVERITY_ORDER, fmtTime } from '../../constants/vocab'
import { scopeQuery } from '../../hooks/useDeepLink'
import { t } from '../../theme/tokens'
import { buildFindingPrompt, type PRTarget } from './types'

export interface ReviewContextData {
  loading: boolean
  hasReview: boolean
  reviewMessage?: string
  taskId?: string
  verdict?: string
  finishedAt?: string
  changeSummary?: string
  report?: string
  findings: FindingRow[]
  eligibility: MergeEligibility | null
  eligibilityError?: string
}

function severityRank(sev?: string): number {
  const idx = SEVERITY_ORDER.indexOf(
    (sev || 'info').toLowerCase() as (typeof SEVERITY_ORDER)[number],
  )
  return idx >= 0 ? idx : SEVERITY_ORDER.length
}

export default function ContextPanel({
  target,
  ctx,
  canSeeMergeGate,
  onAskPrompt,
  onCollapse,
  showCollapseBtn = true,
  inDrawer = false,
}: {
  target: PRTarget | null
  ctx: ReviewContextData
  canSeeMergeGate: boolean
  onAskPrompt: (prompt: string) => void
  onCollapse?: () => void
  showCollapseBtn?: boolean
  inDrawer?: boolean
}) {
  const nav = useNavigate()
  const [reportOpen, setReportOpen] = useState(false)

  if (!target) {
    return (
      <div className="assistant-context-body">
        <div className="meta-sm" style={{ padding: t.space.md, textAlign: 'center' }}>
          选择 PR 后，这里将展示最新审查结论、高危意见与合并资格门。
        </div>
      </div>
    )
  }

  const prQuery = scopeQuery(
    { platform: target.platform, owner: target.owner, repo: target.repo },
    target.number,
  )

  const sortedFindings = [...ctx.findings].sort(
    (a, b) => severityRank(a.severity) - severityRank(b.severity),
  )
  const shownFindings = sortedFindings.slice(0, 8)
  const checks = ctx.eligibility?.checks ?? []
  const passedCount = checks.filter((c) => c.ok).length

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {!inDrawer && (
        <div className="assistant-panel-head">
          <Typography.Text strong className="t-sm" style={{ flex: 1 }}>
            审查上下文
          </Typography.Text>
          {showCollapseBtn && onCollapse && (
            <Tooltip title="收起上下文面板">
              <Button
                size="small"
                type="text"
                aria-label="收起上下文面板"
                icon={<MenuUnfoldOutlined />}
                onClick={onCollapse}
              />
            </Tooltip>
          )}
        </div>
      )}

      <div className="assistant-context-body">
        {ctx.loading ? (
          <div style={{ textAlign: 'center', padding: t.space.xxl }}>
            <Spin size="small" />
          </div>
        ) : (
          <>
            {/* 1. 审查结论卡 */}
            <section className="assistant-ctx-card">
              <div className="assistant-ctx-card-head">
                <FileTextOutlined style={{ color: t.color.textMuted }} />
                <span className="t-sm t-semibold" style={{ flex: 1 }}>
                  审查结论
                </span>
                {ctx.hasReview && ctx.verdict && <VerdictBadge verdict={ctx.verdict} />}
              </div>
              <div className="assistant-ctx-card-body">
                {ctx.hasReview ? (
                  <Space orientation="vertical" size={t.space.sm} style={{ width: '100%' }}>
                    {ctx.finishedAt && (
                      <div className="meta-sm">
                        最近完成：<span className="num">{fmtTime(ctx.finishedAt)}</span>
                      </div>
                    )}
                    {ctx.changeSummary && (
                      <div className="t-xs" style={{ color: t.color.textMuted, lineHeight: 1.55 }}>
                        {ctx.changeSummary}
                      </div>
                    )}
                    <Space wrap size={t.space.xs}>
                      {ctx.report && (
                        <Button size="small" onClick={() => setReportOpen(true)}>
                          查看报告全文
                        </Button>
                      )}
                      {ctx.taskId && (
                        <Button
                          size="small"
                          type="link"
                          icon={<ExportOutlined />}
                          onClick={() => nav(`/tasks/${encodeURIComponent(ctx.taskId!)}`)}
                        >
                          任务详情
                        </Button>
                      )}
                      {ctx.taskId && (
                        <Button
                          size="small"
                          type="link"
                          icon={<ExportOutlined />}
                          onClick={() =>
                            nav(
                              '/repos/map?' +
                                new URLSearchParams({
                                  platform: target.platform,
                                  owner: target.owner,
                                  repo: target.repo,
                                }).toString(),
                            )
                          }
                        >
                          仓库代码地图
                        </Button>
                      )}
                    </Space>
                  </Space>
                ) : (
                  <Space orientation="vertical" size={t.space.sm} style={{ width: '100%' }}>
                    <div className="meta-sm">
                      {ctx.reviewMessage ||
                        '该 PR 尚无已完成审查报告，仍可基于 Diff 与代码直接提问。'}
                    </div>
                    <Button
                      size="small"
                      type="link"
                      style={{ paddingInline: 0 }}
                      icon={<ExportOutlined />}
                      onClick={() => nav(`/tasks${prQuery}`)}
                    >
                      前往发起审查
                    </Button>
                  </Space>
                )}
              </div>
            </section>

            {/* 2. 高危与待处置意见卡 */}
            <section className="assistant-ctx-card">
              <div className="assistant-ctx-card-head">
                <BugOutlined style={{ color: t.color.textMuted }} />
                <span className="t-sm t-semibold" style={{ flex: 1 }}>
                  待处置意见
                </span>
                <Tag style={{ marginInlineEnd: 0 }}>{sortedFindings.length}</Tag>
              </div>
              <div className="assistant-ctx-card-body">
                {shownFindings.length === 0 ? (
                  <div className="meta-sm">当前 PR 无未关闭意见。</div>
                ) : (
                  <div>
                    {shownFindings.map((f) => (
                      <div key={f.fingerprint} className="assistant-finding-row">
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: t.space.xs,
                          }}
                        >
                          <SeverityBadge severity={f.severity} />
                          <Button
                            size="small"
                            type="link"
                            icon={<MessageOutlined />}
                            style={{ paddingInline: 4 }}
                            onClick={() => onAskPrompt(buildFindingPrompt(f))}
                          >
                            追问
                          </Button>
                        </div>
                        {f.file && (
                          <div
                            className="mono t-xs"
                            title={`${f.file}${f.line ? `:${f.line}` : ''}`}
                            style={{
                              color: t.color.text,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {f.file}
                            {f.line ? `:${f.line}` : ''}
                          </div>
                        )}
                        {f.comment && (
                          <div
                            className="meta-sm"
                            style={{
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                            }}
                          >
                            {f.comment}
                          </div>
                        )}
                      </div>
                    ))}
                    {sortedFindings.length > shownFindings.length && (
                      <div className="meta-sm" style={{ marginTop: t.space.xs }}>
                        其余 {sortedFindings.length - shownFindings.length} 条请在意见治理页查看
                      </div>
                    )}
                    <Button
                      size="small"
                      type="link"
                      style={{ paddingInline: 0, marginTop: t.space.xs }}
                      icon={<ExportOutlined />}
                      onClick={() => nav(`/findings${prQuery}`)}
                    >
                      去意见治理
                    </Button>
                  </div>
                )}
              </div>
            </section>

            {/* 3. 合并资格门卡（仅 decide_review 权限） */}
            {canSeeMergeGate && (
              <section className="assistant-ctx-card">
                <div className="assistant-ctx-card-head">
                  <SafetyCertificateOutlined style={{ color: t.color.textMuted }} />
                  <span className="t-sm t-semibold" style={{ flex: 1 }}>
                    合并资格门
                  </span>
                  {ctx.eligibility && (
                    <span
                      className={`sev ${ctx.eligibility.eligible ? 'sev-success' : 'sev-danger'}`}
                    >
                      {ctx.eligibility.eligible
                        ? `可合并 ${passedCount}/${checks.length}`
                        : `阻塞 ${passedCount}/${checks.length}`}
                    </span>
                  )}
                </div>
                <div className="assistant-ctx-card-body">
                  {ctx.eligibility ? (
                    <Space orientation="vertical" size={t.space.xs} style={{ width: '100%' }}>
                      {checks.map((ck) => (
                        <div
                          key={ck.code}
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: t.space.xs,
                            fontSize: t.font.xs,
                          }}
                        >
                          {ck.ok ? (
                            <CheckCircleOutlined
                              style={{ color: t.color.success, marginTop: 2, flex: 'none' }}
                            />
                          ) : (
                            <CloseCircleOutlined
                              style={{ color: t.color.danger, marginTop: 2, flex: 'none' }}
                            />
                          )}
                          <span style={{ flex: 1, minWidth: 0, color: t.color.text }}>
                            {ck.message || ck.code}
                          </span>
                          {!ck.ok && (
                            <Button
                              size="small"
                              type="link"
                              style={{ paddingInline: 2, height: 'auto' }}
                              onClick={() =>
                                onAskPrompt(
                                  `合并资格门检查项「${ck.code}（${ck.message}）」未通过，原因是什么？需要完成哪些修改才能通过？`,
                                )
                              }
                            >
                              问原因
                            </Button>
                          )}
                        </div>
                      ))}
                      <Button
                        size="small"
                        type="link"
                        style={{ paddingInline: 0, marginTop: t.space.xs }}
                        icon={<ExportOutlined />}
                        onClick={() => nav(`/merges${prQuery}`)}
                      >
                        前往合并门
                      </Button>
                    </Space>
                  ) : (
                    <div className="meta-sm">
                      {ctx.eligibilityError || '暂无法获取合并资格门状态'}
                    </div>
                  )}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      <Modal
        centered
        title={`审查报告全文 · ${target.platform}/${target.owner}/${target.repo}#${target.number}`}
        open={reportOpen}
        onCancel={() => setReportOpen(false)}
        footer={null}
        width={900}
      >
        <div className="report-md" style={{ maxHeight: '72vh' }}>
          <ReportMarkdown>{ctx.report || ''}</ReportMarkdown>
        </div>
      </Modal>
    </div>
  )
}
