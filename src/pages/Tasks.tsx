/**
 * Tasks —— 审查任务工作台（v9.6.0 精修）：
 * - 原常驻顶部的「发起审查」表单收口到右侧 Drawer（点击页头主按钮或侧栏「+ 发起审查」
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
  Tooltip,
  Typography,
} from 'antd'
import { PlayCircleOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { Link, useNavigate, useSearchParams } from '@umijs/max'
import { api, defaultPlatform, errMsg, type TaskRow } from '../api/client'
import { useAuth } from '../auth/AuthContext'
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

/** 表单 kind 存 IDL 数值，展示走词表名称（与任务列表列一致）。 */
function kindNameOf(value: number | string, kinds?: { value: number; name: string }[]): string {
  if (typeof value === 'string') return value
  return kinds?.find((k) => k.value === value)?.name || String(value)
}

export default function Tasks() {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const { message } = App.useApp()
  const { user, can } = useAuth()
  const canCreate = !user?.permissions || can('request_review')
  const opts = useConsoleOptions()

  const [drawerOpen, setDrawerOpen] = useState(false)
  // 筛选与分页状态与 URL 同步：点进任务详情后返回，搜索与页码完整保留
  const status = params.get('status') || ''
  const repoFilter = params.get('repoFilter') || ''
  const kindFilter = params.get('kind') || ''
  const q = params.get('q') || ''
  const page = Math.max(1, Number(params.get('page') || 1) || 1)
  const pageSize = 20
  const [kw, setKw] = useState(q)
  const [form] = Form.useForm()
  const [coords, setCoords] = useState<Coords>(EMPTY_COORDS)
  const watchNumber = Form.useWatch('number', form)
  const watchKind = Form.useWatch('kind', form)

  const updateFilter = (patch: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      const sv = v === undefined || v === null ? '' : String(v)
      if (!sv || (k === 'page' && sv === '1')) next.delete(k)
      else next.set(k, sv)
    }
    setParams(next, { replace: true })
  }

  // 响应侧栏「+ 发起审查」（/tasks?new=1）或其他页面带 PR 坐标跳来「前往发起审查」。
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
      // 深链/侧栏召唤都先清空再填，避免沿用上次会话残留的仓/PR 坐标
      form.resetFields()
      setCoords(EMPTY_COORDS)
      if (o && r) {
        setCoords({ platform: p || defaultPlatform(opts), owner: o, repo: r })
        if (n) form.setFieldsValue({ number: Number(n) || undefined })
      }
      setDrawerOpen(true)
      sp.delete('new')
      sp.delete('platform')
      sp.delete('owner')
      sp.delete('repo')
      sp.delete('number')
      setParams(sp, { replace: true })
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
    data: paged,
    loading,
    errorText: loadErr,
    refresh,
  } = useApi(
    async () => {
      const parsed = repoFilter ? parseRepoKey(repoFilter) : null
      return api.listTasksPaged({
        status: status || undefined,
        limit: pageSize,
        offset: (page - 1) * pageSize,
        platform: parsed?.platform || undefined,
        owner: parsed?.owner || undefined,
        repo: parsed?.repo || undefined,
        kind: kindFilter || undefined,
        q: q || undefined,
      })
    },
    { refreshDeps: [status, repoFilter, kindFilter, q, page], errorFallback: '加载任务列表失败' },
  )
  const list = paged?.tasks ?? []
  const totalCount = paged?.total ?? 0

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
            统一跟踪自动触发与手动发起的代码审查任务，状态实时同步。
          </Typography.Paragraph>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void refresh()}>
            刷新
          </Button>
          {canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                // 手动打开＝全新发起：清掉上次坐标/PR，避免「怎么还是上回那个仓」
                form.resetFields()
                setCoords(EMPTY_COORDS)
                setDrawerOpen(true)
              }}
            >
              发起审查
            </Button>
          )}
        </Space>
      </div>

      <LoadError error={loadErr} onRetry={() => void refresh()} />

      <Panel
        title="任务列表"
        extra={
          <Segmented
            size="small"
            value={status}
            onChange={(v) => updateFilter({ status: v as string, page: 1 })}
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
            onChange={(v) => updateFilter({ repoFilter: v || '', page: 1 })}
            options={repoFilterOptions}
          />
          <Select
            allowClear
            placeholder="全部类型"
            style={{ width: 140 }}
            value={kindFilter || undefined}
            onChange={(v) => updateFilter({ kind: v || '', page: 1 })}
            options={kindFilterOptions}
          />
          <Input.Search
            allowClear
            placeholder="搜索任务 ID / PR 号 / 提交"
            style={{ width: 230 }}
            value={kw}
            onChange={(e) => setKw(e.target.value)}
            onSearch={(v) => updateFilter({ q: v.trim(), page: 1 })}
          />
        </Space>

        <Table<TaskRow>
          rowKey={(r) =>
            r.id ||
            r.task_id ||
            `${r.platform}/${r.owner}/${r.repo}#${r.number}@${r.created_at || r.updated_at || ''}`
          }
          loading={loading}
          dataSource={list}
          scroll={{ x: 880 }}
          pagination={{
            current: page,
            pageSize,
            total: totalCount,
            showSizeChanger: false,
            showTotal: (tot) => `共 ${tot} 条`,
            onChange: (p) => updateFilter({ page: p }),
          }}
          columns={[
            {
              title: 'PR / MR',
              render: (_, r) => {
                const tid = r.id || r.task_id || ''
                return (
                  <Link to={`/tasks/${tid}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                    <Space size={t.space.xs} wrap={false}>
                      <Tag style={{ marginInlineEnd: 0 }}>{platformLabel(r.platform)}</Tag>
                      <span className="mono t-sm">
                        {r.owner}/{r.repo}
                      </span>
                      <span className="mono t-sm t-semibold" style={{ color: t.color.accent }}>
                        #{r.number}
                      </span>
                    </Space>
                  </Link>
                )
              },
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
              sorter: (a, b) => (a.status || '').localeCompare(b.status || ''),
              render: (s: string, r: TaskRow) => {
                // 过期/失败的行内原因悬停（v9.9.1）：列表不展开详情也能知道「为什么」。
                const reason = (r.fail_reason || '').trim()
                const st = (s || '').toLowerCase()
                const dot = <StatusDot status={s} />
                return (st === 'stale' || st === 'failed') && reason ? (
                  <Tooltip title={reason}>
                    <span>{dot}</span>
                  </Tooltip>
                ) : (
                  dot
                )
              },
            },
            {
              title: '裁决',
              dataIndex: 'verdict',
              width: 108,
              render: (v: string) => (v ? <VerdictBadge verdict={v} /> : '—'),
            },
            {
              title: '任务 ID',
              dataIndex: 'id',
              width: 136,
              render: (_, r) => {
                const tid = r.id || r.task_id || ''
                return (
                  <Link to={`/tasks/${tid}`} className="mono meta-sm">
                    {tid.slice(0, 12)}
                  </Link>
                )
              },
            },
            {
              title: '创建时间',
              dataIndex: 'created_at',
              width: 156,
              sorter: (a, b) => (a.created_at || '').localeCompare(b.created_at || ''),
              render: (v: string) => <span className="mono meta-sm">{fmtTime(v)}</span>,
            },
          ]}
        />
      </Panel>

      <Drawer
        placement="right"
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        size={560}
        destroyOnHidden
        title={
          <div style={{ lineHeight: 1.3 }}>
            <div style={{ fontSize: t.font.lg, fontWeight: t.weight.semibold }}>发起审查</div>
            <div className="meta-sm" style={{ marginTop: 2 }}>
              对指定 PR / MR 启动 R1–R5 多专家审查，结果回帖并进入任务列表
            </div>
          </div>
        }
      >
        <div className="quick-fill">
          <span className="qf-label">快速回填</span>
          <RecentTaskPicker
            onPick={pickTask}
            placeholder="从最近任务载入坐标"
            style={{ flex: 1, minWidth: 0 }}
          />
        </div>

        <Form form={form} layout="vertical" onFinish={onCreate} style={{ marginTop: t.space.xl }}>
          <div className="form-step">
            <div className="step-no">1</div>
            <div className="step-body">
              <div className="step-title">目标仓库</div>
              <div className="step-desc">选择平台与仓库；有最近任务时可从上方一键带入。</div>
              <Form.Item style={{ marginBottom: 0 }}>
                <RepoPicker value={activeCoords} onChange={setCoords} />
              </Form.Item>
            </div>
          </div>

          <div className="form-step">
            <div className="step-no">2</div>
            <div className="step-body">
              <div className="step-title">变更对象</div>
              <div className="step-desc">选择在开 PR，或直接填写编号——草稿 PR 不会受理。</div>
              <Form.Item
                name="number"
                style={{ marginBottom: 0 }}
                rules={[{ required: true, message: '请选择或填写 PR 号' }]}
              >
                <PRPicker coords={activeCoords} style={{ width: '100%' }} />
              </Form.Item>
            </div>
          </div>

          <div className="form-step">
            <div className="step-no">3</div>
            <div className="step-body">
              <div className="step-title">审查强度</div>
              <div className="step-desc">默认代码审查；可按需切换需求复核等类型。</div>
              <Form.Item name="kind" initialValue={KIND_CODE_REVIEW} style={{ marginBottom: 0 }}>
                <Select placeholder="任务类型" options={kindOptions} loading={!opts} />
              </Form.Item>
            </div>
          </div>
        </Form>

        {(() => {
          const n = typeof watchNumber === 'number' ? watchNumber : undefined
          const ready = !!(activeCoords.platform && activeCoords.owner && activeCoords.repo && n)
          return (
            <div className={`launch-preview${ready ? ' ready' : ''}`}>
              <div className="lp-label">{ready ? '即将发起' : '待填写'}</div>
              <div className="lp-main">
                {ready ? (
                  <>
                    对{' '}
                    <span className="mono">
                      {activeCoords.platform}/{activeCoords.owner}/{activeCoords.repo}#{n}
                    </span>{' '}
                    发起
                    {kindLabel(
                      kindNameOf((watchKind as number) || KIND_CODE_REVIEW, opts?.kinds),
                    )}{' '}
                    · 创建后可在任务列表跟踪进度
                  </>
                ) : (
                  '完成仓库与 PR 号后，这里会显示将要创建的审查任务'
                )}
              </div>
            </div>
          )
        })()}

        <div className="drawer-foot">
          <div className="foot-hint">写操作受权限门禁；创建失败会给出明确原因。</div>
          <Space>
            <Button onClick={() => setDrawerOpen(false)}>取消</Button>
            <Button
              type="primary"
              loading={creating}
              icon={<PlayCircleOutlined />}
              onClick={() => form.submit()}
            >
              发起审查
            </Button>
          </Space>
        </div>
      </Drawer>
    </div>
  )
}
