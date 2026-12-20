import { useId, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { openUrl } from '@tauri-apps/plugin-opener'
import { useTranslation } from '@/app/i18n'

type Definitions = { links: Map<string, string>; footnotes: Map<string, string> }
const keyOf = (s: string) => s.trim().toLowerCase()
const safeHref = (href: string) => /^(https?:|mailto:)/i.test(href) ? href : undefined
const emojis: Record<string, string> = { smile: '😄', rocket: '🚀', heart: '❤️', thumbsup: '👍' }
function openExternal(event: MouseEvent<HTMLAnchorElement>, href: string) {
  event.preventDefault()
  if (isTauri()) void openUrl(href).catch(() => window.open(href, '_blank', 'noopener,noreferrer'))
  else window.open(href, '_blank', 'noopener,noreferrer')
}

function inline(source: string | undefined, defs: Definitions, depth = 0): ReactNode[] {
  if (typeof source !== 'string') return []
  if (depth > 5) return [source]
  const pattern = /\\([\\`*_{}\[\]()#+.!>~-])|\[\^([\w-]+)\]|(!?\[(?!\^)([^\]]+)\](?:\(([^\s)]+)(?:\s+"([^"]*)")?\)|\[([^\]]*)\]))|<((?:https?:\/\/|mailto:)[^ >]+)>|<(https?:\/\/[^ >]+)>|<span style="(font-size: (?:12|14|16|18|24|32)px|color: #[\da-fA-F]{6})">([\s\S]+?)<\/span>|<(sub|sup|kbd)>(.*?)<\/\12>|(`+)(.+?)\14|(\*\*\*|___|\*\*|__|~~|\*|_)(.+?)\16|:([a-z]+):|\$([^$\n]+)\$/g
  const out: ReactNode[] = []
  let last = 0
  for (const m of source.matchAll(pattern)) {
    const at = m.index ?? 0
    if (at > last) out.push(source.slice(last, at))
    const token = m[0]
    if (m[1]) out.push(m[1])
    else if (m[2]) out.push(<sup key={at} id={`fnref-${m[2]}`}><a href={`#fn-${m[2]}`} className="underline">{m[2]}</a></sup>)
    else if (m[3]) {
      const image = token.startsWith('!')
      const label = m[4]
      const rawUrl = m[5] ?? defs.links.get(keyOf(m[7] || label))
      const href = rawUrl && safeHref(rawUrl)
      if (image && href) out.push(<img key={at} src={href} alt={label} title={m[6]} className="inline-block max-h-80 max-w-full rounded" />)
      else if (href) out.push(<a key={at} href={href} title={m[6]} onClick={(event) => openExternal(event, href)} className="underline">{inline(label, defs, depth + 1)}</a>)
      else out.push(label)
    } else if (m[8] || m[9]) {
      const href = safeHref(m[8] || m[9])
      out.push(href ? <a key={at} href={href} onClick={(event) => openExternal(event, href)} className="underline">{m[8] || m[9]}</a> : m[0])
    } else if (m[10]) {
      const css = m[10]
      const style: CSSProperties = css.startsWith('font-size:') ? { fontSize: css.slice(11) } : { color: css.slice(7) }
      out.push(<span key={at} style={style}>{inline(m[11], defs, depth + 1)}</span>)
    } else if (m[12]) {
      const Tag = m[12] as 'sub' | 'sup' | 'kbd'
      out.push(<Tag key={at} className={Tag === 'kbd' ? 'rounded border border-border px-1 text-xs' : undefined}>{inline(m[13], defs, depth + 1)}</Tag>)
    } else if (m[14]) out.push(<code key={at} className="rounded bg-muted px-1">{m[15]}</code>)
    else if (m[16]) {
      const content = inline(m[17], defs, depth + 1)
      if (m[16] === '**' || m[16] === '__') out.push(<strong key={at}>{content}</strong>)
      else if (m[16] === '***' || m[16] === '___') out.push(<strong key={at}><em>{content}</em></strong>)
      else if (m[16] === '~~') out.push(<del key={at}>{content}</del>)
      else out.push(<em key={at}>{content}</em>)
    } else if (m[18]) out.push(emojis[m[18]] ?? m[0])
    else if (m[19]) out.push(<span key={at} className="font-serif italic">{m[19]}</span>)
    last = at + token.length
  }
  if (last < source.length) out.push(source.slice(last))
  return out
}

function splitTableRow(line: string) {
  return line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'))
}
const isTableRule = (line: string) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line)
const isHr = (line: string) => /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)
const isBlockStart = (lines: string[], i: number) => {
  const l = lines[i] ?? ''
  return !l.trim() || /^(#{1,6})\s|^\s*(```+|~~~+)|^\s*>|^\s*(?:[-*+] |\d+\. )|^\s{4}/.test(l) || isHr(l) || (i + 1 < lines.length && isTableRule(lines[i + 1]))
}

type DiagramNode = { id: string; label: string; shape: 'box' | 'diamond' | 'round'; rank: number; lane: number }
type DiagramEdge = { from: string; to: string; label: string }
function MermaidDiagram({ source }: { source: string }) {
  const { t } = useTranslation()
  const marker = `arrow-${useId().replace(/:/g, '')}`
  const lines = source.split('\n').map((line) => line.trim()).filter(Boolean)
  const direction = /^(?:graph|flowchart)\s+(LR|RL|BT|TB|TD)\b/i.exec(lines[0] ?? '')?.[1].toUpperCase() ?? 'TD'
  const nodes = new Map<string, DiagramNode>()
  const edges: DiagramEdge[] = []
  const ensure = (id: string, label?: string, shape?: DiagramNode['shape']) => {
    const node = nodes.get(id) ?? { id, label: id, shape: 'box' as const, rank: 0, lane: 0 }
    if (label) { node.label = label; node.shape = shape ?? 'box' }
    nodes.set(id, node)
    return node
  }
  const edgePattern = /([\w-]+)(?:\[([^\]]*)\]|\{([^}]*)\}|\(([^)]*)\))?\s*-->\s*(?:\|([^|]*)\|\s*)?([\w-]+)(?:\[([^\]]*)\]|\{([^}]*)\}|\(([^)]*)\))?/g
  for (const line of lines.slice(1)) {
    let matched = false
    for (const m of line.matchAll(edgePattern)) {
      matched = true
      const shapeOf = (diamond?: string, round?: string): DiagramNode['shape'] => diamond !== undefined ? 'diamond' : round !== undefined ? 'round' : 'box'
      ensure(m[1], m[2] ?? m[3] ?? m[4], shapeOf(m[3], m[4]))
      ensure(m[6], m[7] ?? m[8] ?? m[9], shapeOf(m[8], m[9]))
      edges.push({ from: m[1], to: m[6], label: m[5] ?? '' })
    }
    if (!matched) {
      const node = /^([\w-]+)(?:\[([^\]]*)\]|\{([^}]*)\}|\(([^)]*)\))$/.exec(line)
      if (node) ensure(node[1], node[2] ?? node[3] ?? node[4], node[3] !== undefined ? 'diamond' : node[4] !== undefined ? 'round' : 'box')
    }
  }
  if (!nodes.size) return <pre className="overflow-x-auto rounded bg-muted p-3 text-sm">{source}</pre>
  for (let pass = 0; pass < nodes.size; pass++) for (const edge of edges) {
    const from = nodes.get(edge.from)!; const to = nodes.get(edge.to)!
    to.rank = Math.max(to.rank, from.rank + 1)
  }
  const ranked = new Map<number, DiagramNode[]>()
  for (const node of nodes.values()) ranked.set(node.rank, [...(ranked.get(node.rank) ?? []), node])
  for (const group of ranked.values()) group.forEach((node, lane) => { node.lane = lane })
  const maxRank = Math.max(...[...nodes.values()].map((n) => n.rank))
  const maxLane = Math.max(...[...ranked.values()].map((group) => group.length))
  const width = Math.max(360, maxLane * 190 + 50)
  const height = Math.max(140, (maxRank + 1) * 120 + 40)
  const point = (node: DiagramNode) => direction === 'LR' || direction === 'RL'
    ? { x: 90 + node.rank * 210, y: 55 + node.lane * 115 }
    : { x: width / (ranked.get(node.rank)!.length + 1) * (node.lane + 1), y: 55 + node.rank * 115 }
  return <div className="my-3 overflow-x-auto rounded border border-border bg-card p-3" role="img" aria-label={t("reference.editor.formats.diagram")}>
    <svg viewBox={`0 0 ${direction === 'LR' || direction === 'RL' ? (maxRank + 1) * 210 + 100 : width} ${direction === 'LR' || direction === 'RL' ? maxLane * 115 + 100 : height}`} className="mx-auto h-auto max-h-[560px] min-w-[320px]" style={{ width: '100%' }}>
      <defs><marker id={marker} markerWidth="10" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0,0 L0,8 L9,4 z" fill="currentColor" /></marker></defs>
      {edges.map((edge, i) => { const a = point(nodes.get(edge.from)!); const b = point(nodes.get(edge.to)!); return <g key={`edge-${i}`} className="text-muted-foreground"><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="currentColor" strokeWidth="1.5" markerEnd={`url(#${marker})`} />{edge.label && <text x={(a.x + b.x) / 2 + 5} y={(a.y + b.y) / 2 - 5} textAnchor="middle" className="fill-foreground" fontSize="12">{edge.label}</text>}</g> })}
      {[...nodes.values()].map((node) => { const { x, y } = point(node); return <g key={node.id} className="fill-card stroke-foreground">
        {node.shape === 'diamond' ? <polygon points={`${x},${y - 34} ${x + 78},${y} ${x},${y + 34} ${x - 78},${y}`} strokeWidth="1.5" /> : <rect x={x - 72} y={y - 27} width="144" height="54" rx={node.shape === 'round' ? 26 : 8} strokeWidth="1.5" />}
        <text x={x} y={y + 4} textAnchor="middle" className="fill-foreground stroke-none" fontSize="13">{node.label.slice(0, 24)}</text>
      </g> })}
    </svg>
  </div>
}

