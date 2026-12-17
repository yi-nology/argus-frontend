/**
 * ImpactViewFrame —— 任务影响面交互图嵌入组件（#23 / #230）。
 * 统一消费后端代理的 /api/tasks/:id/impact（配置了 argus-archify 时返回 Archify
 * 交互 HTML，未配置或远端异常时后端自动 fail-open 回退至内置视图）。
 */
import { useState } from 'react'
import { App, Button, Segmented, Space } from 'antd'
import { DownloadOutlined, ExportOutlined } from '@ant-design/icons'
import { API_BASE, api, errMsg } from '../api/client'
import { useThemeMode } from '../theme/useThemeMode'
import { t } from '../theme/tokens'
import { MetaLine, Panel } from './Widgets'

export type ImpactViewFormat = 'archify' | 'legacy'

export function buildImpactViewUrl(
  taskId: string,
  opts: { format?: ImpactViewFormat; theme?: 'dark' | 'light' } = {},
): string {
  const params = new URLSearchParams()
  if (opts.format) params.set('format', opts.format)
  if (opts.theme) params.set('theme', opts.theme)
  const qs = params.toString()
  return `${API_BASE}/tasks/${encodeURIComponent(taskId)}/impact${qs ? `?${qs}` : ''}`
}

export function ImpactViewFrame({ taskId, prLabel }: { taskId: string; prLabel?: string }) {
  const { message } = App.useApp()
  const themeMode = useThemeMode()
  const [format, setFormat] = useState<ImpactViewFormat>('archify')
  const [exporting, setExporting] = useState(false)

  const src = buildImpactViewUrl(taskId, { format, theme: themeMode })

  const handleExportIR = async () => {
    setExporting(true)
    try {
      const ir = await api.getTaskImpactIR(taskId)
      const blob = new Blob([JSON.stringify(ir, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `argus-impact-${taskId.slice(0, 12)}.archify.json`
      a.click()
      URL.revokeObjectURL(url)
      message.success('已导出 Archify Architecture IR')
    } catch (e) {
      message.error(errMsg(e, '导出 IR 失败'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <Panel
      className="section"
      title="影响面交互图"
      extra={
        <Space size={t.space.sm} wrap>
          <Segmented
            size="small"
            value={format}
            onChange={(v) => setFormat(v as ImpactViewFormat)}
            options={[
              { label: 'Archify 视图', value: 'archify' },
              { label: '兼容视图', value: 'legacy' },
            ]}
          />
          <Button
            size="small"
            icon={<DownloadOutlined />}
            loading={exporting}
            onClick={() => void handleExportIR()}
          >
            导出 IR
          </Button>
          <Button
            size="small"
            icon={<ExportOutlined />}
            href={src}
            target="_blank"
            rel="noreferrer"
          >
            新窗打开
          </Button>
        </Space>
      }
    >
      <iframe
        title={`影响面图 ${prLabel || taskId}`}
        src={src}
        style={{
          width: '100%',
          height: 560,
          border: `1px solid ${t.color.borderMuted}`,
          borderRadius: t.radius.md,
          background: t.color.surfaceSubtle,
        }}
      />
      <MetaLine size="xs">
        {format === 'archify'
          ? '由独立 argus-archify 容器按标准 Architecture IR 渲染（支持缩放、上下游追踪、路径高亮与明暗主题）；未启用容器时自动回退至内置视图。'
          : '当前显示内置兼容视图；可切回 Archify 视图体验自动布局与路径追踪。'}
      </MetaLine>
    </Panel>
  )
}
