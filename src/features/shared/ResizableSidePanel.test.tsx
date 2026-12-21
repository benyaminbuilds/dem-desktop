// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ResizableSidePanel } from './ResizableSidePanel'

afterEach(cleanup)

describe('ResizableSidePanel', () => {
  it('resizes with the keyboard and respects its width limits', () => {
    render(
      <ResizableSidePanel label="Task details" initialWidth={400}>
        Details
      </ResizableSidePanel>,
    )

    const separator = screen.getByRole('separator', { name: 'Task details' })
    expect(separator.getAttribute('aria-valuenow')).toBe('400')

    fireEvent.keyDown(separator, { key: 'ArrowRight' })
    expect(separator.getAttribute('aria-valuenow')).toBe('416')

    fireEvent.keyDown(separator, { key: 'End' })
    expect(separator.getAttribute('aria-valuenow')).toBe('640')

    fireEvent.keyDown(separator, { key: 'Home' })
    expect(separator.getAttribute('aria-valuenow')).toBe('280')
  })

  it('resizes by dragging the separator', () => {
    render(
      <ResizableSidePanel label="Task details" initialWidth={400}>
        Details
      </ResizableSidePanel>,
    )

    const separator = screen.getByRole('separator', { name: 'Task details' })
    Object.defineProperty(separator, 'setPointerCapture', { value: vi.fn() })

    fireEvent.pointerDown(separator, { pointerId: 1, clientX: 100 })
    fireEvent.pointerMove(separator, { pointerId: 1, clientX: 80 })
    fireEvent.pointerUp(separator, { pointerId: 1 })

    expect(separator.getAttribute('aria-valuenow')).toBe('420')
  })
})
