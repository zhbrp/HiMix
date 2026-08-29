import { create } from 'zustand'
import type { SnapDivision } from '@/utils/snap'

export interface Toast {
  id: string
  kind: 'info' | 'success' | 'error'
  message: string
}

interface UIState {
  toasts: Toast[]
  toast: (message: string, kind?: Toast['kind']) => void
  dismissToast: (id: string) => void
  libraryOpen: boolean
  mixerOpen: boolean
  pianoRollOpen: boolean
  fxTrackId: string | null
  instrumentTrackId: string | null
  zoomX: number
  trackHeight: number
  snapDivision: SnapDivision
  autoScroll: boolean
  audioInputs: MediaDeviceInfo[]
  midiAvailable: boolean
  automationVisible: Record<string, boolean>
  automationParam: Record<string, string>
  automationWrite: boolean
  toggleLibrary: () => void
  toggleMixer: () => void
  togglePianoRoll: () => void
  setPianoRollOpen: (v: boolean) => void
  setFxTrack: (trackId: string | null) => void
  setInstrumentTrack: (trackId: string | null) => void
  toggleAutomationVisible: (trackId: string) => void
  setAutomationVisible: (trackId: string, v: boolean) => void
  setAutomationParam: (trackId: string, paramId: string) => void
  setAutomationWrite: (v: boolean) => void
  setZoomX: (v: number) => void
  setTrackHeight: (v: number) => void
  setSnapDivision: (d: SnapDivision) => void
  setAutoScroll: (v: boolean) => void
  setAudioInputs: (devices: MediaDeviceInfo[]) => void
  setMidiAvailable: (v: boolean) => void
}

let toastId = 0

export const useUIStore = create<UIState>((set, get) => ({
  toasts: [],
  toast: (message, kind = 'info') => {
    const id = `t${++toastId}`
    set({ toasts: [...get().toasts, { id, kind, message }] })
    setTimeout(() => get().dismissToast(id), 3500)
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  libraryOpen: true,
  mixerOpen: true,
  pianoRollOpen: false,
  fxTrackId: null,
  instrumentTrackId: null,
  zoomX: 90,
  trackHeight: 84,
  snapDivision: '1/16',
  autoScroll: true,
  audioInputs: [],
  midiAvailable: false,
  automationVisible: {},
  automationParam: {},
  automationWrite: false,
  toggleLibrary: () => set({ libraryOpen: !get().libraryOpen }),
  toggleMixer: () => set({ mixerOpen: !get().mixerOpen }),
  togglePianoRoll: () => set({ pianoRollOpen: !get().pianoRollOpen }),
  setPianoRollOpen: (v) => set({ pianoRollOpen: v }),
  setFxTrack: (trackId) => set({ fxTrackId: trackId }),
  setInstrumentTrack: (trackId) => set({ instrumentTrackId: trackId }),
  toggleAutomationVisible: (trackId) =>
    set({ automationVisible: { ...get().automationVisible, [trackId]: !get().automationVisible[trackId] } }),
  setAutomationVisible: (trackId, v) =>
    set({ automationVisible: { ...get().automationVisible, [trackId]: v } }),
  setAutomationParam: (trackId, paramId) =>
    set({ automationParam: { ...get().automationParam, [trackId]: paramId } }),
  setAutomationWrite: (v) => set({ automationWrite: v }),
  setZoomX: (v) => set({ zoomX: Math.min(800, Math.max(8, v)) }),
  setTrackHeight: (v) => set({ trackHeight: Math.min(200, Math.max(40, v)) }),
  setSnapDivision: (d) => set({ snapDivision: d }),
  setAutoScroll: (v) => set({ autoScroll: v }),
  setAudioInputs: (devices) => set({ audioInputs: devices }),
  setMidiAvailable: (v) => set({ midiAvailable: v })
}))

export function uid(): string {
  return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}
