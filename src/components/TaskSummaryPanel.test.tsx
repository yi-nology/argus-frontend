import { describe, expect, it } from 'vitest'
import {
  findLatestSuccessorTask,
  formatElapsedTime,
  formatFixStatus,
  resolveTaskMrUrl,
} from './TaskSummaryPanel'

describe('TaskSummaryPanel helpers', () => {
  it('formatFixStatus 映射已知状态并回落原值', () => {
    expect(formatFixStatus(undefined)).toBe('—')
    expect(formatFixStatus('await_approval')).toBe('待高危修复审批')
    expect(formatFixStatus('cr_created')).toBe('已创建修复 PR')
    expect(formatFixStatus('custom_state')).toBe('custom_state')
  })

  it('formatElapsedTime 覆盖秒/分/小时与非法区间', () => {
    expect(formatElapsedTime(undefined, '2026-12-20T10:00:00Z')).toBe('—')
    expect(formatElapsedTime('2026-12-20T10:00:10Z', '2026-12-20T10:00:00Z')).toBe('—')
    expect(formatElapsedTime('2026-12-20T10:00:00Z', '2026-12-20T10:00:42Z')).toBe('42 秒')
    expect(formatElapsedTime('2026-12-20T10:00:00Z', '2026-12-20T10:02:05Z')).toBe('2 分 5 秒')
    expect(formatElapsedTime('2026-12-20T10:00:00Z', '2026-12-20T11:15:00Z')).toBe('1 时 15 分')
  })

  it('findLatestSuccessorTask 筛选同 PR 更晚任务并按创建时间倒序', () => {
    const current = {
      id: 't1',
      platform: 'gitlab',
      owner: 'o',
      repo: 'r',
      number: '42',
      created_at: '2026-12-20T10:00:00Z',
    }
    const later = findLatestSuccessorTask(
      [
        { id: 't1', number: '42', created_at: '2026-12-20T10:00:00Z' },
        { id: 't0', number: '42', created_at: '2026-12-20T09:00:00Z' },
        { id: 't2', number: '42', created_at: '2026-12-20T11:00:00Z' },
        { id: 't3', number: '42', created_at: '2026-12-20T12:00:00Z' },
        { id: 't-other', number: '99', created_at: '2026-12-20T13:00:00Z' },
      ],
      current,
    )
    expect(later?.id).toBe('t3')
    expect(findLatestSuccessorTask([current], current)).toBeNull()
  })

  it('resolveTaskMrUrl 匹配平台实例并生成 MR 外链', () => {
    const url = resolveTaskMrUrl({ platform: 'gitlab', owner: 'team', repo: 'app', number: '7' }, [
      { key: 'gitlab', name: 'GitLab', type: 'gitlab', base_url: 'https://gitlab.example.com/' },
    ])
    expect(url).toBe('https://gitlab.example.com/team/app/-/merge_requests/7')
    expect(resolveTaskMrUrl({ platform: 'gitlab', owner: 'team', repo: 'app' }, [])).toBe('')
  })
})
