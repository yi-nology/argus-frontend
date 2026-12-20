import { Button, Descriptions, Space, Tooltip } from 'antd'
import {
  BugOutlined,
  LinkOutlined,
  MergeCellsOutlined,
  QuestionCircleOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
} from '@ant-design/icons'
import { ThoughtChain } from '@ant-design/x'
import { useNavigate } from '@umijs/max'
import type { PlatformAccountView, TaskRow } from '../api/client'

type TaskNavigateFn = ReturnType<typeof useNavigate>
import { MetaLine, Panel, StatusDot, VerdictBadge } from './Widgets'
import { fmtNum, fmtTime, mrPath } from '../constants/vocab'
import { t } from '../theme/tokens'

/** 跨页入口在无 PR 坐标（本地任务）时统一禁用提示。 */
export const NO_PR_HINT = '该任务没有 PR 坐标（本地任务）'

const FIX_STATUS_TEXT: Record<string, string> = {
  await_approval: '待高危修复审批',
  await_confirm: '审批齐备，待确认推送',
  pushed: '已推送修复分支',
  cr_created: '已创建修复 PR',
  cr_existed: '已有对应修复 PR',
  failed: '推送失败',
}

const STAGE_TEXT: Record<string, string> = {
  r1: 'R1 需求解析',
  r2: 'R2 变更理解',
  r3: 'R3 完成度核验',
  r4: 'R4 多专家审查',
  r35: 'R3.5 反思与证据校验',
  r5: 'R5 终审裁决',
  poster: '回帖交付',
}

export interface TaskStageItem {
  stage: string
  done: boolean
}

export function formatFixStatus(status?: string): string {
  if (!status) return '—'
  return FIX_STATUS_TEXT[status] || status
}

export function formatElapsedTime(createdAt?: string, updatedAt?: string): string {
  const start = createdAt ? new Date(createdAt).getTime() : NaN
  const end = updatedAt ? new Date(updatedAt).getTime() : NaN
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return '—'
  const sec = Math.round((end - start) / 1000)
  if (sec < 60) return `${sec} 秒`
  if (sec < 3600) return `${Math.floor(sec / 60)} 分 ${sec % 60} 秒`
  return `${Math.floor(sec / 3600)} 时 ${Math.floor((sec % 3600) / 60)} 分`
}

export function findLatestSuccessorTask(rows: TaskRow[], task: TaskRow): TaskRow | null {
  const later = rows
    .filter(
      (r) =>
        String(r.number || '') === String(task.number || '') &&
        r.id !== task.id &&
        (r.created_at || '') > (task.created_at || ''),
    )
    .sort((a, b) => ((a.created_at || '') < (b.created_at || '') ? 1 : -1))
  return later[0] ?? null
}

export function resolveTaskMrUrl(task: TaskRow, platforms?: PlatformAccountView[]): string {
  if (!task.platform || !task.owner || !task.repo || !task.number) return ''
  const platView = platforms?.find((p) => p.key === task.platform || p.type === task.platform)
  if (!platView?.base_url) return ''
  return mrPath(platView.base_url, task.platform, task.owner, task.repo, task.number)
}

function renderReplyState(state?: string) {
  const rs = (state || '').toLowerCase()
  if (rs === 'stale')
    return (
      <Tooltip title="结果过期未回帖：同 PR 有更晚任务接管，本次结果只入库">
        <span className="sev sev-attention">过期未回帖</span>
      </Tooltip>
    )
  if (rs === 'throttled') return <span className="sev sev-attention">节流跳过</span>
  if (rs === 'posted') return <span className="sev sev-success">已回帖</span>
  if (rs === 'dry_run') return <span className="mono">评测跳过</span>
  return <span className="mono">—</span>
}

function renderSilencedCount(floor: number, cap: number) {
  if (floor + cap === 0) return <span className="mono">—</span>
  return (
    <Tooltip title={`低于最低严重级别 ${floor} 条；超出单报告上限 ${cap} 条（完整结果见报告尾注）`}>
      <span className="mono">{floor + cap} 条</span>
    </Tooltip>
  )
}

