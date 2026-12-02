/**
 * PRListPanel —— 审查问答左栏：最近审查过的 PR 列表 + 搜索/粘贴坐标定位 + 手动输入弹窗。
 *
 * 设计要点（docs/design/console-ask-workbench-design.md）：
 * - 选 PR 从「6 个控件手填」简化为「1 次点击」；
 * - 支持在搜索框直接粘贴 `owner/repo#12` 或 GitLab/GitHub MR/PR 链接一键直达；
 * - 问答页不渲染 admin 的「从平台拉取」登记入口（手动坐标弹窗只做选择与输入）。
 */
import { useMemo, useState } from 'react'
import { AutoComplete, Button, Input, Modal, Select, Space, Spin, Tooltip, Typography } from 'antd'
import { EnterOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons'
import { defaultPlatform, selectablePlatforms, type ConsoleOptions } from '../../api/client'
import PRPicker from '../../components/PRPicker'
import { StatusDot, VerdictBadge } from '../../components/Widgets'
import { PLATFORMS } from '../../constants/platforms'
import { fmtTime, platformLabel } from '../../constants/vocab'
import { t } from '../../theme/tokens'
import { parsePRPaste, sameTarget, targetKey, type PRSummaryItem, type PRTarget } from './types'

export default function PRListPanel({
  items,
  loading,
  selected,
  options,
  onSelect,
  onRefresh,
  inDrawer = false,
}: {
  items: PRSummaryItem[]
  loading: boolean
  selected: PRTarget | null
  options: ConsoleOptions | null
  onSelect: (target: PRTarget) => void
  onRefresh: () => void
  inDrawer?: boolean
}) {
  const [query, setQuery] = useState('')
  const [manualOpen, setManualOpen] = useState(false)
  const [mPlatform, setMPlatform] = useState('')
  const [mOwner, setMOwner] = useState('')
  const [mRepo, setMRepo] = useState('')
  const [mNumber, setMNumber] = useState<number | null>(null)

  const fallbackPlatform = defaultPlatform(options) || 'gitlab'
  const platforms = options ? selectablePlatforms(options) : [...PLATFORMS]
  const repos = useMemo(() => options?.repos ?? [], [options?.repos])

  const pastedTarget = useMemo(
    () => parsePRPaste(query, fallbackPlatform),
    [query, fallbackPlatform],
  )

  const filtered = useMemo(() => {
    const kw = query.trim().toLowerCase()
    if (!kw) return items
    return items.filter((it) => {
      const text =
        `${it.key} ${it.target.owner}/${it.target.repo} #${it.target.number} ${it.verdict || ''}`.toLowerCase()
      return text.includes(kw)
    })
  }, [items, query])

  // 若当前选中的 PR 不在最近任务列表中（例如通过深链、粘贴或手动输入进入），置顶展示一个当前锚点项。
  const showExternalSelected = useMemo(() => {
    if (!selected) return false
    return !items.some((it) => sameTarget(it.target, selected))
  }, [items, selected])

  const openManual = () => {
    setMPlatform(selected?.platform || fallbackPlatform)
    setMOwner(selected?.owner || '')
    setMRepo(selected?.repo || '')
    setMNumber(selected?.number || null)
    setManualOpen(true)
  }

  const effectivePlatform = mPlatform || fallbackPlatform

  const ownerOpts = useMemo(() => {
    const set = new Set<string>()
    for (const r of repos) {
      if (effectivePlatform && r.platform !== effectivePlatform) continue
      set.add(r.owner)
    }
    return [...set].sort().map((v) => ({ value: v }))
  }, [repos, effectivePlatform])

  const repoOpts = useMemo(() => {
    const set = new Set<string>()
    for (const r of repos) {
      if (effectivePlatform && r.platform !== effectivePlatform) continue
      if (mOwner && r.owner !== mOwner) continue
      set.add(r.repo)
    }
    return [...set].sort().map((v) => ({ value: v }))
  }, [repos, effectivePlatform, mOwner])

  const canConfirmManual = !!(
    effectivePlatform &&
    mOwner.trim() &&
    mRepo.trim() &&
    mNumber &&
    mNumber > 0
  )

  const submitManual = () => {
    if (!canConfirmManual || !mNumber) return
    onSelect({
      platform: effectivePlatform,
      owner: mOwner.trim(),
      repo: mRepo.trim(),
      number: mNumber,
    })
    setManualOpen(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div className="assistant-sider-head">
        {!inDrawer && (
          <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm }}>
            <Typography.Text strong className="t-md" style={{ flex: 1 }}>
              审查 PR
            </Typography.Text>
            <Tooltip title="刷新最近审查 PR">
              <Button
                size="small"
                type="text"
                aria-label="刷新 PR 列表"
                icon={<ReloadOutlined spin={loading} />}
                onClick={onRefresh}
              />
            </Tooltip>
          </div>
        )}
        <Input
          size="small"
          allowClear
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onPressEnter={() => {
            if (pastedTarget) {
              onSelect(pastedTarget)
              setQuery('')
            }
          }}
          prefix={<SearchOutlined style={{ color: t.color.textSubtle }} />}
          placeholder="搜索或粘贴 owner/repo#12"
          aria-label="搜索 PR 或粘贴坐标"
        />
        {pastedTarget && (
          <button
            type="button"
            className="assistant-pr-item active"
            onClick={() => {
              onSelect(pastedTarget)
              setQuery('')
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: t.space.xs }}>
              <EnterOutlined style={{ color: t.color.accent }} />
              <span className="t-xs t-medium" style={{ color: t.color.accent }}>
                直达此 PR
              </span>
            </div>
            <div className="mono t-xs" style={{ wordBreak: 'break-all' }}>
              {targetKey(pastedTarget)}
            </div>
          </button>
        )}
      </div>

      <div className="assistant-sider-list">
        {showExternalSelected && selected && (
          <div style={{ marginBottom: t.space.sm }}>
            <div className="meta-sm" style={{ padding: `0 ${t.space.xs}px ${t.space.xs}px` }}>
              当前定位
            </div>
            <button
              type="button"
              className="assistant-pr-item active"
              onClick={() => onSelect(selected)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: t.space.xs }}>
                <span className="mono t-sm t-semibold">#{selected.number}</span>
                <span className="meta-sm">{platformLabel(selected.platform)}</span>
              </div>
              <div
                className="mono t-xs"
                style={{
                  color: t.color.textMuted,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {selected.owner}/{selected.repo}
              </div>
            </button>
          </div>
        )}

        {loading && items.length === 0 ? (
          <div style={{ textAlign: 'center', padding: t.space.xxl }}>
            <Spin size="small" />
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: `${t.space.xl}px ${t.space.sm}px`, textAlign: 'center' }}>
            <div className="meta-sm">{items.length === 0 ? '暂无最近审查记录' : '无匹配 PR'}</div>
            <div className="meta-sm" style={{ marginTop: t.space.xs }}>
              可粘贴 <span className="mono">owner/repo#12</span> 或点下方手动指定
            </div>
          </div>
        ) : (
          filtered.map((item) => {
            const active = sameTarget(selected, item.target)
            return (
              <button
                key={item.key}
                type="button"
                className={active ? 'assistant-pr-item active' : 'assistant-pr-item'}
                aria-current={active ? 'true' : undefined}
                onClick={() => onSelect(item.target)}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: t.space.xs,
                  }}
                >
                  <span className="mono t-sm t-semibold">#{item.target.number}</span>
                  {item.verdict ? (
                    <VerdictBadge verdict={item.verdict} />
                  ) : (
                    <StatusDot status={item.status} />
                  )}
                </div>
                <div
                  className="mono t-xs"
                  title={`${item.target.owner}/${item.target.repo}`}
                  style={{
                    color: t.color.text,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.target.owner}/{item.target.repo}
                </div>
                <div
                  className="meta-sm"
                  style={{ display: 'flex', justifyContent: 'space-between', gap: t.space.xs }}
                >
                  <span>{platformLabel(item.target.platform)}</span>
                  <span className="num">{fmtTime(item.updatedAt)}</span>
                </div>
              </button>
            )
          })
        )}
      </div>

      <div className="assistant-sider-foot">
        <Button block size="small" type="dashed" icon={<PlusOutlined />} onClick={openManual}>
          手动指定 PR 坐标
        </Button>
      </div>

      <Modal
        centered
        title="指定 PR / MR 坐标"
        open={manualOpen}
        onCancel={() => setManualOpen(false)}
        onOk={submitManual}
        okText="进入问答"
        cancelText="取消"
        okButtonProps={{ disabled: !canConfirmManual }}
        width={480}
      >
        <Space
          orientation="vertical"
          size={t.space.md}
          style={{ width: '100%', marginTop: t.space.sm }}
        >
          <div>
            <div className="meta-sm" style={{ marginBottom: t.space.xs }}>
              平台
            </div>
            <Select
              style={{ width: '100%' }}
              value={effectivePlatform || undefined}
              onChange={(p) => {
                setMPlatform(p)
                setMOwner('')
                setMRepo('')
                setMNumber(null)
              }}
              options={platforms.map((p) => ({ value: p, label: platformLabel(p) }))}
            />
          </div>
          <div>
            <div className="meta-sm" style={{ marginBottom: t.space.xs }}>
              owner / 组织
            </div>
            <AutoComplete
              style={{ width: '100%' }}
              value={mOwner}
              options={ownerOpts}
              placeholder="例如 group/sub-group"
              filterOption={(input, opt) =>
                String(opt?.value ?? '')
                  .toLowerCase()
                  .includes(input.toLowerCase())
              }
              onChange={(v) => {
                setMOwner(v)
                if (v !== mOwner) setMRepo('')
              }}
            />
          </div>
          <div>
            <div className="meta-sm" style={{ marginBottom: t.space.xs }}>
              仓库名
            </div>
            <AutoComplete
              style={{ width: '100%' }}
              value={mRepo}
              options={repoOpts}
              placeholder="例如 argus-service"
              filterOption={(input, opt) =>
                String(opt?.value ?? '')
                  .toLowerCase()
                  .includes(input.toLowerCase())
              }
              onChange={setMRepo}
            />
          </div>
          <div>
            <div className="meta-sm" style={{ marginBottom: t.space.xs }}>
              PR / MR 号
            </div>
            <PRPicker
              coords={{ platform: effectivePlatform, owner: mOwner.trim(), repo: mRepo.trim() }}
              value={mNumber}
              style={{ width: '100%' }}
              placeholder="输入或选择 PR 号"
              onChange={(v) => setMNumber(v ?? null)}
            />
          </div>
        </Space>
      </Modal>
    </div>
  )
}
