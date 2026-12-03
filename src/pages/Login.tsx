import { useEffect, useState } from 'react'
import { Alert, App, Button, Divider, Form, Input, Typography } from 'antd'
import { LockOutlined, SafetyOutlined, UserOutlined } from '@ant-design/icons'
import { useLocation, useNavigate, useSearchParams } from '@umijs/max'
import { useAuth } from '../auth/AuthContext'
import { api, errMsg } from '../api/client'
import { useApi } from '../hooks/useApi'
import { t } from '../theme/tokens'

/** 居中登录卡宽度（与 AcceptInvite 同节奏）。 */
const CARD_MAX_W = 400

function safeRedirectTarget(state: unknown, fromQuery?: string | null): string {
  const candidates = [fromQuery, (state as { from?: unknown } | null)?.from]
  for (const from of candidates) {
    if (
      typeof from === 'string' &&
      from.startsWith('/') &&
      !from.startsWith('//') &&
      !from.startsWith('/login') &&
      !from.startsWith('/accept-invite')
    ) {
      return from
    }
  }
  return '/dashboard'
}

export default function Login() {
  const { login, loginWithSSOCode } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const [sp] = useSearchParams()
  const { message } = App.useApp()
  const invite = sp.get('invite') || ''
  const ssoCode = sp.get('sso_code') || ''
  const ssoError = sp.get('sso_error') || ''
  const fromQuery = sp.get('from')

  const [ssoCfg, setSsoCfg] = useState<{ enabled: boolean; display_name?: string } | null>(null)
  const [ssoExchanging, setSsoExchanging] = useState(Boolean(ssoCode))

  useEffect(() => {
    let alive = true
    void api
      .ssoConfig()
      .then((res) => {
        if (alive) setSsoCfg(res)
      })
      .catch(() => {
        if (alive) setSsoCfg({ enabled: false })
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (!ssoCode) return
    let alive = true
    setSsoExchanging(true)
    void loginWithSSOCode(ssoCode)
      .then(() => {
        if (!alive) return
        message.success('企业单点登录成功')
        nav(safeRedirectTarget(loc.state, fromQuery), { replace: true })
      })
      .catch((e) => {
        if (!alive) return
        setSsoExchanging(false)
        message.error(errMsg(e, '企业单点登录换票失败，请重试'))
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ssoCode])

  const { run: submit, loading: busy } = useApi(login, {
    manual: true,
    onSuccess: () => {
      message.success('登录成功')
      nav(safeRedirectTarget(loc.state, fromQuery), { replace: true })
    },
    onError: (e) => message.error(errMsg(e, '登录失败')),
  })

  const onFinish = (v: { username: string; password: string }) => {
    void submit(v.username.trim(), v.password)
  }

  return (
    <div
      style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: t.space.xxl }}
    >
      <div style={{ width: '100%', maxWidth: CARD_MAX_W }}>
        <div style={{ textAlign: 'center', marginBottom: t.space.xxl }}>
          <Typography.Title level={3} style={{ marginBottom: t.space.xs }}>
            Argus
          </Typography.Title>
          <Typography.Text type="secondary">代码审查工作台</Typography.Text>
        </div>

        <div
          className="panel"
          style={{ padding: `${t.space.xxl}px ${t.space.xxl}px ${t.space.md}px` }}
        >
          {ssoError && (
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: t.space.md }}
              title="企业单点登录失败"
              description={ssoError}
            />
          )}
          {invite && (
            <Typography.Paragraph type="warning" className="t-xs">
              检测到邀请链接，请先在「接受邀请」页创建账号。
            </Typography.Paragraph>
          )}
          <Form layout="vertical" onFinish={onFinish} size="large">
            <Form.Item name="username" rules={[{ required: true, message: '请输入用户名' }]}>
              <Input prefix={<UserOutlined />} placeholder="用户名" autoComplete="username" />
            </Form.Item>
            <Form.Item name="password" rules={[{ required: true, message: '请输入密码' }]}>
              <Input.Password
                prefix={<LockOutlined />}
                placeholder="密码"
                autoComplete="current-password"
              />
            </Form.Item>
            <Button block type="primary" htmlType="submit" loading={busy || ssoExchanging}>
              {ssoExchanging ? '正在完成单点登录…' : '登录'}
            </Button>
          </Form>

          {ssoCfg?.enabled && (
            <>
              <Divider plain style={{ margin: `${t.space.md}px 0` }}>
                <span className="meta-sm">或</span>
              </Divider>
              <Button
                block
                size="large"
                icon={<SafetyOutlined />}
                disabled={ssoExchanging}
                onClick={() => {
                  const target = safeRedirectTarget(loc.state, fromQuery)
                  window.location.href = api.ssoLoginUrl(target)
                }}
              >
                使用 {ssoCfg.display_name || '企业单点登录'}
              </Button>
            </>
          )}

          <Button
            type="link"
            block
            style={{ marginTop: t.space.sm }}
            onClick={() => nav('/accept-invite' + (invite ? `?token=${invite}` : ''))}
          >
            使用邀请链接注册
          </Button>
        </div>
      </div>
    </div>
  )
}
