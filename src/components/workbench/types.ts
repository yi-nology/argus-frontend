/**
 * 全站共享工作台坐标原语（v9.6.0）：
 * - 正确解析含多级子组的 GitLab 坐标（`gitlab:ops/platform/repo` / `gitlab/ops/platform/repo`），
 *   消除此前各页手写 `split('/')` 把子组截错为 repo 的存量缺陷；
 * - 统一 PR / 仓库去重、粘贴解析与坐标比较，被仓库设置、意见治理、合并门、审批、推送共用。
 */
import type { TaskRow } from '../../api/client'
import type { Coords } from '../RepoPicker'

export interface RepoDirectoryItem {
  key: string
  coords: Coords
  /** 是否存在自定义仓库覆盖配置（仓库设置页）。 */
  hasOverride?: boolean
  /** 近 30 天审查任务数（活跃指标）。 */
  tasksDone?: number
  /** 附加提示文案（可选）。 */
  hint?: string
}

export interface PRTarget {
  platform: string
  owner: string
  repo: string
  number: number
}

export interface PRSummaryItem {
  key: string
  target: PRTarget
  taskId?: string
  status?: string
  verdict?: string
  kind?: string
  headSha?: string
  updatedAt?: string
}

/** 仓库坐标规范键：`platform:owner/repo`。 */
export function repoKey(c: Coords | null | undefined): string {
  if (!c || !c.platform || !c.owner || !c.repo) return ''
  return `${c.platform}:${c.owner}/${c.repo}`
}

/** 比较两个仓库坐标是否一致。 */
export function sameRepo(a: Coords | null | undefined, b: Coords | null | undefined): boolean {
  if (!a || !b) return !a && !b
  return a.platform === b.platform && a.owner === b.owner && a.repo === b.repo
}

/**
 * 解析仓库坐标字符串（同时兼容 `platform:owner/sub/repo` 与 `platform/owner/sub/repo`）：
 * 永远以最后一段作为 repo、中间全部段作为 owner，彻底兼容 GitLab 多级子组。
 */
export function parseRepoKey(raw: string): Coords | null {
  const s = raw.trim()
  if (!s) return null
  const colonIdx = s.indexOf(':')
  if (colonIdx > 0) {
    const platform = s.slice(0, colonIdx).trim()
    const rest = s.slice(colonIdx + 1).trim()
    const parts = rest.split('/').filter(Boolean)
    if (!platform || parts.length < 2) return null
    return {
      platform,
      owner: parts.slice(0, -1).join('/'),
      repo: parts[parts.length - 1],
    }
  }
  const parts = s.split('/').filter(Boolean)
  if (parts.length < 3) return null
  return {
    platform: parts[0],
    owner: parts.slice(1, -1).join('/'),
    repo: parts[parts.length - 1],
  }
}

/** 合并「已定制覆盖 / 活跃仓库 / 已登记仓库」三路数据源为去重且有序的左栏目录。 */
export function mergeRepoDirectory(input: {
  overrides?: Coords[]
  active?: { platform: string; owner: string; repo: string; tasks_done?: number }[]
  registered?: Coords[]
}): RepoDirectoryItem[] {
  const map = new Map<string, RepoDirectoryItem>()
  const ensure = (c: Coords): RepoDirectoryItem | null => {
    const k = repoKey(c)
    if (!k) return null
    let item = map.get(k)
    if (!item) {
      item = { key: k, coords: { platform: c.platform, owner: c.owner, repo: c.repo } }
      map.set(k, item)
    }
    return item
  }

  for (const o of input.overrides ?? []) {
    const it = ensure(o)
    if (it) it.hasOverride = true
  }
  for (const a of input.active ?? []) {
    const it = ensure(a)
    if (it) it.tasksDone = a.tasks_done ?? it.tasksDone ?? 0
  }
  for (const r of input.registered ?? []) {
    ensure(r)
  }

  // 排序：已定制优先 → 活跃任务数降序 → 路径字典序
  return Array.from(map.values()).sort((a, b) => {
    const ov = Number(!!b.hasOverride) - Number(!!a.hasOverride)
    if (ov !== 0) return ov
    const td = (b.tasksDone ?? 0) - (a.tasksDone ?? 0)
    if (td !== 0) return td
    return a.key.localeCompare(b.key)
  })
}

/** PR 坐标规范键：`platform/owner/repo#number`。 */
export function prKey(t: PRTarget | null | undefined): string {
  if (!t || !t.platform || !t.owner || !t.repo || !t.number) return ''
  return `${t.platform}/${t.owner}/${t.repo}#${t.number}`
}

export function samePR(a: PRTarget | null | undefined, b: PRTarget | null | undefined): boolean {
  if (!a || !b) return !a && !b
  return (
    a.platform === b.platform && a.owner === b.owner && a.repo === b.repo && a.number === b.number
  )
}

/** 粘贴解析 PR 坐标或 GitLab/GitHub MR/PR URL。 */
export function parsePRPaste(raw: string, fallbackPlatform: string): PRTarget | null {
  const s = raw.trim()
  if (!s) return null

  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s)
      const path = u.pathname.replace(/\/+$/, '')
      const gl = path.match(/^\/(.+)\/([^/]+)\/-\/merge_requests\/(\d+)/)
      if (gl) {
        const num = Number(gl[3])
        if (num > 0) {
          return { platform: fallbackPlatform || 'gitlab', owner: gl[1], repo: gl[2], number: num }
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

  const colon = s.match(/^([a-z0-9_-]+):([^#!]+)[#!](\d+)$/i)
  if (colon) {
    const plat = colon[1].toLowerCase()
    const num = Number(colon[3])
    const parts = colon[2].split('/').filter(Boolean)
    if (parts.length >= 2 && num > 0) {
      return {
        platform: plat,
        owner: parts.slice(0, -1).join('/'),
        repo: parts[parts.length - 1],
        number: num,
      }
    }
  }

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
      return {
        platform: parts[0].toLowerCase(),
        owner: parts.slice(1, -1).join('/'),
        repo: parts[parts.length - 1],
        number: num,
      }
    }
    if (!fallbackPlatform) return null
    return {
      platform: fallbackPlatform,
      owner: parts.slice(0, -1).join('/'),
      repo: parts[parts.length - 1],
      number: num,
    }
  }

  return null
}

/** 任务行按 PR 去重（保留最新记录，缺裁决时继承上一已完成任务的裁决）。 */
export function dedupeTasksByPR(rows: TaskRow[]): PRSummaryItem[] {
  const seen = new Map<string, PRSummaryItem>()
  for (const r of rows) {
    const num = Number(r.number)
    if (!r.platform || !r.owner || !r.repo || !num) continue
    const target: PRTarget = { platform: r.platform, owner: r.owner, repo: r.repo, number: num }
    const k = prKey(target)
    const prev = seen.get(k)
    if (!prev) {
      seen.set(k, {
        key: k,
        target,
        taskId: r.id || r.task_id,
        status: r.status,
        verdict: r.verdict,
        kind: r.kind,
        headSha: r.head_sha,
        updatedAt: r.updated_at || r.created_at,
      })
    } else {
      if (!prev.verdict && r.verdict) prev.verdict = r.verdict
      if (!prev.headSha && r.head_sha) prev.headSha = r.head_sha
    }
  }
  return Array.from(seen.values())
}
