/**
 * 任务详情内嵌影响面面板（#23）：GET /tasks/:id/impact?format=json。
 *
 * - 任务无影响面快照（404）时整块隐藏（best-effort，不阻塞任务详情）；
 * - 有快照时渲染交互图 + 全屏入口 + Archify Architecture IR 导出。
 */
import { useState } from 'react'
import { Alert, App, Button, Space } from 'antd'
import { DownloadOutlined, ExpandOutlined, ReloadOutlined } from '@ant-design/icons'
import { useNavigate } from '@umijs/max'
import { api, errMsg, isApiError } from '../../api/client'
import type { ImpactSnapshot } from '../../api/impact'
import { useApi } from '../../hooks/useApi'
import { Panel } from '../Widgets'
import { t } from '../../theme/tokens'
import ImpactGraph from './ImpactGraph'
import { saveBlob } from '../download'

export function TaskImpactPanel({
  taskId,
  refreshKey = 0,
}: {
  taskId: string
  refreshKey?: number
}) {
  const { message } = App.useApp()
  const nav = useNavigate()
  const [exporting, setExporting] = useState(false)

  const { data, errorText, refresh } = useApi<[], ImpactSnapshot | null>(
    async () => {
      if (!taskId) return null
      try {
        return await api.getTaskImpact(taskId)
      } catch (e) {
        if (isApiError(e) && e.status === 404) return null
        throw e
      }
    },
    { refreshDeps: [taskId, refreshKey], errorFallback: '影响面加载失败' },
  )

  const exportIR = async () => {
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

  if (!data) {
    if (!errorText) return null
    return (
      <Panel className="section" title="影响面图">
        <Alert
          type="warning"
          showIcon
          title="影响面加载失败"
          description={errorText}
          action={
            <Button size="small" icon={<ReloadOutlined />} onClick={() => void refresh()}>
              重试
            </Button>
          }
        />
      </Panel>
    )
  }

  return (
    <Panel
      className="section"
      title="影响面图"
      extra={
        <Space size={t.space.xs}>
          <Button
            size="small"
            icon={<ReloadOutlined />}
            onClick={() => void refresh()}
            aria-label="刷新影响面"
          >
            刷新
          </Button>
          <Button
            size="small"
            icon={<ExpandOutlined />}
            onClick={() => nav('/tasks/' + encodeURIComponent(taskId) + '/impact')}
          >
            全屏查看
          </Button>
          <Button
            size="small"
            icon={<DownloadOutlined />}
            loading={exporting}
            onClick={() => void exportIR()}
          >
            导出 IR
          </Button>
        </Space>
      }
    >
      <ImpactGraph snapshot={data} height={420} />
    </Panel>
  )
}
