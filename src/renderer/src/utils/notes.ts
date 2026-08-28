// MIDI 音符纯操作（可单测）

import type { MidiClip, Note } from '@shared/types'

export function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => a.time - b.time || a.pitch - b.pitch)
}

export function noteEnd(n: Note): number {
  return n.time + n.duration
}

/** 在 atTime 处将 MIDI 剪辑一分为二（atTime 为剪辑内相对时间） */
export function splitMidiClip(clip: MidiClip, atTime: number): { left: MidiClip; right: MidiClip } {
  const leftNotes: Note[] = []
  const rightNotes: Note[] = []
  for (const n of clip.notes) {
    if (n.time >= atTime) {
      rightNotes.push({ ...n, time: n.time - atTime })
    } else if (noteEnd(n) <= atTime) {
      leftNotes.push({ ...n })
    } else {
      leftNotes.push({ ...n, duration: atTime - n.time })
      rightNotes.push({ ...n, time: 0, duration: noteEnd(n) - atTime })
    }
  }
  return {
    left: {
      ...clip,
      duration: atTime,
      notes: sortNotes(leftNotes)
    },
    right: {
      ...clip,
      start: clip.start + atTime,
      duration: clip.duration - atTime,
      offset: clip.offset + atTime,
      notes: sortNotes(rightNotes)
    }
  }
}

/** 左边缘裁剪：丢弃 newStart 之前的音符，音符时间相应前移，跨边界音符截断时长 */
export function trimMidiLeft(clip: MidiClip, newStart: number): MidiClip {
  const delta = newStart - clip.start
  if (delta <= 0) return clip
  const notes: Note[] = []
  for (const n of clip.notes) {
    if (noteEnd(n) <= delta) continue
    const t = Math.max(0, n.time - delta)
    const maxDur = noteEnd(n) - delta
    notes.push({ ...n, time: t, duration: Math.min(n.duration, Math.max(0, maxDur)) })
  }
  return { ...clip, start: newStart, duration: clip.duration - delta, notes: sortNotes(notes) }
}

/** 右边缘裁剪：丢弃 newEnd 之后的音符，并截断跨边界音符 */
export function trimMidiRight(clip: MidiClip, newEnd: number): MidiClip {
  const maxLocal = newEnd - clip.start
  if (maxLocal <= 0) return clip
  const notes: Note[] = []
  for (const n of clip.notes) {
    if (n.time >= maxLocal) continue
    notes.push({ ...n, duration: Math.min(n.duration, maxLocal - n.time) })
  }
  return { ...clip, duration: maxLocal, notes: sortNotes(notes) }
}

/** 量化音符起点到网格（step 秒）；音符不超出量化后边界则同步移动 */
export function quantizeNotes(notes: Note[], step: number, strength = 1): Note[] {
  if (step <= 0) return notes
  return notes.map((n) => {
    const snapped = Math.round(n.time / step) * step
    const t = n.time + (snapped - n.time) * strength
    return { ...n, time: Math.max(0, t) }
  })
}

export function clipDurationFromNotes(notes: Note[]): number {
  let max = 0
  for (const n of notes) max = Math.max(max, noteEnd(n))
  return max
}
