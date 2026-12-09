/**
 * HarnessProfile 表单抽屉（V13.3）：harness 绑定 + 执行画像。
 * model 为保留位（disabled，非空后端拒绝）；校验交给后端严格解析。
 */
import { useEffect, useMemo, useState } from 'react'
import { App, Button, Drawer, Form, Input, InputNumber, Select, Space } from 'antd'
import type { AgentManifest, HarnessProfile, HarnessProfileConfig } from '../../api/client'
import { api, errMsg } from '../../api/client'
import {
  PROFILE_SANDBOX_OPTIONS,
  emptyProfileConfig,
  profileHarnessOptions,
  profileToConfig,
} from './shared'

interface FormValues {
  name: string
  slug: string
  description?: string
  harness: string
  timeout_seconds?: number
  sandbox?: string
  max_review_n?: number
}

const toValues = (cfg: HarnessProfileConfig): FormValues => ({
  name: cfg.name,
  slug: cfg.slug,
  description: cfg.description || '',
  harness: cfg.harness,
  timeout_seconds: cfg.execution?.timeout_seconds ?? 900,
  sandbox: cfg.execution?.sandbox || 'readonly',
  max_review_n: cfg.execution?.max_review_n ?? 1,
})

export default function ProfileFormDrawer({
  open,
  profile,
  preset,
  agents,
  onClose,
  onSaved,
}: {
  open: boolean
  profile: HarnessProfile | null
  preset: Partial<HarnessProfileConfig> | null
  agents: AgentManifest[]
  onClose: () => void
  onSaved: () => void
}) {
  const { message } = App.useApp()
  const [form] = Form.useForm<FormValues>()
  const [saving, setSaving] = useState(false)
  const harnesses = useMemo(() => profileHarnessOptions(agents), [agents])

  useEffect(() => {
    if (!open) return
    const base = profile ? profileToConfig(profile) : { ...emptyProfileConfig(), ...(preset || {}) }
    form.setFieldsValue(toValues(base))
  }, [open, profile, preset, form])

  const submit = async () => {
    let v: FormValues
    try {
      v = await form.validateFields()
    } catch {
      return
    }
    const cfg: HarnessProfileConfig = {
      schema_version: 'argus.harness_profile/v1',
      slug: v.slug.trim(),
      name: v.name.trim(),
      description: (v.description || '').trim(),
      harness: v.harness,
      execution: {
        timeout_seconds: v.timeout_seconds ?? 900,
        sandbox: v.sandbox || 'readonly',
        max_review_n: v.max_review_n ?? 1,
      },
      model: '',
    }
    setSaving(true)
    try {
      if (profile) {
        await api.updateHarnessProfile(profile.id, cfg)
        message.success('执行画像已更新（工作副本）')
      } else {
        await api.createHarnessProfile(cfg)
        message.success('执行画像已创建为草稿，发布后 Bot 才能引用')
      }
      onSaved()
      onClose()
    } catch (e) {
      message.error(errMsg(e, profile ? '更新执行画像失败' : '创建执行画像失败'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer
      title={profile ? `编辑执行画像 · ${profile.name}` : '新建 HarnessProfile'}
      open={open}
      width={640}
      onClose={onClose}
      extra={
        <Space>
          <Button onClick={onClose}>取消</Button>
          <Button type="primary" loading={saving} onClick={() => void submit()}>
            {profile ? '保存' : '创建草稿'}
          </Button>
        </Space>
      }
    >
      <Form form={form} layout="vertical" requiredMark="optional">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
          <Form.Item name="name" label="名称" rules={[{ required: true, message: '请输入名称' }]}>
            <Input placeholder="例如：Codex 大 PR 慢审查" maxLength={128} />
          </Form.Item>
          <Form.Item
            name="slug"
            label="Slug"
            rules={[
              { required: true, message: '请输入 slug' },
              { pattern: /^[a-z0-9][a-z0-9-]{1,63}$/, message: '小写字母/数字/连字符，2-64 位' },
            ]}
          >
            <Input placeholder="codex-longrun" disabled={!!profile} />
          </Form.Item>
        </div>
        <Form.Item name="description" label="描述">
          <Input placeholder="可选：画像的适用场景" maxLength={512} />
        </Form.Item>
        <Form.Item
          name="harness"
          label="Coding Harness（已装配插件）"
          rules={[{ required: true, message: '请选择 harness' }]}
          extra="同一 harness 可建多套画像；Bot 引用后执行画像整体以 profile 为准"
        >
          <Select showSearch options={harnesses} placeholder="选择已启用插件" />
        </Form.Item>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 16 }}>
          <Form.Item name="timeout_seconds" label="单次超时（秒）">
            <InputNumber min={30} max={3600} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="sandbox" label="沙箱档位" extra="当前仅 readonly">
            <Select options={PROFILE_SANDBOX_OPTIONS} />
          </Form.Item>
          <Form.Item name="max_review_n" label="best-of-N 采样">
            <InputNumber min={1} max={5} style={{ width: '100%' }} />
          </Form.Item>
        </div>
        <Form.Item name="model" label="模型覆盖" extra="V13 未接线，留空；非空会被后端拒绝">
          <Input placeholder="暂不支持" maxLength={128} disabled />
        </Form.Item>
      </Form>
    </Drawer>
  )
}
