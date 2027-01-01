import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

const MIN_WIDTH = 280
const MAX_WIDTH = 640
const RESIZE_STEP = 16

export function ResizableSidePanel(props: {
  label: string
  initialWidth: number
  className?: string
  children: ReactNode
}) {
  const [width, setWidth] = useState(props.initialWidth)
  const dragStart = useRef<{ x: number; width: number } | null>(null)
  const isRtl = document.documentElement.dir === 'rtl'
  const clamp = (value: number) => Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, value))

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragStart.current = { x: event.clientX, width }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return
    const direction = isRtl ? 1 : -1
    setWidth(clamp(dragStart.current.width + (event.clientX - dragStart.current.x) * direction))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const direction = isRtl ? -1 : 1
    if (event.key === 'ArrowRight') setWidth((current) => clamp(current + RESIZE_STEP * direction))
    else if (event.key === 'ArrowLeft') setWidth((current) => clamp(current - RESIZE_STEP * direction))
    else if (event.key === 'Home') setWidth(MIN_WIDTH)
    else if (event.key === 'End') setWidth(MAX_WIDTH)
    else return
    event.preventDefault()
  }

  return (
    <aside
      aria-label={props.label}
      className={cn('sticky top-0 flex h-dvh min-h-0 w-[var(--panel-width)] min-w-[min(280px,60vw)] max-w-[min(640px,60vw)] flex-none flex-col overflow-y-auto', props.className)}
      style={{ '--panel-width': `${width}px` } as CSSProperties}
    >
      <div
        role="separator"
        aria-label={props.label}
        aria-orientation="vertical"
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={MAX_WIDTH}
        aria-valuenow={width}
        tabIndex={0}
        className="group absolute inset-y-0 start-0 z-10 flex w-2 cursor-col-resize items-center justify-center bg-transparent outline-none focus-visible:bg-foreground/5 max-[640px]:hidden"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => { dragStart.current = null }}
        onPointerCancel={() => { dragStart.current = null }}
        onKeyDown={onKeyDown}
      >
        <span className="h-10 w-0.5 rounded-full bg-transparent group-hover:bg-border group-focus-visible:bg-foreground" />
      </div>
      {props.children}
    </aside>
  )
}
