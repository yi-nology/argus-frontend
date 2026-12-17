import { Alert, App, Button, Descriptions, Space, Spin, Tooltip, Typography } from 'antd'
import ReportMarkdown from '../components/ReportMarkdown'
import { ThoughtChain } from '@ant-design/x'
import {
  ArrowLeftOutlined,
  BugOutlined,
  CopyOutlined,
  LinkOutlined,
  MergeCellsOutlined,
  QuestionCircleOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
} from '@ant-design/icons'
import { useNavigate, useParams } from '@umijs/max'
import { api, errMsg, isApiError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { EmptyHint, MetaLine, Panel, StatusDot, VerdictBadge } from '../components/Widgets'
import { ImpactViewFrame } from '../components/ImpactViewFrame'
import { TaskRunPanel } from '../components/TaskRunPanel'
import { scopeQuery } from '../hooks/useDeepLink'
import { useApi } from '../hooks/useApi'
import { useSseRefresh } from '../hooks/useSseRefresh'
import { fmtNum, fmtTime, kindLabel, mrPath, statusLabel } from '../constants/vocab'
import { t } from '../theme/tokens'

/** 跨页入口在无 PR 坐标（本地任务）时统一禁用提示。 */
const NO_PR_HINT = '该任务没有 PR 坐标（本地任务）'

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

export default function TaskDetail() {
  const { taskId } = useParams<{ taskId: string }>()
  const nav = useNavigate()
  const { message } = App.useApp()
  const { user, can } = useAuth()
  const canDecide = !user?.permissions || can('decide_review')
  const invalidId = !taskId || taskId === 'undefined'

  const {
    data: task,
    errorText: err,
    refresh,
  } = useApi(
    async () => {
      if (invalidId) throw new Error('任务 ID 无效，请从任务列表重新进入')
      try {
        return await api.getTask(taskId!)
      } catch (e) {
        // 403 = 仓库越权，给专属指引；其余走通用文案。
        throw new Error(
          isApiError(e) && e.status === 403
            ? '无权查看该任务（当前账号的仓库范围不包含该仓库）'
            : errMsg(e, '加载失败'),
          { cause: e },
        )
      }
    },
    { refreshDeps: [taskId] },
  )

  // 阶段面 best-effort：失败静默（有任务详情即可用）。
  const { data: stagesRes, refresh: refreshStages } = useApi(
    async () => {
      if (invalidId) return { stages: [] }
      return api.getTaskStages(taskId!)
    },
    { refreshDeps: [taskId], errorFallback: '' },
  )
  const stages = stagesRes?.stages ?? []

  // 执行观测面 best-effort（V12 观测工作台）：失败静默，不阻塞详情页。
  const { data: runInfo } = useApi(
    async () => {
      if (invalidId) return null
      return api.getTaskRun(taskId!)
    },
    { refreshDeps: [taskId], errorFallback: '' },
  )

  // 同 PR 更晚任务（仅 stale 时拉取）：过期结果的「接管者」，支撑「查看最新审查」。
  const { data: latestTask } = useApi(
    async () => {
      if (!task || (task.status || '').toLowerCase() !== 'stale') return null
      if (!task.platform || !task.owner || !task.repo) return null
      const rows = await api.listTasks({
        platform: task.platform,
        owner: task.owner,
        repo: task.repo,
        limit: 100,
      })
      const later = rows
        .filter(
          (r) =>
            String(r.number || '') === String(task.number || '') &&
            r.id !== task.id &&
            (r.created_at || '') > (task.created_at || ''),
        )
        .sort((a, b) => ((a.created_at || '') < (b.created_at || '') ? 1 : -1))
      return later[0] ?? null
    },
    { refreshDeps: [task?.id] },
  )

  // 平台实例地址（MR 外链用；best-effort——非 admin 或离线时按钮隐藏，不阻塞页面）。
  const { data: platRes } = useApi(
    async () => {
      if (!task?.platform) return null
      try {
        return await api.listPlatformAccounts()
      } catch {
        return null
      }
    },
    { refreshDeps: [task?.platform] },
  )

  // SSE 实时：本任务事件（running/finished/stage…）到达后去抖重载详情与阶段。
  useSseRefresh(
    (e) => e.task_id === taskId,
    () => {
      void refresh()
      void refreshStages()
    },
  )

  if (err) {
    return (
      <div className="page">
        <Space style={{ marginBottom: t.space.md }}>
          <Button icon={<ArrowLeftOutlined />} onClick={() => nav('/tasks')}>
            返回任务列表
          </Button>
        </Space>
        <Alert
          type="error"
          showIcon
          title="无法加载任务"
          description={err}
          action={
            <Button size="small" onClick={() => void refresh()}>
              重试
            </Button>
          }
        />
      </div>
    )
  }
  if (!task)
    return (
      <div
        className="page"
        style={{ textAlign: 'center', paddingTop: t.space.huge + t.space.xxxl }}
      >
        <Spin size="large" />
      </div>
    )

  const hasPR = !!(task.platform && task.owner && task.repo && task.number)
  const pr = hasPR
    ? `${task.platform}/${task.owner}/${task.repo}#${task.number}`
    : `任务 ${(task.id || taskId || '').slice(0, 16)}`
  const q = hasPR
    ? scopeQuery(
        { platform: task.platform || '', owner: task.owner || '', repo: task.repo || '' },
        Number(task.number) || null,
      )
    : ''

  const status = (task.status || '').toLowerCase()
  const failReason = (task.fail_reason || '').trim()
  const stale = status === 'stale'
  const failed = status === 'failed'
  const staleNote =
    failReason ||
    '该 PR 已有更晚创建的任务接管本次审查：本次完整结果仅入库存档，不回帖、不覆盖新结论。'
  const platView = platRes?.platforms?.find(
    (p) => p.key === task.platform || p.type === task.platform,
  )
  const mrUrl = platView?.base_url
    ? mrPath(platView.base_url, task.platform, task.owner, task.repo, task.number)
    : ''

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Button
            type="text"
            icon={<ArrowLeftOutlined />}
            onClick={() => nav('/tasks')}
            style={{ marginInlineStart: -8, marginBottom: 4 }}
          >
            返回任务列表
          </Button>
          <Typography.Title level={3} className="page-title">
            {pr}
          </Typography.Title>
          <Space wrap size={t.space.sm} className="page-sub mono" style={{ marginBottom: 0 }}>
            <span>任务 {(task.id || taskId || '').slice(0, 20)}</span>
            <Button
              size="small"
              type="text"
              icon={<CopyOutlined />}
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(task.id || taskId || '')
                  .then(() => message.success('已复制完整任务 ID'))
                  .catch(() => message.error('复制失败，请手动选择文本'))
              }}
            >
              复制 ID
            </Button>
            <span>· {kindLabel(task.kind)}</span>
            <span>· 提交 {(task.head_sha || '—').slice(0, 12)}</span>
            {task.head_sha && (
              <Button
                size="small"
                type="text"
                icon={<CopyOutlined />}
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(task.head_sha || '')
                    .then(() => message.success('已复制完整提交 SHA'))
                    .catch(() => message.error('复制失败，请手动选择文本'))
                }}
              >
                复制 SHA
              </Button>
            )}
            <span>· 创建于 {fmtTime(task.created_at)}</span>
          </Space>
        </div>
      </div>

      {stale && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: t.space.md }}
          title="本次结果已过期（未回帖）"
          description={
            <span>
              {staleNote}
              {latestTask && (
                <>
                  {' '}
                  最新审查：
                  <Button
                    type="link"
                    size="small"
                    style={{ padding: 0 }}
                    onClick={() => nav(`/tasks/${latestTask.id}`)}
                  >
                    任务 {(latestTask.id || '').slice(0, 16)}…（{statusLabel(latestTask.status)}）
                  </Button>
                </>
              )}
            </span>
          }
          action={
            latestTask ? (
              <Button size="small" type="primary" onClick={() => nav(`/tasks/${latestTask.id}`)}>
                查看最新审查
              </Button>
            ) : undefined
          }
        />
      )}
      {failed && failReason && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: t.space.md }}
          title="任务失败"
          description={failReason}
        />
      )}
      <Panel className="section">
        <Descriptions
          column={{ xs: 2, md: 4 }}
          items={[
            {
              key: 'st',
              label: '状态',
              children: <StatusDot status={task.status} />,
            },
            {
              key: 'v',
              label: '裁决',
              children: <VerdictBadge verdict={task.verdict} />,
            },
            {
              key: 'fix',
              label: '修复状态',
              children: (
                <span>
                  {task.fix_status ? FIX_STATUS_TEXT[task.fix_status] || task.fix_status : '—'}
                </span>
              ),
            },
            {
              key: 'tok',
              label: 'Token 用量',
              children: <span className="mono">{fmtNum(task.tokens_used ?? null)}</span>,
            },
            {
              key: 'reply',
              label: '回帖',
              children: (() => {
                const rs = (task.reply_state || '').toLowerCase()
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
              })(),
            },
            {
              key: 'silenced',
              label: '静默',
              children: (() => {
                const floor = task.silenced_floor ?? 0
                const cap = task.silenced_cap ?? 0
                if (floor + cap === 0) return <span className="mono">—</span>
                return (
                  <Tooltip
                    title={`低于最低严重级别 ${floor} 条；超出单报告上限 ${cap} 条（完整结果见报告尾注）`}
                  >
                    <span className="mono">{floor + cap} 条</span>
                  </Tooltip>
                )
              })(),
            },
            {
              key: 'updated',
              label: '更新时间',
              children: <span className="mono">{fmtTime(task.updated_at)}</span>,
            },
            {
              key: 'dur',
              label: '耗时',
              children: (() => {
                // 创建→最后一次更新（终态近似耗时；v9.9.1 详情信息补齐）。
                const a = task.created_at ? new Date(task.created_at).getTime() : NaN
                const b = task.updated_at ? new Date(task.updated_at).getTime() : NaN
                if (!Number.isFinite(a) || !Number.isFinite(b) || b < a)
                  return <span className="mono">—</span>
                const sec = Math.round((b - a) / 1000)
                const text =
                  sec < 60
                    ? `${sec} 秒`
                    : sec < 3600
                      ? `${Math.floor(sec / 60)} 分 ${sec % 60} 秒`
                      : `${Math.floor(sec / 3600)} 时 ${Math.floor((sec % 3600) / 60)} 分`
                return <span className="mono">{text}</span>
              })(),
            },
          ]}
        />
        <Space style={{ marginTop: t.space.md }} wrap>
          <Button
            type="primary"
            icon={<QuestionCircleOutlined />}
            disabled={!hasPR}
            title={hasPR ? undefined : NO_PR_HINT}
            onClick={() => nav(`/assistant${q}`)}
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
            title={hasPR ? undefined : NO_PR_HINT}
            onClick={() => nav(`/findings${q}`)}
          >
            意见治理
          </Button>
          {canDecide && (
            <>
              <Button
                icon={<SafetyCertificateOutlined />}
                disabled={!hasPR}
                title={hasPR ? undefined : NO_PR_HINT}
                onClick={() => nav(`/approvals${q}`)}
              >
                修复审批
              </Button>
              <Button
                icon={<MergeCellsOutlined />}
                disabled={!hasPR}
                title={hasPR ? undefined : NO_PR_HINT}
                onClick={() => nav(`/merges${q}`)}
              >
                合并资格门
              </Button>
              <Button
                icon={<SendOutlined />}
                disabled={!hasPR}
                title={hasPR ? undefined : NO_PR_HINT}
                onClick={() => nav(`/fix-push${q}`)}
              >
                受控推送
              </Button>
            </>
          )}
        </Space>
      </Panel>

      {stages.length > 0 && (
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
      )}

      {runInfo ? <TaskRunPanel info={runInfo} /> : null}

      {task.id ? <ImpactViewFrame taskId={task.id} prLabel={pr} /> : null}

      <Panel
        className="section"
        title="审查报告"
        extra={stale ? <span className="meta-sm">历史存档 · 本次未回帖</span> : undefined}
      >
        {task.report ? (
          <div className="report-md">
            <ReportMarkdown>{task.report}</ReportMarkdown>
          </div>
        ) : (
          <EmptyHint
            description={
              stale
                ? '本任务结果过期且未产出报告（未回帖）——请查看同 PR 最新审查。'
                : '报告尚未生成。'
            }
          />
        )}
      </Panel>
    </div>
  )
}
