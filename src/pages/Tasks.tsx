/**
 * Tasks —— 审查任务工作台（v9.6.0 精修）：
 * - 原常驻顶部的「发起审查」大表单收口到右侧 Drawer（点击页头主按钮或侧栏「+ 新建审查」
 *   直达打开；URL 带 `?new=1` 或 PR 坐标时自动打开并回填），任务列表直接占据首屏黄金区域；
 * - 修复按仓库筛选时的多级子组解析（统一走 parseRepoKey）。
 */
import { useEffect, useState } from 'react'
import {
  App,
  Button,
  Drawer,
  Form,
  Input,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd'
import { PlayCircleOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { useNavigate, useSearchParams } from '@umijs/max'
import { api, defaultPlatform, errMsg, type TaskRow } from '../api/client'
import { LoadError, Panel, StatusDot, VerdictBadge } from '../components/Widgets'
import RepoPicker, {
  useConsoleOptions,
  loadConsoleOptions,
  type Coords,
} from '../components/RepoPicker'
import RecentTaskPicker from '../components/RecentTaskPicker'
import PRPicker from '../components/PRPicker'
import { parseRepoKey } from '../components/workbench/types'
import { fmtTime, kindLabel, platformLabel, statusLabel } from '../constants/vocab'
import { useApi } from '../hooks/useApi'
import { useSseRefresh } from '../hooks/useSseRefresh'
import { t } from '../theme/tokens'

const EMPTY_COORDS: Coords = { platform: '', owner: '', repo: '' }
const KIND_CODE_REVIEW = 1

export default function Tasks() {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const { message } = App.useApp()
  const opts = useConsoleOptions()

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [status, setStatus] = useState<string>('')
  const [repoFilter, setRepoFilter] = useState<string>('')
  const [kindFilter, setKindFilter] = useState<string>('')
  const [kw, setKw] = useState('')
  const [q, setQ] = useState('')
  const [form] = Form.useForm()
  const [coords, setCoords] = useState<Coords>(EMPTY_COORDS)

  // 响应侧栏「+ 新建审查」（/tasks?new=1）或其他页面带 PR 坐标跳来「前往发起审查」。
  const paramStr = params.toString()
  useEffect(() => {
    if (!paramStr) return
    const sp = new URLSearchParams(paramStr)
    const wantNew = sp.get('new') === '1'
    const p = sp.get('platform') || ''
    const o = sp.get('owner') || ''
    const r = sp.get('repo') || ''
    const n = sp.get('number') || ''
    if (wantNew || (o && r)) {
      if (o && r) {
        setCoords({ platform: p || defaultPlatform(opts), owner: o, repo: r })
        if (n) form.setFieldsValue({ number: Number(n) || undefined })
      }
      setDrawerOpen(true)
      setParams({}, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramStr])

  const activeCoords: Coords = coords.platform
    ? coords
    : { ...coords, platform: defaultPlatform(opts) }

  const statusOptions = [
    { label: '全部', value: '' },
    ...(opts?.statuses ?? []).map((s) => ({ label: statusLabel(s), value: s })),
  ]

  const kindOptions = (opts?.kinds ?? []).map((k) => ({
    label: kindLabel(k.name),
    value: k.value,
  }))

  const repoFilterOptions = (opts?.repos ?? []).map((r) => ({
    label: `${r.platform}/${r.owner}/${r.repo}`,
    value: `${r.platform}:${r.owner}/${r.repo}`,
  }))

  const kindFilterOptions = (opts?.kinds ?? []).map((k) => ({
    label: kindLabel(k.name),
    value: k.name,
  }))

  const {
    data: list = [],
    loading,
    errorText: loadErr,
    refresh,
  } = useApi(
    async () => {
      const parsed = repoFilter ? parseRepoKey(repoFilter) : null
      return api.listTasks({
        status: status || undefined,
        limit: 50,
        platform: parsed?.platform || undefined,
        owner: parsed?.owner || undefined,
        repo: parsed?.repo || undefined,
        kind: kindFilter || undefined,
        q: q || undefined,
      })
    },
    { refreshDeps: [status, repoFilter, kindFilter, q], errorFallback: '加载失败' },
  )

  useSseRefresh(
    (e) => !!e.type?.startsWith('task.'),
    () => void refresh(),
  )

  const pickTask = (task: TaskRow) => {
    setCoords({ platform: task.platform || '', owner: task.owner || '', repo: task.repo || '' })
    const kind = (opts?.kinds ?? []).find((k) => k.name === task.kind)?.value
    form.setFieldsValue({
      number: Number(task.number) || undefined,
      kind: kind ?? form.getFieldValue('kind'),
    })
  }

  const { run: submitCreate, loading: creating } = useApi(api.createTask, {
    manual: true,
    onSuccess: (res) => {
      if (res?.duplicated) {
        message.info('该 PR 已有在飞任务，返回的是原任务')
      } else {
        message.success('审查任务已创建')
      }
      form.resetFields(['number'])
      setDrawerOpen(false)
      void refresh()
      void loadConsoleOptions(true)
      if (res?.taskId) nav(`/tasks/${res.taskId}`)
    },
    onError: (e) => message.error(errMsg(e, '创建失败')),
  })

  const onCreate = () => {
    const c = activeCoords
    if (!c.platform || !c.owner.trim() || !c.repo.trim()) {
      message.warning('请完整选择平台、owner 与仓库')
      return
    }
    const v = form.getFieldsValue()
    void submitCreate({
      platform: c.platform,
      owner: c.owner.trim(),
      repo: c.repo.trim(),
      number: String(v.number),
      kind: v.kind,
    })
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Typography.Title level={3} className="page-title">
            审查任务
          </Typography.Title>
          <Typography.Paragraph className="page-sub">
            跟踪全部代码审查任务；webhook 与手动创建同语义，同 head 自动去重，状态经 SSE 实时刷新。
          </Typography.Paragraph>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void refresh()}>
            刷新
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setDrawerOpen(true)}>
            发起审查
          </Button>
        </Space>
      </div>

      <LoadError error={loadErr} onRetry={() => void refresh()} />

      <Panel
        title="任务列表"
        extra={
          <Segmented
            size="small"
            value={status}
            onChange={(v) => setStatus(v as string)}
            options={statusOptions}
          />
        }
      >
        <Space wrap size={t.space.sm} style={{ marginBottom: t.space.md }}>
          <Select
            allowClear
            showSearch
            placeholder="全部仓库"
            style={{ width: 260 }}
            value={repoFilter || undefined}
            onChange={(v) => setRepoFilter(v || '')}
            options={repoFilterOptions}
          />
          <Select
            allowClear
            placeholder="全部类型"
            style={{ width: 140 }}
            value={kindFilter || undefined}
            onChange={(v) => setKindFilter(v || '')}
            options={kindFilterOptions}
          />
          <Input.Search
            allowClear
            placeholder="搜索 ID / PR 号 / head"
            style={{ width: 230 }}
            value={kw}
            onChange={(e) => setKw(e.target.value)}
            onSearch={(v) => setQ(v.trim())}
          />
        </Space>

        <Table<TaskRow>
          rowKey={(r) => r.id || r.task_id || ''}
          loading={loading}
          dataSource={list}
          scroll={{ x: 880 }}
          pagination={{
            pageSize: 20,
            showSizeChanger: false,
            showTotal: (total) => `共 ${total} 条`,
          }}
          onRow={(r) => {
            const open = () => nav(`/tasks/${r.id || r.task_id}`)
            return {
              onClick: open,
              tabIndex: 0,
              style: { cursor: 'pointer' },
              onKeyDown: (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  open()
                }
              },
            }
          }}
          columns={[
            {
              title: 'PR / MR',
              render: (_, r) => (
                <Space size={t.space.xs} wrap={false}>
                  <Tag style={{ marginInlineEnd: 0 }}>{platformLabel(r.platform)}</Tag>
                  <span className="mono t-sm">
                    {r.owner}/{r.repo}
                  </span>
                  <span className="mono t-sm t-semibold" style={{ color: t.color.accent }}>
                    #{r.number}
                  </span>
                </Space>
              ),
            },
            {
              title: '类型',
              width: 108,
              render: (_, r) => <span className="t-sm">{kindLabel(r.kind)}</span>,
            },
            {
              title: '状态',
              width: 106,
              dataIndex: 'status',
              render: (s: string) => <StatusDot status={s} />,
            },
            {
              title: '裁决',
              dataIndex: 'verdict',
              width: 108,
              render: (v: string) => (v ? <VerdictBadge verdict={v} /> : '—'),
            },
            {
              title: 'ID',
              dataIndex: 'id',
              width: 136,
              render: (_, r) => (
                <span className="mono meta-sm">{(r.id || r.task_id || '').slice(0, 12)}</span>
              ),
            },
            {
              title: '创建时间',
              dataIndex: 'created_at',
              width: 148,
              render: (v: string) => <span className="mono meta-sm">{fmtTime(v)}</span>,
            },
          ]}
        />
      </Panel>

      <Drawer
        title="发起代码审查"
        placement="right"
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        size={560}
        extra={
          <Button
            type="primary"
            loading={creating}
            icon={<PlayCircleOutlined />}
            onClick={() => form.submit()}
          >
            创建任务
          </Button>
        }
      >
        <Space orientation="vertical" size={t.space.lg} style={{ width: '100%' }}>
          <div>
            <div className="meta-sm" style={{ marginBottom: t.space.xs }}>
              快速载入（从最近任务一键回填坐标与类型）
            </div>
            <RecentTaskPicker
              onPick={pickTask}
              placeholder="选择最近任务自动填充"
              style={{ width: '100%' }}
            />
          </div>

          <Form form={form} layout="vertical" onFinish={onCreate}>
            <Form.Item label="目标仓库">
              <RepoPicker value={activeCoords} onChange={setCoords} />
            </Form.Item>
            <Form.Item
              name="number"
              label="PR / MR 号"
              rules={[{ required: true, message: '请选择或填写 PR 号' }]}
            >
              <PRPicker coords={activeCoords} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="kind" label="任务类型" initialValue={KIND_CODE_REVIEW}>
              <Select placeholder="任务类型" options={kindOptions} loading={!opts} />
            </Form.Item>
          </Form>
        </Space>
      </Drawer>
    </div>
  )
}
