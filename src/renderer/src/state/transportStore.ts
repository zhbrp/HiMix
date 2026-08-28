import { create } from 'zustand'

interface TransportState {
  playing: boolean
  recording: boolean
  metronomeOn: boolean
  position: number
  setPlaying: (v: boolean) => void
  setRecording: (v: boolean) => void
  toggleMetronome: () => void
  setPosition: (v: number) => void
}

export const useTransportStore = create<TransportState>((set, get) => ({
  playing: false,
  recording: false,
  metronomeOn: false,
  position: 0,
  setPlaying: (v) => set({ playing: v }),
  setRecording: (v) => set({ recording: v }),
  toggleMetronome: () => set({ metronomeOn: !get().metronomeOn }),
  setPosition: (v) => set({ position: v })
}))
