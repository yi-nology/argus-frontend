import {
  AutoComplete,
  Button,
  Popconfirm,
  Segmented,
  Select,
  Space,
  Table,
  Tooltip,
  Typography,
} from 'antd'
import { DeleteOutlined, UndoOutlined } from '@ant-design/icons'
import type { FindingCounts, FindingRow } from '../../api/client'
import { LoadError, Panel, SeverityBadge } from '../Widgets'
import { SEVERITY_OPTIONS, fmtAgo } from '../../constants/vocab'
import { t } from '../../theme/tokens'

const STATUS_OPTIONS = [
  { label: '全部', value: '' },
  { label: '未抑制', value: 'open' },
  { label: '已抑制', value: 'suppressed' },
]

const PAGE_SIZE = 20

interface Props {
  rows: FindingRow[]
  counts: FindingCounts | null
  loading: boolean
  loadErr: string
  status: string
  sev: string
  kw: string
  kwOptions: { value: string }[]
  canWrite: boolean
  onStatus: (v: string) => void
  onSev: (v: string) => void
  onKw: (v: string) => void
  onRetry: () => void
  onSuppress: (row: FindingRow) => void
  onRestore: (row: FindingRow) => void
}

/**
 * 意见指纹清单卡：状态/严重度/关键词三向筛选 + 清单表格。
 * 客户端过滤（sev/kw）收在卡内；服务端过滤（status）由上层查询承担。
 */
export default function FindingsTable(props: Props) {
  const {
    rows,
    counts,
    loading,
    loadErr,
    status,
    sev,
    kw,
    kwOptions,
    canWrite,
    onStatus,
    onSev,
    onKw,
    onRetry,
    onSuppress,
    onRestore,
  } = props

  const visibleRows = rows.filter((r) => {
    if (sev && (r.severity || '').toLowerCase() !== sev) return false
    if (kw) {
      const hay = `${r.file ?? ''} ${r.comment ?? ''} ${r.fingerprint}`
      if (!hay.toLowerCase().includes(kw.toLowerCase())) return false
    }
    return true
  })

  const expected =
    status === 'open' ? counts?.open : status === 'suppressed' ? counts?.suppressed : counts?.total

  return (
    <>
      <LoadError error={loadErr} onRetry={onRetry} />
      <Panel
        className="section"
        title="意见指纹清单"
        extra={
          <Space wrap size={t.space.sm}>
            <Segmented
              value={status}
              onChange={(v) => onStatus(v as string)}
              options={STATUS_OPTIONS}
            />
            <Select
              size="small"
              style={{ width: 150 }}
              value={sev}
              onChange={onSev}
              options={SEVERITY_OPTIONS}
            />
            <AutoComplete
              size="small"
              allowClear
              placeholder="搜索文件 / 意见 / 指纹"
              style={{ width: 220 }}
              value={kw}
              options={kwOptions}
              filterOption={(input, opt) =>
                String(opt?.value ?? '')
                  .toLowerCase()
                  .includes(input.toLowerCase())
              }
              onChange={(v: string) => onKw(v)}
            />
          </Space>
        }
      >
        {!counts || (expected ?? 0) <= rows.length ? null : (
          <Typography.Text type="secondary" className="meta-sm">
            仅显示最近 {rows.length} 条（共 {expected} 条）；可用状态过滤缩小范围。
          </Typography.Text>
        )}
        <Table<FindingRow>
          rowKey={(r) => `${r.number}:${r.fingerprint}`}
          loading={loading}
          dataSource={visibleRows}
          scroll={{ x: 1200 }}
          pagination={{
            pageSize: PAGE_SIZE,
            showSizeChanger: false,
            showTotal: (total) => `共 ${total} 条`,
          }}
          columns={[
            {
              title: '级别',
              width: 96,
              render: (_, r) => <SeverityBadge severity={(r.severity || '').toLowerCase()} />,
            },
            {
              title: '位置',
              width: 260,
              render: (_, r) => (
                <div>
                  <span className="mono meta-sm">{r.file ? `${r.file}:${r.line ?? 0}` : '—'}</span>
                  {r.plugin && (
                    <div>
                      <Typography.Text type="secondary" className="meta-sm">
                        插件：{r.plugin}
                      </Typography.Text>
                    </div>
                  )}
                </div>
              ),
            },
            {
              title: '意见',
              render: (_, r) => (
                <Typography.Paragraph
                  style={{ marginBottom: 0, maxWidth: 460 }}
                  ellipsis={{ rows: 2, expandable: true, symbol: '展开' }}
                >
                  {r.comment || '—'}
                </Typography.Paragraph>
              ),
            },
            {
              title: 'PR',
              width: 80,
              render: (_, r) => <span className="mono">#{r.number}</span>,
            },
            {
              title: '出现',
              width: 96,
              render: (_, r) => (
                <Tooltip title={`历史被反思环节剔除 ${r.regret_count ?? 0} 次`}>
                  <span>{r.times_seen ?? 0} 次</span>
                </Tooltip>
              ),
            },
            { title: '最近出现', width: 110, render: (_, r) => fmtAgo(r.last_seen_at) },
            {
              title: '状态',
              width: 150,
              render: (_, r) => (
                <Space size={4} wrap>
                  <span className={r.status === 'suppressed' ? 'sev sev-info' : 'sev sev-success'}>
                    {r.status === 'suppressed' ? '已抑制' : '未抑制'}
                  </span>
                  {/* 增量重审（G1）：本轮是否复现。stale≠已修复，只表示「没再看到」。 */}
                  {r.status !== 'suppressed' && r.staleness === 'stale' && (
                    <Tooltip
                      title={`最近一轮未复现；上次复现于提交 ${r.anchor_sha || '未知'}。可能是已修复，也可能不在本轮改动范围，请人工确认。`}
                    >
                      <span className="sev sev-attention">本轮未复现</span>
                    </Tooltip>
                  )}
                </Space>
              ),
            },
            {
              title: '操作',
              width: 110,
              render: (_, r) => {
                if (!canWrite) {
                  return (
                    <Tooltip title="抑制/恢复需要 admin 档 token">
                      <Typography.Text type="secondary" className="meta-sm">
                        只读
                      </Typography.Text>
                    </Tooltip>
                  )
                }
                return r.status === 'suppressed' ? (
                  <Popconfirm
                    title="恢复该意见？"
                    description="下一轮审查起重新出现在报告中。"
                    okText="恢复"
                    cancelText="取消"
                    onConfirm={() => onRestore(r)}
                  >
                    <Button size="small" icon={<UndoOutlined />}>
                      恢复
                    </Button>
                  </Popconfirm>
                ) : (
                  <Popconfirm
                    title="抑制该意见？"
                    description="后续轮次自动从报告/评论中剔除；误抑制可用同页恢复。"
                    okText="抑制"
                    okButtonProps={{ danger: true }}
                    cancelText="取消"
                    onConfirm={() => onSuppress(r)}
                  >
                    <Button size="small" danger icon={<DeleteOutlined />}>
                      抑制
                    </Button>
                  </Popconfirm>
                )
              },
            },
          ]}
        />
      </Panel>
    </>
  )
}
