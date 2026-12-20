import { Button, Popconfirm, Popover, Select, Space, Tag, Typography } from 'antd'
import {
  ApartmentOutlined,
  BranchesOutlined,
  DeleteOutlined,
  ReloadOutlined,
  SaveOutlined,
  UndoOutlined,
} from '@ant-design/icons'
import { useNavigate } from '@umijs/max'
import type { Coords } from '../RepoPicker'
import { platformLabel } from '../../constants/vocab'
import { t } from '../../theme/tokens'

type RepoNavigateFn = ReturnType<typeof useNavigate>

export interface RepoBranchInfo {
  default_branch: string
  branches: string[]
}

export interface RepoSettingsHeaderLeftProps {
  selected: Coords | null
  loaded: boolean
  hasOverride: boolean
  dirty: boolean
  repoInfo: RepoBranchInfo | null | undefined
  repoInfoLoading: boolean
  repoInfoErr: string
  branchPicked: string
  onBranchPickedChange: (value: string) => void
  onRefreshBranches: () => void
}

export function RepoSettingsHeaderLeft({
  selected,
  loaded,
  hasOverride,
  dirty,
  repoInfo,
  repoInfoLoading,
  repoInfoErr,
  branchPicked,
  onBranchPickedChange,
  onRefreshBranches,
}: RepoSettingsHeaderLeftProps) {
  if (!selected) {
    return (
      <Typography.Text strong className="t-md">
        仓库设置
      </Typography.Text>
    )
  }

  const branchPopover = (
    <div style={{ width: 280 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: t.space.sm,
        }}
      >
        <span className="t-xs t-semibold">分支信息（.reviewagents.yaml 来源）</span>
        <Button
          size="small"
          type="text"
          icon={<ReloadOutlined spin={repoInfoLoading} />}
          onClick={onRefreshBranches}
        />
      </div>
      {repoInfoErr ? (
        <div className="meta-sm">{repoInfoErr}</div>
      ) : (
        <Space orientation="vertical" size={t.space.sm} style={{ width: '100%' }}>
          <div>
            <div className="meta-sm">默认分支</div>
            <Typography.Text className="mono t-sm" copyable={!!repoInfo?.default_branch}>
              {repoInfo?.default_branch || '—'}
            </Typography.Text>
          </div>
          <div>
            <div className="meta-sm" style={{ marginBottom: t.space.xs }}>
              分支速查（共 {repoInfo?.branches.length ?? 0} 个）
            </div>
            <Select
              size="small"
              showSearch
              allowClear
              placeholder="搜索并复制分支名"
              style={{ width: '100%' }}
              value={branchPicked || undefined}
              onChange={(v) => onBranchPickedChange(v || '')}
              options={(repoInfo?.branches ?? []).map((b) => ({ value: b, label: b }))}
            />
            {branchPicked && (
              <div style={{ marginTop: t.space.xs }}>
                <Typography.Text className="mono t-xs" copyable={{ text: branchPicked }}>
                  {branchPicked}
                </Typography.Text>
              </div>
            )}
          </div>
        </Space>
      )}
    </div>
  )

  return (
    <>
      <Tag style={{ marginInlineEnd: 0, flex: 'none' }}>{platformLabel(selected.platform)}</Tag>
      <Typography.Text
        strong
        className="mono t-md"
        title={`${selected.owner}/${selected.repo}`}
        style={{
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          minWidth: 0,
        }}
      >
        {selected.owner}/{selected.repo}
      </Typography.Text>
      {loaded && (
        <span className={hasOverride ? 'sev sev-accent' : 'sev sev-info'} style={{ flex: 'none' }}>
          {hasOverride ? '已定制' : '全局默认'}
        </span>
      )}
      {loaded && (
        <Popover content={branchPopover} trigger="click" placement="bottomLeft">
          <Button size="small" type="text" icon={<BranchesOutlined />} style={{ flex: 'none' }}>
            <span className="mono t-xs">
              {repoInfo?.default_branch || (repoInfoLoading ? '…' : '分支')}
            </span>
          </Button>
        </Popover>
      )}
      {dirty && (
        <span className="sev sev-attention" style={{ flex: 'none' }}>
          未保存
        </span>
      )}
    </>
  )
}

export interface RepoSettingsHeaderRightProps {
  selected: Coords | null
  loaded: boolean
  canEdit: boolean
  dirty: boolean
  hasOverride: boolean
  saving: boolean
  nav: RepoNavigateFn
  onDiscard: () => void
  onReset: () => void
  onSave: () => void
}

export function RepoSettingsHeaderRight({
  selected,
  loaded,
  canEdit,
  dirty,
  hasOverride,
  saving,
  nav,
  onDiscard,
  onReset,
  onSave,
}: RepoSettingsHeaderRightProps) {
  if (!selected || !loaded) return null
  return (
    <>
      <Button
        size="small"
        icon={<ApartmentOutlined />}
        onClick={() =>
          nav(
            '/repos/map?' +
              new URLSearchParams({
                platform: selected.platform || '',
                owner: selected.owner,
                repo: selected.repo,
              }).toString(),
          )
        }
      >
        代码地图
      </Button>
      {dirty && (
        <Button size="small" icon={<UndoOutlined />} onClick={onDiscard}>
          放弃
        </Button>
      )}
      <Popconfirm
        title="恢复全局默认？"
        description="将删除本仓库的全部自定义覆盖设置。"
        okText="恢复默认"
        okButtonProps={{ danger: true }}
        cancelText="取消"
        disabled={!canEdit}
        onConfirm={onReset}
      >
        <Button
          size="small"
          danger
          icon={<DeleteOutlined />}
          disabled={!canEdit || (!hasOverride && !dirty)}
        >
          恢复默认
        </Button>
      </Popconfirm>
      <Button
        size="small"
        type="primary"
        icon={<SaveOutlined />}
        loading={saving}
        disabled={!canEdit || !dirty}
        onClick={onSave}
      >
        保存设置
      </Button>
    </>
  )
}
