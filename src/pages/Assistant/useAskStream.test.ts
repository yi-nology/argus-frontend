import { describe, expect, it } from 'vitest'
import {
  applyAskFrame,
  buildFindingPrompt,
  dedupeTasksByPR,
  parsePRPaste,
  targetKey,
  type ChatMessage,
} from './types'

describe('parsePRPaste', () => {
  it('parses platform/owner/repo#num and owner/repo#num', () => {
    expect(parsePRPaste('gitlab/team/sub/repo#18', 'github')).toEqual({
      platform: 'gitlab',
      owner: 'team/sub',
      repo: 'repo',
      number: 18,
    })
    expect(parsePRPaste('acme/app#42', 'gitea')).toEqual({
      platform: 'gitea',
      owner: 'acme',
      repo: 'app',
      number: 42,
    })
    expect(parsePRPaste('gitlab:group/proj!9', 'gitea')).toEqual({
      platform: 'gitlab',
      owner: 'group',
      repo: 'proj',
      number: 9,
    })
  })

  it('parses GitLab MR and GitHub PR URLs', () => {
    expect(
      parsePRPaste('https://git.internal.local/team/sub/service/-/merge_requests/18', 'gitlab'),
    ).toEqual({
      platform: 'gitlab',
      owner: 'team/sub',
      repo: 'service',
      number: 18,
    })
    expect(parsePRPaste('https://github.com/yi-nology/argus-service/pull/137', 'gitlab')).toEqual({
      platform: 'github',
      owner: 'yi-nology',
      repo: 'argus-service',
      number: 137,
    })
  })

  it('rejects plain keywords', () => {
    expect(parsePRPaste('argus-service', 'gitlab')).toBeNull()
    expect(parsePRPaste('', 'gitlab')).toBeNull()
  })
})

describe('dedupeTasksByPR', () => {
  it('keeps latest task per PR and inherits verdict when latest has none', () => {
    const out = dedupeTasksByPR([
      {
        id: 't2',
        platform: 'gitlab',
        owner: 'org',
        repo: 'svc',
        number: '18',
        status: 'running',
      },
      {
        id: 't1',
        platform: 'gitlab',
        owner: 'org',
        repo: 'svc',
        number: '18',
        status: 'done',
        verdict: 'request_changes',
      },
      {
        id: 't3',
        platform: 'gitlab',
        owner: 'org',
        repo: 'svc',
        number: '19',
        status: 'done',
        verdict: 'approve',
      },
    ])
    expect(out).toHaveLength(2)
    expect(out[0].key).toBe('gitlab/org/svc#18')
    expect(out[0].verdict).toBe('request_changes')
    expect(out[1].key).toBe('gitlab/org/svc#19')
    expect(targetKey(out[1].target)).toBe('gitlab/org/svc#19')
  })
})

describe('applyAskFrame', () => {
  const base: ChatMessage = {
    id: 'a-1',
    role: 'assistant',
    content: '',
    tools: [],
    streaming: true,
  }

  it('accumulates tool events, reasoning, delta chunks, and replaces with final snapshot', () => {
    let m = applyAskFrame(base, { type: 'tool', tool: 'get_diff', duration_ms: 320 }, 1)
    expect(m.tools).toHaveLength(1)
    expect(m.tools?.[0].tool).toBe('get_diff')

    m = applyAskFrame(
      m,
      { type: 'delta', phase: 'reasoning', iteration: 1, seq: 1, text: '查看 diff' },
      2,
    )
    expect(m.reasoning).toBe('查看 diff')

    m = applyAskFrame(m, { type: 'delta', phase: 'text', iteration: 1, seq: 1, text: '高危' }, 3)
    m = applyAskFrame(m, { type: 'delta', phase: 'text', iteration: 1, seq: 2, text: '问题' }, 4)
    expect(m.content).toBe('高危问题')

    // 权威快照替换同轮累积
    m = applyAskFrame(
      m,
      { type: 'delta', phase: 'text', iteration: 1, seq: 0, final: true, text: '高危问题完整版' },
      5,
    )
    expect(m.content).toBe('高危问题完整版')

    m = applyAskFrame(m, { type: 'final', answer: '最终审定答案' }, 6)
    expect(m.streaming).toBe(false)
    expect(m.content).toBe('最终审定答案')
    expect(m._iterText).toBeUndefined()
  })

  it('handles error frame and stops streaming', () => {
    const m = applyAskFrame(base, { type: 'error', message: '模型超时' }, 1)
    expect(m.streaming).toBe(false)
    expect(m.error).toBe('模型超时')
  })
})

describe('buildFindingPrompt', () => {
  it('formats file:line and severity into follow-up question', () => {
    const p = buildFindingPrompt({
      platform: 'gitlab',
      owner: 'o',
      repo: 'r',
      number: '18',
      fingerprint: 'fp1',
      file: 'scripts/upgrade.sh',
      line: 42,
      severity: 'high',
      comment: '未校验 source 路径存在注入风险',
    })
    expect(p).toContain('scripts/upgrade.sh:42')
    expect(p).toContain('high')
  })
})
