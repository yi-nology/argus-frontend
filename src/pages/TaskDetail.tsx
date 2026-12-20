import { useState } from 'react'
import { Alert, App, Button, Space, Spin, Typography } from 'antd'
import ReportMarkdown from '../components/ReportMarkdown'
import { ArrowLeftOutlined, CopyOutlined } from '@ant-design/icons'
import { useNavigate, useParams } from '@umijs/max'
import { api, errMsg, isApiError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { EmptyHint, Panel } from '../components/Widgets'
import { TaskRunPanel } from '../components/TaskRunPanel'
import { TaskImpactPanel } from '../components/impact/TaskImpactPanel'
import {
  findLatestSuccessorTask,
  resolveTaskMrUrl,
  TaskStageTimeline,
  TaskSummaryPanel,
} from '../components/TaskSummaryPanel'
import { scopeQuery } from '../hooks/useDeepLink'
import { useApi } from '../hooks/useApi'
import { useSseRefresh } from '../hooks/useSseRefresh'
import { copyToClipboard } from '../hooks/useClipboard'
import { fmtTime, kindLabel, statusLabel } from '../constants/vocab'
import { t } from '../theme/tokens'

function copyTextWithToast(
  text: string,
  message: { success: (content: string) => unknown; error: (content: string) => unknown },
  okText: string,
) {
  void copyToClipboard(text).then((ok) => {
    if (ok) message.success(okText)
    else message.error('复制失败，请手动选择文本')
  })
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
  const { data: runInfo, refresh: refreshRun } = useApi(
    async () => {
      if (invalidId) return null
      return api.getTaskRun(taskId!)
    },
    { refreshDeps: [taskId], errorFallback: '' },
  )

  // 同 PR 更晚任务（仅 stale 时拉取）：过期结果的「接管者」，支撑「查看最新审查」。
  const { data: latestTask, refresh: refreshLatest } = useApi(
    async () => {
      if (!task || (task.status || '').toLowerCase() !== 'stale') return null
      if (!task.platform || !task.owner || !task.repo) return null
      const rows = await api.listTasks({
        platform: task.platform,
        owner: task.owner,
        repo: task.repo,
        limit: 100,
      })
      return findLatestSuccessorTask(rows, task)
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

  const [sseTick, setSseTick] = useState(0)

  // SSE 实时：本任务事件（running/finished/stage…）到达后去抖重载详情、阶段、执行观测与影响面。
  useSseRefresh(
    (e) => e.task_id === taskId,
    () => {
      void refresh()
      void refreshStages()
      void refreshRun()
      void refreshLatest()
      setSseTick((n) => n + 1)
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
  if (!task) {
    return (
      <div
        className="page"
        style={{ textAlign: 'center', paddingTop: t.space.huge + t.space.xxxl }}
      >
        <Spin size="large" />
      </div>
    )
  }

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
  const mrUrl = resolveTaskMrUrl(task, platRes?.platforms)
  const fullTaskId = task.id || taskId || ''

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
            <span>任务 {fullTaskId.slice(0, 20)}</span>
            <Button
              size="small"
              type="text"
              icon={<CopyOutlined />}
              onClick={() => copyTextWithToast(fullTaskId, message, '已复制完整任务 ID')}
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
                onClick={() =>
                  copyTextWithToast(task.head_sha || '', message, '已复制完整提交 SHA')
                }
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

      <TaskSummaryPanel
        task={task}
        hasPR={hasPR}
        scopeQueryStr={q}
        mrUrl={mrUrl}
        canDecide={canDecide}
        nav={nav}
      />

      <TaskStageTimeline stages={stages} stale={stale} />

      {runInfo ? <TaskRunPanel info={runInfo} /> : null}

      <TaskImpactPanel taskId={fullTaskId} refreshKey={sseTick} />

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
