import { create } from 'zustand'
import type { Clip } from '@shared/types'

export interface ClipRef {
  trackId: string
  clipId: string
}

export type EditTool = 'select' | 'pencil' | 'erase'

interface SelectionState {
  clipRefs: ClipRef[]
  activeClip: ClipRef | null
  tool: EditTool
  clipboard: { trackId: string; clips: Clip[] } | null
  setRefs: (refs: ClipRef[]) => void
  setActiveClip: (ref: ClipRef | null) => void
  selectClip: (ref: ClipRef, additive: boolean) => void
  clearSelection: () => void
  setTool: (tool: EditTool) => void
  setClipboard: (c: { trackId: string; clips: Clip[] } | null) => void
}

export const useSelectionStore = create<SelectionState>((set, get) => ({
  clipRefs: [],
  activeClip: null,
  tool: 'select',
  clipboard: null,

  setRefs: (refs) => set({ clipRefs: refs }),
  setActiveClip: (ref) => set({ activeClip: ref }),
  selectClip: (ref, additive) => {
    const { clipRefs } = get()
    if (additive) {
      const exists = clipRefs.some((r) => r.trackId === ref.trackId && r.clipId === ref.clipId)
      set({
        clipRefs: exists ? clipRefs.filter((r) => !(r.trackId === ref.trackId && r.clipId === ref.clipId)) : [...clipRefs, ref],
        activeClip: ref
      })
    } else {
      set({ clipRefs: [ref], activeClip: ref })
    }
  },
  clearSelection: () => set({ clipRefs: [], activeClip: null }),
  setTool: (tool) => set({ tool }),
  setClipboard: (c) => set({ clipboard: c })
}))
