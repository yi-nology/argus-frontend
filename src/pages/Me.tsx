import { useState } from 'react'
import { App, Button, Col, Form, Input, Row, Space, Tag, Typography } from 'antd'
import {
  ReloadOutlined,
  CheckCircleFilled,
  LockOutlined,
  MinusCircleFilled,
  SafetyCertificateOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { useAuth } from '../auth/AuthContext'
import { api, errMsg, type PermissionBits } from '../api/client'
import { Panel } from '../components/Widgets'
import { t } from '../theme/tokens'

const PERMS: { key: keyof PermissionBits; title: string; code: string; desc: string }[] = [
  {
    key: 'read_repository',
    title: '仓库只读',
    code: 'read_repository',
    desc: '查看仓库、审查任务与报告详情',
  },
  {
    key: 'request_review',
    title: '发起审查',
    code: 'request_review',
    desc: '手动创建审查任务或触发重审',
  },
  {
    key: 'decide_review',
    title: '修复审批',
    code: 'decide_review',
    desc: '对高危修复建议执行批准或拒绝',
  },
  {
    key: 'apply_fix',
    title: '受控推送',
    code: 'apply_fix',
    desc: '确认将通过审批的修复推回远端分支',
  },
  { key: 'merge_pr', title: '合并资格门', code: 'merge_pr', desc: '预览并执行受控合并操作' },
  {
    key: 'read_audit',
    title: '审计查阅',
    code: 'read_audit',
    desc: '查询并合规导出租户操作审计日志',
  },
  {
    key: 'manage_membership',
    title: '成员管理',
    code: 'manage_membership',
    desc: '邀请成员、启停账号、调整角色与重置密码',
  },
  {
    key: 'manage_instance',
    title: '实例主权',
    code: 'manage_instance',
    desc: '管理全局平台凭据与跨租户平台准入矩阵',
  },
]

const ROLE_TEXT: Record<string, string> = {
  admin: '管理员',
  maintainer: '代码审批人',
  operator: '任务发起员',
  auditor: '合规审计员',
  viewer: '只读成员',
  token: '静态 API 令牌',
}

interface PasswordFormValues {
  old_password: string
  new_password: string
  confirm_password: string
}

export default function Me() {
  const { user, refresh } = useAuth()
  const { message } = App.useApp()
  const [form] = Form.useForm<PasswordFormValues>()
  const [savingPwd, setSavingPwd] = useState(false)
  const p = user?.permissions || {}
  const isSessionUser = Boolean(user?.role && user.role !== 'token')

  const onChangePassword = async (v: PasswordFormValues) => {
    setSavingPwd(true)
    try {
      await api.changeOwnPassword({
        old_password: v.old_password,
        new_password: v.new_password,
      })
      form.resetFields()
      message.success('密码修改成功，您的其他终端会话已自动下线')
    } catch (e) {
      message.error(errMsg(e, '修改密码失败'))
    } finally {
      setSavingPwd(false)
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Typography.Title level={3} className="page-title">
            个人权限与安全
          </Typography.Title>
          <Typography.Paragraph className="page-sub">
            以下权限由服务端根据角色与所属租户实时投影，所有写操作均以服务端最终鉴权为准。
          </Typography.Paragraph>
        </div>
        <Button icon={<ReloadOutlined />} onClick={() => void refresh()}>
          刷新
        </Button>
      </div>

      <Panel
        title={
          <Space>
            <UserOutlined style={{ color: t.color.accent }} />
            当前身份
            <Tag>{ROLE_TEXT[user?.role || ''] || user?.role || user?.scope || '—'}</Tag>
          </Space>
        }
      >
        <Row gutter={[16, 16]}>
          <Col xs={24} md={8}>
            <Typography.Text type="secondary">用户名</Typography.Text>
            <div className="t-lg t-semibold">{user?.username || '—'}</div>
          </Col>
          <Col xs={24} md={8}>
            <Typography.Text type="secondary">授权级别</Typography.Text>
            <div className="mono t-lg t-semibold">{user?.scope || '—'}</div>
          </Col>
          <Col xs={24} md={8}>
            <Typography.Text type="secondary">用户编号</Typography.Text>
            <div className="mono t-md">{user?.user_id || '—'}</div>
          </Col>
        </Row>
      </Panel>

      <Panel
        className="section"
        title={
          <Space>
            <SafetyCertificateOutlined />
            <span>权限矩阵</span>
          </Space>
        }
      >
        <Row gutter={[12, 12]}>
          {PERMS.map((it) => {
            const ok = !!p[it.key]
            return (
              <Col xs={12} md={8} lg={6} key={it.key}>
                <div
                  className="panel panel-hover"
                  style={{
                    padding: t.space.lg,
                    borderColor: ok ? t.color.success : t.color.borderMuted,
                    background: ok ? t.color.successSubtle : t.color.surfaceSubtle,
                  }}
                >
                  <Space>
                    {ok ? (
                      <CheckCircleFilled style={{ color: t.color.success }} />
                    ) : (
                      <MinusCircleFilled style={{ color: t.color.textSubtle }} />
                    )}
                    <span className="t-sm t-semibold">{it.title}</span>
                  </Space>
                  <div className="mono meta-sm" style={{ marginTop: t.space.xs }}>
                    {it.code}
                  </div>
                  <div className="meta-sm" style={{ marginTop: t.space.xs }}>
                    {it.desc}
                  </div>
                </div>
              </Col>
            )
          })}
        </Row>
      </Panel>

      {isSessionUser && (
        <Panel
          className="section"
          title={
            <Space>
              <LockOutlined />
              <span>修改登录密码</span>
            </Space>
          }
        >
          <Typography.Paragraph className="meta-sm" style={{ marginBottom: t.space.md }}>
            新密码须至少 8 位且包含字母与数字（或使用 12
            位以上高熵短语）。修改成功后，除当前浏览器外的其他会话将立即失效。
          </Typography.Paragraph>
          <Form<PasswordFormValues>
            form={form}
            layout="vertical"
            onFinish={onChangePassword}
            style={{ maxWidth: 420 }}
          >
            <Form.Item
              name="old_password"
              label="当前密码"
              rules={[{ required: true, message: '请输入当前密码' }]}
            >
              <Input.Password autoComplete="current-password" />
            </Form.Item>
            <Form.Item
              name="new_password"
              label="新密码"
              rules={[
                { required: true, message: '请输入新密码' },
                { min: 8, message: '新密码至少 8 位' },
              ]}
            >
              <Input.Password autoComplete="new-password" />
            </Form.Item>
            <Form.Item
              name="confirm_password"
              label="确认新密码"
              dependencies={['new_password']}
              rules={[
                { required: true, message: '请再次输入新密码' },
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    if (!value || getFieldValue('new_password') === value) {
                      return Promise.resolve()
                    }
                    return Promise.reject(new Error('两次输入的新密码不一致'))
                  },
                }),
              ]}
            >
              <Input.Password autoComplete="new-password" />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={savingPwd}>
              更新密码
            </Button>
          </Form>
        </Panel>
      )}
    </div>
  )
}
