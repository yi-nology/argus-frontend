/**
 * 审查问答工作台（/assistant，v9.5.0）共享领域类型与纯解析工具。
 * 与 UI 组件分离，便于单测直接覆盖解析、去重与流式状态规约。
 */
import type { AskStreamFrame, FindingRow, TaskRow } from '../../api/client'

export interface PRTarget {
  platform: string
  owner: string
  repo: string
  number: number
}

export interface ToolTraceItem {
  id: string
  tool: string
  durationMs?: number
  error?: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  at?: string
  /** 仅当前页面生命周期内的取证工具链（刷新后历史仅保留问答正文）。 */
  tools?: ToolTraceItem[]
  /** 仅授权且开启推理增量时出现的思考片段。 */
  reasoning?: string
  /** 本条回复是否仍在流式生成中。 */
  streaming?: boolean
  /** 本条回复是否被用户中途停止。 */
  stopped?: boolean
  /** 流中错误文案（如模型不可用/网络中断）。 */
  error?: string
  /** 当前流式轮次与每轮累积缓冲（用于处理同轮权威快照替换，不渲染）。 */
  _iterText?: Record<number, string>
  _iterReasoning?: Record<number, string>
}

export interface PRSummaryItem {
  key: string
  target: PRTarget
  taskId?: string
  status?: string
  verdict?: string
  kind?: string
  updatedAt?: string
}

/** 规范化目标键：`platform/owner/repo#number`。 */
export function targetKey(t: PRTarget | null | undefined): string {
  if (!t || !t.platform || !t.owner || !t.repo || !t.number) return ''
  return `${t.platform}/${t.owner}/${t.repo}#${t.number}`
}

/** 比较两个 PRTarget 是否指向同一 PR。 */
export function sameTarget(a: PRTarget | null, b: PRTarget | null): boolean {
  if (!a || !b) return a === b
  return (
    a.platform === b.platform && a.owner === b.owner && a.repo === b.repo && a.number === b.number
  )
}

/**
 * 解析粘贴的 PR 坐标或链接：
 * - `gitlab/org/repo#12` 或 `gitlab:org/repo#12`
 * - `org/repo#12`（默认使用 fallbackPlatform）
 * - `org/sub/repo!12` / `org/repo!12`（GitLab MR 简写）
 * - `https://host/owner/repo/-/merge_requests/12`（GitLab URL）
 * - `https://host/owner/repo/pull/12` 或 `/pulls/12`（GitHub/Gitea/Forgejo URL）
 */
