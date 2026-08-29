import { create } from 'zustand'
import type { Project, Track, Clip, FxInstance, InstrumentSettings, AudioClip, AutomationLane } from '@shared/types'
import { createEmptyProject, cloneProject, uid, defaultInstrument, PROJECT_FORMAT, PROJECT_VERSION } from '@shared/types'
import { useHistoryStore } from './historyStore'
import { useSelectionStore } from './selectionStore'
import { splitMidiClip, trimMidiLeft, trimMidiRight, clipDurationFromNotes } from '@/utils/notes'
import { upsertPoint, movePoint as moveAutoPoint, deletePoint as deleteAutoPoint, ensureLane, clampAutomationValue } from '@/utils/automation'

let autosaveTimer: ReturnType<typeof setTimeout> | null = null

function scheduleAutosave(json: string): void {
  if (autosaveTimer) clearTimeout(autosaveTimer)
  autosaveTimer = setTimeout(() => {
    window.himix?.saveAutosave(json).catch(() => undefined)
  }, 2500)
}

interface ProjectState {
  project: Project
  filePath: string | null
  saved: boolean
  setProject: (p: Project, filePath?: string | null, markSaved?: boolean) => void
  mutate: (fn: (draft: Project) => void) => void
  mutatePreview: (fn: (draft: Project) => void) => void
  commitPreview: () => void
  cancelPreview: () => void
  undo: () => void
  redo: () => void
  newProject: () => void

  // 轨道
  addTrack: (type: 'audio' | 'midi') => void
  removeTrack: (trackId: string) => void
  renameTrack: (trackId: string, name: string) => void
  setTrackColor: (trackId: string, color: string) => void
  toggleTrackFlag: (trackId: string, flag: 'mute' | 'solo' | 'armed') => void
  setTrackVolume: (trackId: string, v: number) => void
  setTrackPan: (trackId: string, v: number) => void
  setTrackInput: (trackId: string, deviceId: string | null) => void
  setTrackInstrument: (trackId: string, patch: Partial<InstrumentSettings>) => void

  // 效果器
  addFx: (trackId: string | 'master', type: FxInstance['type']) => void
  removeFx: (trackId: string | 'master', fxId: string) => void
  moveFx: (trackId: string | 'master', fxId: string, dir: -1 | 1) => void
  updateFx: (trackId: string | 'master', fxId: string, patch: Partial<FxInstance>) => void

  // 剪辑
  addClip: (trackId: string, clip: Clip) => void
  removeClips: (refs: { trackId: string; clipId: string }[]) => void
  updateClip: (trackId: string, clipId: string, patch: Partial<Clip>) => void
  moveClips: (refs: { trackId: string; clipId: string }[], dts: number[], dTrack: number) => void
  splitClipsAt: (position: number, refs?: { trackId: string; clipId: string }[]) => void
  duplicateClips: (refs: { trackId: string; clipId: string }[]) => void
  splitAudioClip: (trackId: string, clipId: string, atTime: number) => void
  resizeClip: (trackId: string, clipId: string, edge: 'left' | 'right', newStart: number, newDuration: number, offset: number) => void
  editMidiNotes: (trackId: string, clipId: string, fn: (notes: import('@shared/types').Note[]) => void) => void

  // 自动化
  upsertAutomationPoint: (ref: string, paramId: string, time: number, value: number) => void
  moveAutomationPoint: (ref: string, paramId: string, index: number, time: number, value: number) => void
  deleteAutomationPoint: (ref: string, paramId: string, index: number) => void
  clearAutomationLane: (ref: string, paramId: string) => void
  setAutomationLaneParam: (ref: string, paramId: string) => void

  // 工程级
  setBpm: (bpm: number) => void
  setTimeSignature: (ts: [number, number]) => void
  setLoop: (patch: Partial<Project['transport']>) => void
  setMasterVolume: (v: number) => void

  addAsset: (meta: Project['assets'][string]) => void
  removeAssetIfUnused: (assetId: string) => void
}

function findTrack(draft: Project, trackId: string): Track | undefined {
  return draft.tracks.find((t) => t.id === trackId)
}

