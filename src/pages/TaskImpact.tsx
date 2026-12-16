/**
 * 任务影响面全屏页（#23）：/tasks/:taskId/impact。
 * 数据面 GET /tasks/:id/impact?format=json；导出 Archify Architecture IR。
 */
import { useState } from 'react'
import { Alert, App, Button, Space, Spin, Typography } from 'antd'
import { ArrowLeftOutlined, DownloadOutlined, ReloadOutlined } from '@ant-design/icons'
import { useNavigate, useParams } from '@umijs/max'
import { api, errMsg, isApiError } from '../api/client'
import type { ImpactSnapshot } from '../api/impact'
import ImpactGraph from '../components/impact/ImpactGraph'
import { saveBlob } from '../components/impact/download'
import { EmptyHint } from '../components/Widgets'
import { useApi } from '../hooks/useApi'
import { t } from '../theme/tokens'

export default function TaskImpact() {
  const { taskId } = useParams<{ taskId: string }>()
  const nav = useNavigate()
  const { message } = App.useApp()
  const [exporting, setExporting] = useState(false)

  const { data, loading, errorText, refresh } = useApi<[], ImpactSnapshot | null>(
    async () => {
      if (!taskId) return null
      try {
        return await api.getTaskImpact(taskId)
      } catch (e) {
        if (isApiError(e) && e.status === 404) return null
        throw e
      }
    },
    { refreshDeps: [taskId] },
  )

  const exportIR = async () => {
    if (!taskId) return
    setExporting(true)
    try {
      const { blob, filename } = await api.exportTaskImpactIR(taskId)
      saveBlob(blob, filename)
      message.success('已导出 ' + filename)
    } catch (e) {
      message.error(errMsg(e, '导出 IR 失败'))
    } finally {
      setExporting(false)
    }
  }

  const graphHeight = Math.max(
    480,
    (typeof window !== 'undefined' ? window.innerHeight : 900) - 260,
  )

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Button
            type="text"
            icon={<ArrowLeftOutlined />}
            onClick={() => nav(taskId ? '/tasks/' + encodeURIComponent(taskId) : '/tasks')}
            style={{ marginInlineStart: -8, marginBottom: 4 }}
          >
            返回任务详情
          </Button>
          <Typography.Title level={3} className="page-title">
            影响面图
          </Typography.Title>
          <Space wrap size={t.space.sm} className="page-sub mono">
            <span>任务 {taskId || '—'}</span>
          </Space>
        </div>
        <Space wrap size={t.space.sm}>
          <Button icon={<ReloadOutlined />} onClick={() => void refresh()} loading={loading}>
            刷新
          </Button>
          <Button
            type="primary"
            icon={<DownloadOutlined />}
            loading={exporting}
            disabled={!data}
            onClick={() => void exportIR()}
          >
            导出 Archify IR
          </Button>
        </Space>
      </div>

      {errorText ? (
        <Alert
          type="error"
          showIcon
          title="加载影响面失败"
          description={errorText}
          action={
            <Button size="small" onClick={() => void refresh()}>
              重试
            </Button>
          }
        />
      ) : !data ? (
        loading ? (
          <div style={{ textAlign: 'center', padding: t.space.huge + 'px 0' }}>
            <Spin size="large" />
          </div>
        ) : (
          <EmptyHint description="该任务暂无影响面快照（审查完成后才会生成）。" />
        )
      ) : (
        <ImpactGraph snapshot={data} height={graphHeight} />
      )}
    </div>
  )
}
