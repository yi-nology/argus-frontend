import { useEffect, useMemo, useState } from 'react'
import { App, Button, Drawer, Form, Input, InputNumber, Select, Space, Typography } from 'antd'
import type {
  AgentManifest,
  BotConfig,
  BotTemplate,
  HarnessProfile,
  ReviewBot,
} from '../../api/client'
import { api, errMsg } from '../../api/client'
import {
  EVENT_OPTIONS,
  GATE_OPTIONS,
  MODE_OPTIONS,
  ROLE_OPTIONS,
  SANDBOX_OPTIONS,
  botToConfig,
  emptyBotConfig,
  harnessOptions,
  templateToConfig,
} from './shared'

interface FormValues {
  harness_profile?: string
  name: string
  slug: string
  description?: string
  role: string
  harness: string
  execution_mode: string
  gate_mode: string
  instructions?: string
  skill_refs?: string[]
  paths?: string[]
  labels?: string[]
  events?: string[]
  trigger_match?: string
  timeout_seconds?: number
  sandbox?: string
  max_review_n?: number
  model?: string
}

const toValues = (cfg: BotConfig): FormValues => ({
  harness_profile: cfg.harness_profile || '',
  name: cfg.name,
  slug: cfg.slug,
  description: cfg.description || '',
  role: cfg.role,
  harness: cfg.harness,
  execution_mode: cfg.execution_mode || 'native',
  gate_mode: cfg.gate_mode || 'advisory',
  instructions: cfg.instructions || '',
  skill_refs: cfg.skill_refs || [],
  paths: cfg.triggers?.paths || [],
  labels: cfg.triggers?.labels || [],
  events: cfg.triggers?.events || [],
  trigger_match: cfg.triggers?.match || 'any',
  timeout_seconds: cfg.execution?.timeout_seconds ?? 900,
  sandbox: cfg.execution?.sandbox || 'readonly',
  max_review_n: cfg.execution?.max_review_n ?? 1,
  model: cfg.model || '',
})

