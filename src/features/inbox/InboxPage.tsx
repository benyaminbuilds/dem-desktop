import { SlidersHorizontal, Trash2, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '@/app/i18n'
import { SelectField } from '@/components/ui/select'
import { useFetcher, useLoaderData, useNavigate, useSearchParams } from 'react-router'
import { nextSelection, skipSelection } from '@/core/inbox/logic'
import type { ClarifyInput, InboxKind } from '@/core/inbox/types'
import { onFilesDropped, pickFiles } from '@/platform/files'
import { CaptureBar } from './CaptureBar'
import { ClarifyPanel } from './ClarifyPanel'
import { InboxList } from './InboxList'
import { inboxLoader, type InboxActionData, type InboxIntent } from './inboxRoute'
import { Segmented, inputClass, outlineButton } from './ui'
import { useInboxChanged } from './useInboxChanged'

type TypeFilter = 'all' | InboxKind

const TYPE_VALUES: TypeFilter[] = ['all', 'text', 'voice', 'image', 'file']
const SORT_VALUES = ['newest', 'oldest'] as const
// Voice and photo capture come later; hide their filters until they exist.
const VISIBLE_TYPE_VALUES = TYPE_VALUES.filter((value) => value !== 'voice')

function useNow(everyMs: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(t)
  }, [everyMs])
  return now
}

