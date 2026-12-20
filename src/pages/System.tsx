/**
 * 系统信息 —— 前后端版本、运行时占用、依赖健康（v9.11.0）。
 * 商业产品形态：运维与客户支持一眼看清「跑的是哪一版、占了多少盘、依赖是否正常」。
 *
 * UI 纪律：布局交给 antd Descriptions/Statistic/Progress，不再手写 gate-row
 * 双列对齐；StatCard/Panel/MetaLine 走 Widgets 单源。
 */
import { useCallback } from 'react'
import {
  App,
  Button,
  Col,
  Descriptions,
  Progress,
  Row,
  Skeleton,
  Space,
  Statistic,
  Tag,
  Typography,
} from 'antd'
import {
  CloudServerOutlined,
  DatabaseOutlined,
  DesktopOutlined,
  FolderOpenOutlined,
  ReloadOutlined,
  RocketOutlined,
} from '@ant-design/icons'
import { api, type SystemInfo } from '../api/client'
import { fillPct, fmtTime } from '../constants/vocab'
import { LoadError, MetaLine, Panel, StatCard } from '../components/Widgets'
import { copyToClipboard } from '../hooks/useClipboard'
import { useApi } from '../hooks/useApi'
import { t } from '../theme/tokens'

/** 前端自报版本：构建期 define + bundle hash（VersionGuard 同源）。 */
function frontendSelfReport(): { packageVersion: string; bundle: string } {
  const packageVersion =
    typeof __ARGUS_FE_VERSION__ !== 'undefined' && __ARGUS_FE_VERSION__
      ? __ARGUS_FE_VERSION__
      : '10.0.0'
  const el = document.querySelector('script[src*="/umi."]')
  const src = el?.getAttribute('src') ?? ''
  const m = src.match(/\/umi\.([a-f0-9]+)\./)
  return { packageVersion, bundle: m ? m[1] : src.split('/').pop() || '—' }
}

/** 数据盘占用水位（相对 20Gi PVC 配额的近似百分比）。 */
const DATA_DISK_CAP = 20 * 1024 * 1024 * 1024

const DEP_TONE: Record<string, 'success' | 'processing' | 'default' | 'warning' | 'error'> = {
  ok: 'success',
  configured: 'processing',
  disabled: 'default',
  degraded: 'warning',
  fail: 'error',
}

const DEP_TEXT: Record<string, string> = {
  ok: '正常',
  configured: '已配置',
  disabled: '未启用',
  degraded: '降级',
  fail: '失败',
}

function DepTag({ value }: { value?: string }) {
  return (
    <Tag color={DEP_TONE[value ?? ''] || 'default'} style={{ marginInlineEnd: 0 }}>
      {DEP_TEXT[value ?? ''] || value || '—'}
    </Tag>
  )
}

