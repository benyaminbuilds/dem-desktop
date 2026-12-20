import { capturedLabel, formatBytes } from '../inbox/logic'
import type { NoteEdit, NoteRow, Scope } from './types'

export type Format = 'bold' | 'italic' | 'boldItalic' | 'list' | 'taskList' | 'link' | 'image' | 'heading1' | 'heading2' | 'heading3' | 'heading4' | 'heading5' | 'heading6' | 'orderedList' | 'quote' | 'strikethrough' | 'inlineCode' | 'codeBlock' | 'table' | 'diagram' | 'math' | 'footnote' | 'definition' | 'subscript' | 'superscript' | 'keyboard' | 'clear' | 'rule'
export interface Edited { text: string; start: number; end: number }

export function applySpanStyle(text: string, start: number, end: number, property: 'font-size' | 'color', value: string): Edited {
  const allowed = property === 'font-size' ? /^(12|14|16|18|24|32)px$/ : /^#[\da-f]{6}$/i
  if (!allowed.test(value)) return { text, start, end }
  const content = text.slice(start, end) || 'text'
  const selectedStart = start + `<span style="${property}: ${value}">`.length
  const insert = `<span style="${property}: ${value}">${content}</span>`
  return { text: text.slice(0, start) + insert + text.slice(end), start: selectedStart, end: selectedStart + content.length }
}

const wrap = (text: string, start: number, end: number, mark: string): Edited => {
  const sel = text.slice(start, end)
  const before = text.slice(Math.max(0, start - mark.length), start)
  const after = text.slice(end, end + mark.length)
  if (before === mark && after === mark) { // already wrapped outside the selection: unwrap
    return { text: text.slice(0, start - mark.length) + sel + text.slice(end + mark.length), start: start - mark.length, end: end - mark.length }
  }
  if (sel.length >= mark.length * 2 && sel.startsWith(mark) && sel.endsWith(mark)) { // wrapped inside
    const inner = sel.slice(mark.length, sel.length - mark.length)
    return { text: text.slice(0, start) + inner + text.slice(end), start, end: start + inner.length }
  }
  return { text: text.slice(0, start) + mark + sel + mark + text.slice(end), start: start + mark.length, end: end + mark.length }
}

