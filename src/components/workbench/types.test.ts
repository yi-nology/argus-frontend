import { describe, expect, it } from 'vitest'
import { mergeRepoDirectory, parseRepoKey, repoKey } from './types'

describe('parseRepoKey (GitLab subgroup safe)', () => {
  it('parses colon and slash forms with nested subgroups', () => {
    expect(parseRepoKey('gitlab:ops/platform/customer-upgrade')).toEqual({
      platform: 'gitlab',
      owner: 'ops/platform',
      repo: 'customer-upgrade',
    })
    expect(parseRepoKey('gitlab/core/a/b/svc')).toEqual({
      platform: 'gitlab',
      owner: 'core/a/b',
      repo: 'svc',
    })
    expect(parseRepoKey('github/yi-nology/argus-service')).toEqual({
      platform: 'github',
      owner: 'yi-nology',
      repo: 'argus-service',
    })
  })

  it('rejects incomplete strings', () => {
    expect(parseRepoKey('')).toBeNull()
    expect(parseRepoKey('gitlab/only-two')).toBeNull()
    expect(parseRepoKey('gitlab:no-slash')).toBeNull()
  })
})

describe('mergeRepoDirectory', () => {
  it('dedupes and sorts overrides first, then active task count, then key', () => {
    const out = mergeRepoDirectory({
      overrides: [{ platform: 'gitlab', owner: 'ops/sub', repo: 'b' }],
      active: [
        { platform: 'gitlab', owner: 'ops/sub', repo: 'a', tasks_done: 12 },
        { platform: 'gitlab', owner: 'ops/sub', repo: 'b', tasks_done: 3 },
      ],
      registered: [
        { platform: 'github', owner: 'yi', repo: 'c' },
        { platform: 'gitlab', owner: 'ops/sub', repo: 'a' },
      ],
    })
    expect(out.map((x) => x.key)).toEqual([
      repoKey({ platform: 'gitlab', owner: 'ops/sub', repo: 'b' }),
      repoKey({ platform: 'gitlab', owner: 'ops/sub', repo: 'a' }),
      repoKey({ platform: 'github', owner: 'yi', repo: 'c' }),
    ])
    expect(out[0].hasOverride).toBe(true)
    expect(out[0].tasksDone).toBe(3)
    expect(out[1].tasksDone).toBe(12)
  })
})