export interface TaskSummaryPanelProps {
  task: TaskRow
  hasPR: boolean
  scopeQueryStr: string
  mrUrl: string
  canDecide: boolean
  nav: TaskNavigateFn
}

export function TaskSummaryPanel({
  task,
  hasPR,
  scopeQueryStr,
  mrUrl,
  canDecide,
  nav,
}: TaskSummaryPanelProps) {
  const disabledHint = hasPR ? undefined : NO_PR_HINT
  const silencedFloor = task.silenced_floor ?? 0
  const silencedCap = task.silenced_cap ?? 0

  return (
    <Panel className="section">
      <Descriptions
        column={{ xs: 2, md: 4 }}
        items={[
          { key: 'st', label: '状态', children: <StatusDot status={task.status} /> },
          { key: 'v', label: '裁决', children: <VerdictBadge verdict={task.verdict} /> },
          {
            key: 'fix',
            label: '修复状态',
            children: <span>{formatFixStatus(task.fix_status)}</span>,
          },
          {
            key: 'tok',
            label: 'Token 用量',
            children: <span className="mono">{fmtNum(task.tokens_used ?? null)}</span>,
          },
          { key: 'reply', label: '回帖', children: renderReplyState(task.reply_state) },
          {
            key: 'silenced',
            label: '静默',
            children: renderSilencedCount(silencedFloor, silencedCap),
          },
          {
            key: 'updated',
            label: '更新时间',
            children: <span className="mono">{fmtTime(task.updated_at)}</span>,
          },
          {
            key: 'dur',
            label: '耗时',
            children: (
              <span className="mono">{formatElapsedTime(task.created_at, task.updated_at)}</span>
            ),
          },
        ]}
      />
      <Space style={{ marginTop: t.space.md }} wrap>
        <Button
          type="primary"
          icon={<QuestionCircleOutlined />}
          disabled={!hasPR}
          title={disabledHint}
          onClick={() => nav(`/assistant${scopeQueryStr}`)}
        >
          审查问答
        </Button>
        {mrUrl && (
          <Button icon={<LinkOutlined />} href={mrUrl} target="_blank" rel="noreferrer">
            打开 MR
          </Button>
        )}
        <Button
          icon={<BugOutlined />}
          disabled={!hasPR}
          title={disabledHint}
          onClick={() => nav(`/findings${scopeQueryStr}`)}
        >
          意见治理
        </Button>
        {canDecide && (
          <>
            <Button
              icon={<SafetyCertificateOutlined />}
              disabled={!hasPR}
              title={disabledHint}
              onClick={() => nav(`/approvals${scopeQueryStr}`)}
            >
              修复审批
            </Button>
            <Button
              icon={<MergeCellsOutlined />}
              disabled={!hasPR}
              title={disabledHint}
              onClick={() => nav(`/merges${scopeQueryStr}`)}
            >
              合并资格门
            </Button>
            <Button
              icon={<SendOutlined />}
              disabled={!hasPR}
              title={disabledHint}
              onClick={() => nav(`/fix-push${scopeQueryStr}`)}
            >
              受控推送
            </Button>
          </>
        )}
      </Space>
    </Panel>
  )
}

export function TaskStageTimeline({ stages, stale }: { stages: TaskStageItem[]; stale: boolean }) {
  if (stages.length === 0) return null
  return (
    <Panel
      className="section"
      title="执行阶段"
      bodyStyle={{ paddingTop: t.space.sm, paddingBottom: t.space.sm }}
    >
      <ThoughtChain
        items={stages.map((s) => ({
          key: s.stage,
          title: <span className="t-sm">{STAGE_TEXT[s.stage.toLowerCase()] || s.stage}</span>,
          status: s.done ? ('success' as const) : undefined,
        }))}
      />
      <MetaLine size="xs">
        {stale
          ? '全部阶段已完成；结论因同 PR 存在更晚任务而未回帖，仅存档。'
          : '阶段完成度由任务产物与进度标记推导，跳过的阶段按已完成处理。'}
      </MetaLine>
    </Panel>
  )
}
