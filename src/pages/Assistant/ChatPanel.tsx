/**
 * ChatPanel —— 审查问答中栏：全高独立滚动对话流 + 取证折叠 + 流式停止 + 动态快捷提问。
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Avatar,
  Button,
  Input,
  Popconfirm,
  Space,
  Spin,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import {
  ArrowUpOutlined,
  CheckOutlined,
  CopyOutlined,
  DeleteOutlined,
  InfoCircleOutlined,
  MenuOutlined,
  PauseCircleOutlined,
  ReloadOutlined,
  SendOutlined,
  UnorderedListOutlined,
  UserOutlined,
} from '@ant-design/icons'
import ReportMarkdown from '../../components/ReportMarkdown'
import { VerdictBadge } from '../../components/Widgets'
import { platformLabel } from '../../constants/vocab'
import { copyToClipboard } from '../../hooks/useClipboard'
import { t } from '../../theme/tokens'
import TraceBlock from './TraceBlock'
import type { ReviewContextData } from './ContextPanel'
import type { ChatMessage, PRTarget } from './types'

interface PromptCard {
  key: string
  title: string
  desc: string
  question: string
}

function buildSuggestions(ctx: ReviewContextData): PromptCard[] {
  const criticalOrHigh = ctx.findings.filter((f) => {
    const sev = (f.severity || '').toLowerCase()
    return sev === 'critical' || sev === 'high'
  })
  const firstUrgent = criticalOrHigh[0]

  const firstCard: PromptCard = firstUrgent
    ? {
        key: 'urgent',
        title: `解读 ${criticalOrHigh.length} 条高危意见`,
        desc: firstUrgent.file
          ? `含 ${firstUrgent.file}${firstUrgent.line ? `:${firstUrgent.line}` : ''} 等阻塞项`
          : '定位根因、触发路径与修复方案',
        question: '请汇总这个 PR 所有 critical / high 级高危意见，逐条说明根因和具体修复建议。',
      }
    : {
        key: 'risk',
        title: '核心风险有哪些？',
        desc: '汇总高危缺陷、边界条件与潜在回归点',
        question: '这个 PR 有哪些高危问题或潜在风险点？请引用 file:line 说明。',
      }

  const mergeCard: PromptCard = {
    key: 'merge',
    title: '现在能合并吗？',
    desc:
      ctx.eligibility && !ctx.eligibility.eligible
        ? `资格门有 ${ctx.eligibility.checks.filter((c) => !c.ok).length} 项未通过`
        : '核对合入条件、阻塞项与遗留动作',
    question: '综合审查结论与待处置项，这个 PR 现在能合并吗？如果不能，最小必改清单是什么？',
  }

  const reqCard: PromptCard = {
    key: 'impact',
    title: '影响面与需求复核',
    desc: '梳理核心变更链、调用方与验收项核对',
    question: '这个 PR 的主要改动影响面和需求复核结论是什么？有没有波及关键调用方？',
  }

  return [firstCard, mergeCard, reqCard]
}

const COMPACT_CHIPS = [
  '有哪些高危问题？',
  '最小修复清单是什么？',
  '能合并吗？',
  '改动影响哪些调用方？',
]

export default function ChatPanel({
  target,
  ctx,
  username,
  messages,
  summary,
  loadingHistory,
  streaming,
  clearing,
  draft,
  onDraftChange,
  onSend,
  onStop,
  onClear,
  onRetryLast,
  showListTrigger,
  onOpenList,
  showContextTrigger,
  onOpenContext,
}: {
  target: PRTarget | null
  ctx: ReviewContextData
  username?: string
  messages: ChatMessage[]
  summary: string
  loadingHistory: boolean
  streaming: boolean
  clearing: boolean
  draft: string
  onDraftChange: (v: string) => void
  onSend: (q: string) => void
  onStop: () => void
  onClear: () => void
  onRetryLast: () => void
  showListTrigger?: boolean
  onOpenList?: () => void
  showContextTrigger?: boolean
  onOpenContext?: () => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickBottomRef = useRef(true)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const copyTimerRef = useRef<number | undefined>(undefined)
  const [showSummary, setShowSummary] = useState(false)

  useEffect(() => () => window.clearTimeout(copyTimerRef.current), [])

  const suggestions = useMemo(() => buildSuggestions(ctx), [ctx])

  // 监测用户是否停留在底部附近，避免向上回读历史时被强制拉回底部。
  const handleScroll = () => {
    const el = scrollRef.current
    if (!el) return
    stickBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 96
  }

  useEffect(() => {
    const el = scrollRef.current
    if (!el || !stickBottomRef.current) return
    el.scrollTop = el.scrollHeight
  }, [messages])

  const submitDraft = () => {
    const q = draft.trim()
    if (!q || !target || streaming) return
    onDraftChange('')
    stickBottomRef.current = true
    onSend(q)
  }

  const triggerPrompt = (q: string) => {
    if (!target || streaming) return
    stickBottomRef.current = true
    onSend(q)
  }

  const copyAnswer = (id: string, text: string) => {
    void copyToClipboard(text).then((ok) => {
      if (!ok) {
        setCopiedId(null)
        return
      }
      setCopiedId(id)
      window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = window.setTimeout(
        () => setCopiedId((cur) => (cur === id ? null : cur)),
        1600,
      )
    })
  }

  return (
    <div className="assistant-main">
      {/* 顶部 PR 上下文头：桌面端严守单行 52px 对齐右栏，仓库路径截断时 #号 永不丢失 */}
      <header className={showListTrigger ? 'assistant-header compact' : 'assistant-header'}>
        {target ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: t.space.sm,
              flex: showListTrigger ? '1 1 100%' : '1 1 0',
              minWidth: 0,
              flexWrap: showListTrigger ? 'wrap' : 'nowrap',
            }}
          >
            <Tag style={{ marginInlineEnd: 0, flex: 'none' }}>{platformLabel(target.platform)}</Tag>
            <div
              title={`${target.owner}/${target.repo}#${target.number}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minWidth: 0,
                flex: '0 1 auto',
              }}
            >
              <Typography.Text
                strong
                className="mono t-md"
                style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  minWidth: 0,
                }}
              >
                {target.owner}/{target.repo}
              </Typography.Text>
              <Typography.Text
                strong
                className="mono t-md"
                style={{ flex: 'none', color: t.color.accent }}
              >
                #{target.number}
              </Typography.Text>
            </div>
            {ctx.hasReview && ctx.verdict && (
              <span style={{ flex: 'none' }}>
                <VerdictBadge verdict={ctx.verdict} />
              </span>
            )}
            {ctx.findings.length > 0 && (
              <span className="meta-sm" style={{ whiteSpace: 'nowrap', flex: 'none' }}>
                {ctx.findings.length} 条未关闭意见
              </span>
            )}
          </div>
        ) : (
          <div style={{ flex: showListTrigger ? '1 1 100%' : 1, minWidth: 0 }}>
            <Typography.Text strong className="t-md">
              审查问答工作台
            </Typography.Text>
          </div>
        )}

        <Space size={t.space.xs} wrap={showListTrigger} style={{ flex: 'none' }}>
          {showListTrigger && onOpenList && (
            <Button
              size="small"
              icon={<UnorderedListOutlined />}
              onClick={onOpenList}
              aria-label="选择 PR"
            >
              PR 列表
            </Button>
          )}
          {showContextTrigger && onOpenContext && (
            <Button
              size="small"
              icon={<MenuOutlined />}
              onClick={onOpenContext}
              aria-label="查看审查上下文"
            >
              审查上下文
            </Button>
          )}
          {target && messages.length > 0 && (
            <Popconfirm
              title="清空当前 PR 的个人问答记录？"
              description="仅清除你在此 PR 下的历史会话，不影响 PR 评论区与其他成员。"
              okText="清空"
              cancelText="取消"
              onConfirm={onClear}
            >
              <Button
                size="small"
                type="text"
                loading={clearing}
                disabled={streaming}
                icon={<DeleteOutlined />}
              >
                清空会话
              </Button>
            </Popconfirm>
          )}
        </Space>
      </header>

      {/* 对话主视区（独立滚动） */}
      <div className="assistant-messages" ref={scrollRef} onScroll={handleScroll}>
        {!target ? (
          <div className="assistant-empty">
            <div className="assistant-empty-inner" style={{ textAlign: 'center' }}>
              <Typography.Title level={4} style={{ marginBottom: t.space.sm }}>
                选择一个 PR 开始深度问答
              </Typography.Title>
              <Typography.Paragraph className="meta" style={{ marginBottom: t.space.lg }}>
                Argus 会结合该 PR 的最新审查报告、变更 Diff、代码调用链与历史评审记忆回答追问，
                并按「个人 × PR」自动保留多轮上下文。
              </Typography.Paragraph>
              {showListTrigger && onOpenList ? (
                <Button type="primary" icon={<UnorderedListOutlined />} onClick={onOpenList}>
                  打开 PR 列表
                </Button>
              ) : (
                <div className="meta-sm">
                  点击左侧最近审查的 PR，或在搜索框直接粘贴{' '}
                  <span className="mono">owner/repo#12</span>
                </div>
              )}
            </div>
          </div>
        ) : loadingHistory ? (
          <div className="assistant-empty">
            <Spin description="正在加载该 PR 的问答历史…" />
          </div>
        ) : messages.length === 0 ? (
          <div className="assistant-empty">
            <div className="assistant-empty-inner">
              <div style={{ marginBottom: t.space.lg }}>
                <Typography.Title level={4} style={{ marginBottom: t.space.xs }}>
                  围绕 <span className="mono">#{target.number}</span> 开始追问
                </Typography.Title>
                <div className="meta">
                  {ctx.hasReview
                    ? '已载入最近审查报告，可直接追问缺陷根因、调用影响面或修复方案。'
                    : '尚无已完成审查报告，Argus 仍可直接调工具查阅 PR Diff 与代码库作答。'}
                </div>
              </div>
              <div className="assistant-prompt-grid">
                {suggestions.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className="assistant-prompt-card"
                    disabled={streaming}
                    onClick={() => triggerPrompt(item.question)}
                  >
                    <div className="assistant-prompt-card-head">
                      <span className="t-md t-medium">{item.title}</span>
                      <ArrowUpOutlined className="assistant-prompt-arrow" />
                    </div>
                    <span className="meta-sm">{item.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="assistant-messages-inner">
            {summary && (
              <div className="panel" style={{ padding: `${t.space.sm}px ${t.space.md}px` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm }}>
                  <InfoCircleOutlined style={{ color: t.color.accent }} />
                  <span className="meta-sm" style={{ flex: 1 }}>
                    较早对话已自动压缩为滚动摘要并继续参与上下文推理
                  </span>
                  <Button size="small" type="link" onClick={() => setShowSummary((v) => !v)}>
                    {showSummary ? '收起摘要' : '查看摘要'}
                  </Button>
                </div>
                {showSummary && (
                  <div
                    className="t-xs"
                    style={{
                      marginTop: t.space.sm,
                      paddingTop: t.space.sm,
                      borderTop: `1px solid ${t.color.borderMuted}`,
                      color: t.color.textMuted,
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {summary}
                  </div>
                )}
              </div>
            )}

            {messages.map((m, idx) => {
              const isLast = idx === messages.length - 1
              if (m.role === 'user') {
                return (
                  <div key={m.id} className="assistant-msg-row user">
                    <div className="assistant-bubble-user">{m.content}</div>
                    <Avatar
                      size={30}
                      style={{
                        background: t.color.accent,
                        color: t.color.surface,
                        flex: 'none',
                      }}
                      icon={<UserOutlined />}
                    />
                  </div>
                )
              }

              return (
                <div key={m.id} className="assistant-msg-row">
                  <Avatar
                    size={30}
                    style={{
                      background: t.color.surfaceSubtle,
                      color: t.color.text,
                      border: `1px solid ${t.color.borderMuted}`,
                      fontSize: t.font.sm,
                      fontWeight: t.weight.semibold,
                      flex: 'none',
                    }}
                  >
                    A
                  </Avatar>
                  <div className="assistant-bubble-ai">
                    <TraceBlock
                      tools={m.tools}
                      reasoning={m.reasoning}
                      streaming={m.streaming}
                      stopped={m.stopped}
                    />

                    {m.content ? (
                      <div className="assistant-bubble-ai-body">
                        <ReportMarkdown>{m.content}</ReportMarkdown>
                      </div>
                    ) : m.streaming ? (
                      <div className="meta-sm">正在组织回答…</div>
                    ) : m.stopped ? (
                      <div className="meta-sm">已停止生成（本轮未计入历史会话）。</div>
                    ) : null}

                    {m.error && (
                      <Alert
                        type="error"
                        showIcon
                        title={m.error}
                        style={{ marginTop: t.space.sm }}
                      />
                    )}

                    {!m.streaming && (m.content || m.error || m.stopped) && (
                      <div
                        style={{
                          marginTop: t.space.sm,
                          paddingTop: t.space.xs,
                          borderTop: `1px solid ${t.color.borderMuted}`,
                          display: 'flex',
                          alignItems: 'center',
                          gap: t.space.xs,
                        }}
                      >
                        {m.content && (
                          <Tooltip title={copiedId === m.id ? '已复制' : '复制回答'}>
                            <Button
                              size="small"
                              type="text"
                              icon={copiedId === m.id ? <CheckOutlined /> : <CopyOutlined />}
                              onClick={() => copyAnswer(m.id, m.content)}
                            >
                              {copiedId === m.id ? '已复制' : '复制'}
                            </Button>
                          </Tooltip>
                        )}
                        {isLast && (
                          <Button
                            size="small"
                            type="text"
                            icon={<ReloadOutlined />}
                            disabled={streaming}
                            onClick={onRetryLast}
                          >
                            重新生成
                          </Button>
                        )}
                        {m.stopped && (
                          <span className="meta-sm" style={{ marginLeft: 'auto' }}>
                            已中断 · 未写入历史
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 钉底输入区 */}
      <div className="assistant-composer">
        <div className="assistant-composer-inner">
          {target && messages.length > 0 && (
            <div className="assistant-chip-row">
              {COMPACT_CHIPS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="assistant-chip"
                  disabled={streaming}
                  onClick={() => triggerPrompt(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          )}

          <div className="assistant-input-box">
            <Input.TextArea
              variant="borderless"
              autoSize={{ minRows: 1, maxRows: 5 }}
              value={draft}
              disabled={!target}
              placeholder={
                target
                  ? `就 #${target.number} 提问（Enter 发送，Shift+Enter 换行）`
                  : '请先选择一个 PR 再提问'
              }
              onChange={(e) => onDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  submitDraft()
                }
              }}
              style={{ flex: 1, padding: `${t.space.xs}px ${t.space.xs}px` }}
            />
            {streaming ? (
              <Button
                danger
                icon={<PauseCircleOutlined />}
                onClick={onStop}
                style={{ flex: 'none' }}
              >
                停止
              </Button>
            ) : (
              <Button
                type="primary"
                icon={<SendOutlined />}
                disabled={!target || !draft.trim()}
                onClick={submitDraft}
                style={{ flex: 'none' }}
              >
                发送
              </Button>
            )}
          </div>

          <div
            className="meta-sm"
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <span>{username ? `${username} · ` : ''}会话按个人 × PR 自动保存（24h 滑动窗口）</span>
            <span>仅做检索与解读，不触发写操作</span>
          </div>
        </div>
      </div>
    </div>
  )
}
