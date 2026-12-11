/**
 * ReviewPolicy 表单抽屉（#16 后半批次 3）：审查策略各维度配置。
 * 校验交给后端 rpolicy.ParseConfig 严格解析（未知字段/词表/区间后端 400）。
 */
import { useEffect, useState } from 'react'
import { App, Button, Drawer, Form, Input, InputNumber, Select, Space, Switch } from 'antd'
import type { ReviewPolicy, ReviewPolicyConfig } from '../../api/client'
import { api, errMsg } from '../../api/client'
import {
  FINDINGS_CAP_MAX,
  FINDINGS_CAP_MIN,
  RISK_VOCAB,
  REPORT_MODE_VOCAB,
  REPORT_TEMPLATE_VOCAB,
  SEVERITY_VOCAB,
} from './shared'

interface FormValues {
  name: string
  slug: string
  description?: string
  severity_floor?: string
  findings_cap?: number
  min_impact_risk?: string
  advisory?: boolean
  report_mode?: string
  report_template?: string
}

/** 服务端投影 → 表单值（编辑场景）。 */
function policyToValues(p: ReviewPolicy): FormValues {
  return {
    name: p.name,
    slug: p.slug,
    description: p.description || '',
    severity_floor: p.severity_floor || undefined,
    findings_cap: p.findings_cap || undefined,
    min_impact_risk: p.min_impact_risk || undefined,
    advisory: !!p.advisory,
    report_mode: p.report_mode || undefined,
    report_template: p.report_template || undefined,
  }
}

export default function PolicyFormDrawer({
  open,
  policy,
  onClose,
  onSaved,
}: {
  open: boolean
  policy: ReviewPolicy | null
  onClose: () => void
  onSaved: () => void
}) {
  const { message } = App.useApp()
  const [form] = Form.useForm<FormValues>()
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    form.setFieldsValue(policy ? policyToValues(policy) : { advisory: false })
  }, [open, policy, form])

  const submit = async () => {
    let v: FormValues
    try {
      v = await form.validateFields()
    } catch {
      return
    }
    const cfg: ReviewPolicyConfig = {
      schema_version: 'argus.review_policy/v1',
      slug: (policy?.slug || v.slug || '').trim(),
      name: v.name.trim(),
      description: v.description?.trim() || undefined,
      severity_floor: v.severity_floor || undefined,
      findings_cap: v.findings_cap || undefined,
      min_impact_risk: v.min_impact_risk || undefined,
      advisory: !!v.advisory,
      report_mode: v.report_mode || undefined,
      report_template: v.report_template || undefined,
    }
    setSaving(true)
    try {
      if (policy) {
        await api.updateReviewPolicy(policy.id, cfg)
        message.success('审查策略已更新（发布后生效）')
      } else {
        await api.createReviewPolicy(cfg)
        message.success('审查策略已创建（草稿）')
      }
      onSaved()
      onClose()
    } catch (e) {
      message.error(errMsg(e, '保存审查策略失败'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer
      title={policy ? `编辑策略：${policy.slug}` : '新建审查策略'}
      width={520}
      open={open}
      onClose={onClose}
      footer={
        <Space style={{ float: 'right' }}>
          <Button onClick={onClose}>取消</Button>
          <Button type="primary" loading={saving} onClick={submit}>
            保存
          </Button>
        </Space>
      }
    >
      <Form form={form} layout="vertical">
        <Form.Item
          name="slug"
          label="slug"
          rules={[
            { required: true, message: 'slug 不能为空' },
            {
              pattern: /^[a-z0-9][a-z0-9-]{1,63}$/,
              message: '小写字母/数字/连字符，2-64 位',
            },
          ]}
          extra={policy ? 'slug 创建后不可改' : '同租户唯一，创建后不可改'}
        >
          <Input placeholder="strict-main" disabled={!!policy} />
        </Form.Item>
        <Form.Item name="name" label="名称" rules={[{ required: true, message: '名称不能为空' }]}>
          <Input placeholder="主干严格策略" maxLength={128} />
        </Form.Item>
        <Form.Item name="description" label="描述">
          <Input.TextArea rows={2} maxLength={200} placeholder="用途说明（≤200 字符）" />
        </Form.Item>
        <Form.Item
          name="severity_floor"
          label="severity 地板"
          extra="地板以下意见在回复面静默只留计数；空=全报"
        >
          <Select
            allowClear
            placeholder="不设限"
            options={SEVERITY_VOCAB.map((v) => ({ value: v, label: v }))}
          />
        </Form.Item>
        <Form.Item name="findings_cap" label="意见封顶" extra="单报告意见上限 1-50；空=不封顶">
          <InputNumber
            min={FINDINGS_CAP_MIN}
            max={FINDINGS_CAP_MAX}
            style={{ width: '100%' }}
            placeholder="不封顶"
          />
        </Form.Item>
        <Form.Item
          name="min_impact_risk"
          label="影响风险下限"
          extra="任务风险低于下限时意见不阻断裁决（advisory 化）；空=不限"
        >
          <Select
            allowClear
            placeholder="不限"
            options={RISK_VOCAB.map((v) => ({ value: v, label: v }))}
          />
        </Form.Item>
        <Form.Item
          name="advisory"
          label="advisory 模式"
          valuePropName="checked"
          extra="开=整任务意见不阻断裁决（仅供参考）"
        >
          <Switch />
        </Form.Item>
        <Form.Item
          name="report_mode"
          label="报告形态"
          extra="覆盖部署级 ARGUS_REPORT_MODE；空=跟随全局"
        >
          <Select
            allowClear
            placeholder="跟随全局"
            options={REPORT_MODE_VOCAB.map((v) => ({ value: v, label: v }))}
          />
        </Form.Item>
        <Form.Item name="report_template" label="报告模板" extra="空=跟随仓 yaml/env 链">
          <Select
            allowClear
            placeholder="跟随链"
            options={REPORT_TEMPLATE_VOCAB.map((v) => ({ value: v, label: v }))}
          />
        </Form.Item>
      </Form>
    </Drawer>
  )
}
