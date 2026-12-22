import { Maximize2, Minus, Minimize2, Paperclip, Pin, Plus, Redo2, Trash2, Undo2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from '@/app/i18n'
import { SelectField } from '@/components/ui/select'
import { applyFormat, applySpanStyle, formatBytes, parseTags, sameNote, tagsToText, type Format } from '@/core/reference/logic'
import type { NoteDetail, NoteEdit } from '@/core/reference/types'
import { SectionLabel, inputClass, outlineButton } from '@/features/inbox/ui'
import { errorMessage } from '@/features/shared/useRun'
import { cn } from '@/lib/utils'
import { MarkdownPreview } from './MarkdownPreview'
import { pickFiles } from '@/platform/files'
import { referenceRepository as repo } from '@/platform/referenceRepository'
import type { Option } from './referenceRoute'

const SAVE_DELAY_MS = 600
const BODY_TABS = ['write', 'preview'] as const
const FONT_SIZES = [['12px', '12'], ['14px', '14'], ['16px', '16'], ['18px', '18'], ['24px', '24'], ['32px', '32']] as const
const TEXT_TOOLS: { kind: Format; text: string }[] = [
  { kind: 'bold', text: 'B' }, { kind: 'italic', text: 'I' }, { kind: 'boldItalic', text: 'BI' },
  { kind: 'strikethrough', text: 'S̶' }, { kind: 'inlineCode', text: '</>' }, { kind: 'clear', text: 'Tx' },
]
const BLOCK_TOOLS: { kind: Format; text: string }[] = [
  { kind: 'list', text: '•' }, { kind: 'orderedList', text: '1.' }, { kind: 'taskList', text: '☑' }, { kind: 'quote', text: '❞' },
]
const INSERT_GROUPS: { name: 'media' | 'blocks' | 'references' | 'extras'; tools: { kind: Format; text: string }[] }[] = [
  { name: 'media', tools: [{ kind: 'link', text: '↗' }, { kind: 'image', text: '▧' }] },
  { name: 'blocks', tools: [{ kind: 'rule', text: '—' }, { kind: 'codeBlock', text: '{ }' }, { kind: 'table', text: '▦' }, { kind: 'diagram', text: '◇' }, { kind: 'math', text: '∑' }] },
  { name: 'references', tools: [{ kind: 'footnote', text: '[¹]' }, { kind: 'definition', text: 'DT' }] },
  { name: 'extras', tools: [{ kind: 'subscript', text: 'X₂' }, { kind: 'superscript', text: 'X²' }, { kind: 'keyboard', text: 'Key' }] },
]
const HEADING_TOOLS = ['heading1', 'heading2', 'heading3', 'heading4', 'heading5', 'heading6'] as const

const toEdit = (d: NoteDetail): NoteEdit => ({ title: d.title, body: d.body, folderId: d.folderId, projectId: d.projectId, pinned: d.pinned, tags: d.tags })

/** Render with key={noteId}. Saves 600 ms after typing stops, and when a field loses focus. */
export function NoteEditor(props: {
  noteId: string
  folders: { id: string; name: string }[]
  projects: Option[]
  onSaved: () => void
  onDelete: () => void
  writingMode: boolean
  onWritingModeChange: (enabled: boolean) => void
}) {
  const { t } = useTranslation()
  const { noteId } = props
  const [detail, setDetail] = useState<NoteDetail | null>(null)
  const [form, setForm] = useState<NoteEdit | null>(null)
  const [tagText, setTagText] = useState('')
  const [bodyTab, setBodyTab] = useState<'write' | 'preview'>('write')
  const [fontSize, setFontSize] = useState('16px')
  const [textColor, setTextColor] = useState('#202020')
  const [error, setError] = useState<string | null>(null)
  const saved = useRef<NoteEdit | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const pendingSel = useRef<[number, number] | null>(null)
  const bodyHistory = useRef<string[]>([])
  const redoHistory = useRef<string[]>([])
  const latest = useRef<NoteEdit | null>(null)

  useEffect(() => {
    let alive = true
    repo.get(noteId).then((d) => {
      if (!alive) return
      setDetail(d)
      setForm(toEdit(d))
      bodyHistory.current = []
      redoHistory.current = []
      setTagText(tagsToText(d.tags))
      saved.current = toEdit(d)
      latest.current = toEdit(d)
    }).catch((e) => alive && setError(errorMessage(e)))
    return () => { alive = false }
  }, [noteId])

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    const edit = latest.current
    if (!edit || (saved.current && sameNote(edit, saved.current))) return
    try {
      setError(null)
      const d = await repo.update(noteId, edit)
      saved.current = toEdit(d)
      setDetail(d)
      props.onSaved()
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [noteId, props])

  // save pending edits when switching notes
  const flushRef = useRef(flush)
  flushRef.current = flush
  useEffect(() => () => { void flushRef.current() }, [])

  const change = (patch: Partial<NoteEdit>) => {
    setForm((f) => {
      if (!f) return f
      const next = { ...f, ...patch }
      latest.current = next
      return next
    })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flushRef.current(), SAVE_DELAY_MS)
  }
  const changeNow = (patch: Partial<NoteEdit>) => { change(patch); void Promise.resolve().then(() => flushRef.current()) }

  // restore the textarea selection after a toolbar action re-renders the text
  useEffect(() => {
    if (pendingSel.current && bodyRef.current) {
      bodyRef.current.setSelectionRange(...pendingSel.current)
      bodyRef.current.focus()
      pendingSel.current = null
    }
  })

  const format = (kind: Format) => {
    const el = bodyRef.current
    if (!el || !form) return
    const r = applyFormat(form.body, el.selectionStart, el.selectionEnd, kind)
    bodyHistory.current.push(form.body)
    if (bodyHistory.current.length > 100) bodyHistory.current.shift()
    redoHistory.current = []
    pendingSel.current = [r.start, r.end]
    change({ body: r.text })
  }
  const formatSpan = (property: 'font-size' | 'color', value: string) => {
    const el = bodyRef.current
    if (!el || !form) return
    const r = applySpanStyle(form.body, el.selectionStart, el.selectionEnd, property, value)
    bodyHistory.current.push(form.body)
    if (bodyHistory.current.length > 100) bodyHistory.current.shift()
    redoHistory.current = []
    pendingSel.current = [r.start, r.end]
    change({ body: r.text })
  }
  const undoBody = () => {
    const previous = bodyHistory.current.pop()
    if (previous === undefined || !form) return
    redoHistory.current.push(form.body)
    pendingSel.current = [previous.length, previous.length]
    change({ body: previous })
  }
  const redoBody = () => {
    const next = redoHistory.current.pop()
    if (next === undefined || !form) return
    bodyHistory.current.push(form.body)
    pendingSel.current = [next.length, next.length]
    change({ body: next })
  }
  const stepFontSize = (delta: number) => {
    const index = FONT_SIZES.findIndex(([value]) => value === fontSize)
    const next = FONT_SIZES[Math.min(FONT_SIZES.length - 1, Math.max(0, index + delta))][0]
    setFontSize(next)
    formatSpan('font-size', next)
  }

  const attach = async () => {
    try {
      setError(null)
      const paths = await pickFiles()
      for (const p of paths) await repo.attach(noteId, p)
      if (paths.length) setDetail(await repo.get(noteId))
      props.onSaved()
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  const detach = async (id: string) => {
    try { await repo.detach(id); setDetail(await repo.get(noteId)); props.onSaved() } catch (e) { setError(errorMessage(e)) }
  }

  if (!form || !detail) {
    return <section aria-label={t("reference.note")} className="flex min-w-0 flex-1 p-8">{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</section>
  }

  return (
    <section aria-label={t("reference.note")} className={cn('flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto', props.writingMode ? 'h-full p-4' : 'p-8')}>
      {!props.writingMode && <div className="flex items-center gap-2">
        <input type="text" aria-label={t("reference.editor.title")} placeholder={t("reference.editor.titlePlaceholder")} value={form.title} maxLength={1000} onChange={(e) => change({ title: e.target.value })} onBlur={() => void flush()} className={cn(inputClass, 'flex-1 text-lg font-semibold')} />
        <button type="button" aria-label={t(form.pinned ? "reference.editor.unpin" : "reference.editor.pin")} aria-pressed={form.pinned} onClick={() => changeNow({ pinned: !form.pinned })} className={cn('flex size-11 flex-none cursor-pointer items-center justify-center rounded-[10px] border border-border', form.pinned ? 'bg-foreground text-background' : 'bg-card')}>
          <Pin size={18} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button type="button" aria-label={t("reference.editor.delete")} title={t("reference.delete")} onClick={props.onDelete} className="flex size-11 flex-none cursor-pointer items-center justify-center rounded-[10px] border border-border bg-card">
          <Trash2 size={18} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>}

      <div className="flex items-center justify-between gap-2">
      <div role="tablist" aria-label={t("reference.editor.bodyMode")} className="flex gap-1">
        {BODY_TABS.map((tab) => <button key={tab} type="button" role="tab" aria-selected={bodyTab === tab} onClick={() => setBodyTab(tab)} className={cn('min-h-10 cursor-pointer rounded-[10px] border px-3 text-sm', bodyTab === tab ? 'border-foreground bg-foreground text-background' : 'border-border bg-card')}>{t(`reference.editor.${tab}`)}</button>)}
      </div>
      <button type="button" aria-label={t(props.writingMode ? 'reference.editor.exitWritingMode' : 'reference.editor.enterWritingMode')} title={t(props.writingMode ? 'reference.editor.exitWritingMode' : 'reference.editor.enterWritingMode')} aria-pressed={props.writingMode} onClick={() => props.onWritingModeChange(!props.writingMode)} className="flex size-10 flex-none cursor-pointer items-center justify-center rounded-[10px] border border-border bg-card">
        {props.writingMode ? <Minimize2 size={17} aria-hidden="true" /> : <Maximize2 size={17} aria-hidden="true" />}
      </button>
      </div>

      {bodyTab === 'write' && <div role="toolbar" aria-label={t("reference.editor.format")} className="flex flex-col gap-2 rounded-xl border border-border bg-muted/30 p-2">
        <div className="flex flex-wrap items-start gap-2">
          <div role="group" aria-label={t("reference.editor.history")} className="flex flex-col gap-1 border-e border-border pe-2">
            <span className="text-[10px] leading-none text-muted-foreground">{t("reference.editor.history")}</span>
            <div className="flex gap-1">
              <button type="button" aria-label={t("reference.editor.undo")} title={t("reference.editor.undo")} disabled={bodyHistory.current.length === 0} onClick={undoBody} className="flex size-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-card disabled:cursor-not-allowed disabled:opacity-40"><Undo2 size={16} aria-hidden="true" /></button>
              <button type="button" aria-label={t("reference.editor.redo")} title={t("reference.editor.redo")} disabled={redoHistory.current.length === 0} onClick={redoBody} className="flex size-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-card disabled:cursor-not-allowed disabled:opacity-40"><Redo2 size={16} aria-hidden="true" /></button>
            </div>
          </div>
          <div role="group" aria-label={t("reference.editor.groups.headings")} className="flex flex-col gap-1 border-e border-border pe-2">
            <span className="text-[10px] leading-none text-muted-foreground">{t("reference.editor.groups.headings")}</span>
            <div className="flex gap-1">{HEADING_TOOLS.map((kind, index) => <button key={kind} type="button" aria-label={t(`reference.editor.formats.${kind}`)} title={t(`reference.editor.formats.${kind}`)} onClick={() => format(kind)} className="flex size-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-xs font-semibold">H{index + 1}</button>)}</div>
          </div>
          <div role="group" aria-label={t("reference.editor.groups.text")} className="flex flex-col gap-1 border-e border-border pe-2">
            <span className="text-[10px] leading-none text-muted-foreground">{t("reference.editor.groups.text")}</span>
            <div className="flex gap-1">{TEXT_TOOLS.map((tool) => <button key={tool.kind} type="button" aria-label={t(`reference.editor.formats.${tool.kind}`)} title={t(`reference.editor.formats.${tool.kind}`)} onClick={() => format(tool.kind)} className="flex size-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-sm font-semibold">{tool.text}</button>)}</div>
          </div>
          <div role="group" aria-label={t("reference.editor.groups.blocks")} className="flex flex-col gap-1">
            <span className="text-[10px] leading-none text-muted-foreground">{t("reference.editor.groups.blocks")}</span>
            <div className="flex gap-1">{BLOCK_TOOLS.map((tool) => <button key={tool.kind} type="button" aria-label={t(`reference.editor.formats.${tool.kind}`)} title={t(`reference.editor.formats.${tool.kind}`)} onClick={() => format(tool.kind)} className="flex size-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-sm font-semibold">{tool.text}</button>)}</div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
          {INSERT_GROUPS.map((group) => <div key={group.name} role="group" aria-label={t(`reference.editor.groups.${group.name}`)} className="flex flex-col gap-1 border-e border-border pe-2 last:border-e-0 last:pe-0">
            <span className="text-[10px] leading-none text-muted-foreground">{t(`reference.editor.groups.${group.name}`)}</span>
            <div className="flex items-center gap-1">
              {group.tools.map((tool) => <button key={tool.kind} type="button" aria-label={t(`reference.editor.formats.${tool.kind}`)} title={t(`reference.editor.formats.${tool.kind}`)} onClick={() => format(tool.kind)} className="flex size-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-sm font-semibold">{tool.text}</button>)}
            </div>
          </div>)}
          <div role="group" aria-label={t("reference.editor.groups.appearance")} className="flex flex-col gap-1 border-s border-border ps-2">
            <span className="text-[10px] leading-none text-muted-foreground">{t("reference.editor.groups.appearance")}</span>
            <div className="flex items-center gap-1.5">
            <button type="button" aria-label={t("reference.editor.smallerText")} title={t("reference.editor.smallerText")} disabled={fontSize === FONT_SIZES[0][0]} onClick={() => stepFontSize(-1)} className="flex size-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-sm disabled:opacity-40"><Minus size={16} aria-hidden="true" /></button>
            <span className="min-w-10 text-center text-xs text-muted-foreground">{FONT_SIZES.find(([value]) => value === fontSize)?.[1]}</span>
            <button type="button" aria-label={t("reference.editor.largerText")} title={t("reference.editor.largerText")} disabled={fontSize === FONT_SIZES[FONT_SIZES.length - 1][0]} onClick={() => stepFontSize(1)} className="flex size-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-sm disabled:opacity-40"><Plus size={16} aria-hidden="true" /></button>
            <label className="sr-only" htmlFor="reference-text-color">{t("reference.editor.textColor")}</label>
            <input id="reference-text-color" aria-label={t("reference.editor.textColor")} title={t("reference.editor.textColor")} type="color" value={textColor} onChange={(e) => { setTextColor(e.target.value); formatSpan('color', e.target.value) }} className="size-10 cursor-pointer rounded-lg border border-border bg-card p-1" />
            </div>
          </div>
        </div>
      </div>}

      {bodyTab === 'write'
        ? <textarea ref={bodyRef} aria-label={t("reference.editor.body")} rows={14} value={form.body} maxLength={20000} onChange={(e) => { bodyHistory.current.push(form.body); if (bodyHistory.current.length > 100) bodyHistory.current.shift(); redoHistory.current = []; change({ body: e.target.value }) }} onBlur={() => void flush()} placeholder={t("reference.editor.bodyPlaceholder")} className={cn(inputClass, 'py-3 leading-relaxed', props.writingMode ? 'min-h-0 flex-1 resize-none' : 'min-h-[320px] resize-y')} />
        : <MarkdownPreview value={form.body} />}

      {!props.writingMode && <div className="grid grid-cols-1 gap-3">
        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          {t("reference.editor.folder")}
          <SelectField
            aria-label={t("reference.editor.folder")}
            value={form.folderId ?? ''}
            placeholder={t("reference.editor.noFolder")}
            onValueChange={(value) => changeNow({ folderId: value || null })}
            options={props.folders.map((f) => ({ value: f.id, label: f.name }))}
          />
        </label>
      </div>}
      {!props.writingMode && props.projects.length > 0 && <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
        {t("reference.editor.linkedTo")}
        <SelectField
          aria-label={t("reference.editor.linkedTo")}
          value={form.projectId ?? ''}
          placeholder={t("reference.editor.noProject")}
          onValueChange={(value) => changeNow({ projectId: value || null })}
          options={props.projects.map((project) => ({ value: project.id, label: project.name }))}
        />
      </label>}
      {!props.writingMode && <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
        {t("reference.editor.tags")}
        <input type="text" placeholder={t("reference.editor.tagsPlaceholder")} value={tagText} onChange={(e) => { setTagText(e.target.value); change({ tags: parseTags(e.target.value) }) }} onBlur={() => { setTagText(tagsToText(form.tags)); void flush() }} className={inputClass} />
      </label>}

      {!props.writingMode && <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <SectionLabel>{t("reference.editor.files")}</SectionLabel>
          <button type="button" className={outlineButton} onClick={() => void attach()}>
            <Paperclip size={16} strokeWidth={1.8} aria-hidden="true" />
            + {t("reference.editor.attach")}
          </button>
        </div>
        <ul className="m-0 flex list-none flex-col p-0">
          {detail.attachments.map((a) => (
            <li key={a.id} className="flex min-h-11 items-center gap-2 border-b border-border py-1 text-sm">
              <span className="min-w-0 flex-1 truncate">{a.fileName}</span>
              <span className="flex-none text-xs text-muted-foreground">{formatBytes(a.fileSize)}</span>
              <button type="button" aria-label={t("reference.editor.removeAttachment", { name: a.fileName })} onClick={() => void detach(a.id)} className="flex size-9 flex-none cursor-pointer items-center justify-center border-0 bg-transparent text-muted-foreground">
                <X size={14} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </div>}

      {error && <p role="alert" className="m-0 text-sm text-destructive">{error}</p>}
    </section>
  )
}
