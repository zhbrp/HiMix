import { describe, expect, it } from 'vitest'
import {
  splitMidiClip,
  trimMidiLeft,
  trimMidiRight,
  quantizeNotes,
  clipDurationFromNotes
} from '../src/renderer/src/utils/notes'
import type { MidiClip } from '../src/shared/types'

function makeClip(notes: MidiClip['notes']): MidiClip {
  return {
    id: 'c1',
    type: 'midi',
    start: 0,
    duration: clipDurationFromNotes(notes),
    offset: 0,
    gain: 1,
    notes
  }
}

describe('MIDI 剪辑操作', () => {
  it('splitMidiClip 音符跨边界正确拆分', () => {
    const clip = makeClip([
      { pitch: 60, time: 0, duration: 1, velocity: 100 },
      { pitch: 62, time: 1, duration: 1, velocity: 90 },
      { pitch: 64, time: 2, duration: 2, velocity: 80 } // 跨分割点 1.5
    ])
    const { left, right } = splitMidiClip(clip, 1.5)
    expect(left.notes).toEqual([
      { pitch: 60, time: 0, duration: 1, velocity: 100 },
      { pitch: 62, time: 1, duration: 0.5, velocity: 90 }
    ])
    expect(right.notes).toEqual([
      { pitch: 62, time: 0, duration: 0.5, velocity: 90 },
      { pitch: 64, time: 0.5, duration: 2, velocity: 80 }
    ])
    expect(right.start).toBe(1.5)
    expect(left.duration).toBe(1.5)
  })

  it('trimMidiLeft 丢弃边界前音符并前移', () => {
    const clip = makeClip([
      { pitch: 60, time: 0, duration: 0.5, velocity: 100 },
      { pitch: 62, time: 1, duration: 1, velocity: 90 },
      { pitch: 64, time: 2, duration: 0.5, velocity: 80 }
    ])
    const trimmed = trimMidiLeft(clip, 1.5)
    expect(trimmed.start).toBe(1.5)
    expect(trimmed.notes).toEqual([
      { pitch: 62, time: 0, duration: 0.5, velocity: 90 },
      { pitch: 64, time: 0.5, duration: 0.5, velocity: 80 }
    ])
  })

  it('trimMidiRight 截断跨边界音符', () => {
    const clip = makeClip([
      { pitch: 60, time: 0, duration: 2, velocity: 100 },
      { pitch: 62, time: 1, duration: 2, velocity: 90 }
    ])
    const trimmed = trimMidiRight(clip, 2)
    expect(trimmed.duration).toBe(2)
    expect(trimmed.notes[0].duration).toBe(2)
    expect(trimmed.notes[1].duration).toBe(1)
  })

  it('quantizeNotes 量化到网格', () => {
    const notes = [
      { pitch: 60, time: 0.2, duration: 0.5, velocity: 100 },
      { pitch: 62, time: 0.3, duration: 0.5, velocity: 100 }
    ]
    const q = quantizeNotes(notes, 0.25)
    expect(q[0].time).toBeCloseTo(0.25)
    expect(q[1].time).toBeCloseTo(0.25)
  })

  it('clipDurationFromNotes', () => {
    expect(clipDurationFromNotes([{ pitch: 60, time: 1, duration: 2, velocity: 100 }])).toBe(3)
  })
})
