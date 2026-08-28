import { create } from 'zustand'

interface MeterState {
  /** trackId -> 峰值 0..1 */
  tracks: Record<string, number>
  master: number
  setTrack: (trackId: string, level: number) => void
  setMaster: (level: number) => void
  clear: () => void
}

export const useMeterStore = create<MeterState>((set, get) => ({
  tracks: {},
  master: 0,
  setTrack: (trackId, level) => {
    const tracks = get().tracks
    if (Math.abs((tracks[trackId] ?? 0) - level) < 0.004) return
    set({ tracks: { ...tracks, [trackId]: level } })
  },
  setMaster: (level) => {
    if (Math.abs(get().master - level) < 0.004) return
    set({ master: level })
  },
  clear: () => set({ tracks: {}, master: 0 })
}))