export default function System() {
  const { message } = App.useApp()
  const fe = frontendSelfReport()
  const { data, loading, errorText, refresh } = useApi(() => api.systemInfo())
  const info: SystemInfo | null = data ?? null

  // 前端构建时刻尽量从 document.lastModified 估（静态资源部署时刻近似）；
  // 日期格式走 vocab.fmtTime（dayjs 单源），不手写 toLocaleString。
  const feBuiltAt = fmtTime(document.lastModified || undefined)

  const copyDiag = useCallback(() => {
    const lines = [
      `frontend=${fe.packageVersion} bundle=${fe.bundle}`,
      `backend=${info?.version ?? '?'} commit=${info?.build_commit ?? '?'} branch=${info?.build_branch ?? '?'}`,
      `uptime=${info?.uptime ?? '?'} build_time=${info?.build_time ?? '?'}`,
      `work=${info?.usage?.work_human ?? '?'} data=${info?.usage?.data_human ?? '?'}`,
      `deps db=${info?.deps?.db ?? '?'} llm=${info?.deps?.llm ?? '?'}`,
    ]
    void copyToClipboard(lines.join('\n')).then((ok) => {
      if (ok) message.success('诊断摘要已复制')
      else message.error('复制失败，请手动选择文本')
    })
  }, [fe, info, message])

  if (loading && !info) {
    return (
      <div className="page">
        <Skeleton active paragraph={{ rows: 8 }} />
      </div>
    )
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">系统信息</h2>
          <MetaLine>前后端版本、占用空间与依赖健康。排障或提工单时，可一键复制诊断摘要。</MetaLine>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => void refresh()}>
            刷新
          </Button>
          <Button onClick={copyDiag}>复制诊断摘要</Button>
        </Space>
      </div>

      {errorText && <LoadError error={errorText} onRetry={() => void refresh()} />}

      <Row gutter={[t.space.md, t.space.md]} style={{ marginBottom: t.space.lg }}>
        <Col xs={12} md={6}>
          <StatCard
            label="后端版本"
            value={info?.version || '—'}
            tone="accent"
            hint={`commit ${info?.build_commit?.slice(0, 8) || '—'} · ${info?.build_branch || '—'}`}
          />
        </Col>
        <Col xs={12} md={6}>
          <StatCard
            label="前端版本"
            value={fe.packageVersion}
            tone="accent"
            hint={`bundle ${fe.bundle.slice(0, 12)} · 构建于 ${feBuiltAt}`}
          />
        </Col>
        <Col xs={12} md={6}>
          <StatCard
            label="运行时长"
            value={info?.uptime || '—'}
            hint={`启动 ${fmtTime(info?.start_time)}`}
          />
        </Col>
        <Col xs={12} md={6}>
          <StatCard
            label="依赖状态"
            value={
              <Space size={4}>
                <DepTag value={info?.deps?.db} /> <DepTag value={info?.deps?.llm} />
              </Space>
            }
            hint="详细探活见 /health/deps"
          />
        </Col>
      </Row>

      <Row gutter={[t.space.md, t.space.md]}>
        <Col xs={24} md={12}>
          <Panel
            title={
              <span>
                <RocketOutlined style={{ marginInlineEnd: 6 }} />
                版本明细
              </span>
            }
          >
            <Descriptions
              column={1}
              size="small"
              labelStyle={{ width: 120, whiteSpace: 'nowrap' }}
              items={[
                {
                  key: 'be',
                  label: (
                    <span>
                      <DesktopOutlined style={{ marginInlineEnd: 4 }} />
                      后端
                    </span>
                  ),
                  children: (
                    <Typography.Text className="mono">
                      {info?.version || '—'} · argus-service
                    </Typography.Text>
                  ),
                },
                {
                  key: 'commit',
                  label: '构建提交',
                  children: (
                    <Typography.Text className="mono">
                      {info?.build_commit || '—'}
                      {info?.build_branch ? ` · ${info.build_branch}` : ''}
                    </Typography.Text>
                  ),
                },
                { key: 'time', label: '构建时间', children: info?.build_time || '—' },
                {
                  key: 'fe',
                  label: (
                    <span>
                      <DesktopOutlined style={{ marginInlineEnd: 4 }} />
                      前端
                    </span>
                  ),
                  children: (
                    <Typography.Text className="mono">
                      {fe.packageVersion} · bundle {fe.bundle}
                    </Typography.Text>
                  ),
                },
                {
                  key: 'rt',
                  label: '运行时',
                  children: `${info?.runtime?.go_version || '—'} · ${info?.runtime?.os || '—'}/${info?.runtime?.arch || '—'} · ${info?.runtime?.num_cpu || '?'} CPU`,
                },
              ]}
            />
          </Panel>
        </Col>

        <Col xs={24} md={12}>
          <Panel
            title={
              <span>
                <CloudServerOutlined style={{ marginInlineEnd: 6 }} />
                占用空间
              </span>
            }
            extra={
              <span className="meta-sm">
                WalkDir 近似值 · 单项读失败跳过
                {info?.usage?.work_note ? ` · ${info.usage.work_note}` : ''}
              </span>
            }
          >
            <div style={{ marginBottom: t.space.md }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginBottom: 4,
                }}
              >
                <Typography.Text>
                  <FolderOpenOutlined style={{ marginInlineEnd: 6 }} />
                  工作副本
                  <Typography.Text type="secondary" className="meta-sm">
                    {' '}
                    {info?.usage?.work_root || '—'}
                  </Typography.Text>
                </Typography.Text>
                <Typography.Text className="mono">
                  {info?.usage?.work_human || '—'} · {info?.usage?.work_files ?? 0} 文件
                </Typography.Text>
              </div>
              <Progress
                percent={fillPct(info?.usage?.work_bytes, DATA_DISK_CAP)}
                size="small"
                status="active"
              />
            </div>

            <div style={{ marginBottom: t.space.md }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginBottom: 4,
                }}
              >
                <Typography.Text>
                  <DatabaseOutlined style={{ marginInlineEnd: 6 }} />
                  数据目录
                  <Typography.Text type="secondary" className="meta-sm">
                    {' '}
                    {info?.usage?.data_root || '—'}
                  </Typography.Text>
                </Typography.Text>
                <Typography.Text className="mono">
                  {info?.usage?.data_human || '—'} · {info?.usage?.data_files ?? 0} 文件
                </Typography.Text>
              </div>
              <Progress
                percent={fillPct(info?.usage?.data_bytes, DATA_DISK_CAP)}
                size="small"
                status="active"
              />
            </div>

            <Row gutter={[t.space.md, t.space.sm]}>
              <Col span={12}>
                <Statistic
                  title="进程堆内存"
                  value={info?.usage?.heap_human || '—'}
                  valueStyle={{ fontSize: t.font.lg }}
                />
                <Typography.Text type="secondary" className="meta-sm">
                  系统 {info?.usage?.sys_human || '—'}
                </Typography.Text>
              </Col>
              <Col span={12}>
                <Statistic
                  title="协程 / GC"
                  value={`${info?.usage?.goroutines ?? 0} / ${info?.usage?.gc_num ?? 0}`}
                  valueStyle={{ fontSize: t.font.lg }}
                />
              </Col>
            </Row>
          </Panel>
        </Col>
      </Row>

      <Panel title="部署建议" style={{ marginTop: t.space.lg }}>
        <Typography.Paragraph className="meta-sm" style={{ marginBottom: 0 }}>
          数据目录占用超过 PVC 配额 80% 时建议扩容或清理 workcopy；后端与前端版本号应同批发布
          （bundle hash 不一致会触发控制台「版本更新」提示）。依赖降级时优先查看服务日志与
          <span className="mono"> /health/deps</span>。
        </Typography.Paragraph>
      </Panel>
    </div>
  )
}
