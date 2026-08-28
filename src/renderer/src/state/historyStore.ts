import { create } from 'zustand'
import type { Project } from '@shared/types'

const MAX_HISTORY = 100

interface HistoryState {
  past: Project[]
  future: Project[]
  push: (prev: Project) => void
  undo: (current: Project) => Project | null
  redo: (current: Project) => Project | null
  clear: () => void
}

export const useHistoryStore = create<HistoryState>((set, get) => ({
  past: [],
  future: [],
  push: (prev) => {
    const past = [...get().past, prev]
    if (past.length > MAX_HISTORY) past.shift()
    set({ past, future: [] })
  },
  undo: (current) => {
    const { past, future } = get()
    if (past.length === 0) return null
    const prev = past[past.length - 1]
    set({ past: past.slice(0, -1), future: [...future, current] })
    return prev
  },
  redo: (current) => {
    const { past, future } = get()
    if (future.length === 0) return null
    const next = future[future.length - 1]
    set({ future: future.slice(0, -1), past: [...past, current] })
    return next
  },
  clear: () => set({ past: [], future: [] })
}))