export function InboxPage() {
  const { t } = useTranslation()
  const { items, openCount, projects, query } = useLoaderData<typeof inboxLoader>()
  const [, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const now = useNow(60_000)
  useInboxChanged() // the quick capture window adds items from outside this page

  const capture = useFetcher<InboxActionData>()
  const clarify = useFetcher<InboxActionData>()
  const trash = useFetcher<InboxActionData>()
  // InboxIntent is plain JSON; the cast only bridges React Router's index-signature type.
  const send = (f: typeof capture, body: InboxIntent) =>
    f.submit(body as unknown as Parameters<typeof f.submit>[0], { method: 'post', encType: 'application/json' })

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 640px)').matches)
  const [panelOpen, setPanelOpen] = useState(() => !window.matchMedia('(max-width: 640px)').matches) // TODO(Settings step): persist in `setting` table
  const [dragging, setDragging] = useState(false)
  const [undo, setUndo] = useState<{ id: string; title: string } | null>(null)
  const [searchText, setSearchText] = useState(query.search)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const [draftKind, setDraftKind] = useState<TypeFilter>(query.kind ?? 'all')
  const [draftSort, setDraftSort] = useState(query.sort)

  const selected = items.find((i) => i.id === selectedId) ?? items[0] ?? null

  // ---- search: debounce into the URL, the loader does the rest
  useEffect(() => {
    if (searchText === query.search) return
    const t = setTimeout(() => setParams({ q: searchText || null }), 200)
    return () => clearTimeout(t)
  }, [searchText])

  function setParams(changes: Record<string, string | null>) {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k))
        return next
      },
      { replace: true },
    )
  }

  // ---- capture
  const addFiles = (paths: string[]) => {
    if (paths.length > 0) send(capture, { intent: 'capture-files', paths })
  }
  const addFilesRef = useRef(addFiles)
  addFilesRef.current = addFiles

  useEffect(() => {
    let off: (() => void) | undefined
    let cancelled = false
    onFilesDropped({ onHover: setDragging, onDrop: (p) => addFilesRef.current(p) })
      .then((u) => (cancelled ? u() : (off = u)))
      .catch(() => {}) // not running inside Tauri (tests, browser preview)
    return () => {
      cancelled = true
      off?.()
    }
  }, [])

  // ---- clarify / trash
  const advance = () => setSelectedId(nextSelection(items, selected?.id ?? null))

  const selectInboxItem = (id: string) => {
    if (selected?.id === id) {
      setPanelOpen((open) => !open)
      return
    }
    setSelectedId(id)
    setPanelOpen(true)
  }

  const doClarify = (input: ClarifyInput) => {
    advance()
    send(clarify, { intent: 'clarify', input })
  }
  const doTrash = () => {
    if (!selected) return
    advance()
    setUndo({ id: selected.id, title: selected.title })
    send(trash, { intent: 'trash', id: selected.id })
  }
  const doUndo = () => {
    if (!undo) return
    send(trash, { intent: 'restore', id: undo.id })
    setSelectedId(undo.id)
    setUndo(null)
  }
  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), 8000)
    return () => clearTimeout(t)
  }, [undo])

  const captureError = capture.data && !capture.data.ok ? capture.data.error : null
  const clarifyError = clarify.data && !clarify.data.ok ? clarify.data.error : null
  const trashError = trash.data && !trash.data.ok ? trash.data.error : null
  const filtering = !!query.kind || query.search.trim() !== ''
  const typeOptions = VISIBLE_TYPE_VALUES.map((value) => ({ value, label: t(`inbox.types.${value}`) }))

  useEffect(() => {
    const media = window.matchMedia('(max-width: 640px)')
    const update = () => setIsMobile(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return (
    <main className="flex h-full min-h-0 min-w-0 flex-1">
      <section aria-label={t("inbox.pageLabel")} className="relative flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto p-4 min-[641px]:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3.5 gap-y-1">
            <h1 className="m-0 text-[26px] font-semibold">{t("inbox.title")}</h1>
            <span className="text-[13px] text-muted-foreground">{t("inbox.toClarify", { count: openCount })}</span>
          </div>
          <div className="hidden md:flex gap-2">
            <button type="button" className={outlineButton} onClick={() => navigate('/trash')}>
              <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
              {t("inbox.trash")}
            </button>
            <button type="button" aria-pressed={panelOpen} className={outlineButton} onClick={() => setPanelOpen((v) => !v)}>
              {t(panelOpen ? "inbox.hidePanel" : "inbox.showPanel")}
            </button>
          </div>
        </div>

        <CaptureBar
          busy={capture.state !== 'idle'}
          dragging={dragging}
          error={captureError}
          onText={(text) => send(capture, { intent: 'capture-text', text })}
          onPickFiles={() => pickFiles().then(addFiles).catch(() => {})}
        />

        <div className="hidden flex-wrap lg:flex-nowrap items-center gap-3 min-[641px]:flex">
          <input
            type="search"
            aria-label={t("inbox.search")}
            placeholder={t("inbox.search")}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className={`${inputClass} min-w-0 flex-1 basis-full min-[641px]:basis-auto min-[641px]:min-w-[220px]`}
          />
          <Segmented<TypeFilter>
            label={t("inbox.filterByType")}
            value={query.kind ?? 'all'}
            options={typeOptions}
            onChange={(v) => setParams({ type: v === 'all' ? null : v })}
          />
          <SelectField
            aria-label={t("inbox.sort")}
            value={query.sort}
            onValueChange={(value) => setParams({ sort: value === 'oldest' ? 'oldest' : null })}
            className="w-[150px]"
            options={[
              { value: 'newest', label: t("inbox.sortOptions.newest") },
              { value: 'oldest', label: t("inbox.sortOptions.oldest") },
            ]}
          />
        </div>

        <div className="flex items-center gap-2 min-[641px]:hidden">
          <input
            type="search"
            aria-label={t("inbox.search")}
            placeholder={t("inbox.search")}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className={`${inputClass} min-w-0 flex-1`}
          />
          <button
            type="button"
            aria-label={t("inbox.filterByType")}
            aria-haspopup="dialog"
            aria-expanded={mobileFiltersOpen}
            onClick={() => {
              setDraftKind(query.kind ?? 'all')
              setDraftSort(query.sort)
              setMobileFiltersOpen(true)
            }}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] border border-border bg-card"
          >
            <SlidersHorizontal size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>

        {mobileFiltersOpen && createPortal(
          <div className="fixed inset-0 z-[60] flex items-end bg-black/35 min-[641px]:hidden" onMouseDown={(event) => { if (event.target === event.currentTarget) setMobileFiltersOpen(false) }}>
            <section role="dialog" aria-modal="true" aria-label={t("inbox.filterByType")} className="w-full rounded-t-[22px] border-t border-border bg-card px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3 text-card-foreground shadow-xl">
              <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-muted" aria-hidden="true" />
              <div className="mb-5 flex items-center justify-between">
                <h2 className="m-0 text-base font-semibold">{t("inbox.filterByType")}</h2>
                <button type="button" aria-label={t("inbox.closeFilters")} onClick={() => setMobileFiltersOpen(false)} className="inline-flex size-11 items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground">
                  <X size={18} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>
              <div className="mb-5">
                <p className="mb-2 text-xs font-medium">{t("inbox.filterByType")}</p>
                <div className="flex flex-wrap gap-2">
                  {typeOptions.map((option) => (
                    <button key={option.value} type="button" aria-pressed={draftKind === option.value} onClick={() => setDraftKind(option.value)} className={`min-h-10 rounded-full border px-3 text-sm ${draftKind === option.value ? 'border-border bg-muted font-medium' : 'border-border bg-card text-muted-foreground'}`}>
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mb-5">
                <p className="mb-2 text-xs font-medium">{t("inbox.sort")}</p>
                <div role="group" aria-label={t("inbox.sort")} className="flex gap-2">
                  {SORT_VALUES.map((sort) => (
                    <button key={sort} type="button" aria-pressed={draftSort === sort} onClick={() => setDraftSort(sort)} className={`min-h-11 flex-1 rounded-full border px-3 text-sm ${draftSort === sort ? 'border-border bg-muted font-medium' : 'border-border bg-card text-muted-foreground'}`}>
                      {t(`inbox.sortOptions.${sort}`)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-3">
                <button type="button" className={`${outlineButton} flex-1 justify-center`} onClick={() => { setDraftKind('all'); setDraftSort('newest'); setParams({ type: null, sort: null }); setMobileFiltersOpen(false) }}>{t("inbox.resetFilters")}</button>
                <button type="button" className="min-h-11 flex-1 rounded-[10px] border border-foreground bg-foreground px-4 text-sm text-background" onClick={() => { setParams({ type: draftKind === 'all' ? null : draftKind, sort: draftSort === 'oldest' ? 'oldest' : null }); setMobileFiltersOpen(false) }}>{t("inbox.applyFilters")}</button>
              </div>
            </section>
          </div>,
          document.body,
        )}

        {items.length > 0 ? (
          <InboxList items={items} selectedId={selected?.id ?? null} now={now} onSelect={selectInboxItem} />
        ) : (
          <p className="m-0 border-t border-border pt-6 text-sm text-muted-foreground">
            {t(filtering ? "inbox.emptyMatches" : "inbox.emptyInbox")}
          </p>
        )}

        {(undo || trashError) && (
          <div
            role="status"
            className="absolute inset-x-8 bottom-6 flex items-center justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3 text-sm shadow-sm"
          >
            <span>{trashError ?? t("inbox.undoToast")}</span>
            {undo && (
              <button type="button" onClick={doUndo} className="min-h-11 cursor-pointer border-0 bg-transparent px-2 font-semibold">
                {t("inbox.undo")}
              </button>
            )}
          </div>
        )}
      </section>

      {panelOpen && selected && (
        (() => {
          const panel = <ClarifyPanel
          key={selected.id}
          item={selected}
          projects={projects}
          busy={clarify.state !== 'idle'}
          error={clarifyError}
          onClarify={doClarify}
          onTrash={doTrash}
          onSkip={() => setSelectedId(skipSelection(items, selected.id))}
          onHide={() => setPanelOpen(false)}
          />
          if (!isMobile) return panel
          return createPortal(
            <>
              <button
                type="button"
                aria-label={t("inbox.clarify.hide")}
                onClick={() => setPanelOpen(false)}
                className="fixed inset-0 z-40 cursor-default border-0 bg-black/35"
              />
              {panel}
            </>,
            document.body,
          )
        })()
      )}
    </main>
  )
}
