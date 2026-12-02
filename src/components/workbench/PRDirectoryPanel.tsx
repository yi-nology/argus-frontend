/**
 * PRDirectoryPanel —— 共享左栏 PR 目录（供合并资格门 / 修复审批 / 受控推送复用，v9.6.0）。
 * 视觉与交互同源 /assistant 左栏：一点即查、支持粘贴 owner/repo#12 或 MR/PR URL 直达、
 * 底部虚线手动指定弹窗（不含 admin「从平台拉取」）。
 */
import { useMemo, useState } from 'react'
import { AutoComplete, Button, Input, Modal, Select, Space, Spin, Tooltip, Typography } from 'antd'
import { EnterOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons'
import { defaultPlatform, selectablePlatforms, type ConsoleOptions } from '../../api/client'
import PRPicker from '../PRPicker'
import { StatusDot, VerdictBadge } from '../Widgets'
import { PLATFORMS } from '../../constants/platforms'
import { fmtTime, platformLabel } from '../../constants/vocab'
import { t } from '../../theme/tokens'
import { parsePRPaste, prKey, samePR, type PRSummaryItem, type PRTarget } from './types'

export default function PRDirectoryPanel({
  title = '最近 PR',
  items,
  loading,
  selected,
  options,
  disabled = false,
  onSelect,
  onRefresh,
  inDrawer = false,
}: {
  title?: string
  items: PRSummaryItem[]
  loading: boolean
  selected: PRTarget | null
  options: ConsoleOptions | null
  disabled?: boolean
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
      const hay =
        `${it.key} ${it.target.owner}/${it.target.repo} #${it.target.number} ${it.verdict || ''}`.toLowerCase()
      return hay.includes(kw)
    })
  }, [items, query])

  const showExternalSelected = useMemo(() => {
    if (!selected) return false
    return !items.some((it) => samePR(it.target, selected))
  }, [items, selected])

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

  const openManual = () => {
    setMPlatform(selected?.platform || fallbackPlatform)
    setMOwner(selected?.owner || '')
    setMRepo(selected?.repo || '')
    setMNumber(selected?.number || null)
    setManualOpen(true)
  }

  const canConfirm = !!(
    effectivePlatform &&
    mOwner.trim() &&
    mRepo.trim() &&
    mNumber &&
    mNumber > 0
  )

  const submitManual = () => {
    if (!canConfirm || !mNumber) return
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
      <div className="wb-sider-head">
        {!inDrawer && (
          <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm }}>
            <Typography.Text strong className="t-md" style={{ flex: 1 }}>
              {title}
            </Typography.Text>
            <Tooltip title="刷新 PR 列表">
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
          disabled={disabled}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onPressEnter={() => {
            if (pastedTarget && !disabled) {
              onSelect(pastedTarget)
              setQuery('')
            }
          }}
          prefix={<SearchOutlined style={{ color: t.color.textSubtle }} />}
          placeholder="搜索或粘贴 owner/repo#12"
          aria-label="搜索 PR 或粘贴坐标"
        />

        {pastedTarget && !disabled && (
          <button
            type="button"
            className="wb-item active"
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
              {prKey(pastedTarget)}
            </div>
          </button>
        )}
      </div>

      <div className="wb-sider-list">
        {showExternalSelected && selected && (
          <div style={{ marginBottom: t.space.sm }}>
            <div className="meta-sm" style={{ padding: `0 ${t.space.xs}px ${t.space.xs}px` }}>
              当前定位
            </div>
            <button
              type="button"
              className="wb-item active"
              disabled={disabled}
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
            const active = samePR(selected, item.target)
            return (
              <button
                key={item.key}
                type="button"
                className={active ? 'wb-item active' : 'wb-item'}
                aria-current={active ? 'true' : undefined}
                disabled={disabled}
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

      <div className="wb-sider-foot">
        <Button
          block
          size="small"
          type="dashed"
          icon={<PlusOutlined />}
          disabled={disabled}
          onClick={openManual}
        >
          手动指定 PR 坐标
        </Button>
      </div>

      <Modal
        centered
        title="指定 PR / MR 坐标"
        open={manualOpen}
        onCancel={() => setManualOpen(false)}
        onOk={submitManual}
        okText="查看此 PR"
        cancelText="取消"
        okButtonProps={{ disabled: !canConfirm }}
        width={460}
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
              placeholder="例如 ops/platform"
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
              placeholder="例如 customer-upgrade"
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
