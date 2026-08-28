// 硬件 MIDI 输入

export interface MidiEvent {
  /** 相对捕获起点的秒数 */
  time: number
  on: boolean
  pitch: number
  velocity: number
}

let access: MIDIAccess | null = null
let capturing = false
let startPerf = 0
let events: MidiEvent[] = []
const activeOns = new Map<number, number>()

function handleMessage(data: Uint8Array | null | undefined): void {
  if (!capturing || !data || data.length < 3) return
  const status = data[0] & 0xf0
  const pitch = data[1]
  const velocity = data[2]
  const time = (performance.now() - startPerf) / 1000
  if (status === 0x90 && velocity > 0) {
    events.push({ time, on: true, pitch, velocity })
  } else if (status === 0x80 || (status === 0x90 && velocity === 0)) {
    events.push({ time, on: false, pitch, velocity: 0 })
  }
}

export async function initMidi(): Promise<boolean> {
  try {
    if (!('requestMIDIAccess' in navigator) || !navigator.requestMIDIAccess) return false
    access = await navigator.requestMIDIAccess({ sysex: false })
    const bind = (input: MIDIInput): void => {
      input.onmidimessage = (e: MIDIMessageEvent) => handleMessage(e.data)
    }
    access.inputs.forEach(bind)
    access.onstatechange = () => {
      access?.inputs.forEach(bind)
    }
    return true
  } catch {
    return false
  }
}

export function startMidiCapture(): void {
  capturing = true
  startPerf = performance.now()
  events = []
  activeOns.clear()
}

export function stopMidiCapture(): MidiEvent[] {
  capturing = false
  const stopTime = (performance.now() - startPerf) / 1000
  for (const [pitch, t] of activeOns) {
    events.push({ time: stopTime, on: false, pitch, velocity: 0 })
  }
  activeOns.clear()
  return events
}

/** 将捕获事件转换为音符列表（相对时间） */
export function eventsToNotes(events: MidiEvent[]): { pitch: number; time: number; duration: number; velocity: number }[] {
  const ons = new Map<number, { time: number; velocity: number }>()
  const notes: { pitch: number; time: number; duration: number; velocity: number }[] = []
  for (const ev of events) {
    if (ev.on) {
      ons.set(ev.pitch, { time: ev.time, velocity: ev.velocity })
    } else {
      const on = ons.get(ev.pitch)
      if (on) {
        notes.push({ pitch: ev.pitch, time: on.time, duration: Math.max(0.05, ev.time - on.time), velocity: on.velocity })
        ons.delete(ev.pitch)
      }
    }
  }
  for (const [pitch, on] of ons) {
    notes.push({ pitch, time: on.time, duration: 0.2, velocity: on.velocity })
  }
  return notes.sort((a, b) => a.time - b.time)
}
