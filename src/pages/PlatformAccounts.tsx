import { useState } from 'react'
import {
  App,
  Button,
  Card,
  Col,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
} from 'antd'
import {
  ApiOutlined,
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import { api, errMsg, type PlatformAccountInput, type PlatformAccountView } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import { Panel } from '../components/Widgets'
import { t } from '../theme/tokens'
import { fmtTime, platformLabel } from '../constants/vocab'

const TOKEN_STYLE_OPTIONS = [
  { value: '', label: '平台默认' },
  { value: 'bearer', label: 'Bearer（Authorization 头）' },
  { value: 'private', label: 'PRIVATE-TOKEN 头' },
]

/** 连接状态点（StatusDot 视觉语言）。 */
function TestDot({ account }: { account: PlatformAccountView }) {
  if (!account.last_test_at) {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap' }}>
        <span className="dot mute" />
        <span className="t-sm">未测试</span>
      </span>
    )
  }
  const ok = account.last_test_result === 'ok'
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap' }}>
      <span className={`dot ${ok ? 'ok' : 'err'}`} />
      <span className="t-sm">{ok ? '连接正常' : '连接异常'}</span>
    </span>
  )
}

interface FormValues {
  key?: string
  name: string
  base_url?: string
  token?: string
  write_token?: string
  secret?: string
  token_style?: string
  skip_tls?: boolean
  is_default?: boolean
}

