import { Check, ChevronRight, LayoutGrid, ListTodo, Search, SlidersHorizontal, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useEffect, useState } from 'react'
import { useTranslation } from '@/app/i18n'
import { SelectField } from '@/components/ui/select'
import { useFetcher, useLoaderData, useNavigate, useRevalidator, useSearchParams } from 'react-router'
import { LIST_FILTERS, nextAfterRemoval } from '@/core/next-actions/logic'
import type { DoneRange, NextView, Quadrant, TaskEdit, TaskRow } from '@/core/next-actions/types'
import { Segmented, inputClass } from '@/features/inbox/ui'
import { nextActionsWindow } from '@/platform/tauri/nextActionsWindow'
import { onFocusDataChanged } from '@/features/pomodoro/focusDataChanged'
import { DoneDetail, DoneView } from './DoneView'
import { ListView } from './ListView'
import { MatrixView } from './MatrixView'
import { TaskDetail } from './TaskDetail'
import { nextActionsLoader, type NextActionData, type NextIntent } from './nextActionsRoute'
import { POMODORO_PATH, setFocusTarget } from './startFocus'

type Toast = { kind: 'finished'; id: string; title: string }

export function NextActionsPage() {
  const { t } = useTranslation()
  const { view, rows, totalOpen, projects, summary, filters } = useLoaderData<typeof nextActionsLoader>()
  const [, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const revalidator = useRevalidator()

  useEffect(() => onFocusDataChanged(() => revalidator.revalidate()), [revalidator])

  const act = useFetcher<NextActionData>()
  const save = useFetcher<NextActionData>()
  const submit = (f: typeof act, body: NextIntent) =>
    f.submit(body as unknown as Parameters<typeof f.submit>[0], { method: 'post', encType: 'application/json' })

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detailHidden, setDetailHidden] = useState(() => window.matchMedia('(max-width: 640px)').matches)
  const [toast, setToast] = useState<Toast | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  const [windowError, setWindowError] = useState<string | null>(null)
  const [searchText, setSearchText] = useState(filters.search)
  const [now] = useState(() => Date.now())
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 640px)').matches)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const [mobileProjectPickerOpen, setMobileProjectPickerOpen] = useState(false)
  const [projectSearch, setProjectSearch] = useState('')
  const [mobileViewOpen, setMobileViewOpen] = useState(false)
  const [draftQuadrant, setDraftQuadrant] = useState<Quadrant | 'all'>(filters.quadrant ?? 'all')
  const [draftRange, setDraftRange] = useState<DoneRange>(filters.range)
  const [draftProject, setDraftProject] = useState(filters.projectId)

  useEffect(() => {
    const media = window.matchMedia('(max-width: 640px)')
    const update = () => setMobile(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  const selected = detailHidden ? null : rows.find((r) => r.id === selectedId) ?? (view === 'matrix' ? null : (rows[0] ?? null))

  function setParams(changes: Record<string, string | null>) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k))
      return next
    }, { replace: true })
  }

  useEffect(() => {
    if (searchText === filters.search) return
    const t = setTimeout(() => setParams({ q: searchText || null }), 200)
    return () => clearTimeout(t)
  }, [searchText])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 8000)
    return () => clearTimeout(t)
  }, [toast])

  // ---- actions
  const finish = (task: TaskRow) => {
    setSelectedId(nextAfterRemoval(rows, task.id))
    setToast({ kind: 'finished', id: task.id, title: task.title })
    submit(act, { intent: 'finish', id: task.id })
  }
  const undoFinish = () => {
    if (!toast) return
    submit(act, { intent: 'reopen', id: toast.id })
    setToast(null)
  }
  const reopen = (task: TaskRow) => {
    setSelectedId(nextAfterRemoval(rows, task.id))
    submit(act, { intent: 'reopen', id: task.id })
  }
  const start = (task: TaskRow) => {
    setStartError(null)
    try {
      setFocusTarget(task)
      navigate(POMODORO_PATH)
    } catch {
      setStartError(t("nextActions.couldNotStart"))
    }
  }
  const backToInbox = (task: TaskRow) => {
    setSelectedId(nextAfterRemoval(rows, task.id))
    submit(act, { intent: 'back-to-inbox', id: task.id })
  }
  const move = (id: string, quadrant: Quadrant) => submit(act, { intent: 'set-quadrant', id, quadrant })
  const update = (id: string, edit: TaskEdit) => submit(save, { intent: 'update', id, edit })
  const openFloatingTasks = () => {
    setWindowError(null)
    void nextActionsWindow.show().catch(() => setWindowError(t("nextActions.couldNotOpenList")))
  }
  const toggleTaskDetail = (id: string) => {
    if (!detailHidden && selected?.id === id) {
      setDetailHidden(true)
      return
    }
    setSelectedId(id)
    setDetailHidden(false)
  }

  const actError = act.data && !act.data.ok ? act.data.error : startError
  const saveError = save.data && !save.data.ok ? save.data.error : null

  const heading =
    view === 'done' ? summary : view === 'matrix' ? t("nextActions.sortDescription") : t("nextActions.toDo", { count: totalOpen })
  const empty =
    view === 'done'
      ? t("nextActions.emptyDone")
      : filters.search || filters.projectId || filters.quadrant
        ? t("nextActions.emptyFiltered")
        : t("nextActions.emptyList")
  const views: { value: NextView; label: string }[] = ['list', 'matrix', 'done'].map((value) => ({
    value: value as NextView,
    label: t(value === 'list' ? 'nextActions.views.list' : value === 'matrix' ? 'nextActions.views.matrix' : 'nextActions.views.done'),
  }))
  const ranges: { value: DoneRange; label: string }[] = ['today', 'week', 'month', 'all'].map((value) => ({
    value: value as DoneRange,
    label: t(value === 'today' ? 'nextActions.ranges.today' : value === 'week' ? 'nextActions.ranges.week' : value === 'month' ? 'nextActions.ranges.month' : 'nextActions.ranges.all'),
  }))
  const matchingProjects = projects.filter((project) => project.name.toLowerCase().includes(projectSearch.trim().toLowerCase()))

  return (
    <main className="flex h-full min-h-0 min-w-0 flex-1">
      <section aria-label={t("nextActions.pageLabel")} className="relative flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto p-4 min-[641px]:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3.5 gap-y-1">
            <h1 className="m-0 text-[26px] font-semibold">{t("nextActions.title")}</h1>
            <span className="text-[13px] text-muted-foreground">{heading}</span>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <button type="button" onClick={openFloatingTasks} className="hidden md:flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-3 text-sm font-medium min-[641px]:px-4">
              <ListTodo size={16} aria-hidden="true" />
              {t("nextActions.floatList")}
            </button>
            <div className="hidden min-[641px]:block"><Segmented<NextView> label={t("nextActions.view")} value={view} options={views} onChange={(v) => { setSelectedId(null); setDetailHidden(false); setParams({ view: v === 'list' ? null : v }) }} /></div>
            <button type="button" aria-label={t("nextActions.view")} title={t("nextActions.view")} aria-haspopup="dialog" aria-expanded={mobileViewOpen} onClick={() => setMobileViewOpen(true)} className="inline-flex size-11 items-center justify-center rounded-full border border-border bg-card min-[641px]:hidden">
              <LayoutGrid size={18} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        </div>

        {mobileViewOpen && createPortal(<div className="fixed inset-0 z-[60] flex items-end bg-black/35 min-[641px]:hidden" onMouseDown={(event) => { if (event.target === event.currentTarget) setMobileViewOpen(false) }}>
          <section role="dialog" aria-modal="true" aria-label={t("nextActions.view")} className="w-full rounded-t-[22px] border-t border-border bg-card px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3 text-card-foreground shadow-xl">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-muted" aria-hidden="true" />
            <div className="mb-4 flex items-center justify-between"><h2 className="m-0 text-base font-semibold">{t("nextActions.view")}</h2><button type="button" aria-label={t("inbox.closeFilters")} onClick={() => setMobileViewOpen(false)} className="inline-flex size-11 items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground"><X size={18} aria-hidden="true" /></button></div>
            <div className="flex flex-col gap-2">{views.map((option) => <button key={option.value} type="button" aria-pressed={view === option.value} onClick={() => { setSelectedId(null); setDetailHidden(false); setParams({ view: option.value === 'list' ? null : option.value }); setMobileViewOpen(false) }} className={`min-h-12 rounded-xl border px-4 text-start text-sm ${view === option.value ? 'border-foreground bg-muted font-semibold' : 'border-border bg-card'}`}>{option.label}</button>)}</div>
          </section>
        </div>, document.body)}

        {windowError && <p role="alert" className="m-0 text-sm text-destructive">{windowError}</p>}

        {view !== 'matrix' && (
          <div className="hidden flex-wrap items-center gap-3 min-[641px]:flex">
            <input type="search" aria-label={t("nextActions.search")} placeholder={t("nextActions.search")} value={searchText} onChange={(e) => setSearchText(e.target.value)} className={`${inputClass} min-w-0 flex-1 basis-full min-[641px]:basis-auto min-[641px]:min-w-[200px]`} />
            {view === 'list' ? (
              <div className="hidden min-[641px]:block"><Segmented<Quadrant | 'all'> label={t("nextActions.filter")} value={filters.quadrant ?? 'all'} options={LIST_FILTERS.map((o) => ({ ...o, label: t(`nextActions.quadrants.${o.value}`) }))} onChange={(v) => setParams({ quadrant: v === 'all' ? null : v })} /></div>
            ) : (
              <div className="hidden min-[641px]:block"><Segmented<DoneRange> label={t("nextActions.period")} value={filters.range} options={ranges} onChange={(v) => setParams({ range: v === 'today' ? null : v })} /></div>
            )}
            <SelectField
              aria-label={t("nextActions.project")}
              value={filters.projectId}
              placeholder={t("nextActions.allProjects")}
              onValueChange={(value) => setParams({ project: value || null })}
              className="hidden w-[180px] min-[641px]:block"
              options={projects.map((p) => ({ value: p.id, label: p.name }))}
            />
          </div>
        )}

        {view !== 'matrix' && <div className="flex items-center gap-2 min-[641px]:hidden">
          <input type="search" aria-label={t("nextActions.search")} placeholder={t("nextActions.search")} value={searchText} onChange={(e) => setSearchText(e.target.value)} className={`${inputClass} min-w-0 flex-1`} />
          <button type="button" aria-label={t("nextActions.filter")} aria-haspopup="dialog" aria-expanded={mobileFiltersOpen} onClick={() => { setDraftQuadrant(filters.quadrant ?? 'all'); setDraftRange(filters.range); setDraftProject(filters.projectId); setMobileFiltersOpen(true) }} className="inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] border border-border bg-card">
            <SlidersHorizontal size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>}

        {mobileFiltersOpen && createPortal(<div className="fixed inset-0 z-[60] flex items-end bg-black/35 min-[641px]:hidden" onMouseDown={(event) => { if (event.target === event.currentTarget) { setMobileFiltersOpen(false); setMobileProjectPickerOpen(false); setProjectSearch('') } }}>
          <section role="dialog" aria-modal="true" aria-label={t("nextActions.filter")} className="w-full rounded-t-[22px] border-t border-border bg-card px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3 text-card-foreground shadow-xl">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-muted" aria-hidden="true" />
            <div className="mb-5 flex items-center justify-between">
              {mobileProjectPickerOpen ? (
                <button type="button" onClick={() => { setMobileProjectPickerOpen(false); setProjectSearch('') }} className="min-h-11 rounded-lg border-0 bg-transparent px-2 text-sm font-medium text-foreground">← {t("nextActions.filter")}</button>
              ) : <h2 className="m-0 text-base font-semibold">{t("nextActions.filter")}</h2>}
              <button type="button" aria-label={t("inbox.closeFilters")} onClick={() => { setMobileFiltersOpen(false); setMobileProjectPickerOpen(false); setProjectSearch('') }} className="inline-flex size-11 items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground"><X size={18} aria-hidden="true" /></button>
            </div>
            {mobileProjectPickerOpen ? (
              <>
                <h3 className="mb-3 mt-0 text-sm font-semibold">{t("nextActions.project")}</h3>
                <label className={`${inputClass} mb-3 flex items-center gap-2`}>
                  <Search size={16} aria-hidden="true" />
                  <input autoFocus type="search" aria-label={t("nextActions.search")} placeholder={t("nextActions.search")} value={projectSearch} onChange={(event) => setProjectSearch(event.target.value)} className="min-w-0 flex-1 border-0 bg-transparent outline-none" />
                </label>
                <div className="max-h-[45vh] overflow-y-auto">
                  <button type="button" aria-pressed={!draftProject} onClick={() => { setDraftProject(''); setMobileProjectPickerOpen(false); setProjectSearch('') }} className={`mb-1 flex min-h-12 w-full items-center justify-between rounded-xl border px-4 text-start text-sm ${!draftProject ? 'border-foreground bg-muted font-semibold' : 'border-border bg-card'}`}><span>{t("nextActions.allProjects")}</span>{!draftProject && <Check size={16} aria-hidden="true" />}</button>
                  {matchingProjects.map((project) => <button key={project.id} type="button" aria-pressed={draftProject === project.id} onClick={() => { setDraftProject(project.id); setMobileProjectPickerOpen(false); setProjectSearch('') }} className={`mb-1 flex min-h-12 w-full items-center justify-between rounded-xl border px-4 text-start text-sm ${draftProject === project.id ? 'border-foreground bg-muted font-semibold' : 'border-border bg-card'}`}><span>{project.name}</span>{draftProject === project.id && <Check size={16} aria-hidden="true" />}</button>)}
                  {matchingProjects.length === 0 && <p className="m-0 py-4 text-center text-sm text-muted-foreground">{t("nextActions.emptyFiltered")}</p>}
                </div>
              </>
            ) : (
              <>
                {view === 'list' ? <div className="mb-5"><p className="mb-2 text-xs font-medium">{t("nextActions.filter")}</p><div className="flex flex-wrap gap-2">{LIST_FILTERS.map((option) => <button key={option.value} type="button" aria-pressed={draftQuadrant === option.value} onClick={() => setDraftQuadrant(option.value)} className={`min-h-10 rounded-full border px-3 text-sm ${draftQuadrant === option.value ? 'border-border bg-muted font-medium' : 'border-border bg-card text-muted-foreground'}`}>{t(`nextActions.quadrants.${option.value}`)}</button>)}</div></div> : <div className="mb-5"><p className="mb-2 text-xs font-medium">{t("nextActions.period")}</p><div className="grid grid-cols-2 gap-2">{ranges.map((option) => <button key={option.value} type="button" aria-pressed={draftRange === option.value} onClick={() => setDraftRange(option.value)} className={`min-h-11 rounded-full border px-3 text-sm ${draftRange === option.value ? 'border-border bg-muted font-medium' : 'border-border bg-card text-muted-foreground'}`}>{option.label}</button>)}</div></div>}
                <div className="mb-5">
                  <p className="mb-2 text-xs font-medium">{t("nextActions.project")}</p>
                  <button type="button" aria-label={`${t("nextActions.project")}: ${projects.find((project) => project.id === draftProject)?.name ?? t("nextActions.allProjects")}`} onClick={() => setMobileProjectPickerOpen(true)} className="flex min-h-11 w-full items-center justify-between rounded-[10px] border border-border bg-card px-3.5 text-start text-sm">
                    <span>{projects.find((project) => project.id === draftProject)?.name ?? t("nextActions.allProjects")}</span><ChevronRight size={16} aria-hidden="true" />
                  </button>
                </div>
                <div className="flex gap-3"><button type="button" className="inline-flex min-h-11 flex-1 items-center justify-center rounded-[10px] border border-border bg-transparent px-3 text-sm" onClick={() => { setDraftQuadrant('all'); setDraftRange('today'); setDraftProject(''); setParams({ quadrant: null, range: null, project: null }); setMobileFiltersOpen(false) }}>{t("inbox.resetFilters")}</button><button type="button" className="min-h-11 flex-1 rounded-[10px] border border-foreground bg-foreground px-4 text-sm text-background" onClick={() => { setParams({ quadrant: view === 'list' && draftQuadrant !== 'all' ? draftQuadrant : null, range: view === 'done' && draftRange !== 'today' ? draftRange : null, project: draftProject || null }); setMobileFiltersOpen(false) }}>{t("inbox.applyFilters")}</button></div>
              </>
            )}
          </section>
        </div>, document.body)}

        {view === 'matrix' ? (
          <MatrixView rows={rows} selectedId={selected?.id ?? null} onSelect={toggleTaskDetail} onMove={move} />
        ) : rows.length === 0 ? (
          <p className="m-0 border-t border-border pt-6 text-sm text-muted-foreground">{empty}</p>
        ) : view === 'list' ? (
          <ListView rows={rows} selectedId={selected?.id ?? null} onSelect={toggleTaskDetail} onStart={start} onFinish={finish} />
        ) : (
          <DoneView rows={rows} now={now} selectedId={selected?.id ?? null} onSelect={(id) => { setSelectedId(id); setDetailHidden(false) }} onReopen={reopen} />
        )}

        {actError && <p role="alert" className="m-0 text-sm text-destructive">{actError}</p>}

        {toast && (
          <div role="status" className="absolute inset-x-8 bottom-6 flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm shadow-sm">
            <span className="min-w-0 truncate">{t("nextActions.finished", { title: toast.title })}</span>
            <span className="flex flex-none items-center gap-1">
              <button type="button" onClick={undoFinish} className="min-h-11 cursor-pointer border-0 bg-transparent px-2 font-semibold">{t("nextActions.undo")}</button>
              <button type="button" aria-label={t("nextActions.dismiss")} onClick={() => setToast(null)} className="flex size-11 cursor-pointer items-center justify-center border-0 bg-transparent text-muted-foreground">
                <X size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </span>
          </div>
        )}
      </section>

      {(view === 'list' || view === 'matrix') && selected && (() => {
        const detail = <TaskDetail
          key={selected.id}
          task={selected}
          projects={projects}
          error={saveError}
          onSave={(edit) => update(selected.id, edit)}
          onStart={() => start(selected)}
          onFinish={() => finish(selected)}
          onBackToInbox={() => backToInbox(selected)}
          onClose={() => setDetailHidden(true)}
        />
        if (!mobile) return detail
        return createPortal(<><button type="button" aria-label={t("nextActions.dismiss")} onClick={() => setDetailHidden(true)} className="fixed inset-0 z-40 cursor-default border-0 bg-black/35" />{detail}</>, document.body)
      })()}
      {view === 'done' && selected && (() => {
        const detail = <DoneDetail
          key={selected.id}
          task={selected}
          onReopen={() => reopen(selected)}
          onGoToProject={() => selected.projectId && navigate(`/projects/${selected.projectId}`)} // ADAPT: Projects step
          onClose={() => setDetailHidden(true)}
        />
        if (!mobile) return detail
        return createPortal(<><button type="button" aria-label={t("nextActions.dismiss")} onClick={() => setDetailHidden(true)} className="fixed inset-0 z-40 cursor-default border-0 bg-black/35" />{detail}</>, document.body)
      })()}
    </main>
  )
}
