import { describe, expect, it } from 'vitest'
import type { ImpactSnapshot } from '../../api/impact'
import {
  ALL_KINDS,
  buildGraph,
  edgeLabel,
  filterGraph,
  graphFacets,
  kindLabel,
  neighborIds,
} from './graphModel'

const snapshot: ImpactSnapshot = {
  changed: ['internal/foo/a.go'],
  nodes: [
    { id: 'file:internal/foo/a.go', kind: 'file', label: 'a.go', changed: true },
    { id: 'file:internal/bar/b.go', kind: 'file', label: 'b.go' },
    { id: 'test:internal/foo/a_test.go', kind: 'test', label: 'a_test.go' },
    { id: 'pkg:internal/foo', kind: 'package', label: 'foo' },
    { id: 'symbol:internal/foo.Foo', kind: 'symbol', label: 'Foo', detail: 'func Foo()' },
    { id: 'file:orphan.go', kind: 'file', label: 'orphan.go' },
    // 重复节点：后出现者忽略
    { id: 'file:internal/foo/a.go', kind: 'file', label: 'dup', changed: false },
  ],
  edges: [
    { from: 'file:internal/bar/b.go', to: 'file:internal/foo/a.go', rel: 'import' },
    { from: 'test:internal/foo/a_test.go', to: 'file:internal/foo/a.go', rel: 'test_of' },
    // 悬空边（端点不在节点集合）必须丢弃
    { from: 'file:internal/foo/a.go', to: 'file:missing.go', rel: 'import' },
    // 自环丢弃
    { from: 'file:internal/foo/a.go', to: 'file:internal/foo/a.go', rel: 'import' },
    // 重复边丢弃
    { from: 'file:internal/bar/b.go', to: 'file:internal/foo/a.go', rel: 'import' },
  ],
  packages: [
    {
      path: 'internal/foo',
      files: 1,
      tests: 1,
      exposed: true,
      depth: 0,
      direct_change: true,
    },
  ],
  findings: [{ file: 'internal/foo/a.go', line: 3, severity: 'high', comment: '空指针' }],
  func_diffs: [
    {
      file: 'internal/foo/a.go',
      name: 'Foo',
      status: 'modified',
      sig_same: true,
      before: { signature: 'func Foo()' },
      after: { signature: 'func Foo() error' },
    },
  ],
}

describe('buildGraph', () => {
  it('去重节点并按 id 排序；丢弃悬空边、自环与重复边', () => {
    const model = buildGraph(snapshot)
    expect(model.nodes.map((n) => n.id)).toEqual([
      'file:internal/bar/b.go',
      'file:internal/foo/a.go',
      'file:orphan.go',
      'pkg:internal/foo',
      'symbol:internal/foo.Foo',
      'test:internal/foo/a_test.go',
    ])
    expect(model.edges.map((e) => e.id)).toEqual([
      'file:internal/bar/b.go->file:internal/foo/a.go|import',
      'test:internal/foo/a_test.go->file:internal/foo/a.go|test_of',
    ])
    const testEdge = model.edges.find((e) => e.data?.rel === 'test_of')
    expect(testEdge?.className).toContain('is-dashed')
    expect(model.edges.find((e) => e.data?.rel === 'import')?.label).toBe('import 依赖')
  })

  it('把包聚合、函数 diff、审查意见挂到对应节点', () => {
    const model = buildGraph(snapshot)
    const a = model.nodes.find((n) => n.id === 'file:internal/foo/a.go')!
    expect(a.data.changed).toBe(true)
    expect(a.data.funcDiffs).toHaveLength(1)
    expect(a.data.findings).toHaveLength(1)
    const pkg = model.nodes.find((n) => n.id === 'pkg:internal/foo')!
    expect(pkg.data.pkg?.exposed).toBe(true)
    expect(pkg.data.funcDiffs).toHaveLength(0)
    expect(a.data.repoMode).toBe(false)
  })

  it('布局位置确定且有限；空快照返回空图', () => {
    const m1 = buildGraph(snapshot)
    const m2 = buildGraph(snapshot)
    expect(m1.nodes.map((n) => n.position)).toEqual(m2.nodes.map((n) => n.position))
    for (const n of m1.nodes) {
      expect(Number.isFinite(n.position.x)).toBe(true)
      expect(Number.isFinite(n.position.y)).toBe(true)
    }
    expect(buildGraph(null)).toEqual({ nodes: [], edges: [] })
    expect(buildGraph({})).toEqual({ nodes: [], edges: [] })
  })

  it('repoMode 写入每个节点数据', () => {
    const model = buildGraph(snapshot, true)
    expect(model.nodes.every((n) => n.data.repoMode)).toBe(true)
  })
})

describe('filterGraph', () => {
  const model = buildGraph(snapshot)

  it('按关键字匹配标签/ID/详情', () => {
    const res = filterGraph(model, { query: 'foo()' })
    expect(res.nodes.map((n) => n.id)).toEqual(['symbol:internal/foo.Foo'])
    expect(res.total).toBe(model.nodes.length)
  })

  it('按节点类型与只看改动过滤', () => {
    const byKind = filterGraph(model, { nodeKind: 'package' })
    expect(byKind.nodes.map((n) => n.id)).toEqual(['pkg:internal/foo'])
    const changedOnly = filterGraph(model, { onlyChanged: true })
    expect(changedOnly.nodes.map((n) => n.id)).toEqual(['file:internal/foo/a.go'])
    // 只剩改动源时其相关边端点不可见 → 无可见边
    expect(changedOnly.edges).toHaveLength(0)
  })

  it('按边关系过滤仅保留两端可见的边', () => {
    const res = filterGraph(model, {
      nodeKind: 'file',
      edgeRel: 'import',
    })
    expect(res.nodes.every((n) => n.data.kind === 'file')).toBe(true)
    expect(res.edges.map((e) => e.data?.rel)).toEqual(['import'])
  })

  it('全选返回完整模型', () => {
    const res = filterGraph(model, { nodeKind: 'all', edgeRel: 'all' })
    expect(res.nodes).toHaveLength(model.nodes.length)
    expect(res.edges).toHaveLength(model.edges.length)
  })
})

describe('neighborIds', () => {
  const model = buildGraph(snapshot)

  it('未选中返回空集；选中返回自身与一跳邻居（不含二跳）', () => {
    expect(neighborIds(model.edges, null).size).toBe(0)
    const one = neighborIds(model.edges, 'file:internal/foo/a.go')
    expect(Array.from(one).sort()).toEqual([
      'file:internal/bar/b.go',
      'file:internal/foo/a.go',
      'test:internal/foo/a_test.go',
    ])
    const b = neighborIds(model.edges, 'file:internal/bar/b.go')
    expect(Array.from(b).sort()).toEqual(['file:internal/bar/b.go', 'file:internal/foo/a.go'])
  })
})

describe('graphFacets / labels', () => {
  it('收集出现过的节点种类与边关系（保序去重）', () => {
    const f = graphFacets(snapshot)
    expect(f.kinds).toEqual(['file', 'test', 'package', 'symbol'])
    expect(f.rels).toEqual(['import', 'test_of'])
    expect(graphFacets(null)).toEqual({ kinds: [], rels: [] })
  })

  it('标签映射带中文兜底', () => {
    expect(kindLabel('file')).toBe('文件')
    expect(kindLabel('unknown')).toBe('unknown')
    expect(kindLabel('')).toBe('节点')
    expect(edgeLabel('test_of')).toBe('测试覆盖')
    expect(edgeLabel('custom')).toBe('custom')
    expect(ALL_KINDS).toContain('resource')
  })
})
