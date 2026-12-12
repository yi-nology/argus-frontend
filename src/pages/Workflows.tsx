/**
 * Review Workflow Studio（V13）：列表 / 创建编辑 / 发布回滚 / 版本 / 绑定 /
 * 试跑 / 模板 / 导入导出。写操作仅 admin（后端 canManage 二次校验）。
 */
import { useState } from 'react'
import {
  Alert,
  App,
  Button,
  Dropdown,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd'
import { MoreOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import type { ReviewBot, ReviewWorkflow, WorkflowConfig, WorkflowTemplate } from '../api/client'
import { api, errMsg } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { EmptyHint, Panel } from '../components/Widgets'
import { useApi } from '../hooks/useApi'
import WorkflowBindingsDrawer from './workflows/BindingsDrawer'
import WorkflowFormDrawer from './workflows/WorkflowFormDrawer'
import WorkflowVersionsDrawer from './workflows/VersionsDrawer'
import {
  WORKFLOW_STATUS_LABEL,
  WORKFLOW_STATUS_TONE,
  parseWorkflowConfig,
  stepsSummary,
  timeText,
} from './workflows/shared'

export default function Workflows() {
  const { message } = App.useApp()
  const { user } = useAuth()
  const canWrite = user?.scope === 'admin' || user?.role === 'admin'

  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [busyId, setBusyId] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ReviewWorkflow | null>(null)
  const [preset, setPreset] = useState<WorkflowConfig | null>(null)
  const [templatesOpen, setTemplatesOpen] = useState(false)

  const [versionsWf, setVersionsWf] = useState<ReviewWorkflow | null>(null)
  const [bindingsWf, setBindingsWf] = useState<ReviewWorkflow | null>(null)

  const [exportWf, setExportWf] = useState<ReviewWorkflow | null>(null)
  const [exportJson, setExportJson] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [importJson, setImportJson] = useState('')
  const [importSlug, setImportSlug] = useState('')
  const [importName, setImportName] = useState('')

  const [cloneWf, setCloneWf] = useState<StateClone | null>(null)
  const [cloneSlug, setCloneSlug] = useState('')
  const [cloneName, setCloneName] = useState('')

  const [dryWf, setDryWf] = useState<ReviewWorkflow | null>(null)
  const [dryBusy, setDryBusy] = useState(false)
  const [dryForm] = Form.useForm<{
    platform: string
    owner: string
    repo: string
    number: string
  }>()

  const { data, loading, errorText, refresh } = useApi(
    async () => {
      const [wfRes, tplRes, botsRes] = await Promise.all([
        api.listWorkflows({ status: status || undefined, q: q || undefined, limit: 100 }),
        api.listWorkflowTemplates(),
        api.listBots({ status: 'published', limit: 100 }),
      ])
      return {
        workflows: wfRes.workflows ?? [],
        total: wfRes.total ?? 0,
        templates: tplRes.templates ?? [],
        bots: botsRes.bots ?? [],
      }
    },
    { refreshDeps: [status, q], errorFallback: '工作流列表加载失败' },
  )
  const workflows = data?.workflows ?? []
  const templates: WorkflowTemplate[] = data?.templates ?? []
  const bots: ReviewBot[] = data?.bots ?? []
  const botModes = Object.fromEntries(bots.map((b) => [b.slug, b.execution_mode || 'native']))

  const openCreate = (nextPreset: WorkflowConfig | null = null) => {
    setEditing(null)
    setPreset(nextPreset)
    setFormOpen(true)
  }
  const openEdit = (w: ReviewWorkflow) => {
    setEditing(w)
    setPreset(null)
    setFormOpen(true)
  }

  const doPublish = async (w: ReviewWorkflow) => {
    setBusyId(w.id)
    try {
      await api.publishWorkflow(w.id)
      message.success(`${w.name} 已发布新版本`)
      await refresh()
    } catch (e) {
      message.error(errMsg(e, '发布失败'))
    } finally {
      setBusyId('')
    }
  }

  const doDelete = async (w: ReviewWorkflow) => {
    setBusyId(w.id)
    try {
      await api.deleteWorkflow(w.id)
      message.success('工作流已删除（软删除；绑定已级联停用）')
      await refresh()
    } catch (e) {
      message.error(errMsg(e, '删除失败'))
    } finally {
      setBusyId('')
    }
  }

  const doExport = async (w: ReviewWorkflow) => {
    try {
      const res = await api.exportWorkflow(w.id)
      setExportWf(w)
      setExportJson(res.config_json || '')
    } catch (e) {
      message.error(errMsg(e, '导出失败'))
    }
  }

  const doImport = async () => {
    let cfg: WorkflowConfig
    try {
      cfg = JSON.parse(importJson) as WorkflowConfig
    } catch {
      message.error('导入内容不是合法 JSON')
      return
    }
    try {
      await api.importWorkflow(cfg, importSlug.trim() || undefined, importName.trim() || undefined)
      message.success('已导入为草稿')
      setImportOpen(false)
      setImportJson('')
      setImportSlug('')
      setImportName('')
      await refresh()
    } catch (e) {
      message.error(errMsg(e, '导入失败'))
    }
  }

  const doClone = async () => {
    if (!cloneWf) return
    try {
      await api.cloneWorkflow(cloneWf.id, cloneSlug.trim(), cloneName.trim() || undefined)
      message.success('已克隆为新草稿')
      setCloneWf(null)
      setCloneSlug('')
      setCloneName('')
      await refresh()
    } catch (e) {
      message.error(errMsg(e, '克隆失败'))
    }
  }

  const doDryRun = async () => {
    if (!dryWf) return
    try {
      const v = await dryForm.validateFields()
      setDryBusy(true)
      const res = await api.dryRunWorkflow(dryWf.id, {
        platform: v.platform.trim(),
        owner: v.owner.trim(),
        repo: v.repo.trim(),
        number: v.number.trim(),
      })
      message.success(`试跑任务已创建：${res.task_id}（零副作用，可在审查任务页跟踪）`)
      setDryWf(null)
      dryForm.resetFields()
    } catch (e) {
      message.error(errMsg(e, '试跑创建失败'))
    } finally {
      setDryBusy(false)
    }
  }

  const columns = [
    {
      title: '工作流',
      render: (_: unknown, w: ReviewWorkflow) => (
        <div>
          <div>
            <Typography.Text strong>{w.name}</Typography.Text>
            <Typography.Text type="secondary" style={{ marginLeft: 8 }}>
              {w.slug}
            </Typography.Text>
          </div>
          {w.description ? (
            <Typography.Text type="secondary" className="t-xs">
              {w.description}
            </Typography.Text>
          ) : null}
        </div>
      ),
    },
    {
      title: '状态',
      width: 110,
      render: (_: unknown, w: ReviewWorkflow) => (
        <Tag color={WORKFLOW_STATUS_TONE[w.status] || 'default'}>
          {WORKFLOW_STATUS_LABEL[w.status] || w.status}
          {w.dirty ? ' · 有改动' : ''}
        </Tag>
      ),
    },
    {
      title: '当前版本',
      dataIndex: 'current_version',
      width: 100,
      render: (v: number) => (v > 0 ? `v${v}` : '—'),
    },
    {
      title: '步骤',
      render: (_: unknown, w: ReviewWorkflow) => {
        const cfg = parseWorkflowConfig(w.config_json)
        return (
          <Typography.Text className="t-xs" type="secondary" code>
            {stepsSummary(cfg, botModes)}
          </Typography.Text>
        )
      },
    },
    {
      title: '更新时间',
      width: 170,
      render: (_: unknown, w: ReviewWorkflow) => timeText(w.updated_at),
    },
    {
      title: '操作',
      width: 150,
      render: (_: unknown, w: ReviewWorkflow) => (
        <Space size={4}>
          <Button size="small" onClick={() => openEdit(w)} disabled={!canWrite}>
            编辑
          </Button>
          <Button
            size="small"
            type="primary"
            ghost
            loading={busyId === w.id}
            disabled={!canWrite || w.status !== 'published'}
            onClick={() => void doPublish(w)}
          >
            发布
          </Button>
          <Dropdown
            menu={{
              items: [
                { key: 'versions', label: '版本 / 回滚' },
                { key: 'bindings', label: '仓库绑定' },
                { key: 'dry', label: '试跑（零副作用）' },
                { key: 'clone', label: '克隆' },
                { key: 'export', label: '导出 JSON' },
                { key: 'delete', label: '删除', danger: true },
              ],
              onClick: ({ key }) => {
                if (key === 'versions') setVersionsWf(w)
                if (key === 'bindings') setBindingsWf(w)
                if (key === 'dry') setDryWf(w)
                if (key === 'export') void doExport(w)
                if (key === 'clone') {
                  setCloneWf({ id: w.id, name: w.name } as StateClone)
                  setCloneSlug(`${w.slug}-copy`)
                  setCloneName(`${w.name} 副本`)
                }
                if (key === 'delete') {
                  Modal.confirm({
                    title: `删除工作流 ${w.name}？`,
                    content: '软删除；已绑定仓库会级联停用绑定。',
                    okButtonProps: { danger: true },
                    onOk: () => doDelete(w),
                  })
                }
              },
            }}
          >
            <Button size="small" icon={<MoreOutlined />} disabled={!canWrite} />
          </Dropdown>
        </Space>
      ),
    },
  ]

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Typography.Title level={3} className="page-title">
            审查工作流
          </Typography.Title>
          <Typography.Paragraph className="page-sub">
            多 Bot 审查编排：DAG 步骤、条件路由（match +
            min_impact_risk）、委派节点、步骤预算；发布后绑定仓库生效，重试由任务快照冻结版本口径。
          </Typography.Paragraph>
        </div>
        <Space wrap>
          <Select
            style={{ width: 140 }}
            placeholder="状态"
            allowClear
            value={status || undefined}
            onChange={(v) => setStatus(v || '')}
            options={Object.entries(WORKFLOW_STATUS_LABEL).map(([value, label]) => ({
              value,
              label,
            }))}
          />
          <Input
            style={{ width: 180 }}
            placeholder="搜索 slug/名称"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            allowClear
          />
          <Button icon={<ReloadOutlined />} onClick={() => void refresh()} loading={loading}>
            刷新
          </Button>
          <Button
            icon={<PlusOutlined />}
            type="primary"
            onClick={() => openCreate(null)}
            disabled={!canWrite}
          >
            新建工作流
          </Button>
          <Button onClick={() => setTemplatesOpen(true)}>模板</Button>
          <Button onClick={() => setImportOpen(true)} disabled={!canWrite}>
            导入
          </Button>
        </Space>
      </div>

      <Panel>
        {errorText ? (
          <Alert type="error" showIcon message={errorText} style={{ marginBottom: 12 }} />
        ) : null}
        {workflows.length === 0 && !loading ? (
          <EmptyHint description="还没有工作流——从模板或新建开始，发布后绑定到仓库生效" />
        ) : (
          <Table
            rowKey="id"
            size="small"
            loading={loading}
            dataSource={workflows}
            columns={columns}
          />
        )}

        <WorkflowFormDrawer
          open={formOpen}
          workflow={editing}
          preset={preset}
          templates={templates}
          bots={bots}
          onClose={() => setFormOpen(false)}
          onSaved={() => void refresh()}
        />
        <WorkflowVersionsDrawer
          open={!!versionsWf}
          workflow={versionsWf}
          onClose={() => setVersionsWf(null)}
          onRolledBack={() => void refresh()}
        />
        <WorkflowBindingsDrawer
          open={!!bindingsWf}
          workflow={bindingsWf}
          onClose={() => setBindingsWf(null)}
          onMutated={() => void refresh()}
        />

        {/* 模板 */}
        <Modal
          title="内置工作流模板"
          open={templatesOpen}
          footer={null}
          onCancel={() => setTemplatesOpen(false)}
          width={640}
        >
          <Space direction="vertical" style={{ width: '100%' }}>
            {templates.map((t) => (
              <div
                key={t.slug}
                style={{
                  border: '1px solid var(--ant-color-border, #ddd)',
                  borderRadius: 8,
                  padding: 12,
                }}
              >
                <div>
                  <Typography.Text strong>{t.name}</Typography.Text>
                  <Typography.Text type="secondary" style={{ marginLeft: 8 }}>
                    {t.slug}
                  </Typography.Text>
                </div>
                <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
                  {t.description}
                </Typography.Paragraph>
                <Button
                  size="small"
                  type="primary"
                  ghost
                  onClick={() => {
                    setTemplatesOpen(false)
                    openCreate(parseWorkflowConfig(t.config_json))
                  }}
                >
                  用此模板新建
                </Button>
              </div>
            ))}
          </Space>
        </Modal>

        {/* 导出 */}
        <Modal
          title={`导出 · ${exportWf?.name || ''}`}
          open={!!exportWf}
          footer={null}
          onCancel={() => setExportWf(null)}
          width={680}
        >
          <Input.TextArea
            rows={14}
            value={exportJson}
            readOnly
            style={{ fontFamily: 'monospace' }}
          />
        </Modal>

        {/* 导入 */}
        <Modal
          title="导入工作流（schema v1 JSON）"
          open={importOpen}
          onOk={() => void doImport()}
          onCancel={() => setImportOpen(false)}
          width={680}
          okText="导入为草稿"
        >
          <Space direction="vertical" style={{ width: '100%' }}>
            <Space>
              <Input
                style={{ width: 220 }}
                placeholder="覆盖 slug（可选）"
                value={importSlug}
                onChange={(e) => setImportSlug(e.target.value)}
              />
              <Input
                style={{ width: 220 }}
                placeholder="覆盖名称（可选）"
                value={importName}
                onChange={(e) => setImportName(e.target.value)}
              />
            </Space>
            <Input.TextArea
              rows={12}
              placeholder='{"schema_version":"argus.workflow/v1", ...}'
              value={importJson}
              onChange={(e) => setImportJson(e.target.value)}
              style={{ fontFamily: 'monospace' }}
            />
          </Space>
        </Modal>

        {/* 克隆 */}
        <Modal
          title={`克隆 · ${cloneWf?.name || ''}`}
          open={!!cloneWf}
          onOk={() => void doClone()}
          onCancel={() => setCloneWf(null)}
          okText="克隆"
        >
          <Space direction="vertical" style={{ width: '100%' }}>
            <Input
              placeholder="新 slug"
              value={cloneSlug}
              onChange={(e) => setCloneSlug(e.target.value)}
            />
            <Input
              placeholder="新名称（可选）"
              value={cloneName}
              onChange={(e) => setCloneName(e.target.value)}
            />
          </Space>
        </Modal>

        {/* 试跑 */}
        <Modal
          title={`试跑工作流 · ${dryWf?.name || ''}`}
          open={!!dryWf}
          onOk={() => void doDryRun()}
          onCancel={() => setDryWf(null)}
          okText="创建试跑任务"
          okButtonProps={{ loading: dryBusy }}
        >
          <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
            异步创建 dry_run 任务（分析照跑、不回帖/无副作用）；同 PR 有在飞任务时后端返回 409。
          </Typography.Paragraph>
          <Form form={dryForm} layout="vertical">
            <div
              style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}
            >
              <Form.Item name="platform" label="Platform" rules={[{ required: true }]}>
                <Input placeholder="gitea" />
              </Form.Item>
              <Form.Item name="owner" label="Owner" rules={[{ required: true }]}>
                <Input placeholder="owner" />
              </Form.Item>
              <Form.Item name="repo" label="Repo" rules={[{ required: true }]}>
                <Input placeholder="repo" />
              </Form.Item>
              <Form.Item name="number" label="PR/MR 号" rules={[{ required: true }]}>
                <Input placeholder="12" />
              </Form.Item>
            </div>
          </Form>
        </Modal>
      </Panel>
    </div>
  )
}

/** 克隆弹窗只需要 id/name；避免整行对象透传。 */
interface StateClone {
  id: string
  name: string
}
