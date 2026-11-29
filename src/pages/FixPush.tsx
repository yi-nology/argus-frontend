import { useState } from 'react'
import { App, Button, Space, Spin, Typography } from 'antd'
import { SearchOutlined } from '@ant-design/icons'
import { useNavigate, useSearchParams } from '@umijs/max'
import {
  api,
  errMsg,
  isApiError,
  type FixPushPreview,
  type FixPushResult,
  type TaskRow,
} from '../api/client'
import { Panel } from '../components/Widgets'
import PushResultCard, { OK_STATUS } from '../components/fix-push/PushResultCard'
import PushSteps from '../components/fix-push/PushSteps'
import ReadinessCard from '../components/fix-push/ReadinessCard'
import RepoPicker, { useConsoleOptions, type Coords } from '../components/RepoPicker'
import RecentTaskPicker from '../components/RecentTaskPicker'
import PRPicker from '../components/PRPicker'
import { PermissionBanners, useCanDecide } from '../components/PermissionBanners'
import { scopeQuery, useDeepLink } from '../hooks/useDeepLink'
import { useApi } from '../hooks/useApi'
import { t } from '../theme/tokens'

type PreviewQuery = { platform: string; owner: string; repo: string; number: string }

/**
 * 受控推送编排层：预览 → 审批 → 确认三步。
 * 步骤引导 / 推送结果 / 就绪态三张卡在 components/fix-push/ 下单职责拆分。
 * 确认是不可撤销写操作：绑定 expected_remote_head，head 变更后端拒绝。
 */
