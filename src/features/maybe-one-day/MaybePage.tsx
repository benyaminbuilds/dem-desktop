import { Lightbulb, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '@/app/i18n'
import { useLoaderData, useRevalidator, useSearchParams } from 'react-router'
import { UndoBar } from '@/features/shared/UndoBar'
import { useRun } from '@/features/shared/useRun'
import { Field, inputClass, outlineButton } from '@/features/inbox/ui'
import { nextActionsRepository } from '@/platform/nextActionsRepository'
import { taskRepository } from '@/platform/tauri/tasks'
import { trashRepository } from '@/platform/trashRepository'
import { ResizableSidePanel } from '@/features/shared/ResizableSidePanel'
import type { maybeLoader } from './maybeRoute'

export function MaybePage() {
  const { t } = useTranslation()
  const { rows, search } = useLoaderData<typeof maybeLoader>()
  const [, setSearchParams] = useSearchParams()
  const revalidator = useRevalidator()
  const { run, error } = useRun()
  const [text, setText] = useState(search)
  const [message, setMessage] = useState<{ text: string; undoId?: string } | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [panelMode, setPanelMode] = useState<'closed' | 'new' | 'edit'>('closed')
  const [draftTitle, setDraftTitle] = useState('')
  const [draftNotes, setDraftNotes] = useState('')
  const savedDraft = useRef<{ id: string; title: string; notes: string } | null>(null)
  const selected = panelMode === 'edit' ? rows.find((row) => row.id === selectedId) ?? null : null

  useEffect(() => {
    if (text === search) return
    const t = setTimeout(() => setSearchParams(text ? { q: text } : {}, { replace: true }), 200)
    return () => clearTimeout(t)
  }, [text])

  useEffect(() => {
    if (panelMode !== 'edit' || !selected || !savedDraft.current || savedDraft.current.id !== selected.id) return
    const title = draftTitle.trim()
    const notes = draftNotes.trim()
    if (!title || (savedDraft.current.title === title && savedDraft.current.notes === notes)) return
    const timer = setTimeout(() => {
      void run(() => nextActionsRepository.update(selected.id, {
        title,
        notes,
        projectId: selected.projectId,
        dueDate: selected.dueDate,
        estimateMin: selected.estimateMin,
      })).then((result) => {
        if (result.ok) savedDraft.current = { id: selected.id, title, notes }
      })
    }, 500)
    return () => clearTimeout(timer)
  }, [draftNotes, draftTitle, panelMode, run, selected])

  const del = async (id: string) => {
    const r = await run(() => trashRepository.trashTask(id))
    if (r.ok) {
      if (selectedId === id) setPanelMode('closed')
      setMessage({ text: t("inbox.undoToast"), undoId: id })
    }
  }
  const backToInbox = async (id: string) => {
    const r = await run(() => nextActionsRepository.backToInbox(id))
    if (r.ok) {
      setSelectedId(null)
      setPanelMode('closed')
      setMessage({ text: t('nextActions.details.backToInbox') })
    }
  }
  const undo = async () => {
    if (!message?.undoId) return
    await run(() => trashRepository.restore('task', message.undoId!))
    setMessage(null)
  }
  const saveIdea = async () => {
    const title = draftTitle.trim()
    if (!title) return
    const r = await run(() => taskRepository.create({ title, notes: draftNotes.trim(), status: 'someday' }))
    if (r.ok) {
      setMessage({ text: t('maybeOneDay.created') })
      setPanelMode('closed')
      setSelectedId(null)
      revalidator.revalidate()
    }
  }
  const openNewIdea = () => {
    setSelectedId(null)
    setDraftTitle('')
    setDraftNotes('')
    setPanelMode('new')
  }
  const openIdea = (id: string) => {
    if (panelMode === 'edit' && selectedId === id) {
      setSelectedId(null)
      setPanelMode('closed')
      return
    }
    const task = rows.find((row) => row.id === id)
    if (!task) return
    setSelectedId(id)
    setDraftTitle(task.title)
    setDraftNotes(task.notes)
    savedDraft.current = { id, title: task.title, notes: task.notes }
    setPanelMode('edit')
  }

  return (
    <main className="flex h-full min-h-0 min-w-0 flex-1">
      <section aria-label={t("maybeOneDay.title")} className="relative flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto p-8">
        <div className="flex items-center justify-between gap-3.5">
          <div className="flex items-baseline gap-3.5">
            <h1 className="m-0 text-[26px] font-semibold">{t("maybeOneDay.title")}</h1>
            <span className="text-[13px] text-muted-foreground">{t("maybeOneDay.count", { count: rows.length })}</span>
          </div>
          <button type="button" onClick={openNewIdea} className={outlineButton + ' min-h-11'}><Plus size={16} aria-hidden="true" />{t('maybeOneDay.newIdea')}</button>
        </div>
        <input type="search" aria-label={t("maybeOneDay.search")} placeholder={t("maybeOneDay.search")} value={text} onChange={(e) => setText(e.target.value)} className={inputClass} />

        {rows.length === 0 ? (
          <p className="m-0 border-t border-border pt-6 text-sm text-muted-foreground">
            {t(search ? "maybeOneDay.emptySearch" : "maybeOneDay.empty")}
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col border-t border-border p-0">
            {rows.map((task) => (
              <li key={task.id} className={`flex min-h-[72px] items-center gap-3.5 border-b border-border px-3.5 py-2 ${selected?.id === task.id ? 'bg-muted/50' : ''}`}>
                <Lightbulb size={22} strokeWidth={1.6} aria-hidden="true" className="flex-none text-muted-foreground" />
                <button type="button" aria-pressed={selected?.id === task.id} onClick={() => openIdea(task.id)} className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col items-start justify-center border-0 bg-transparent p-0 text-start">
                  <span className="truncate font-medium">{task.title}</span>
                  {task.projectTitle && <span className="truncate text-xs text-muted-foreground">{task.projectTitle}</span>}
                  {task.notes && <span className="truncate text-xs text-muted-foreground">{task.notes}</span>}
                </button>
                <button type="button" className={outlineButton} aria-label={t("nextActions.details.backToInboxAria")} onClick={() => void backToInbox(task.id)}>{t("nextActions.details.backToInbox")}</button>
                <button type="button" aria-label={t("maybeOneDay.deleteTask", { title: task.title })} title={t("common.delete")} onClick={() => del(task.id)} className="flex size-11 flex-none cursor-pointer items-center justify-center rounded-[10px] border-0 bg-transparent text-muted-foreground">
                  <Trash2 size={18} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {error && <p role="alert" className="m-0 text-sm text-destructive">{error}</p>}
        {message && <UndoBar message={message.text} onUndo={message.undoId ? undo : undefined} onClose={() => setMessage(null)} />}
      </section>
      {panelMode !== 'closed' && <ResizableSidePanel label={t('nextActions.details.panelLabel')} initialWidth={400} className="gap-5 border-s border-border bg-card p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="m-0 text-lg font-semibold">{panelMode === 'new' ? t('maybeOneDay.newIdea') : draftTitle}</h2>
          <button type="button" aria-label={t('nextActions.dismiss')} onClick={() => setPanelMode('closed')} className="flex size-10 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-muted-foreground"><X size={16} aria-hidden="true" /></button>
        </div>
        <Field id="idea-title" label={t('maybeOneDay.ideaTitle')}>
          <input id="idea-title" autoFocus value={draftTitle} onChange={(event) => setDraftTitle(event.target.value)} className={inputClass} />
        </Field>
        <Field id="idea-description" label={t('maybeOneDay.description')}>
          <textarea id="idea-description" rows={6} value={draftNotes} onChange={(event) => setDraftNotes(event.target.value)} className={inputClass + ' min-h-36 resize-y py-3'} />
        </Field>
        {error && <p role="alert" className="m-0 text-sm text-destructive">{error}</p>}
        <div className="mt-auto flex gap-2 border-t border-border pt-3.5">
          {selected ? <button type="button" onClick={() => void backToInbox(selected.id)} className={outlineButton + ' min-w-0 flex-1 justify-center'}>{t('nextActions.details.backToInbox')}</button> : <button type="button" disabled={!draftTitle.trim()} onClick={() => void saveIdea()} className="min-h-12 min-w-0 flex-1 cursor-pointer rounded-full border-0 bg-foreground px-3 text-[15px] font-semibold text-background disabled:opacity-50">{t('maybeOneDay.createIdea')}</button>}
        </div>
      </ResizableSidePanel>}
    </main>
  )
}