/** Markdown shortcuts for the editor toolbar. Selection is [start, end) in the text. */
export function applyFormat(text: string, start: number, end: number, kind: Format): Edited {
  if (kind === 'bold') return wrap(text, start, end, '**')
  if (kind === 'italic') return wrap(text, start, end, '_')
  if (kind === 'boldItalic') return wrap(text, start, end, '***')
  if (kind === 'strikethrough') return wrap(text, start, end, '~~')
  if (kind === 'inlineCode') return wrap(text, start, end, '`')
  if (kind === 'subscript' || kind === 'superscript' || kind === 'keyboard') {
    const tag = kind === 'subscript' ? 'sub' : kind === 'superscript' ? 'sup' : 'kbd'
    const selected = text.slice(start, end) || 'text'
    const before = `<${tag}>`; const after = `</${tag}>`
    return { text: text.slice(0, start) + before + selected + after + text.slice(end), start: start + before.length, end: start + before.length + selected.length }
  }
  if (kind === 'clear') {
    const selected = text.slice(start, end)
    const cleared = selected.replace(/^(?:#{1,6}\s+|>\s+|[-*+]\s+|\d+\.\s+)/gm, '').replace(/(\*\*|__|~~|`|\*|_)(.*?)\1/g, '$2')
    return { text: text.slice(0, start) + cleared + text.slice(end), start, end: start + cleared.length }
  }
  if (kind === 'rule') {
    const insert = `${start > 0 && text[start - 1] !== '\n' ? '\n' : ''}---\n`
    const next = text.slice(0, start) + insert + text.slice(end)
    const caret = start + insert.length
    return { text: next, start: caret, end: caret }
  }
  if (kind === 'codeBlock' || kind === 'diagram' || kind === 'math' || kind === 'table' || kind === 'definition' || kind === 'footnote') {
    const selected = text.slice(start, end) || (kind === 'codeBlock' ? 'Write code here' : 'Text')
    let insert = ''
    if (kind === 'codeBlock') insert = `\`\`\`\n${selected}\n\`\`\``
    if (kind === 'diagram') insert = `\`\`\`mermaid\ngraph TD\n    A[Start] --> B{Decision}\n    B -->|Yes| C[Do thing]\n    B -->|No| D[Do other thing]\n    C --> E[End]\n    D --> E\n\`\`\``
    if (kind === 'math') insert = `$$\n${selected === 'Text' ? 'E = mc^2' : selected}\n$$`
    if (kind === 'table') insert = `| Column 1 | Column 2 |\n| --- | --- |\n| ${selected} | Value |`
    if (kind === 'definition') insert = `${selected}\n: Definition`
    if (kind === 'footnote') insert = `${selected}[^1]\n\n[^1]: Footnote text`
    const next = text.slice(0, start) + insert + text.slice(end)
    const caret = start + insert.length
    return { text: next, start: caret, end: caret }
  }
  if (kind === 'link') {
    const label = text.slice(start, end) || 'text'
    const insert = `[${label}](url)`
    const urlStart = start + label.length + 3
    return { text: text.slice(0, start) + insert + text.slice(end), start: urlStart, end: urlStart + 3 }
  }
  if (kind === 'image') {
    const alt = text.slice(start, end) || 'Image alt text'
    const insert = `![${alt}](https://example.com/image.png)`
    const urlStart = start + alt.length + 4
    return { text: text.slice(0, start) + insert + text.slice(end), start: urlStart, end: urlStart + 'https://example.com/image.png'.length }
  }
  // Line formats toggle their Markdown prefix on every selected line.
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  const nl = text.indexOf('\n', end)
  const lineEnd = nl === -1 ? text.length : nl
  const lines = text.slice(lineStart, lineEnd).split('\n')
  const headingLevel = /^heading([1-6])$/.exec(kind)?.[1]
  const prefix = headingLevel ? `${'#'.repeat(Number(headingLevel))} ` : kind === 'orderedList' ? '1. ' : kind === 'taskList' ? '- [ ] ' : kind === 'quote' ? '> ' : '- '
  const allPrefixed = lines.every((l) => l.startsWith(prefix))
  const next = lines.map((l) => allPrefixed ? l.slice(prefix.length) : `${prefix}${l.replace(/^(?:#{1,6}\s+|>\s+|[-*+]\s+|\d+\.\s+)/, '')}`)
  const joined = next.join('\n')
  return { text: text.slice(0, lineStart) + joined + text.slice(lineEnd), start: lineStart, end: lineStart + joined.length }
}

/** "home, #Router ,home" -> ["home", "router"] */
export function parseTags(input: string): string[] {
  const out: string[] = []
  for (const raw of input.split(',')) {
    const t = raw.trim().replace(/^#+/, '').trim().toLowerCase()
    if (t && !out.includes(t)) out.push(t)
  }
  return out
}
export const tagsToText = (tags: string[]) => tags.join(', ')

export const noteTitle = (n: Pick<NoteRow, 'title'>) => n.title.trim() || 'Untitled note'

/** "Edited 5 min ago", "Edited today, 14:30", "Edited 1 Dec" */
export function editedLabel(updatedAt: number, now: number): string {
  const l = capturedLabel(updatedAt, now)
  return `Edited ${l.charAt(0).toLowerCase()}${l.slice(1)}`
}

export { formatBytes }

export function scopeToParam(s: Scope): string | null {
  switch (s.kind) {
    case 'all': return null
    case 'pinned': return 'pinned'
    case 'folder': return `folder:${s.value}`
    case 'tag': return `tag:${s.value}`
  }
}
export function scopeFromParam(p: string | null): Scope {
  if (p === 'pinned') return { kind: 'pinned' }
  if (p?.startsWith('folder:') && p.length > 7) return { kind: 'folder', value: p.slice(7) }
  if (p?.startsWith('tag:') && p.length > 4) return { kind: 'tag', value: p.slice(4) }
  return { kind: 'all' }
}
export const sameScope = (a: Scope, b: Scope) => scopeToParam(a) === scopeToParam(b)

export const sameNote = (a: NoteEdit, b: NoteEdit) =>
  a.title === b.title && a.body === b.body && a.folderId === b.folderId && a.projectId === b.projectId &&
  a.pinned === b.pinned && a.tags.length === b.tags.length && a.tags.every((t, i) => t === b.tags[i])