export default function PlatformAccounts() {
  const { message, modal } = App.useApp()
  const { user, can } = useAuth()
  const [editing, setEditing] = useState<PlatformAccountView | null>(null)
  // overrideKey 非空 = 从 env 只读卡进入「覆盖为账户」，平台类型锁死。
  const [overrideKey, setOverrideKey] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [form] = Form.useForm<FormValues>()

  // 管理面：静态超管 token（无 permissions 投影）默认全可见；服务端仍二次判定。
  const allowed = !user?.permissions || can('manage_instance')

  const {
    data: accounts = [],
    loading,
    errorText,
    refresh,
  } = useApi(
    async () => {
      if (!allowed) return []
      const res = await api.listPlatformAccounts()
      return res?.platforms ?? []
    },
    { refreshDeps: [allowed], errorFallback: '平台账户加载失败' },
  )

  // 可选平台键值域来自后端 /console/options（不手抄词表）。
  const { data: platformOptions = [] } = useApi(
    async () => {
      const opts = await api.consoleOptions()
      return (opts?.platforms ?? []).map((v) => ({ value: v, label: platformLabel(v) }))
    },
    { refreshDeps: [allowed], errorFallback: '平台词表加载失败' },
  )

  const accountKeys = new Set(accounts.filter((a) => a.source !== 'env').map((a) => a.key))
  // 新建时可选项：尚未有 DB 账户行的平台；env-only 标「覆盖 env」。
  const addableOptions = platformOptions
    .filter((o) => !accountKeys.has(o.value))
    .map((o) => {
      const envOnly = accounts.some((a) => a.key === o.value && a.source === 'env')
      return envOnly ? { value: o.value, label: `${o.label}（覆盖 env）` } : o
    })

  const [testingKey, setTestingKey] = useState('')

  const openAdd = () => {
    setEditing(null)
    setOverrideKey('')
    form.resetFields()
    form.setFieldsValue({ token_style: '', skip_tls: false, is_default: false })
    setModalOpen(true)
  }

  /** env 只读卡 → 覆盖为账户：key 锁死，字段按 env 有效值预填。 */
  const openOverride = (a: PlatformAccountView) => {
    setEditing(null)
    setOverrideKey(a.key)
    form.resetFields()
    form.setFieldsValue({
      key: a.key,
      name: platformLabel(a.key),
      base_url: a.base_url,
      token_style: a.token_style || '',
      skip_tls: !!a.skip_tls,
      is_default: false,
    })
    setModalOpen(true)
  }

  const openEdit = (a: PlatformAccountView) => {
    setEditing(a)
    setOverrideKey('')
    form.resetFields()
    form.setFieldsValue({
      key: a.key,
      name: a.name,
      base_url: a.base_url,
      token_style: a.token_style || '',
      skip_tls: !!a.skip_tls,
      is_default: !!a.is_default,
    })
    setModalOpen(true)
  }

  const { run: onSave, loading: saving } = useApi(
    async (v: FormValues) => {
      const input: PlatformAccountInput = {
        name: v.name,
        base_url: v.base_url || '',
        token: v.token || '',
        write_token: v.write_token || '',
        secret: v.secret || '',
        token_style: v.token_style || '',
        skip_tls: !!v.skip_tls,
        is_default: !!v.is_default,
      }
      return editing
        ? api.updatePlatformAccount(editing.key, input)
        : api.createPlatformAccount({ ...input, key: overrideKey || v.key })
    },
    {
      manual: true,
      onSuccess: (res) => {
        if (res?.runtime_applied === false) {
          message.warning(res.warning || '已保存，但运行时装配失败——请检查凭据/地址')
        } else {
          message.success(editing ? '平台账户已更新（已热生效）' : '平台账户已创建（已热生效）')
        }
        if (res?.notice) message.info(res.notice)
        setModalOpen(false)
        void refresh()
      },
      onError: (e) => message.error(errMsg(e, '保存失败')),
    },
  )

  const onDelete = (a: PlatformAccountView) => {
    modal.confirm({
      title: `删除平台账户 ${platformLabel(a.key)}？`,
      content: '删除后若存在环境变量默认配置将自动回退，否则将从运行时摘除该平台接入。',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          const r = await api.deletePlatformAccount(a.key)
          if (r?.runtime_applied === false) {
            message.warning(r.hint || '已删除，但 env 回退运行时装配失败')
          } else {
            message.success(r?.hint || '已删除')
          }
          void refresh()
        } catch (e) {
          message.error(errMsg(e, '删除失败'))
        }
      },
    })
  }

  const onTest = async (a: PlatformAccountView) => {
    setTestingKey(a.key)
    try {
      const r = await api.testPlatformAccount(a.key)
      if (r?.connected) {
        const caps = [
          r.can_list_repos ? '列仓' : '',
          r.can_read_cr ? '读 PR' : '',
          r.can_write_cr ? '写评审' : '',
          r.can_webhook ? 'webhook' : '',
        ]
          .filter(Boolean)
          .join(' / ')
        message.success(`连接成功${caps ? `（能力：${caps}）` : ''}`)
      } else {
        message.error(`连接失败：${r?.message || '未知原因'}`)
      }
      void refresh()
    } catch (e) {
      message.error(errMsg(e, '测试失败'))
    } finally {
      setTestingKey('')
    }
  }

  const modalTitle = editing
    ? `编辑平台账户 · ${platformLabel(editing.key)}`
    : overrideKey
      ? `覆盖 env 装配 · ${platformLabel(overrideKey)}`
      : '添加平台账户'
  const tokenPlaceholder = editing
    ? editing.has_token
      ? '已配置，留空保持不变'
      : 'Personal Access Token'
    : overrideKey
      ? 'env 已配置，可留空继承'
      : 'Personal Access Token'

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Typography.Title level={3} className="page-title">
            平台账户
          </Typography.Title>
          <Typography.Paragraph className="page-sub">
            实例级 Git 托管平台凭据（所有租户共享）：新建/更新即热生效（免重启），凭据只进不出
            （界面与接口均不回显明文）。env 装配的平台以只读卡展示，可「覆盖为账户」；删除覆盖
            会回退 env。租户可用性在「租户平台」页配置。
          </Typography.Paragraph>
        </div>
        {allowed && (
          <Space>
            <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void refresh()}>
              刷新
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={openAdd}>
              添加平台
            </Button>
          </Space>
        )}
      </div>

      {!allowed ? (
        <Panel>
          <Typography.Text type="warning">仅 admin 角色可管理平台账户。</Typography.Text>
        </Panel>
      ) : (
        <>
          {errorText && (
            <Panel>
              <Typography.Text type="warning">{errorText}</Typography.Text>
            </Panel>
          )}

          {accounts.length === 0 && !loading && (
            <Panel>
              <Typography.Text type="secondary">
                暂无平台账户。可添加账户管理凭据，或继续使用 env 装配（ARGUS_&lt;平台&gt;_*）。
              </Typography.Text>
            </Panel>
          )}

          <Row gutter={[t.space.lg, t.space.lg]}>
            {accounts.map((a) => {
              const isEnv = a.source === 'env'
              return (
                <Col key={a.key} xs={24} sm={12} lg={8}>
                  <Card
                    title={
                      <Space wrap>
                        <span>{isEnv ? platformLabel(a.key) : a.name}</span>
                        <Tag>{platformLabel(a.key)}</Tag>
                        {isEnv ? (
                          <Tag color="cyan">env 装配</Tag>
                        ) : (
                          <Tag color="blue">账户覆盖</Tag>
                        )}
                        {!isEnv && a.env_present && <Tag>继承 env</Tag>}
                        {a.is_default && <Tag color="gold">默认</Tag>}
                      </Space>
                    }
                    actions={[
                      <Button
                        key="test"
                        type="text"
                        icon={<ApiOutlined />}
                        loading={testingKey === a.key}
                        onClick={() => void onTest(a)}
                      >
                        测试连接
                      </Button>,
                      isEnv ? (
                        <Button
                          key="override"
                          type="text"
                          icon={<EditOutlined />}
                          onClick={() => openOverride(a)}
                        >
                          覆盖为账户
                        </Button>
                      ) : (
                        <Button
                          key="edit"
                          type="text"
                          icon={<EditOutlined />}
                          onClick={() => openEdit(a)}
                        >
                          编辑
                        </Button>
                      ),
                      !isEnv && (
                        <Button
                          key="del"
                          type="text"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => onDelete(a)}
                        >
                          删除
                        </Button>
                      ),
                    ].filter(Boolean)}
                  >
                    <Space orientation="vertical" size={t.space.xs} style={{ width: '100%' }}>
                      <Typography.Text type="secondary" style={{ wordBreak: 'break-all' }}>
                        {a.base_url || '（默认公网地址）'}
                      </Typography.Text>
                      <TestDot account={a} />
                      <Space size={t.space.xs} wrap>
                        <Tag color={a.has_token ? 'green' : 'default'}>
                          令牌 {a.has_token ? '已配置' : '未配置'}
                        </Tag>
                        {a.has_write_token && <Tag color="green">写凭证已配置</Tag>}
                        <Tag color={a.has_secret ? 'green' : 'default'}>
                          webhook 密钥 {a.has_secret ? '已配置' : '未配置'}
                        </Tag>
                        {a.skip_tls && <Tag color="orange">跳过 TLS</Tag>}
                        {a.token_style && <Tag>{a.token_style}</Tag>}
                      </Space>
                      {a.last_test_result && a.last_test_result !== 'ok' && (
                        <Typography.Text type="warning" style={{ fontSize: t.font.xs }}>
                          {a.last_test_result}
                        </Typography.Text>
                      )}
                      {a.updated_at && (
                        <Typography.Text type="secondary" style={{ fontSize: t.font.xs }}>
                          更新于 {fmtTime(a.updated_at)}
                        </Typography.Text>
                      )}
                    </Space>
                  </Card>
                </Col>
              )
            })}
          </Row>
        </>
      )}

      <Modal
        centered
        title={modalTitle}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={saving}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={(v) => onSave(v)}>
          {!editing && (
            <Form.Item
              name="key"
              label="平台类型"
              rules={[{ required: true, message: '请选择平台类型' }]}
            >
              <Select
                options={overrideKey ? platformOptions : addableOptions}
                placeholder="选择 Git 托管平台"
                disabled={!!overrideKey}
              />
            </Form.Item>
          )}
          <Form.Item
            name="name"
            label="平台名称"
            rules={[{ required: true, message: '请填写名称' }]}
          >
            <Input placeholder="例如：公司 Gitea、GitHub" />
          </Form.Item>
          <Form.Item name="base_url" label="实例地址">
            <Input placeholder="https://git.example.com（留空则继承 env / 公网默认）" />
          </Form.Item>
          <Form.Item name="token" label="访问令牌">
            <Input.Password placeholder={tokenPlaceholder} autoComplete="new-password" />
          </Form.Item>
          <Form.Item name="write_token" label="写凭证（可选）">
            <Input.Password
              placeholder={editing?.has_write_token ? '已配置，留空保持不变' : '留空则读写同凭证'}
              autoComplete="new-password"
            />
          </Form.Item>
          <Form.Item name="secret" label="webhook 签名密钥（可选）">
            <Input.Password
              placeholder={editing?.has_secret ? '已配置，留空保持不变' : '入站 webhook 验签用'}
              autoComplete="new-password"
            />
          </Form.Item>
          <Form.Item name="token_style" label="认证头风格">
            <Select options={TOKEN_STYLE_OPTIONS} />
          </Form.Item>
          <Form.Item name="skip_tls" label="跳过 TLS 证书校验" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item
            name="is_default"
            label="设为默认平台（新建审查表单缺省）"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