export default function FixPush() {
  const { message } = App.useApp()
  const canDecide = useCanDecide()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const opts = useConsoleOptions()
  const [coords, setCoords] = useState<Coords>({
    platform: params.get('platform') || opts?.platforms?.[0] || '',
    owner: params.get('owner') || '',
    repo: params.get('repo') || '',
  })
  const [number, setNumber] = useState<number | null>(
    params.get('number') ? Number(params.get('number')) : null,
  )
  const [prev, setPrev] = useState<FixPushPreview | null>(null)
  const [result, setResult] = useState<FixPushResult | null>(null)
  /** 最近任务选中项（推送环未启用时 preview 不返回 task_id/head，用任务清单补展示）。 */
  const [pickedTaskId, setPickedTaskId] = useState<string | undefined>()
  const [forbidden, setForbidden] = useState(false)

  const { loading: previewing, run: runPreview } = useApi(api.fixPushPreview, {
    manual: true,
    onSuccess: (r) => setPrev(r),
    onError: (e) => {
      setPrev(null)
      if (isApiError(e) && e.status === 403) {
        setForbidden(true)
        message.warning('无业务裁定权限：需要 maintainer 角色')
      } else {
        message.error(errMsg(e, '预览失败'))
      }
    },
  })

  const doPreview = (q: PreviewQuery) => {
    if (!q.platform || !q.owner || !q.repo || !q.number) {
      message.warning('请完整选择仓库并填写 PR 号')
      return
    }
    setForbidden(false)
    setResult(null)
    void runPreview(q)
  }

  const preview = () => {
    setPickedTaskId(undefined)
    void doPreview({
      platform: coords.platform,
      owner: coords.owner.trim(),
      repo: coords.repo.trim(),
      number: String(number ?? ''),
    })
  }

  // 最近任务清单（供仍计算法用；失败不阻断手填坐标）。
  const { data: tasksRes } = useApi(
    async () => {
      const rows = await api.listTasks({ limit: 30 })
      const list = rows.filter((row) => !!row.head_sha && !!row.id)
      const p = params.get('platform')
      const o = params.get('owner')
      const r = params.get('repo')
      const n = params.get('number')
      const match = list.find(
        (task) =>
          task.platform === p && task.owner === o && task.repo === r && String(task.number) === n,
      )
      return { list, pickedId: match?.id || match?.task_id }
    },
    {
      onSuccess: (d) => {
        if (d.pickedId) setPickedTaskId(d.pickedId)
      },
    },
  )
  const tasks = tasksRes?.list ?? []

  // 深链带入坐标时自动预览；同路由换参数也重跑。
  useDeepLink((c, n) => {
    setCoords(c)
    setNumber(n)
    void doPreview({ platform: c.platform, owner: c.owner, repo: c.repo, number: String(n ?? '') })
  })

  const pickTask = (task: TaskRow) => {
    const c: Coords = {
      platform: task.platform || '',
      owner: task.owner || '',
      repo: task.repo || '',
    }
    const n = Number(task.number) || null
    setCoords(c)
    setNumber(n)
    setPickedTaskId((task.id || task.task_id) as string)
    void doPreview({ ...c, owner: c.owner, number: String(task.number || '') })
  }

  const { loading: confirming, run: runConfirm } = useApi(
    // _q 只经 params 透传给 onSuccess 的回读（请求本身不需要）。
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
        // 回读就绪态：pushed/failed 后按钮应消失，避免重复确认。
        void api
          .fixPushPreview(q)
          .then(setPrev)
          .catch(() => setPrev(null))
      },
      onError: (e) => message.error(errMsg(e, '确认失败')),
    },
  )

  const confirm = () => {
    if (!prev?.ready || !prev.task_id || !prev.head_sha) return
    void runConfirm(prev.task_id, prev.head_sha, {
      platform: coords.platform,
      owner: coords.owner.trim(),
      repo: coords.repo.trim(),
      number: String(number ?? ''),
    })
  }

  const busy = previewing || confirming
  const pickedTask = tasks.find((task) => (task.id || task.task_id) === pickedTaskId)
  const knownTaskId = prev?.task_id || pickedTaskId
  const knownHead = prev?.head_sha || pickedTask?.head_sha
  const confirmable = !!prev?.ready && prev.mode === 'confirm' && !!prev.task_id && !!prev.head_sha

  return (
    <div className="page">
      <Typography.Title level={3} className="page-title">
        受控推送
      </Typography.Title>
      <Typography.Paragraph className="page-sub">
        预览 → 审批 → 确认三步。预览只读；确认前须高危审批票全部通过，且绑定当前
        expected_remote_head（head 变更会被拒绝）。
      </Typography.Paragraph>

      <PermissionBanners canDecide={canDecide} forbidden={forbidden} noun="推送" />

      <Panel style={{ marginBottom: t.space.lg }}>
        <Space orientation="vertical" size={t.space.md} style={{ width: '100%' }}>
          <RecentTaskPicker
            onPick={pickTask}
            disabled={!canDecide}
            placeholder="从最近任务载入（自动填充并预览）"
            style={{ width: '100%', maxWidth: 640 }}
          />
          <Space wrap size={t.space.md}>
            <RepoPicker value={coords} onChange={setCoords} disabled={!canDecide} />
            <PRPicker
              coords={coords}
              value={number}
              style={{ width: 170 }}
              disabled={!canDecide}
              onChange={(v) => setNumber(v ?? null)}
            />
            <Button
              type="primary"
              icon={<SearchOutlined />}
              loading={busy}
              disabled={!canDecide}
              onClick={preview}
            >
              预览就绪态
            </Button>
          </Space>
          <Typography.Text type="secondary" className="meta-sm">
            从任务详情跳转会带入坐标并自动预览；也可直接选择仓库坐标。
          </Typography.Text>
        </Space>
      </Panel>

      {!prev && <PushSteps />}

      {result && (
        <PushResultCard result={result} onViewTask={(taskId) => nav(`/tasks/${taskId}`)} />
      )}

      <Spin spinning={busy}>
        {prev && (
          <ReadinessCard
            prev={prev}
            knownTaskId={knownTaskId}
            knownHead={knownHead}
            confirmable={confirmable}
            busy={busy}
            onRefresh={preview}
            onViewTask={(taskId) => nav(`/tasks/${taskId}`)}
            onGoApprovals={() => nav(`/approvals${scopeQuery(coords, number)}`)}
            onConfirm={confirm}
          />
        )}
      </Spin>
    </div>
  )
}
