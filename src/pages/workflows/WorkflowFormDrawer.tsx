/**
 * Workflow 表单抽屉（V13 Workflow Studio）：基本信息 + limits + 步骤编辑。
 * 步骤支持 review / cross_review、needs/input_from、when（match + min_impact_risk）。
 * 校验交给后端（schema 严格校验 + 信任锚），前端只做必填与 ID 形态提示。
 */
import { useEffect, useMemo, useState } from 'react'
import { App, Button, Drawer, Form, Input, InputNumber, Select, Space, Typography } from 'antd'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import type { ReviewBot, ReviewWorkflow, WorkflowConfig, WorkflowTemplate } from '../../api/client'
import { api, errMsg } from '../../api/client'
import {
  MATCH_OPTIONS,
  RISK_OPTIONS,
  STEP_EVENT_OPTIONS,
  STEP_MODE_OPTIONS,
  configToFormValues,
  emptyWorkflowConfig,
  formValuesToConfig,
  parseWorkflowConfig,
  workflowToConfig,
} from './shared'

interface FormValues {
  name: string
  slug: string
  description?: string
  max_parallel?: number
  max_tokens_per_step?: number
  steps: {
    id: string
    bot: string
    bot_version?: number
    mode: string
    needs?: string[]
    input_from?: string[]
    when_paths?: string[]
    when_labels?: string[]
    when_events?: string[]
    when_match: string
    when_risk?: string
  }[]
}

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/

