import { Button, Col, Input, Row, Skeleton, Space, Table, Typography } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import type { ColumnsType } from 'antd/es/table'
import type { CostBotRow, CostRepoRow, CostStepRow, UsageCost } from '../../api/client'
import { EmptyHint, LoadError, MetaLine, Panel, StatCard } from '../../components/Widgets'
import { fmtDuration, fmtNum } from '../../constants/vocab'
import { t } from '../../theme/tokens'
import {
  COST_ATTRIBUTION_NOTE,
  botLabel,
  botRowKey,
  budgetHint,
  fmtUsd,
  repoRowKey,
  stepRowKey,
  stepStatusText,
  workflowLabel,
} from './costModel'

export interface CostQuotaViewProps {
  data?: UsageCost
  loading: boolean
  errorText: string
  month: string
  onMonthChange: (month: string) => void
  onRefresh: () => void
}

/** 成本与配额展示视图（纯展示；数据加载在页面层，便于单测渲染三态）。 */
export function CostQuotaView({
  data,
  loading,
  errorText,
  month,
  onMonthChange,
  onRefresh,
}: CostQuotaViewProps) {
  const repos = data?.repos ?? []
  const bots = data?.bots ?? []
  const steps = data?.workflow_steps ?? []
  const showSkeleton = loading && !data

  const repoColumns: ColumnsType<CostRepoRow> = [
    {
      title: '仓库',
      key: 'repo',
      width: 280,
      render: (_, r) => (
        <span className="mono">
          {r.platform}:{r.owner}/{r.repo}
        </span>
      ),
    },
    {
      title: '配额账 tokens',
      dataIndex: 'quota_tokens',
      align: 'right',
      render: (v: number) => fmtNum(v),
    },
    {
      title: '实销 tokens',
      dataIndex: 'real_tokens',
      align: 'right',
      render: (v: number) => fmtNum(v),
    },
    {
      title: '活跃预留',
      dataIndex: 'reserved_tokens',
      align: 'right',
      render: (v: number) => fmtNum(v),
    },
    {
      title: '成本估算',
      dataIndex: 'cost_usd',
      align: 'right',
      render: (v: number) => fmtUsd(v),
    },
    {
      title: '调用数',
      dataIndex: 'calls',
      align: 'right',
      render: (v: number) => fmtNum(v),
    },
    {
      title: '已完成任务',
      dataIndex: 'tasks',
      align: 'right',
      render: (v: number) => fmtNum(v),
    },
  ]

  const botColumns: ColumnsType<CostBotRow> = [
    {
      title: 'Bot',
      key: 'bot',
      width: 220,
      render: (_, b) => <span className={b.slug ? 'mono' : 'meta-sm'}>{botLabel(b.slug)}</span>,
    },
    {
      title: '任务数',
      dataIndex: 'tasks',
      align: 'right',
      render: (v: number) => fmtNum(v),
    },
    {
      title: '配额账 tokens',
      dataIndex: 'quota_tokens',
      align: 'right',
      render: (v: number) => fmtNum(v),
    },
    {
      title: '实销 tokens',
      dataIndex: 'real_tokens',
      align: 'right',
      render: (v: number) => fmtNum(v),
    },
    {
      title: '活跃预留',
      dataIndex: 'reserved_tokens',
      align: 'right',
      render: (v: number) => fmtNum(v),
    },
    {
      title: '成本估算',
      dataIndex: 'cost_usd',
      align: 'right',
      render: (v: number) => fmtUsd(v),
    },
    {
      title: '调用数',
      dataIndex: 'calls',
      align: 'right',
      render: (v: number) => fmtNum(v),
    },
  ]

  const stepColumns: ColumnsType<CostStepRow> = [
    {
      title: '工作流',
      key: 'workflow',
      width: 180,
      render: (_, s) => (
        <span className="mono">{workflowLabel(s.workflow, s.workflow_version)}</span>
      ),
    },
    {
      title: '步骤',
      dataIndex: 'step',
      width: 130,
      render: (v: string) => <span className="mono">{v || '—'}</span>,
    },
    {
      title: 'Bot',
      key: 'bot',
      width: 160,
      render: (_, s) => botLabel(s.bot),
    },
    {
      title: '运行次数',
      dataIndex: 'runs',
      align: 'right',
      render: (v: number) => fmtNum(v),
    },
    {
      title: '运行状态',
      key: 'status',
      width: 200,
      render: (_, s) => <span className="meta-sm">{stepStatusText(s)}</span>,
    },
    {
      title: 'wf_step 成本',
      dataIndex: 'step_cost_usd',
      align: 'right',
      render: (v: number) => fmtUsd(v),
    },
    {
      title: '步骤 tokens',
      dataIndex: 'step_tokens_used',
      align: 'right',
      render: (v: number) => fmtNum(v),
    },
    {
      title: '分摊三账（配额 / 实销 / 预留）',
      key: 'allocated',
      width: 240,
      align: 'right',
      render: (_, s) =>
        `${fmtNum(s.quota_tokens)} / ${fmtNum(s.real_tokens)} / ${fmtNum(s.reserved_tokens)}`,
    },
    {
      title: '调用数',
      dataIndex: 'calls',
      align: 'right',
      render: (v: number) => fmtNum(v),
    },
    {
      title: '累计耗时',
      dataIndex: 'duration_ms',
      align: 'right',
      render: (v: number) => fmtDuration(v) || '—',
    },
  ]

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Typography.Title level={3} className="page-title">
            成本与配额
          </Typography.Title>
          <Typography.Paragraph className="page-sub">
            按仓库 / Bot / 工作流步骤查看成本与预算占用：配额账、逐调用实销与活跃预留三账并列，
            口径与既有预算表一致。
          </Typography.Paragraph>
        </div>
        <Space wrap>
          <Input
            type="month"
            aria-label="统计月份"
            value={month}
            onChange={(e) => onMonthChange(e.target.value)}
            style={{ width: 160 }}
          />
          <Button icon={<ReloadOutlined />} loading={loading} onClick={onRefresh}>
            刷新
          </Button>
        </Space>
      </div>

      <LoadError error={errorText} onRetry={onRefresh} />

      <div
        className="panel"
        style={{ padding: `${t.space.md}px ${t.space.xl}px`, marginBottom: t.space.lg }}
      >
        <MetaLine size="xs">{COST_ATTRIBUTION_NOTE}</MetaLine>
      </div>

      {showSkeleton ? (
        <Row gutter={[16, 16]}>
          {[1, 2, 3, 4, 5].map((idx) => (
            <Col xs={12} md={8} lg={4} key={idx}>
              <div className="panel" style={{ padding: t.space.lg }}>
                <Skeleton active title={{ width: '55%' }} paragraph={{ rows: 1, width: '75%' }} />
              </div>
            </Col>
          ))}
        </Row>
      ) : (
        <Row gutter={[16, 16]}>
          <Col xs={12} md={8} lg={4}>
            <StatCard
              label={`配额账 tokens（${data?.month || month}）`}
              value={fmtNum(data?.quota_total ?? null)}
              hint={budgetHint(data?.quota_budget)}
            />
          </Col>
          <Col xs={12} md={8} lg={4}>
            <StatCard
              label="逐调用实销 tokens"
              value={fmtNum(data?.real_total ?? null)}
              hint={budgetHint(data?.real_budget)}
            />
          </Col>
          <Col xs={12} md={8} lg={4}>
            <StatCard
              label="活跃预留 tokens"
              value={fmtNum(data?.reserved_total ?? null)}
              hint="当前有效预留（不随月份回溯）"
            />
          </Col>
          <Col xs={12} md={8} lg={4}>
            <StatCard
              label="成本估算"
              value={fmtUsd(data?.cost_usd)}
              hint="usage_events 逐调用估算（0 显示 —）"
            />
          </Col>
          <Col xs={12} md={8} lg={4}>
            <StatCard
              label="调用数"
              value={fmtNum(data?.calls ?? null)}
              hint="窗口内 settled 逐调用事件"
            />
          </Col>
        </Row>
      )}

      <Panel className="section" title={`仓库成本与配额（${repos.length}）`}>
        {repos.length === 0 && !loading ? (
          <EmptyHint description="该月窗口内暂无仓库用量（或当前账号仓库约束内无可见仓库）" />
        ) : (
          <Table<CostRepoRow>
            size="small"
            rowKey={repoRowKey}
            loading={loading}
            dataSource={repos}
            pagination={false}
            scroll={{ x: 960 }}
            columns={repoColumns}
          />
        )}
      </Panel>

      <Panel
        className="section"
        title={`Bot 成本与预算占用（${bots.length}）`}
        extra={<MetaLine size="xs">多 Bot 工作流按 wf_step 成本权重分摊三账</MetaLine>}
      >
        {bots.length === 0 && !loading ? (
          <EmptyHint description="该月窗口内暂无 Bot 归因数据" />
        ) : (
          <Table<CostBotRow>
            size="small"
            rowKey={botRowKey}
            loading={loading}
            dataSource={bots}
            pagination={false}
            scroll={{ x: 900 }}
            columns={botColumns}
          />
        )}
      </Panel>

      <Panel
        className="section"
        title={`工作流步骤成本归因（${steps.length}）`}
        extra={
          <MetaLine size="xs">成本与状态来自 result_json.workflow.steps（wf_step 归因）</MetaLine>
        }
      >
        {steps.length === 0 && !loading ? (
          <EmptyHint description="该月窗口内无工作流步骤数据（未绑工作流或步骤尚未执行）" />
        ) : (
          <Table<CostStepRow>
            size="small"
            rowKey={stepRowKey}
            loading={loading}
            dataSource={steps}
            pagination={false}
            scroll={{ x: 1320 }}
            columns={stepColumns}
          />
        )}
      </Panel>
    </div>
  )
}
