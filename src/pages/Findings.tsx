import { useEffect, useState } from 'react'
import { App, Button, Space, Typography } from 'antd'
import { BugOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons'
import { useSearchParams } from '@umijs/max'
import { api, errMsg, type FindingRow, type TaskRow } from '../api/client'
import { EmptyHint, Panel } from '../components/Widgets'
import CountCards from '../components/findings/CountCards'
import DistributionCards from '../components/findings/DistributionCards'
import FindingsTable from '../components/findings/FindingsTable'
import RepoPicker, { useConsoleOptions, type Coords } from '../components/RepoPicker'
import RecentTaskPicker from '../components/RecentTaskPicker'
import { useDeepLink } from '../hooks/useDeepLink'
import { useApi } from '../hooks/useApi'
import { useLatestRef } from '../hooks/async'
import { useAuth } from '../auth/AuthContext'
import { t } from '../theme/tokens'

/** 单次拉取上限（服务端按出现次数截断；超出走状态过滤缩小范围）。 */
const FINDINGS_LIMIT = 200

/**
 * 意见治理台：跨 PR 浏览 finding_prints，人工抑制误报 / 恢复。
 * 抑制是信任边界写操作（后端 admin 档 + 仓库维度判定）；清单 read 档即可。
 * 计数卡 / 分布 / 清单表在 components/findings/ 下按卡片拆分。
 */
export default function Findings() {
  const { message } = App.useApp()
  const { user } = useAuth()
  const canWrite = user?.scope === 'admin' || user?.role === 'admin'
  const [params] = useSearchParams()
  const opts = useConsoleOptions()
  const [coords, setCoords] = useState<Coords>({
    platform: params.get('platform') || opts?.platforms?.[0] || '',
    owner: params.get('owner') || '',
    repo: params.get('repo') || '',
  })
  const [status, setStatus] = useState('')
  const [sev, setSev] = useState('')
  const [kw, setKw] = useState('')

  // manual 查询：加载意见按钮 / 深链 / 状态过滤联动触发。
  const {
    data: res,
    loading,
    errorText: loadErr,
    run: query,
  } = useApi(
    (c: Coords, st: string) =>
      api.listFindings({
        platform: c.platform,
        owner: c.owner,
        repo: c.repo,
        status: st || undefined,
        limit: FINDINGS_LIMIT,
      }),
    { manual: true, errorFallback: '查询失败（需要 read 档 token 且仓库在授权范围内）' },
  )
  // 首查成功后进入结果区（失败不进——否则「加载失败」看起来像「暂无数据」）。
  const loaded = res !== undefined
  const rows = res?.findings ?? []
  const counts = res?.counts ?? null
  const sevCounts = res?.severity_counts ?? {}
  const topFiles = res?.top_files ?? []

  const load = (c: Coords = coords, st = status) => {
    if (!c.platform || !c.owner || !c.repo) {
      message.warning('请完整选择平台、owner 与仓库')
      return
    }
    void query(c, st)
  }
  const latestRef = useLatestRef({ coords, status, loaded })

  // 从任务详情/质量运营跳转自动查询：意见治理是仓库域（三参即加载，PR 号可选）。
  useDeepLink(
    (c) => {
      setCoords(c)
      void query(c, '')
    },
    { requireNumber: false },
  )

  // 切换状态过滤：已加载过仓库则立即重查（未加载时只更新选择）。
  useEffect(() => {
    const { coords: c, status: st, loaded: ld } = latestRef.current
    if (ld) void query(c, st)
  }, [status, latestRef, query])

  const pickTask = (t: TaskRow) => {
    const c: Coords = { platform: t.platform || '', owner: t.owner || '', repo: t.repo || '' }
    setCoords(c)
    void load(c, status)
  }

  // 抑制/恢复是信任边界写操作：反馈走 message，成功后按当前筛选重查清单。
  const { run: suppressRun } = useApi(api.suppressFinding, {
    manual: true,
    onSuccess: (r) => {
      message.success(r.matched ? '已抑制（下一轮审查起不再上报）' : '已登记抑制（下轮起生效）')
      load()
    },
    onError: (e) => message.error(errMsg(e, '抑制失败（需要 admin 档 token 且仓库在授权范围内）')),
  })
  const { run: restoreRun } = useApi(api.restoreFinding, {
    manual: true,
    onSuccess: (r) => {
      if (r.matched) message.success('已恢复（下一轮审查起重新可见）')
      else message.warning('未找到该指纹的抑制记录')
      load()
    },
    onError: (e) => message.error(errMsg(e, '恢复失败（需要 admin 档 token）')),
  })
  const suppress = (row: FindingRow) =>
    void suppressRun({
      platform: row.platform,
      owner: row.owner,
      repo: row.repo,
      number: row.number,
      fingerprint: row.fingerprint,
    })
  const restore = (row: FindingRow) =>
    void restoreRun({
      platform: row.platform,
      owner: row.owner,
      repo: row.repo,
      number: row.number,
      fp: row.fingerprint,
    })

  return (
    <div className="page">
      <Typography.Title level={3} className="page-title">
        <BugOutlined style={{ marginRight: t.space.sm }} />
        意见治理
      </Typography.Title>
      <Typography.Paragraph className="page-sub">
        跨 PR
        浏览已上报意见的指纹账本：抑制误报后，后续轮次自动从报告与评论中剔除；恢复后下一轮重新可见。
      </Typography.Paragraph>

      {/* 仓库选择条 */}
      <Panel className="section">
        <Space orientation="vertical" size={t.space.md} style={{ width: '100%' }}>
          <RecentTaskPicker onPick={pickTask} />
          <Space wrap size={t.space.md}>
            <RepoPicker value={coords} onChange={setCoords} />
            <Button
              type="primary"
              icon={<SearchOutlined />}
              loading={loading}
              onClick={() => load()}
            >
              加载意见
            </Button>
            {loaded && (
              <Button icon={<ReloadOutlined />} onClick={() => load()}>
                刷新
              </Button>
            )}
          </Space>
        </Space>
      </Panel>

      {!loaded && <EmptyHint description="选择仓库并加载意见清单" />}

      {loaded && (
        <>
          <CountCards counts={counts} />
          <DistributionCards sevCounts={sevCounts} topFiles={topFiles} onPickFile={setKw} />
          <FindingsTable
            rows={rows}
            counts={counts}
            loading={loading}
            loadErr={loadErr}
            status={status}
            sev={sev}
            kw={kw}
            kwOptions={topFiles.map((f) => ({ value: f.file }))}
            canWrite={canWrite}
            onStatus={setStatus}
            onSev={setSev}
            onKw={setKw}
            onRetry={() => load()}
            onSuppress={suppress}
            onRestore={restore}
          />
        </>
      )}
    </div>
  )
}