export function parsePRPaste(raw: string, fallbackPlatform: string): PRTarget | null {
  const s = raw.trim()
  if (!s) return null

  // 1) URL 形式：GitLab /-/merge_requests/N 或 GitHub/Gitea /pull(s)/N
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s)
      const path = u.pathname.replace(/\/+$/, '')
      const gl = path.match(/^\/(.+)\/([^/]+)\/-\/merge_requests\/(\d+)/)
      if (gl) {
        const num = Number(gl[3])
        if (num > 0) {
          return {
            platform: fallbackPlatform || 'gitlab',
            owner: gl[1],
            repo: gl[2],
            number: num,
          }
        }
      }
      const gh = path.match(/^\/([^/]+)\/([^/]+)\/pulls?\/(\d+)/)
      if (gh) {
        const num = Number(gh[3])
        const guessed = u.hostname.includes('github.com') ? 'github' : fallbackPlatform
        if (num > 0 && guessed) {
          return { platform: guessed, owner: gh[1], repo: gh[2], number: num }
        }
      }
    } catch {
      return null
    }
    return null
  }

  // 2) `platform:owner/repo#12` 或 `platform:owner/repo!12`
  const colon = s.match(/^([a-z0-9_-]+):([^#!]+)[#!](\d+)$/i)
  if (colon) {
    const plat = colon[1].toLowerCase()
    const num = Number(colon[3])
    const parts = colon[2].split('/').filter(Boolean)
    if (parts.length >= 2 && num > 0) {
      const repo = parts[parts.length - 1]
      const owner = parts.slice(0, -1).join('/')
      return { platform: plat, owner, repo, number: num }
    }
  }

  // 3) `[platform/]owner/repo#12` 或 `owner/repo!12`
  const hash = s.match(/^([^#!]+)[#!](\d+)$/)
  if (hash) {
    const num = Number(hash[2])
    const parts = hash[1].split('/').filter(Boolean)
    if (num <= 0 || parts.length < 2) return null
    const knownPlatforms = new Set([
      'gitea',
      'forgejo',
      'github',
      'gitlab',
      'gitee',
      'gitcode',
      'tencent_code',
    ])
    if (parts.length >= 3 && knownPlatforms.has(parts[0].toLowerCase())) {
      const plat = parts[0].toLowerCase()
      const repo = parts[parts.length - 1]
      const owner = parts.slice(1, -1).join('/')
      return { platform: plat, owner, repo, number: num }
    }
    if (!fallbackPlatform) return null
    const repo = parts[parts.length - 1]
    const owner = parts.slice(0, -1).join('/')
    return { platform: fallbackPlatform, owner, repo, number: num }
  }

  return null
}

/**
 * 将任务列表按 PR 坐标去重，保留每条 PR 最新的一条记录（tasks 已按时间倒序）。
 * 优先保留有裁决结论的任务行，避免同 PR 多次触发任务把左栏撑爆。
 */
export function dedupeTasksByPR(rows: TaskRow[]): PRSummaryItem[] {
  const seen = new Map<string, PRSummaryItem>()
  for (const r of rows) {
    const num = Number(r.number)
    if (!r.platform || !r.owner || !r.repo || !num) continue
    const target: PRTarget = {
      platform: r.platform,
      owner: r.owner,
      repo: r.repo,
      number: num,
    }
    const k = targetKey(target)
    const prev = seen.get(k)
    if (!prev) {
      seen.set(k, {
        key: k,
        target,
        taskId: r.id || r.task_id,
        status: r.status,
        verdict: r.verdict,
        kind: r.kind,
        updatedAt: r.updated_at || r.created_at,
      })
    } else if (!prev.verdict && r.verdict) {
      // 最新一条尚在执行中无裁决时，借用前一条已完成任务的裁决以便左栏直观展示
      prev.verdict = r.verdict
    }
  }
  return Array.from(seen.values())
}

/** 构造针对单条意见的精准追问文案。 */
export function buildFindingPrompt(f: FindingRow): string {
  const loc = f.file ? `${f.file}${f.line ? `:${f.line}` : ''}` : '相关位置'
  const brief = (f.comment || '').replace(/\s+/g, ' ').trim().slice(0, 100)
  return `请详细解读 ${loc} 这条 ${f.severity || ''} 级意见（“${brief}”）：它的触发路径是什么？是否是真问题？给出具体修复方案。`
}

/** 把一帧 SSE 事件纯函数式规约到当前正在生成的 assistant 消息上。 */
export function applyAskFrame(
  msg: ChatMessage,
  frame: AskStreamFrame,
  toolSeq: number,
): ChatMessage {
  if (frame.type === 'tool') {
    const tools = [
      ...(msg.tools ?? []),
      {
        id: `tool-${toolSeq}`,
        tool: frame.tool,
        durationMs: frame.duration_ms,
        error: frame.error,
      },
    ]
    return { ...msg, tools }
  }

  if (frame.type === 'delta') {
    const iter = frame.iteration || 1
    const chunk = frame.text || ''
    if (frame.phase === 'reasoning') {
      const map = { ...(msg._iterReasoning ?? {}) }
      map[iter] = frame.seq === 0 && frame.final ? chunk : (map[iter] ?? '') + chunk
      const merged = Object.keys(map)
        .map(Number)
        .sort((a, b) => a - b)
        .map((k) => map[k])
        .filter(Boolean)
        .join('\n')
      return { ...msg, _iterReasoning: map, reasoning: merged }
    }
    // text 相位：seq=0 且 final=true 为本轮权威快照，替换本轮增量累积；否则追加。
    const map = { ...(msg._iterText ?? {}) }
    map[iter] = frame.seq === 0 && frame.final ? chunk : (map[iter] ?? '') + chunk
    const merged = Object.keys(map)
      .map(Number)
      .sort((a, b) => a - b)
      .map((k) => map[k])
      .filter(Boolean)
      .join('\n\n')
    return { ...msg, _iterText: map, content: merged }
  }

  if (frame.type === 'final') {
    return {
      ...msg,
      content: frame.answer || msg.content || '（未返回正文内容）',
      streaming: false,
      _iterText: undefined,
      _iterReasoning: undefined,
    }
  }

  if (frame.type === 'error') {
    return {
      ...msg,
      error: frame.message || '回答生成失败',
      streaming: false,
      _iterText: undefined,
      _iterReasoning: undefined,
    }
  }

  return msg
}
