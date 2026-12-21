// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/platform/settingsRepository', () => ({
  settingsRepository: { all: vi.fn(), set: vi.fn().mockResolvedValue(''), onChanged: vi.fn() },
}))

import { loadTarget } from '@/features/pomodoro/focusTarget'
import { focusOnProject, focusOnTask } from './startFocus'

describe('project focus targets', () => {
  afterEach(() => localStorage.clear())

  it('stores a task of a project in the Pomodoro target format', () => {
    focusOnTask({ id: 'p1', title: 'Website' }, { id: 't1', title: 'Write copy' })
    expect(loadTarget()).toEqual({ projectId: 'p1', projectTitle: 'Website', taskId: 't1', taskTitle: 'Write copy' })
  })

  it('stores the project alone when it has no next task', () => {
    focusOnProject({ id: 'p1', title: 'Website' }, null)
    expect(loadTarget()).toEqual({ projectId: 'p1', projectTitle: 'Website', taskId: null, taskTitle: null })
  })
})