import { X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLoaderData, useSearchParams } from 'react-router'
import { useTranslation } from '@/app/i18n'
import { nextAfterRemoval } from '@/core/next-actions/logic'
import { followUpLabel, groupWaiting, initials, waitingFor } from '@/core/waiting/logic'
import type { WaitingEdit, WaitingFilter, WaitingRow } from '@/core/waiting/types'
import { Segmented, inputClass, outlineButton } from '@/features/inbox/ui'
import { UndoBar } from '@/features/shared/UndoBar'
import { useRun } from '@/features/shared/useRun'
import { cn } from '@/lib/utils'
import { trashRepository } from '@/platform/trashRepository'
import { waitingRepository as repo } from '@/platform/waitingRepository'
import { WaitingDetail } from './WaitingDetail'
import type { waitingLoader } from './waitingRoute'

function Rows(props: { rows: WaitingRow[]; today: string; selectedId: string | null; onSelect: (id: string) => void }) {
  const { t, i18n } = useTranslation()
  return (
    <ul className="m-0 flex list-none flex-col border-t border-border p-0">
      {props.rows.map((r) => {
        const selected = r.taskId === props.selectedId
        const since = waitingFor(r.askedOn, props.today, t)
        return (
          <li key={r.taskId}>
            <button
              type="button"
              aria-current={selected ? 'true' : undefined}
              onClick={() => props.onSelect(r.taskId)}
              className={cn('flex min-h-16 w-full cursor-pointer items-center gap-3.5 border px-3.5 py-2 text-start', selected ? 'rounded-xl border-foreground bg-card' : 'rounded-none border-transparent border-b-border bg-transparent')}
            >
              <span aria-hidden="true" className="flex size-10 flex-none items-center justify-center rounded-full bg-muted text-xs font-semibold">{initials(r.person)}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{r.what}</span>
                <span className="truncate text-xs text-muted-foreground">{[r.person, since].filter(Boolean).join(' · ')}</span>
              </span>
              <span className={cn('whitespace-nowrap text-xs', r.overdue ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{followUpLabel(r, props.today, i18n.language, t)}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function WaitingPage() {
  const { t } = useTranslation()
  const { filter, rows, dueCount, today, projects, tasks } = useLoaderData<typeof waitingLoader>()
  const [, setSearchParams] = useSearchParams()
  const { run, error, busy, clearError } = useRun()

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 640px)').matches)
  const [panelOpen, setPanelOpen] = useState(() => !window.matchMedia('(max-width: 640px)').matches)
  const [adding, setAdding] = useState(false)
  const [newWhat, setNewWhat] = useState('')
  const newWhatRef = useRef<HTMLTextAreaElement>(null)
  const [newPerson, setNewPerson] = useState('')
  const [undo, setUndo] = useState<{ id: string; title: string } | null>(null)

  useLayoutEffect(() => {
    const element = newWhatRef.current
    if (!element) return
    const resize = () => {
      element.style.height = 'auto'
      element.style.height = `${element.scrollHeight}px`
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [newWhat])

  const selected = rows.find((r) => r.taskId === selectedId) ?? rows[0] ?? null
  const pickNext = (id: string) => setSelectedId(nextAfterRemoval(rows.map((r) => ({ id: r.taskId })), id))
  const selectWaitingRow = (id: string) => {
    if (selected?.taskId === id) {
      setPanelOpen((open) => !open)
      return
    }
    setSelectedId(id)
    setPanelOpen(true)
  }

  useEffect(() => {
    const media = window.matchMedia('(max-width: 640px)')
    const update = () => setIsMobile(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  const save = (id: string, edit: WaitingEdit) => run(() => repo.update(id, edit, today))
  const received = async (r: WaitingRow) => { pickNext(r.taskId); await run(() => repo.markReceived(r.taskId, today)) }
  const reopen = async (r: WaitingRow) => { pickNext(r.taskId); await run(() => repo.reopen(r.taskId, today)) }
  const snooze = async (r: WaitingRow, days: number) => { await run(() => repo.snooze(r.taskId, days, today)) }
  const del = async (r: WaitingRow) => {
    pickNext(r.taskId)
    const res = await run(() => trashRepository.trashTask(r.taskId))
    if (res.ok) setUndo({ id: r.taskId, title: r.what })
  }
  const undoDelete = async () => {
    if (!undo) return
    await run(() => trashRepository.restore('task', undo.id))
    setSelectedId(undo.id)
    setUndo(null)
  }
  const add = async () => {
    if (!newWhat.trim() || !newPerson.trim()) return
    const res = await run(() => repo.create({ what: newWhat.trim(), person: newPerson.trim(), askedOn: today }, today))
    if (res.ok) { setNewWhat(''); setNewPerson(''); setAdding(false) }
  }

  const groups = filter === 'received' ? null : groupWaiting(rows)
  const addForm = (
    <form onSubmit={(e) => { e.preventDefault(); void add() }} className={`flex flex-col gap-3 rounded-xl border border-border bg-card p-4 min-[641px]:flex-row min-[641px]:items-end ${isMobile ? 'border-0 bg-transparent p-0' : ''}`}>
      <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-xs text-muted-foreground min-[641px]:min-w-[200px]">
        {t("waiting.whatAsked")}
        <textarea ref={newWhatRef} autoFocus rows={1} value={newWhat} maxLength={1000} onChange={(e) => setNewWhat(e.target.value)} className={cn(inputClass, 'min-h-11 resize-none overflow-hidden py-3')} />
      </label>
      <label className="flex min-w-0 flex-col gap-1.5 text-xs text-muted-foreground min-[641px]:min-w-[160px]">
        {t("waiting.whoWaitingFor")}
        <input type="text" value={newPerson} maxLength={200} onChange={(e) => setNewPerson(e.target.value)} className={inputClass} />
      </label>
      <button type="submit" disabled={busy} className="min-h-11 cursor-pointer rounded-full border-0 bg-foreground px-5 text-sm font-semibold text-background disabled:opacity-60 min-[641px]:shrink-0">{t("waiting.add")}</button>
    </form>
  )

  return (
    <main className="flex h-full min-h-0 min-w-0 flex-1">
      <section aria-label={t("waiting.title")} className="relative flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto p-4 min-[641px]:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3.5 gap-y-1">
            <h1 className="m-0 text-[26px] font-semibold">{t("waiting.title")}</h1>
            <span className="text-[13px] text-muted-foreground">{t("waiting.dueHeading", { count: dueCount })}</span>
          </div>
          <button type="button" className={outlineButton} onClick={() => { setAdding((v) => !v); clearError() }} aria-expanded={adding}>+ {t("waiting.add")}</button>
        </div>

        {adding && !isMobile && addForm}

        <Segmented<WaitingFilter>
          label={t("common.filter")}
          value={filter}
          mobileFullWidth
          options={[
            { value: 'all', label: t("common.all") },
            { value: 'overdue', label: t("waiting.overdue") },
            { value: 'received', label: t("waiting.received") },
          ]}
          onChange={(v) => { setSelectedId(null); setSearchParams(v === 'all' ? {} : { filter: v }, { replace: true }) }}
        />

        {rows.length === 0 ? (
          <p className="m-0 border-t border-border pt-6 text-sm text-muted-foreground">
            {filter === 'received' ? t("waiting.emptyReceived") : filter === 'overdue' ? t("waiting.emptyOverdue") : t("waiting.empty")}
          </p>
        ) : groups ? (
          <>
            {groups.now.length > 0 && (
              <section aria-label={t("waiting.followUpNow")} className="flex flex-col gap-1">
                <h2 className="m-0 text-sm font-semibold">{t("waiting.followUpNow")}</h2>
                <Rows rows={groups.now} today={today} selectedId={selected?.taskId ?? null} onSelect={selectWaitingRow} />
              </section>
            )}
            {groups.later.length > 0 && (
              <section aria-label={t("waiting.waiting")} className="flex flex-col gap-1">
                <h2 className="m-0 text-sm font-semibold">{t("waiting.waiting")}</h2>
                <Rows rows={groups.later} today={today} selectedId={selected?.taskId ?? null} onSelect={selectWaitingRow} />
              </section>
            )}
          </>
        ) : (
          <Rows rows={rows} today={today} selectedId={selected?.taskId ?? null} onSelect={selectWaitingRow} />
        )}

        {error && !selected && <p role="alert" className="m-0 text-sm text-destructive">{error}</p>}
        {undo && <UndoBar message={t("waiting.trashUndoMessage")} onUndo={undoDelete} onClose={() => setUndo(null)} />}
      </section>

      {adding && isMobile && createPortal(
        <div className="fixed inset-0 z-[60] flex items-end bg-black/35" onMouseDown={(event) => { if (event.target === event.currentTarget) setAdding(false) }}>
          <section role="dialog" aria-modal="true" aria-label={t("waiting.add")} className="w-full rounded-t-[22px] border-t border-border bg-card px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3 text-card-foreground shadow-xl">
            <div aria-hidden="true" className="mx-auto mb-4 h-1 w-10 rounded-full bg-muted" />
            <div className="mb-5 flex items-center justify-between">
              <h2 className="m-0 text-base font-semibold">{t("waiting.add")}</h2>
              <button type="button" aria-label={t("common.close")} onClick={() => setAdding(false)} className="inline-flex size-11 items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground">
                <X size={18} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </div>
            {addForm}
          </section>
        </div>,
        document.body,
      )}

      {panelOpen && selected && (() => {
        const panel = <WaitingDetail
          key={selected.taskId}
          row={selected}
          projects={projects}
          tasks={tasks}
          today={today}
          error={error}
          onSave={(edit) => save(selected.taskId, edit)}
          onReceived={() => received(selected)}
          onReopen={() => reopen(selected)}
          onSnooze={(d) => snooze(selected, d)}
          onDelete={() => del(selected)}
          onHide={() => setPanelOpen(false)}
        />
        if (!isMobile) return panel
        return createPortal(
          <>
            <button type="button" aria-label={t("waiting.details")} onClick={() => setPanelOpen(false)} className="fixed inset-0 z-40 cursor-default border-0 bg-black/35" />
            {panel}
          </>,
          document.body,
        )
      })()}
    </main>
  )
}