export const useProjectStore = create<ProjectState>((set, get) => {
  let pendingSnapshot: Project | null = null

  const commit = (next: Project, prev: Project): void => {
    useHistoryStore.getState().push(prev)
    set({ project: next, saved: false })
    scheduleAutosave(JSON.stringify(next))
  }

  const mutate = (fn: (draft: Project) => void): void => {
    const prev = get().project
    const next = cloneProject(prev)
    fn(next)
    commit(next, prev)
  }

  const mutatePreview = (fn: (draft: Project) => void): void => {
    if (!pendingSnapshot) pendingSnapshot = cloneProject(get().project)
    const next = cloneProject(get().project)
    fn(next)
    set({ project: next, saved: false })
  }

  const commitPreview = (): void => {
    if (pendingSnapshot) {
      useHistoryStore.getState().push(pendingSnapshot)
      pendingSnapshot = null
      scheduleAutosave(JSON.stringify(get().project))
      set({ saved: false })
    }
  }

  const cancelPreview = (): void => {
    if (pendingSnapshot) {
      set({ project: pendingSnapshot })
      pendingSnapshot = null
    }
  }

  const normalizeClip = (clip: Clip): Clip => {
    if (clip.type === 'midi') {
      const dur = clipDurationFromNotes(clip.notes)
      return { ...clip, duration: Math.max(dur, clip.duration) }
    }
    return clip
  }

  return {
    project: createEmptyProject(),
    filePath: null,
    saved: false,

    setProject: (p, filePath = null, markSaved = true) => {
      pendingSnapshot = null
      useSelectionStore.getState().clearSelection()
      set({ project: p, filePath, saved: markSaved })
    },

    mutate,
    mutatePreview,
    commitPreview,
    cancelPreview,

    undo: () => {
      const prev = useHistoryStore.getState().undo(get().project)
      if (prev) {
        pendingSnapshot = null
        useSelectionStore.getState().clearSelection()
        set({ project: prev, saved: false })
      }
    },
    redo: () => {
      const next = useHistoryStore.getState().redo(get().project)
      if (next) {
        pendingSnapshot = null
        useSelectionStore.getState().clearSelection()
        set({ project: next, saved: false })
      }
    },

    newProject: () => {
      const p = createEmptyProject()
      pendingSnapshot = null
      useHistoryStore.getState().clear()
      useSelectionStore.getState().clearSelection()
      set({ project: p, filePath: null, saved: true })
    },

    addTrack: (type) => {
      mutate((draft) => {
        const colors = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#a855f7', '#06b6d4', '#ec4899', '#84cc16']
        const track: Track = {
          id: uid(),
          name: `${type === 'audio' ? '音频' : 'MIDI'} 轨道 ${draft.tracks.length + 1}`,
          type,
          color: colors[draft.tracks.length % colors.length],
          mute: false,
          solo: false,
          armed: false,
          volume: 1,
          pan: 0,
          inputDeviceId: null,
          instrument: type === 'midi' ? defaultInstrument() : null,
          effects: [],
          clips: [],
          automation: []
        }
        draft.tracks.push(track)
      })
    },

    removeTrack: (trackId) => {
      mutate((draft) => {
        draft.tracks = draft.tracks.filter((t) => t.id !== trackId)
      })
      useSelectionStore.getState().clearSelection()
    },

    renameTrack: (trackId, name) => {
      mutate((draft) => {
        const t = findTrack(draft, trackId)
        if (t) t.name = name
      })
    },

    setTrackColor: (trackId, color) => {
      mutate((draft) => {
        const t = findTrack(draft, trackId)
        if (t) t.color = color
      })
    },

    toggleTrackFlag: (trackId, flag) => {
      mutate((draft) => {
        const t = findTrack(draft, trackId)
        if (t) t[flag] = !t[flag]
      })
    },

    setTrackVolume: (trackId, v) => {
      mutate((draft) => {
        const t = findTrack(draft, trackId)
        if (t) t.volume = Math.min(1.5, Math.max(0, v))
      })
    },

    setTrackPan: (trackId, v) => {
      mutate((draft) => {
        const t = findTrack(draft, trackId)
        if (t) t.pan = Math.min(1, Math.max(-1, v))
      })
    },

    setTrackInput: (trackId, deviceId) => {
      mutate((draft) => {
        const t = findTrack(draft, trackId)
        if (t) t.inputDeviceId = deviceId
      })
    },

    setTrackInstrument: (trackId, patch) => {
      mutate((draft) => {
        const t = findTrack(draft, trackId)
        if (t && t.instrument) t.instrument = { ...t.instrument, ...patch }
      })
    },

    addFx: (trackId, type) => {
      mutate((draft) => {
        const list = trackId === 'master' ? draft.master.effects : findTrack(draft, trackId)?.effects
        if (!list) return
        let params: Record<string, number> = {}
        if (type === 'eq3') {
          params = { lowGain: 0, lowFreq: 250, midGain: 0, midFreq: 1200, midQ: 1, highGain: 0, highFreq: 6000 }
        } else if (type === 'compressor') {
          params = { threshold: -18, ratio: 3, knee: 20, attack: 0.01, release: 0.2, makeup: 0 }
        } else if (type === 'delay') {
          params = { time: 0.375, feedback: 0.35, tone: 6000 }
        } else if (type === 'reverb') {
          params = { decay: 1.8 }
        } else if (type === 'distortion') {
          params = { drive: 8, output: 0 }
        } else if (type === 'filter') {
          params = { cutoff: 8000, q: 0.8 }
        }
        list.push({
          id: uid(),
          type,
          params,
          mix: type === 'delay' || type === 'reverb' ? 0.25 : 1,
          enabled: true
        })
      })
    },

    removeFx: (trackId, fxId) => {
      mutate((draft) => {
        const list = trackId === 'master' ? draft.master.effects : findTrack(draft, trackId)?.effects
        if (!list) return
        list.splice(
          list.findIndex((f) => f.id === fxId),
          1
        )
      })
    },

    moveFx: (trackId, fxId, dir) => {
      mutate((draft) => {
        const list = trackId === 'master' ? draft.master.effects : findTrack(draft, trackId)?.effects
        if (!list) return
        const i = list.findIndex((f) => f.id === fxId)
        const j = i + dir
        if (i < 0 || j < 0 || j >= list.length) return
        ;[list[i], list[j]] = [list[j], list[i]]
      })
    },

    updateFx: (trackId, fxId, patch) => {
      mutate((draft) => {
        const list = trackId === 'master' ? draft.master.effects : findTrack(draft, trackId)?.effects
        if (!list) return
        const fx = list.find((f) => f.id === fxId)
        if (fx) Object.assign(fx, patch)
      })
    },

    addClip: (trackId, clip) => {
      mutate((draft) => {
        const t = findTrack(draft, trackId)
        if (t) t.clips.push(normalizeClip(clip))
      })
    },

    removeClips: (refs) => {
      mutate((draft) => {
        for (const ref of refs) {
          const t = findTrack(draft, ref.trackId)
          if (t) t.clips = t.clips.filter((c) => c.id !== ref.clipId)
        }
      })
    },

    updateClip: (trackId, clipId, patch) => {
      mutate((draft) => {
        const t = findTrack(draft, trackId)
        if (!t) return
        const c = t.clips.find((x) => x.id === clipId)
        if (c) Object.assign(c, patch)
      })
    },

    moveClips: (refs, dts, dTrack) => {
      const newRefs: { trackId: string; clipId: string }[] = []
      mutatePreview((draft) => {
        for (let i = 0; i < refs.length; i++) {
          const ref = refs[i]
          const dt = dts[i] ?? 0
          const from = draft.tracks.findIndex((t) => t.clips.some((c) => c.id === ref.clipId))
          if (from < 0) {
            newRefs.push(ref)
            continue
          }
          const t = draft.tracks[from]
          const c = t.clips.find((x) => x.id === ref.clipId)
          if (!c) continue
          c.start = Math.max(0, c.start + dt)
          let targetId = t.id
          if (dTrack !== 0) {
            const target = draft.tracks[from + dTrack]
            if (target && target.type === t.type) {
              t.clips = t.clips.filter((x) => x.id !== c.id)
              target.clips.push(c)
              targetId = target.id
            }
          }
          newRefs.push({ trackId: targetId, clipId: c.id })
        }
      })
      useSelectionStore.getState().setRefs(newRefs.length > 0 ? newRefs : refs)
    },

    splitClipsAt: (position, refs) => {
      mutate((draft) => {
        const targets = refs && refs.length > 0 ? refs : undefined
        for (const track of draft.tracks) {
          const candidates = track.clips.filter((c) => {
            if (targets) return targets.some((r) => r.trackId === track.id && r.clipId === c.id)
            return position > c.start + 0.001 && position < c.start + c.duration - 0.001
          })
          for (const c of candidates) {
            const atTime = position - c.start
            const idx = track.clips.indexOf(c)
            if (c.type === 'audio') {
              const left: AudioClip = { ...c, duration: atTime }
              const right: AudioClip = { ...c, id: uid(), start: position, duration: c.duration - atTime, offset: c.offset + atTime }
              track.clips.splice(idx, 1, left, right)
            } else {
              const { left, right } = splitMidiClip(c, atTime)
              left.id = c.id
              right.id = uid()
              track.clips.splice(idx, 1, left, right)
            }
          }
        }
      })
    },

    duplicateClips: (refs) => {
      mutate((draft) => {
        for (const ref of refs) {
          const t = findTrack(draft, ref.trackId)
          if (!t) continue
          const c = t.clips.find((x) => x.id === ref.clipId)
          if (!c) continue
          const dup = JSON.parse(JSON.stringify(c)) as Clip
          dup.id = uid()
          dup.start = c.start + c.duration
          t.clips.push(dup)
        }
      })
    },

    splitAudioClip: (trackId, clipId, atTime) => {
      mutate((draft) => {
        const t = findTrack(draft, trackId)
        if (!t) return
        const c = t.clips.find((x) => x.id === clipId)
        if (!c || c.type !== 'audio') return
        const idx = t.clips.indexOf(c)
        const left: AudioClip = { ...c, duration: atTime }
        const right: AudioClip = { ...c, id: uid(), start: c.start + atTime, duration: c.duration - atTime, offset: c.offset + atTime }
        t.clips.splice(idx, 1, left, right)
      })
    },

    resizeClip: (trackId, clipId, edge, newStart, newDuration, offset) => {
      mutatePreview((draft) => {
        const t = findTrack(draft, trackId)
        if (!t) return
        const c = t.clips.find((x) => x.id === clipId)
        if (!c) return
        if (c.type === 'audio') {
          if (edge === 'left') {
            c.start = newStart
            c.duration = newDuration
            c.offset = offset
          } else {
            c.duration = newDuration
          }
        } else {
          if (edge === 'left') {
            const trimmed = trimMidiLeft(c, newStart)
            c.start = trimmed.start
            c.duration = trimmed.duration
            c.notes = trimmed.notes
          } else {
            const trimmed = trimMidiRight(c, c.start + newDuration)
            c.duration = trimmed.duration
            c.notes = trimmed.notes
          }
        }
      })
    },

    editMidiNotes: (trackId, clipId, fn) => {
      mutatePreview((draft) => {
        const t = findTrack(draft, trackId)
        const c = t?.clips.find((x) => x.id === clipId)
        if (c && c.type === 'midi') {
          fn(c.notes)
          c.duration = Math.max(c.duration, clipDurationFromNotes(c.notes))
        }
      })
    },

    upsertAutomationPoint: (ref, paramId, time, value) => {
      mutate((draft) => {
        const lanes = ref === 'master' ? draft.master.automation : findTrack(draft, ref)?.automation
        if (!lanes) return
        const track = ref === 'master' ? null : (findTrack(draft, ref) ?? null)
        const lane = ensureLane(lanes, paramId)
        lane.points = upsertPoint(lane.points, time, clampAutomationValue(track, paramId, value))
      })
    },

    moveAutomationPoint: (ref, paramId, index, time, value) => {
      mutatePreview((draft) => {
        const lanes = ref === 'master' ? draft.master.automation : findTrack(draft, ref)?.automation
        const lane = lanes?.find((l) => l.paramId === paramId)
        if (!lane) return
        const track = ref === 'master' ? null : (findTrack(draft, ref) ?? null)
        lane.points = moveAutoPoint(lane.points, index, time, clampAutomationValue(track, paramId, value))
      })
    },

    deleteAutomationPoint: (ref, paramId, index) => {
      mutate((draft) => {
        const lanes = ref === 'master' ? draft.master.automation : findTrack(draft, ref)?.automation
        const lane = lanes?.find((l) => l.paramId === paramId)
        if (lane) lane.points = deleteAutoPoint(lane.points, index)
      })
    },

    clearAutomationLane: (ref, paramId) => {
      mutate((draft) => {
        const lanes = ref === 'master' ? draft.master.automation : findTrack(draft, ref)?.automation
        const lane = lanes?.find((l) => l.paramId === paramId)
        if (lane) lane.points = []
      })
    },

    setAutomationLaneParam: (ref, paramId) => {
      mutate((draft) => {
        const lanes = ref === 'master' ? draft.master.automation : findTrack(draft, ref)?.automation
        if (lanes) ensureLane(lanes, paramId)
      })
    },

    setBpm: (bpm) => {
      mutate((draft) => {
        draft.transport.bpm = Math.min(300, Math.max(20, bpm))
      })
    },

    setTimeSignature: (ts) => {
      mutate((draft) => {
        draft.transport.timeSignature = ts
      })
    },

    setLoop: (patch) => {
      mutate((draft) => {
        Object.assign(draft.transport, patch)
      })
    },

    setMasterVolume: (v) => {
      mutate((draft) => {
        draft.master.volume = Math.min(1.5, Math.max(0, v))
      })
    },

    addAsset: (meta) => {
      mutate((draft) => {
        draft.assets[meta.id] = meta
      })
    },

    removeAssetIfUnused: (assetId) => {
      mutate((draft) => {
        const used = draft.tracks.some((t) => t.clips.some((c) => c.type === 'audio' && c.assetId === assetId))
        if (!used) delete draft.assets[assetId]
      })
    }
  }
})
