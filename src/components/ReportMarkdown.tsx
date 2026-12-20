// ReportMarkdown —— 报告/问答 markdown 渲染（XMarkdown + 渲染图/代码块增强）。
// 对齐主流（GitHub / CodeRabbit）的渲染效果：
//   - ```mermaid 出真图（影响面图/函数级 diff/架构对照在报告里都是 mermaid），
//     渲染失败回退源码块——图挂了不吞内容；
//   - 代码块语法高亮（highlight.js，懒加载按需进包）+ 一键复制（建议修复段
//     的主消费动作）；
//   - 行内代码/表格/折叠段走 XMarkdown 原生（表格与 details 已有 report-md 样式）。
import { XMarkdown } from '@ant-design/x-markdown'
import type { ComponentProps } from '@ant-design/x-markdown'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useThemeMode } from '../theme/useThemeMode'
import { copyToClipboard } from '../hooks/useClipboard'

/** 代码字面量提取（XMarkdown 的 code children 是文本/元素混合树）。 */
function codeText(node: ReactNode): string {
  if (node == null) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(codeText).join('')
  if (typeof node === 'object' && 'props' in node) {
    return codeText((node as React.ReactElement<{ children?: ReactNode }>).props.children)
  }
  return ''
}

let mermaidModPromise: Promise<typeof import('mermaid').default> | null = null
let mermaidThemeApplied: 'dark' | 'neutral' | null = null

async function loadMermaid(isDark: boolean) {
  if (!mermaidModPromise) {
    mermaidModPromise = import('mermaid').then((m) => m.default)
  }
  const mermaid = await mermaidModPromise
  const wantTheme = isDark ? 'dark' : 'neutral'
  if (mermaidThemeApplied !== wantTheme) {
    mermaid.initialize({
      startOnLoad: false,
      theme: wantTheme,
      securityLevel: 'strict',
    })
    mermaidThemeApplied = wantTheme
  }
  return mermaid
}

/** Mermaid 渲染块：随明暗主题动态重新渲染，失败回退源码。 */
function MermaidBlock({ source }: { source: string }) {
  const mode = useThemeMode()
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const mermaid = await loadMermaid(mode === 'dark')
        const { svg } = await mermaid.render(
          `mmd-${Math.random().toString(36).slice(2, 10)}`,
          source,
        )
        if (alive && host.current) {
          host.current.innerHTML = svg
          setFailed(false)
        }
      } catch {
        if (alive) setFailed(true)
      }
    })()
    return () => {
      alive = false
    }
  }, [source, mode])

  if (failed) {
    return (
      <pre className="md-pre">
        <code className="hljs language-mermaid">{source}</code>
      </pre>
    )
  }
  return <div className="md-mermaid" ref={host} aria-label="mermaid diagram" />
}

/** 语法高亮 + 复制按钮代码块（highlight.js 懒加载）。 */
function CodeBlock({ lang, source }: { lang: string; source: string }) {
  const codeRef = useRef<HTMLElement>(null)
  const [copied, setCopied] = useState(false)
  const copyTimerRef = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(copyTimerRef.current), [])
  useEffect(() => {
    const el = codeRef.current
    if (!el || !lang) return
    let alive = true
    ;(async () => {
      const hljs = (await import('highlight.js/lib/common')).default
      if (!alive || !codeRef.current) return
      codeRef.current.removeAttribute('data-highlighted')
      try {
        hljs.highlightElement(codeRef.current)
      } catch {
        /* 未知语言：保持纯文本 */
      }
    })()
    return () => {
      alive = false
    }
  }, [lang, source])

  return (
    <pre className="md-pre">
      <button
        type="button"
        className="md-copy"
        aria-label="复制代码"
        onClick={() => {
          void copyToClipboard(source).then((ok) => {
            if (!ok) {
              setCopied(false)
              return
            }
            setCopied(true)
            window.clearTimeout(copyTimerRef.current)
            copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500)
          })
        }}
      >
        {copied ? '已复制' : '复制'}
      </button>
      {lang ? <span className="md-lang">{lang}</span> : null}
      <code ref={codeRef} className={`hljs${lang ? ` language-${lang}` : ''}`}>
        {source}
      </code>
    </pre>
  )
}

// XMarkdown 组件契约：code 收 block/lang/children（Renderer 注入）；pre 是围栏
// 外壳。渲染图/高亮都在 code 层做，pre 只透传（chrome 由 CodeBlock 自带）。
function MdCode(props: ComponentProps & { block?: boolean; lang?: string }) {
  const { block, lang, children, className } = props
  const text = codeText(children)
  if (block && lang === 'mermaid') return <MermaidBlock source={text} />
  if (block) return <CodeBlock lang={lang || ''} source={text} />
  return <code className={className}>{children}</code>
}

function MdPre(props: ComponentProps) {
  return <>{props.children}</>
}

export default function ReportMarkdown({ children }: { children: string }) {
  return <XMarkdown components={{ pre: MdPre, code: MdCode }}>{children}</XMarkdown>
}
