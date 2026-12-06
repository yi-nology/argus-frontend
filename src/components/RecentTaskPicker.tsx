/**
 * RecentTaskPicker —— 从最近任务一键载入仓库坐标（v8.7.0 控制台可用性迭代：
 * 把 FixPush 页验证过的模式推广到审批/合并/问答/意见页，免去手输四件套）。
 */
import { useEffect, useState } from 'react'
import { Select } from 'antd'
import { HistoryOutlined } from '@ant-design/icons'
import { api, type TaskRow } from '../api/client'
import { statusLabel } from '../constants/vocab'
import { t } from '../theme/tokens'

/** 下拉默认宽度（px；整行排布时的最大宽度）。 */
const DEFAULT_MAX_W = 560

export default function RecentTaskPicker({
  onPick,
  disabled,
  placeholder = '从最近任务载入（自动填充仓库坐标）',
  style,
}: {
  onPick: (t: TaskRow) => void
  disabled?: boolean
  placeholder?: string
  style?: React.CSSProperties
}) {
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [value, setValue] = useState<string | undefined>()

  useEffect(() => {
    let alive = true
    api
      .listTasks({ limit: 30 })
      .then((rows) => {
        if (!alive) return
        setTasks(rows.filter((t) => !!t.id && !!t.platform && !!t.owner && !!t.repo && !!t.number))
      })
      .catch(() => {
        /* 清单失败不阻断手填坐标 */
      })
    return () => {
      alive = false
    }
  }, [])

  // 无最近任务时不卸载：外层「快速回填」条会只剩标签，留空壳 Select 保持节奏
  if (tasks.length === 0) {
    return (
      <Select
        disabled
        placeholder="暂无最近任务"
        style={style ?? { width: '100%', maxWidth: DEFAULT_MAX_W }}
      />
    )
  }

  return (
    <Select
      showSearch
      allowClear
      disabled={disabled}
      value={value}
      placeholder={
        <span>
          <HistoryOutlined style={{ marginRight: t.space.sm }} />
          {placeholder}
        </span>
      }
      style={style ?? { width: '100%', maxWidth: DEFAULT_MAX_W }}
      options={tasks.map((t) => ({
        value: (t.id || t.task_id)!,
        label: `${t.platform}/${t.owner}/${t.repo}#${t.number} · ${statusLabel(t.status)}`,
      }))}
      filterOption={(input, opt) =>
        String(opt?.label ?? '')
          .toLowerCase()
          .includes(input.toLowerCase())
      }
      onChange={(id) => {
        setValue(id || undefined)
        if (!id) return
        const t = tasks.find((x) => (x.id || x.task_id) === id)
        if (t) onPick(t)
      }}
    />
  )
}
