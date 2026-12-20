/**
 * 仓库代码地图页（#23）：/repos/map?platform=&owner=&repo=。
 * 数据面 GET /repos/map?format=json（后端克隆+扫描，较慢）；导出 Archify IR。
 */
import { useState } from 'react'
import { Alert, App, Button, Space, Spin, Typography } from 'antd'
import { ArrowLeftOutlined, DownloadOutlined, ReloadOutlined } from '@ant-design/icons'
import { useNavigate, useSearchParams } from '@umijs/max'
import { api, errMsg } from '../api/client'
import type { ImpactSnapshot } from '../api/impact'
import ImpactGraph from '../components/impact/ImpactGraph'
import { saveBlob } from '../components/download'
import { EmptyState } from '../components/Widgets'
import { platformLabel } from '../constants/vocab'
import { useApi } from '../hooks/useApi'
import { t } from '../theme/tokens'

export default function RepoMap() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const { message } = App.useApp()
  const [exporting, setExporting] = useState(false)

  const platform = (params.get('platform') || '').trim()
  const owner = (params.get('owner') || '').trim()
  const repo = (params.get('repo') || '').trim()
  const hasCoords = Boolean(owner && repo)

  const coordsKey = `${platform}/${owner}/${repo}`

  const { data, loading, errorText, refresh } = useApi<
    [],
    { coordsKey: string; snapshot: ImpactSnapshot } | null
  >(
    async () => {
      if (!hasCoords) return null
      const snapshot = await api.getRepoMap({ platform, owner, repo })
      return { coordsKey, snapshot }
    },
    { refreshDeps: [coordsKey, hasCoords], errorFallback: '加载代码地图失败' },
  )

  const activeSnapshot = data && data.coordsKey === coordsKey ? data.snapshot : null

  const exportIR = async () => {
    if (!hasCoords || !activeSnapshot || loading) return
    setExporting(true)
    try {
      const { blob, filename } = await api.exportRepoMapIR({ platform, owner, repo })
      saveBlob(blob, filename)
      message.success('已导出 ' + filename)
    } catch (e) {
      message.error(errMsg(e, '导出 IR 失败'))
    } finally {
      setExporting(false)
    }
  }

  const graphHeight = Math.max(
    520,
    (typeof window !== 'undefined' ? window.innerHeight : 900) - 240,
  )

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Button
            type="text"
            icon={<ArrowLeftOutlined />}
            onClick={() => nav('/settings/repos')}
            style={{ marginInlineStart: -8, marginBottom: 4 }}
          >
            返回仓库设置
          </Button>
          <Typography.Title level={3} className="page-title">
            仓库代码地图
          </Typography.Title>
          <Space wrap size={t.space.sm} className="page-sub mono">
            {hasCoords ? (
              <>
                <span>{platform ? platformLabel(platform) : '—'}</span>
                <span>
                  {owner}/{repo}
                </span>
              </>
            ) : (
              <span>未指定仓库坐标</span>
            )}
          </Space>
        </div>
        {hasCoords ? (
          <Space wrap size={t.space.sm}>
            <Button icon={<ReloadOutlined />} onClick={() => void refresh()} loading={loading}>
              刷新
            </Button>
            <Button
              type="primary"
              icon={<DownloadOutlined />}
              loading={exporting}
              disabled={!activeSnapshot || loading}
              onClick={() => void exportIR()}
            >
              导出 Archify IR
            </Button>
          </Space>
        ) : null}
      </div>

      {!hasCoords ? (
        <div className="panel">
          <EmptyState
            title="请从仓库设置选择仓库"
            description="仓库代码地图需要 platform / owner / repo 坐标；在仓库设置页选中仓库后点击「代码地图」即可进入。"
            action={
              <Button type="primary" onClick={() => nav('/settings/repos')}>
                前往仓库设置
              </Button>
            }
          />
        </div>
      ) : errorText ? (
        <Alert
          type="error"
          showIcon
          title="加载代码地图失败"
          description={errorText}
          action={
            <Button size="small" onClick={() => void refresh()}>
              重试
            </Button>
          }
        />
      ) : !activeSnapshot ? (
        <div style={{ textAlign: 'center', padding: t.space.huge + 'px 0' }}>
          <Spin size="large" />
          <div className="meta-sm" style={{ marginTop: t.space.md }}>
            正在获取仓库代码地图（首次需要克隆并扫描仓库，可能较慢）…
          </div>
        </div>
      ) : (
        <ImpactGraph snapshot={activeSnapshot} repoMode height={graphHeight} />
      )}
    </div>
  )
}
