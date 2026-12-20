/**
 * Review Bot Studio（V12-d）：Bot 列表 / 创建编辑 / 发布回滚 / 版本 / 绑定 /
 * 试跑 / 导入导出 / 模板。写操作仅 admin（后端 canManage 二次校验）。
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
import type {
  AgentManifest,
  BotConfig,
  BotTemplate,
  HarnessProfile,
  ReviewBot,
} from '../api/client'
import { api, errMsg } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { EmptyHint, Panel } from '../components/Widgets'
import { copyToClipboard } from '../hooks/useClipboard'
import { useApi } from '../hooks/useApi'
import { t } from '../theme/tokens'
import BotBindingsDrawer from './bots/BindingsDrawer'
import BotFormDrawer from './bots/BotFormDrawer'
import BotVersionsDrawer from './bots/VersionsDrawer'
import {
  GATE_OPTIONS,
  MODE_OPTIONS,
  ROLE_LABEL,
  ROLE_OPTIONS,
  STATUS_LABEL,
  STATUS_TONE,
  templateToConfig,
  timeText,
} from './bots/shared'

export default function Bots() {
  const { message } = App.useApp()
  const { user } = useAuth()
  const canWrite = user?.scope === 'admin' || user?.role === 'admin'

  const [status, setStatus] = useState('')
  const [role, setRole] = useState('')
  const [q, setQ] = useState('')
  const [busyId, setBusyId] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ReviewBot | null>(null)
  const [preset, setPreset] = useState<Partial<BotConfig> | null>(null)
  const [templatesOpen, setTemplatesOpen] = useState(false)

  const [versionsBot, setVersionsBot] = useState<ReviewBot | null>(null)
  const [bindingsBot, setBindingsBot] = useState<ReviewBot | null>(null)

  const [exportBot, setExportBot] = useState<ReviewBot | null>(null)
  const [exportJson, setExportJson] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [importJson, setImportJson] = useState('')
  const [importSlug, setImportSlug] = useState('')
  const [importName, setImportName] = useState('')

  const [cloneBot, setCloneBot] = useState<ReviewBot | null>(null)
  const [cloneSlug, setCloneSlug] = useState('')
  const [cloneName, setCloneName] = useState('')

  const [dryBot, setDryBot] = useState<ReviewBot | null>(null)
  const [dryTask, setDryTask] = useState('')
  const [dryBusy, setDryBusy] = useState(false)
  const [dryForm] = Form.useForm<{
    platform: string
    owner: string
    repo: string
    number: string
  }>()

  const { data, loading, errorText, refresh } = useApi(
    async () => {
      const [botsRes, tplRes, agentsRes, profilesRes] = await Promise.all([
        api.listBots({
          status: status || undefined,
          role: role || undefined,
          q: q || undefined,
          limit: 100,
        }),
        api.listBotTemplates(),
        api.listAgents(),
        api.listHarnessProfiles({ status: 'published', limit: 100 }),
      ])
      return {
        bots: botsRes.bots ?? [],
        total: botsRes.total ?? 0,
        templates: tplRes.templates ?? [],
        agents: agentsRes.agents ?? [],
        profiles: profilesRes.profiles ?? [],
      }
    },
    { refreshDeps: [status, role, q], errorFallback: 'Bot 列表加载失败' },
  )
  const bots = data?.bots ?? []
  const templates: BotTemplate[] = data?.templates ?? []
  const agents: AgentManifest[] = data?.agents ?? []
  const profiles: HarnessProfile[] = data?.profiles ?? []

  const openCreate = (nextPreset: Partial<BotConfig> | null = null) => {
    setEditing(null)
    setPreset(nextPreset)
    setFormOpen(true)
  }
  const openEdit = (b: ReviewBot) => {
    setEditing(b)
    setPreset(null)
    setFormOpen(true)
  }

  const doPublish = async (b: ReviewBot) => {
    setBusyId(b.id)
    try {
      await api.publishBot(b.id)
      message.success(`${b.name} 已发布新版本`)
      await refresh()
    } catch (e) {
      message.error(errMsg(e, '发布失败'))
    } finally {
      setBusyId('')
    }
  }

  const doDelete = async (b: ReviewBot) => {
    setBusyId(b.id)
    try {
      await api.deleteBot(b.id)
      message.success(`${b.name} 已删除`)
      await refresh()
    } catch (e) {
      message.error(errMsg(e, '删除失败'))
    } finally {
      setBusyId('')
    }
  }

  const doExport = async (b: ReviewBot) => {
    try {
      const res = await api.exportBot(b.id)
      setExportBot(b)
      setExportJson(res.config_json)
    } catch (e) {
      message.error(errMsg(e, '导出失败'))
    }
  }

  const openClone = (b: ReviewBot) => {
    setCloneBot(b)
    setCloneSlug(`${b.slug}-copy`)
    setCloneName(`${b.name}（副本）`)
  }

  const doClone = async () => {
    if (!cloneBot) return
    setBusyId(cloneBot.id)
    try {
      await api.cloneBot(cloneBot.id, cloneSlug.trim(), cloneName.trim() || undefined)
      message.success('已克隆为新草稿')
      setCloneBot(null)
      await refresh()
    } catch (e) {
      message.error(errMsg(e, '克隆失败'))
    } finally {
      setBusyId('')
    }
  }

  const doImport = async () => {
    let cfg: BotConfig
    try {
      cfg = JSON.parse(importJson) as BotConfig
    } catch {
      message.error('配置 JSON 解析失败')
      return
    }
    try {
      await api.importBot(cfg, importSlug.trim() || undefined, importName.trim() || undefined)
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

  const openDryRun = (b: ReviewBot) => {
    setDryBot(b)
    setDryTask('')
    dryForm.resetFields()
  }

  const doDryRun = async () => {
    if (!dryBot) return
    try {
      const v = await dryForm.validateFields()
      setDryBusy(true)
      const res = await api.dryRunBot(dryBot.id, {
        platform: v.platform.trim(),
        owner: v.owner.trim(),
        repo: v.repo.trim(),
        number: v.number.trim(),
      })
      setDryTask(res.task_id)
      message.success('已创建 dry-run 任务（零平台副作用），可到任务详情查看结果')
    } catch (e) {
      if (e instanceof Error) message.error(errMsg(e, '试跑失败'))
    } finally {
      setDryBusy(false)
    }
  }

  const applyBotTemplate = (tpl: BotTemplate) => {
    setTemplatesOpen(false)
    openCreate(templateToConfig(tpl))
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Typography.Title level={3} className="page-title">
            审查 Bots
          </Typography.Title>
          <Typography.Paragraph className="page-sub">
            创建专业审查 Bot：角色 + Coding Harness + 指令 + 触发条件 + 门禁模式。发布后
            可绑定仓库参与审查；试跑走 dry-run 任务，零平台副作用。
          </Typography.Paragraph>
        </div>
        <Space wrap>
          <Select
            allowClear
            placeholder="全部状态"
            style={{ width: 130 }}
            value={status || undefined}
            onChange={(v) => setStatus(v || '')}
            options={[
              { value: 'draft', label: '草稿' },
              { value: 'published', label: '已发布' },
              { value: 'disabled', label: '已停用' },
            ]}
          />
          <Select
            allowClear
            placeholder="全部角色"
            style={{ width: 150 }}
            value={role || undefined}
            onChange={(v) => setRole(v || '')}
            options={ROLE_OPTIONS}
          />
          <Input.Search
            allowClear
            placeholder="搜索名称 / slug"
            style={{ width: 220 }}
            onSearch={(v) => setQ(v.trim())}
          />
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void refresh()}>
            刷新
          </Button>
          <Button disabled={!canWrite} onClick={() => setImportOpen(true)}>
            导入
          </Button>
          <Button onClick={() => setTemplatesOpen(true)}>模板</Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={!canWrite}
            onClick={() => openCreate()}
          >
            新建 Bot
          </Button>
        </Space>
      </div>

      {!canWrite && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: t.space.lg }}
          title="只读视图"
          description="Bot 创建/编辑/发布/绑定/试跑需要平台管理权（admin）。"
        />
      )}
      {errorText && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: t.space.lg }}
          title="Bot 列表加载失败"
          description={errorText}
          action={
            <Button size="small" onClick={() => void refresh()}>
              重试
            </Button>
          }
        />
      )}

      <Panel className="section" title={`Bot 清单（${data?.total ?? bots.length}）`}>
        {bots.length === 0 && !loading ? (
          <EmptyHint description="暂无 Review Bot；可从模板或新建开始" />
        ) : (
          <Table<ReviewBot>
            size="small"
            rowKey="id"
            loading={loading}
            dataSource={bots}
            pagination={false}
            scroll={{ x: 1320 }}
            columns={[
              {
                title: '名称 / Slug',
                width: 240,
                render: (_, b) => (
                  <span>
                    <Typography.Text strong>{b.name}</Typography.Text>
                    <div className="mono meta-sm">{b.slug}</div>
                  </span>
                ),
              },
              {
                title: '角色',
                dataIndex: 'role',
                width: 130,
                render: (v: string) => ROLE_LABEL[v] || v,
              },
              {
                title: 'Harness',
                dataIndex: 'harness',
                width: 140,
                render: (v: string) => <span className="mono">{v}</span>,
              },
              {
                title: '模式 / 门禁',
                width: 190,
                render: (_, b) => (
                  <Space size={4} wrap>
                    <Tag>
                      {MODE_OPTIONS.find((x) => x.value === b.execution_mode)?.label.split(
                        ' ',
                      )[0] || b.execution_mode}
                    </Tag>
                    <Tag color={b.gate_mode === 'blocking' ? 'red' : 'default'}>
                      {GATE_OPTIONS.find((x) => x.value === b.gate_mode)?.label.split(' ')[0] ||
                        b.gate_mode}
                    </Tag>
                  </Space>
                ),
              },
              {
                title: '状态 / 版本',
                width: 190,
                render: (_, b) => (
                  <Space size={6} wrap>
                    <span className={`sev sev-${STATUS_TONE[b.status] || 'info'}`}>
                      {STATUS_LABEL[b.status] || b.status}
                    </span>
                    <span className="mono meta-sm">v{b.current_version}</span>
                    {b.dirty && <Tag color="warning">有未发布修改</Tag>}
                  </Space>
                ),
              },
              {
                title: '更新时间',
                dataIndex: 'updated_at',
                width: 170,
                render: (v?: number) => timeText(v),
              },
              {
                title: '操作',
                width: 330,
                render: (_, b) => (
                  <Space size={0} wrap>
                    <Button
                      size="small"
                      type="link"
                      disabled={!canWrite}
                      onClick={() => openEdit(b)}
                    >
                      编辑
                    </Button>
                    <Button
                      size="small"
                      type="link"
                      disabled={!canWrite}
                      loading={busyId === b.id}
                      onClick={() => void doPublish(b)}
                    >
                      发布
                    </Button>
                    <Button size="small" type="link" onClick={() => setVersionsBot(b)}>
                      版本
                    </Button>
                    <Button
                      size="small"
                      type="link"
                      disabled={!canWrite}
                      onClick={() => setBindingsBot(b)}
                    >
                      绑定
                    </Button>
                    <Button
                      size="small"
                      type="link"
                      disabled={!canWrite}
                      onClick={() => openDryRun(b)}
                    >
                      试跑
                    </Button>
                    <Dropdown
                      menu={{
                        items: [
                          { key: 'clone', label: '克隆' },
                          { key: 'export', label: '导出 JSON' },
                          { type: 'divider' },
                          { key: 'delete', label: '删除', danger: true },
                        ],
                        onClick: ({ key }) => {
                          if (key === 'clone') openClone(b)
                          if (key === 'export') void doExport(b)
                          if (key === 'delete') {
                            Modal.confirm({
                              title: `删除 Bot「${b.name}」`,
                              content: '软删除后列表不可见，版本历史保留；绑定将不再生效。',
                              okText: '删除',
                              okButtonProps: { danger: true },
                              onOk: () => doDelete(b),
                            })
                          }
                        },
                      }}
                      disabled={!canWrite}
                    >
                      <Button size="small" type="link" icon={<MoreOutlined />} />
                    </Dropdown>
                  </Space>
                ),
              },
            ]}
          />
        )}
      </Panel>

      <BotFormDrawer
        open={formOpen}
        bot={editing}
        preset={preset}
        templates={templates}
        agents={agents}
        profiles={profiles}
        onClose={() => setFormOpen(false)}
        onSaved={() => void refresh()}
      />
      <BotVersionsDrawer
        open={Boolean(versionsBot)}
        bot={versionsBot}
        onClose={() => setVersionsBot(null)}
        onChanged={() => void refresh()}
      />
      <BotBindingsDrawer
        open={Boolean(bindingsBot)}
        bot={bindingsBot}
        onClose={() => setBindingsBot(null)}
      />

      <Modal
        title="内置 Bot 模板"
        open={templatesOpen}
        footer={null}
        width={760}
        onCancel={() => setTemplatesOpen(false)}
      >
        <Table<BotTemplate>
          size="small"
          rowKey="key"
          dataSource={templates}
          pagination={false}
          columns={[
            { title: '模板', dataIndex: 'name', width: 150 },
            {
              title: '角色',
              dataIndex: 'role',
              width: 120,
              render: (v: string) => ROLE_LABEL[v] || v,
            },
            {
              title: '默认门禁',
              dataIndex: 'gate_mode',
              width: 110,
              render: (v: string) => (v === 'blocking' ? 'Blocking' : 'Advisory'),
            },
            { title: '说明', dataIndex: 'description', render: (v?: string) => v || '—' },
            {
              title: '操作',
              width: 80,
              render: (_, tpl) => (
                <Button size="small" type="link" onClick={() => applyBotTemplate(tpl)}>
                  使用
                </Button>
              ),
            },
          ]}
        />
      </Modal>

      <Modal
        title={`导出配置 · ${exportBot?.name || ''}`}
        open={Boolean(exportBot)}
        width={720}
        onCancel={() => setExportBot(null)}
        footer={
          <Space>
            <Button
              onClick={() => {
                void copyToClipboard(exportJson).then((ok) => {
                  if (ok) message.success('已复制到剪贴板')
                  else message.error('复制失败，请手动选中 JSON 复制')
                })
              }}
            >
              复制 JSON
            </Button>
            <Button type="primary" onClick={() => setExportBot(null)}>
              关闭
            </Button>
          </Space>
        }
      >
        <Input.TextArea value={exportJson} readOnly rows={16} />
      </Modal>

      <Modal
        title="导入 Bot 配置"
        open={importOpen}
        width={720}
        onCancel={() => setImportOpen(false)}
        onOk={() => void doImport()}
        okText="导入为草稿"
      >
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          <Input
            placeholder="新 slug（可选；留空沿用配置内 slug）"
            value={importSlug}
            onChange={(e) => setImportSlug(e.target.value)}
          />
          <Input
            placeholder="新名称（可选）"
            value={importName}
            onChange={(e) => setImportName(e.target.value)}
          />
          <Input.TextArea
            rows={14}
            placeholder='粘贴 argus.bot/v1 JSON，例如 {"schema_version":"argus.bot/v1",...}'
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
          />
        </Space>
      </Modal>

      <Modal
        title="克隆 Bot"
        open={Boolean(cloneBot)}
        onCancel={() => setCloneBot(null)}
        onOk={() => void doClone()}
        okText="克隆为草稿"
        confirmLoading={busyId === cloneBot?.id}
      >
        <Form layout="vertical">
          <Form.Item label="新 Slug" required>
            <Input value={cloneSlug} onChange={(e) => setCloneSlug(e.target.value)} />
          </Form.Item>
          <Form.Item label="新名称">
            <Input value={cloneName} onChange={(e) => setCloneName(e.target.value)} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`试跑 Bot · ${dryBot?.name || ''}`}
        open={Boolean(dryBot)}
        onCancel={() => setDryBot(null)}
        onOk={() => void doDryRun()}
        okText="创建 dry-run 任务"
        confirmLoading={dryBusy}
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          title="零平台副作用"
          description="只分析不回帖、不写 fix 分支；结果到任务详情查看。"
        />
        <Form form={dryForm} layout="vertical">
          <Form.Item name="platform" label="Platform" rules={[{ required: true }]}>
            <Input placeholder="gitea" />
          </Form.Item>
          <Form.Item name="owner" label="Owner" rules={[{ required: true }]}>
            <Input placeholder="acme" />
          </Form.Item>
          <Form.Item name="repo" label="Repo" rules={[{ required: true }]}>
            <Input placeholder="svc" />
          </Form.Item>
          <Form.Item name="number" label="PR / MR 号" rules={[{ required: true }]}>
            <Input placeholder="123" />
          </Form.Item>
        </Form>
        {dryTask && (
          <Alert
            type="success"
            showIcon
            title="dry-run 任务已创建"
            description={
              <a href={`/tasks/${dryTask}`} target="_blank" rel="noreferrer">
                {dryTask}（打开任务详情）
              </a>
            }
          />
        )}
      </Modal>
    </div>
  )
}