export default function WorkflowFormDrawer({
  open,
  workflow,
  preset,
  templates,
  bots,
  onClose,
  onSaved,
}: {
  open: boolean
  workflow: ReviewWorkflow | null
  /** 模板/克隆/导入的建议配置。 */
  preset: WorkflowConfig | null
  templates: WorkflowTemplate[]
  /** 已发布 Bot 候选（slug/execution_mode）。 */
  bots: ReviewBot[]
  onClose: () => void
  onSaved: () => void
}) {
  const { message } = App.useApp()
  const [form] = Form.useForm<FormValues>()
  const [saving, setSaving] = useState(false)
  const [templateKey, setTemplateKey] = useState('')
  const stepsWatch = Form.useWatch('steps', form) as FormValues['steps'] | undefined

  useEffect(() => {
    if (!open) return
    const base = workflow ? workflowToConfig(workflow) : preset ? preset : emptyWorkflowConfig()
    form.setFieldsValue(configToFormValues(base))
    setTemplateKey('')
  }, [open, workflow, preset, form])

  const botOptions = useMemo(
    () =>
      bots.map((b) => ({
        value: b.slug,
        label: `${b.slug}（${b.execution_mode === 'delegated' ? 'delegated' : 'native'}）`,
      })),
    [bots],
  )
  const stepIds = useMemo(
    () => (stepsWatch || []).map((s) => (s?.id || '').trim()).filter(Boolean),
    [stepsWatch],
  )

  const applyTemplate = (key: string) => {
    setTemplateKey(key)
    const tpl = templates.find((x) => x.slug === key)
    if (!tpl) return
    const cfg = parseWorkflowConfig(tpl.config_json)
    if (!cfg) return
    form.setFieldsValue(configToFormValues({ ...emptyWorkflowConfig(), ...cfg }))
  }

  const submit = async () => {
    let v: FormValues
    try {
      v = await form.validateFields()
    } catch {
      return
    }
    const cfg = formValuesToConfig(v)
    setSaving(true)
    try {
      if (workflow) {
        await api.updateWorkflow(workflow.id, cfg)
        message.success('工作流已更新（工作副本）')
      } else {
        await api.createWorkflow(cfg)
        message.success('工作流已创建为草稿，发布后才能绑定仓库')
      }
      onSaved()
      onClose()
    } catch (e) {
      message.error(errMsg(e, workflow ? '更新工作流失败' : '创建工作流失败'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer
      title={workflow ? `编辑工作流 · ${workflow.name}` : '新建 Review Workflow'}
      open={open}
      width={920}
      onClose={onClose}
      extra={
        <Space>
          <Button onClick={onClose}>取消</Button>
          <Button type="primary" loading={saving} onClick={() => void submit()}>
            {workflow ? '保存' : '创建草稿'}
          </Button>
        </Space>
      }
    >
      {!workflow && templates.length > 0 && (
        <Space style={{ marginBottom: 16 }} wrap>
          <Typography.Text type="secondary">从模板开始</Typography.Text>
          <Select
            style={{ width: 260 }}
            placeholder="选择内置模板（可选）"
            value={templateKey || undefined}
            onChange={applyTemplate}
            options={templates.map((t) => ({ value: t.slug, label: t.name }))}
          />
        </Space>
      )}
      <Form form={form} layout="vertical" requiredMark="optional">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
          <Form.Item name="name" label="名称" rules={[{ required: true, message: '请输入名称' }]}>
            <Input placeholder="例如：Go 后端双层审查" maxLength={128} />
          </Form.Item>
          <Form.Item
            name="slug"
            label="Slug"
            rules={[
              { required: true, message: '请输入 slug' },
              { pattern: /^[a-z0-9][a-z0-9-]{1,63}$/, message: '小写字母/数字/连字符，2-64 位' },
            ]}
          >
            <Input placeholder="go-backend-review" disabled={!!workflow} />
          </Form.Item>
        </div>
        <Form.Item name="description" label="描述">
          <Input placeholder="可选：这套编排解决什么问题" maxLength={512} />
        </Form.Item>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
          <Form.Item name="max_parallel" label="层内最大并行度" extra="1-4；同层步骤并发执行">
            <InputNumber min={1} max={4} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="max_tokens_per_step"
            label="单步 token 预算"
            extra="0 = 不限制；每步独立子预算，用量计入步骤摘要"
          >
            <InputNumber min={0} max={50000000} style={{ width: '100%' }} />
          </Form.Item>
        </div>

        <Typography.Title level={5} style={{ marginTop: 8 }}>
          步骤（DAG）
        </Typography.Title>
        <Form.List name="steps">
          {(fields, { add, remove }) => (
            <>
              {fields.map((field) => {
                const selfId = (stepsWatch?.[field.name]?.id || '').trim()
                const otherIds = stepIds.filter((x) => x !== selfId)
                const mode = stepsWatch?.[field.name]?.mode
                return (
                  <div
                    key={field.key}
                    style={{
                      border: '1px solid var(--ant-color-border, #ddd)',
                      borderRadius: 8,
                      padding: 12,
                      marginBottom: 12,
                    }}
                  >
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0,1fr))',
                        gap: 12,
                      }}
                    >
                      <Form.Item
                        name={[field.name, 'id']}
                        label="步骤 ID"
                        rules={[
                          { required: true, message: '必填' },
                          { pattern: ID_PATTERN, message: '小写字母/数字/连字符，≤32 位' },
                        ]}
                      >
                        <Input placeholder="base" />
                      </Form.Item>
                      <Form.Item
                        name={[field.name, 'bot']}
                        label="Bot（已发布）"
                        rules={[{ required: true, message: '请选择 Bot' }]}
                      >
                        <Select showSearch options={botOptions} placeholder="选择 Bot" />
                      </Form.Item>
                      <Form.Item name={[field.name, 'mode']} label="模式">
                        <Select options={STEP_MODE_OPTIONS} />
                      </Form.Item>
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0,1fr))',
                        gap: 12,
                      }}
                    >
                      <Form.Item
                        name={[field.name, 'bot_version']}
                        label="Bot 版本"
                        extra="0 = 跟随 current_version；重试由任务快照冻结"
                      >
                        <InputNumber min={0} style={{ width: '100%' }} />
                      </Form.Item>
                      <Form.Item name={[field.name, 'needs']} label="依赖（needs）">
                        <Select
                          mode="multiple"
                          options={otherIds.map((x) => ({ value: x, label: x }))}
                          placeholder="可选"
                        />
                      </Form.Item>
                      <Form.Item
                        name={[field.name, 'input_from']}
                        label="复核输入（input_from）"
                        extra={
                          mode === 'cross_review' ? '读取上游 findings' : '仅 cross_review 生效'
                        }
                      >
                        <Select
                          mode="multiple"
                          options={otherIds.map((x) => ({ value: x, label: x }))}
                          placeholder="可选"
                          disabled={mode !== 'cross_review'}
                        />
                      </Form.Item>
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0,1fr))',
                        gap: 12,
                      }}
                    >
                      <Form.Item name={[field.name, 'when_paths']} label="条件路径（glob）">
                        <Select mode="tags" placeholder="**/*.go" />
                      </Form.Item>
                      <Form.Item name={[field.name, 'when_labels']} label="条件标签">
                        <Select mode="tags" placeholder="backend" />
                      </Form.Item>
                      <Form.Item name={[field.name, 'when_events']} label="条件事件">
                        <Select
                          mode="multiple"
                          options={STEP_EVENT_OPTIONS}
                          placeholder="cr.opened"
                        />
                      </Form.Item>
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0,1fr))',
                        gap: 12,
                      }}
                    >
                      <Form.Item name={[field.name, 'when_match']} label="条件组合">
                        <Select options={MATCH_OPTIONS} />
                      </Form.Item>
                      <Form.Item
                        name={[field.name, 'when_risk']}
                        label="影响面风险下限"
                        extra="低于阈值跳过；未知风险按参与"
                      >
                        <Select allowClear options={RISK_OPTIONS} placeholder="不限制" />
                      </Form.Item>
                      <Form.Item label=" " colon={false}>
                        <Button
                          danger
                          type="text"
                          icon={<DeleteOutlined />}
                          onClick={() => remove(field.name)}
                          disabled={fields.length <= 1}
                        >
                          删除步骤
                        </Button>
                      </Form.Item>
                    </div>
                  </div>
                )
              })}
              <Button
                type="dashed"
                block
                icon={<PlusOutlined />}
                onClick={() =>
                  add({
                    id: '',
                    bot: '',
                    mode: 'review',
                    needs: [],
                    input_from: [],
                    when_paths: [],
                    when_labels: [],
                    when_events: [],
                    when_match: 'all',
                    when_risk: '',
                  })
                }
                disabled={fields.length >= 8}
              >
                添加步骤（最多 8 个）
              </Button>
            </>
          )}
        </Form.List>
      </Form>
    </Drawer>
  )
}
