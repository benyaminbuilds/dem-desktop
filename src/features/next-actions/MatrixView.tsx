import { useState, type DragEvent } from 'react'
import { useTranslation } from '@/app/i18n'
import { chipEstimate, groupByQuadrant } from '@/core/next-actions/logic'
import type { Quadrant, TaskRow } from '@/core/next-actions/types'
import { cn } from '@/lib/utils'

// columns: important | not important. rows: urgent | not urgent
const QUADRANT_LABEL_KEYS = {
  do_first: 'nextActions.quadrants.do_first',
  delegate: 'nextActions.quadrants.delegate',
  schedule: 'nextActions.quadrants.schedule',
  let_go: 'nextActions.quadrants.let_go',
  unsorted: 'nextActions.quadrants.unsorted',
} as const
const QUADRANT_HINT_KEYS = {
  do_first: 'nextActions.quadrantHints.do_first',
  delegate: 'nextActions.quadrantHints.delegate',
  schedule: 'nextActions.quadrantHints.schedule',
  let_go: 'nextActions.quadrantHints.let_go',
} as const

function Chip(props: {
  task: TaskRow
  selected: boolean
  onSelect: (id: string) => void
  getTaskDetailsLabel: (title: string) => string
}) {
  const { task } = props
  return (
    <li
      draggable
      onDragStart={(e: DragEvent) => {
        e.dataTransfer.setData('text/plain', task.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      className={cn(
        'flex min-w-0 cursor-grab flex-col gap-2 rounded-[10px] border bg-background p-2.5',
        props.selected ? 'border-foreground shadow-sm' : 'border-border',
      )}
    >
      <button
        type="button"
        aria-label={props.getTaskDetailsLabel(task.title)}
        aria-pressed={props.selected}
        onClick={() => props.onSelect(task.id)}
        className="flex min-h-9 min-w-0 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-start"
      >
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{task.title}</span>
        {task.estimateMin != null && <span className="flex-none text-xs text-muted-foreground">{chipEstimate(task.estimateMin)}</span>}
      </button>
    </li>
  )
}

function Drop(props: { quadrant: Quadrant; onMove: (id: string, q: Quadrant) => void; className?: string; children: React.ReactNode; label: string }) {
  const [over, setOver] = useState(false)
  return (
    <section
      aria-label={props.label}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const id = e.dataTransfer.getData('text/plain')
        if (id) props.onMove(id, props.quadrant)
      }}
      className={cn('flex flex-col gap-2.5 rounded-xl border border-border p-4', over && 'border-foreground bg-card', props.className)}
    >
      {props.children}
    </section>
  )
}

export function MatrixView(props: {
  rows: TaskRow[]
  selectedId: string | null
  onSelect: (id: string) => void
  onMove: (id: string, q: Quadrant) => void
}) {
  const { t } = useTranslation()
  const g = groupByQuadrant(props.rows)
  type MatrixQuadrant = Exclude<Quadrant, 'unsorted'>
  const rows: { label: string; ids: MatrixQuadrant[] }[] = [
    { label: t("nextActions.urgent"), ids: ['do_first', 'delegate'] },
    { label: t("nextActions.notUrgent"), ids: ['schedule', 'let_go'] },
  ]
  const getTaskDetailsLabel = (title: string) => t("nextActions.floating.showDetails", { title })
  return (
    <div className="flex flex-col gap-4">
      <div className="hidden grid-cols-[44px_repeat(2,minmax(0,1fr))] gap-x-2 gap-y-2 text-xs font-semibold text-muted-foreground min-[640px]:grid lg:grid-cols-[64px_repeat(2,minmax(0,1fr))] lg:gap-3">
        <span />
        <span className="rounded-lg bg-mark-soft px-3 py-2 text-mark-text">{t("nextActions.important")}</span>
        <span className="rounded-lg bg-muted px-3 py-2">{t("nextActions.notImportant")}</span>
      </div>
      <div className="grid grid-cols-[44px_repeat(2,minmax(0,1fr))] gap-2 max-[639px]:flex max-[639px]:flex-col lg:grid-cols-[64px_repeat(2,minmax(0,1fr))] lg:gap-3">
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <span className="self-center text-xs font-semibold text-muted-foreground max-[639px]:hidden">{row.label}</span>
            {row.ids.map((id) => {
              const tasks = g[id]
              return (
                <Drop key={id} quadrant={id} onMove={props.onMove} label={t(QUADRANT_LABEL_KEYS[id])} className="min-h-[140px] bg-card/60 p-2 lg:min-h-[160px] lg:p-3">
                  <header className="flex items-start justify-between gap-2 border-b border-border pb-2">
                    <div className="flex min-w-0 flex-col">
                      <h3 className="m-0 text-xs font-semibold lg:text-sm">{t(QUADRANT_LABEL_KEYS[id])}</h3>
                      <span className="text-xs text-muted-foreground">{t(QUADRANT_HINT_KEYS[id])}</span>
                    </div>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{tasks.length}</span>
                  </header>
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {tasks.map((task) => (
                      <Chip
                        key={task.id}
                        task={task}
                        selected={task.id === props.selectedId}
                        onSelect={props.onSelect}
                        getTaskDetailsLabel={getTaskDetailsLabel}
                      />
                    ))}
                  </ul>
                </Drop>
              )
            })}
          </div>
        ))}
      </div>
      <Drop quadrant="unsorted" onMove={props.onMove} label={t("nextActions.unsorted")} className="border-dashed bg-card/40">
        <header className="flex items-baseline gap-3">
          <h3 className="m-0 text-sm font-semibold">{t("nextActions.unsorted")}</h3>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{g.unsorted.length}</span>
          <span className="text-xs text-muted-foreground">{t("nextActions.dragHint")}</span>
        </header>
        <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 min-[640px]:grid-cols-2">
          {g.unsorted.map((task) => (
            <Chip
              key={task.id}
              task={task}
              selected={task.id === props.selectedId}
              onSelect={props.onSelect}
              getTaskDetailsLabel={getTaskDetailsLabel}
            />
          ))}
        </ul>
      </Drop>
    </div>
  )
}