export default function BotFormDrawer({
  open,
  bot,
  preset,
  templates,
  agents,
  profiles,
  onClose,
  onSaved,
}: {
  open: boolean
  bot: ReviewBot | null
  preset: Partial<BotConfig> | null
  templates: BotTemplate[]
  agents: AgentManifest[]
  /** 已发布 HarnessProfile 候选（slug；引用后执行画像以 profile 为准）。 */
  profiles: HarnessProfile[]
  onClose: () => void
  onSaved: () => void
}) {
  const { message } = App.useApp()
  const [form] = Form.useForm<FormValues>()
  const [saving, setSaving] = useState(false)
  const [templateKey, setTemplateKey] = useState<string>('')
  const harnesses = useMemo(() => harnessOptions(agents), [agents])

  useEffect(() => {
    if (!open) return
    const base = bot ? botToConfig(bot) : { ...emptyBotConfig(), ...(preset || {}) }
    form.setFieldsValue(toValues(base as BotConfig))
    setTemplateKey('')
  }, [open, bot, preset, form])

  const applyTemplate = (key: string) => {
    setTemplateKey(key)
    const tpl = templates.find((x) => x.key === key)
    if (!tpl) return
    const cfg = templateToConfig(tpl)
    form.setFieldsValue({
      role: cfg.role,
      gate_mode: cfg.gate_mode,
      instructions: cfg.instructions,
      skill_refs: cfg.skill_refs,
      paths: cfg.triggers?.paths || [],
      labels: cfg.triggers?.labels || [],
      events: cfg.triggers?.events || [],
    })
  }

  const submit = async () => {
    let v: FormValues
    try {
      v = await form.validateFields()
    } catch {
      return
    }
    const cfg: BotConfig = {
      schema_version: 'argus.bot/v1',
      slug: v.slug.trim(),
      name: v.name.trim(),
      description: (v.description || '').trim(),
      role: v.role,
      harness: v.harness,
      execution_mode: v.execution_mode,
      gate_mode: v.gate_mode,
      instructions: (v.instructions || '').trim(),
      skill_refs: v.skill_refs || [],
      triggers: {
        paths: v.paths || [],
        labels: v.labels || [],
        events: v.events || [],
        match: v.trigger_match || 'any',
      },
      execution: {
        timeout_seconds: v.timeout_seconds ?? 900,
        sandbox: v.sandbox || 'readonly',
        max_review_n: v.max_review_n ?? 1,
      },
      model: (v.model || '').trim(),
      harness_profile: v.harness_profile || '',
    }
    setSaving(true)
    try {
      if (bot) {
        await api.updateBot(bot.id, cfg)
        message.success('Bot 已更新（工作副本）')
      } else {
        await api.createBot(cfg)
        message.success('Bot 已创建为草稿，发布后才会参与审查')
      }
      onSaved()
      onClose()
    } catch (e) {
      message.error(errMsg(e, bot ? '更新 Bot 失败' : '创建 Bot 失败'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer
      title={bot ? `编辑 Bot · ${bot.name}` : '新建 Review Bot'}
      open={open}
      width={760}
      onClose={onClose}
      extra={
        <Space>
          <Button onClick={onClose}>取消</Button>
          <Button type="primary" loading={saving} onClick={() => void submit()}>
            {bot ? '保存' : '创建草稿'}
          </Button>
        </Space>
      }
    >
      {!bot && templates.length > 0 && (
        <Space style={{ marginBottom: 16 }} wrap>
          <Typography.Text type="secondary">从模板开始</Typography.Text>
          <Select
            style={{ width: 240 }}
            placeholder="选择内置模板（可选）"
            value={templateKey || undefined}
            onChange={applyTemplate}
            options={templates.map((t) => ({ value: t.key, label: t.name }))}
          />
        </Space>
      )}
      <Form form={form} layout="vertical" requiredMark="optional">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
          <Form.Item name="name" label="名称" rules={[{ required: true, message: '请输入名称' }]}>
            <Input placeholder="例如：Go 并发安全审查" maxLength={128} />
          </Form.Item>
          <Form.Item
            name="slug"
            label="Slug"
            rules={[
              { required: true, message: '请输入 slug' },
              { pattern: /^[a-z0-9][a-z0-9-]{1,63}$/, message: '小写字母/数字/连字符，2-64 位' },
            ]}
          >
            <Input placeholder="go-concurrency-reviewer" />
          </Form.Item>
        </div>
        <Form.Item name="description" label="描述">
          <Input placeholder="可选：一句话说明这个 Bot 的职责" maxLength={512} />
        </Form.Item>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
          <Form.Item name="role" label="审查角色" rules={[{ required: true }]}>
            <Select options={ROLE_OPTIONS} />
          </Form.Item>
          <Form.Item
            name="harness"
            label="Coding Harness（已装配插件）"
            rules={[{ required: true, message: '请选择 harness' }]}
            extra="只允许引用 /agents 已装配且启用的插件；delegated 不接受 builtin"
          >
            <Select showSearch options={harnesses} placeholder="选择已启用插件" />
          </Form.Item>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
          <Form.Item name="execution_mode" label="执行模式">
            <Select options={MODE_OPTIONS} />
          </Form.Item>
          <Form.Item name="gate_mode" label="质量门禁模式">
            <Select options={GATE_OPTIONS} />
          </Form.Item>
        </div>
        <Form.Item
          name="instructions"
          label="审查指令 / System Instructions"
          extra="Blocking 模式必须填写；注入提示词时带数据区围栏，不改变工具权限与输出契约"
        >
          <Input.TextArea rows={5} maxLength={32 * 1024} showCount placeholder="检查本次变更的……" />
        </Form.Item>
        <Form.Item name="skill_refs" label="方法论引用（skill_refs）">
          <Select mode="tags" placeholder="输入后回车，例如 go-concurrency" />
        </Form.Item>
        <Form.Item
          name="harness_profile"
          label="执行画像（harness_profile）"
          extra="引用后超时/采样整体以画像为准（本表单的执行项被忽略）；画像删除/停用会 fail-closed"
        >
          <Select
            allowClear
            options={(profiles || []).map((p) => ({
              value: p.slug,
              label: `${p.slug}（${p.harness}）`,
            }))}
            placeholder="不引用（用本 Bot 执行项）"
          />
        </Form.Item>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
          <Form.Item name="paths" label="触发路径（glob）">
            <Select mode="tags" placeholder="**/*.go" />
          </Form.Item>
          <Form.Item name="labels" label="触发标签">
            <Select mode="tags" placeholder="backend" />
          </Form.Item>
          <Form.Item name="events" label="触发事件">
            <Select mode="multiple" options={EVENT_OPTIONS} placeholder="cr.opened" />
          </Form.Item>
        </div>
        <Form.Item
          name="trigger_match"
          label="触发组合（match）"
          extra="any=任一类型命中即触发（缺省）；all=每个已配置类型都必须命中（类型间 AND）"
        >
          <Select
            options={[
              { value: 'any', label: 'any · 任一命中（缺省）' },
              { value: 'all', label: 'all · 全部命中' },
            ]}
          />
        </Form.Item>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
          <Form.Item name="timeout_seconds" label="单次超时（秒）">
            <InputNumber min={30} max={3600} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="sandbox" label="沙箱档位" extra="当前仅 readonly（写/网络未接线）">
            <Select options={SANDBOX_OPTIONS} />
          </Form.Item>
          <Form.Item name="max_review_n" label="best-of-N 采样">
            <InputNumber min={1} max={5} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="model" label="模型覆盖" extra="V12 未接线，留空；非空会被后端拒绝">
            <Input placeholder="暂不支持" maxLength={128} disabled />
          </Form.Item>
        </div>
      </Form>
    </Drawer>
  )
}