function renderBlocks(lines: string[], defs: Definitions, prefix = 'b'): ReactNode[] {
  const out: ReactNode[] = []
  for (let i = 0; i < lines.length;) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    if (line.trim() === '$$') {
      const math: string[] = []; i++
      while (i < lines.length && lines[i].trim() !== '$$') math.push(lines[i++])
      if (i < lines.length) i++
      out.push(<pre key={`${prefix}-math-${i}`} className="my-3 overflow-x-auto rounded bg-muted p-3 text-center font-mono">{math.join('\n')}</pre>); continue
    }
    const fence = /^\s*(```+|~~~+)\s*([\w+-]*)\s*$/.exec(line)
    if (fence) {
      const code: string[] = []; i++
      while (i < lines.length && !new RegExp(`^\\s*${fence[1][0]}{${fence[1].length},}\\s*$`).test(lines[i])) code.push(lines[i++])
      if (i < lines.length) i++
      if (fence[2]?.toLowerCase() === 'mermaid') out.push(<MermaidDiagram key={`${prefix}-diagram-${i}`} source={code.join('\n')} />)
      else out.push(<pre key={`${prefix}-code-${i}`} className="my-3 overflow-x-auto rounded bg-muted p-3 text-sm"><code data-language={fence[2] || undefined}>{code.join('\n')}</code></pre>); continue
    }
    if (/^\s{4}/.test(line)) {
      const code: string[] = []
      while (i < lines.length && (/^\s{4}/.test(lines[i]) || !lines[i].trim())) code.push(lines[i++].replace(/^ {4}/, ''))
      out.push(<pre key={`${prefix}-indent-${i}`} className="my-3 overflow-x-auto rounded bg-muted p-3 text-sm"><code>{code.join('\n').replace(/\n+$/, '')}</code></pre>); continue
    }
    const heading = /^(#{1,6})\s+(.*?)(?:\s+#+)?$/.exec(line)
    if (heading) {
      const Tag = `h${heading[1].length}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'
      const headingStyle = ['text-4xl', 'text-3xl', 'text-2xl', 'text-xl', 'text-lg', 'text-base'][heading[1].length - 1]
      out.push(<Tag key={`${prefix}-h-${i}`} className={`my-3 font-semibold ${headingStyle}`}>{inline(heading[2], defs)}</Tag>); i++; continue
    }
    if (isHr(line)) { out.push(<hr key={`${prefix}-hr-${i}`} className="my-4 border-border" />); i++; continue }
    if (line.startsWith('>')) {
      const quote: string[] = []
      while (i < lines.length && (lines[i].startsWith('>') || (!lines[i].trim() && lines[i + 1]?.startsWith('>')))) quote.push(lines[i++].replace(/^> ?/, ''))
      out.push(<blockquote key={`${prefix}-quote-${i}`} className="my-3 border-s-2 border-border ps-3 text-muted-foreground">{renderBlocks(quote, defs, `${prefix}-q`)}</blockquote>); continue
    }
    if (i + 1 < lines.length && /^:\s+/.test(lines[i + 1])) {
      const terms: { term: string; definitions: string[] }[] = []
      while (i + 1 < lines.length && /^:\s+/.test(lines[i + 1])) {
        const term = lines[i++]
        const definitions: string[] = []
        while (i < lines.length && /^:\s+/.test(lines[i])) definitions.push(lines[i++].replace(/^:\s+/, ''))
        terms.push({ term, definitions })
      }
      out.push(<dl key={`${prefix}-definitions-${i}`} className="my-3">{terms.map((entry, n) => <div key={n} className="mb-2"><dt className="font-semibold">{inline(entry.term, defs)}</dt>{entry.definitions.map((definition, d) => <dd key={d} className="ms-4">{inline(definition, defs)}</dd>)}</div>)}</dl>); continue
    }
    if (i + 1 < lines.length && isTableRule(lines[i + 1])) {
      const headers = splitTableRow(line); const align = splitTableRow(lines[i + 1]).map((c) => c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left')
      i += 2; const rows: string[][] = []
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(splitTableRow(lines[i++]))
      out.push(<div key={`${prefix}-table-${i}`} className="my-3 overflow-x-auto"><table className="w-full border-collapse text-start text-sm"><thead><tr>{headers.map((h, n) => <th key={n} style={{ textAlign: align[n] as CSSProperties['textAlign'] }} className="border border-border px-2 py-1 font-semibold">{inline(h, defs)}</th>)}</tr></thead><tbody>{rows.map((row, ri) => <tr key={ri}>{headers.map((_, n) => <td key={n} style={{ textAlign: align[n] as CSSProperties['textAlign'] }} className="border border-border px-2 py-1">{inline(row[n] ?? '', defs)}</td>)}</tr>)}</tbody></table></div>); continue
    }
    if (/^\s*(?:[-*+] |\d+\. )/.test(line)) {
      const ordered = /^\s*\d+\. /.test(line); const baseIndent = line.match(/^\s*/)?.[0].length ?? 0
      const items: ReactNode[] = []
      while (i < lines.length && /^\s*(?:[-*+] |\d+\. )/.test(lines[i])) {
        const current = lines[i]; const indent = current.match(/^\s*/)?.[0].length ?? 0
        if (indent < baseIndent) break
        if (indent > baseIndent) { i++; continue }
        const itemMatch = /^\s*(?:[-*+] |\d+\. )(.*)$/.exec(current)!
        const task = /^\[([ xX])\]\s+(.*)$/.exec(itemMatch[1])
        const content = task ? task[2] : itemMatch[1]
        i++
        const continuation: string[] = []
        while (i < lines.length && (/^\s{2,}\S/.test(lines[i]) || !lines[i].trim())) {
          if (!lines[i].trim()) { if (!lines[i + 1]?.match(/^\s{2,}\S/)) break; continuation.push(''); i++; continue }
          continuation.push(lines[i].slice(Math.min(lines[i].length, baseIndent + 2))); i++
        }
        const body = <>{task && <input type="checkbox" checked={task[1].toLowerCase() === 'x'} readOnly className="me-2" />}{inline(content, defs)}{continuation.length > 0 && renderBlocks(continuation, defs, `${prefix}-li`)}</>
        items.push(<li key={`${prefix}-li-${i}`} className="my-0.5">{body}</li>)
      }
      const List = ordered ? 'ol' : 'ul'
      out.push(<List key={`${prefix}-list-${i}`} className={`my-2 ps-6 ${ordered ? 'list-decimal' : 'list-disc'}`}>{items}</List>); continue
    }
    if (/^<details(?:\s|>)/i.test(line)) {
      const body: string[] = []; let summary = 'Details'; i++
      while (i < lines.length && !/^\s*<\/details>/i.test(lines[i])) {
        const sm = /^\s*<summary>(.*?)<\/summary>\s*$/i.exec(lines[i])
        if (sm) summary = sm[1]
        else body.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      out.push(<details key={`${prefix}-details-${i}`} className="my-3 rounded border border-border p-3"><summary className="cursor-pointer font-medium">{summary}</summary>{renderBlocks(body, defs, `${prefix}-details`)}</details>); continue
    }
    const htmlP = /^<p(?:\s+align="(left|center|right)")?>(.*?)<\/p>\s*$/i.exec(line)
    if (htmlP) { out.push(<p key={`${prefix}-html-${i}`} style={{ textAlign: (htmlP[1] || 'left') as CSSProperties['textAlign'] }} className="my-2">{inline(htmlP[2], defs)}</p>); i++; continue }
    const paragraph = [line]; i++
    while (i < lines.length && !isBlockStart(lines, i) && !(i + 1 < lines.length && isTableRule(lines[i + 1]))) paragraph.push(lines[i++])
    out.push(<p key={`${prefix}-p-${i}`} className="my-2">{paragraph.map((part, n) => <span key={n}>{inline(part.replace(/ {2,}$/, ''), defs)}{n < paragraph.length - 1 && (part.endsWith('  ') ? <br /> : ' ')}</span>)}</p>)
  }
  return out
}

function collectDefinitions(source: string): { cleaned: string[]; defs: Definitions; footnotes: string[] } {
  const defs: Definitions = { links: new Map(), footnotes: new Map() }
  const footnotes: string[] = []
  const cleaned = source.split('\n').filter((line) => {
    const foot = /^\[\^([\w-]+)\]:\s*(.*)$/.exec(line)
    if (foot) { defs.footnotes.set(foot[1], foot[2]); footnotes.push(foot[1]); return false }
    const ref = /^\s*\[([^\]]+)\]:\s*<?([^\s>]+)>?(?:\s+"([^"]*)")?\s*$/.exec(line)
    if (ref) { defs.links.set(keyOf(ref[1]), ref[2]); return false }
    return true
  })
  return { cleaned, defs, footnotes }
}

export function MarkdownPreview({ value }: { value: string }) {
  const { cleaned, defs, footnotes } = collectDefinitions(value)
  return <article className="min-h-[320px] rounded-[10px] border border-border bg-card px-4 py-3 leading-relaxed">
    {renderBlocks(cleaned, defs)}
    {footnotes.length > 0 && <section className="mt-5 border-t border-border pt-3 text-sm"><ol className="ps-5">{footnotes.map((id) => <li key={id} id={`fn-${id}`}>{inline(defs.footnotes.get(id) ?? '', defs)} <a href={`#fnref-${id}`} title="Back to reference">↩</a></li>)}</ol></section>}
  </article>
}
