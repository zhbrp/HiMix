// 时间换算工具：秒 <-> 小节/拍/刻度

export const PPQ = 480

export interface BarsBeats {
  bars: number
  beat: number
  tick: number
}

export function beatToSecond(beats: number, bpm: number): number {
  return (beats * 60) / bpm
}

export function secondToBeat(sec: number, bpm: number): number {
  return (sec * bpm) / 60
}

export function secondToBarsBeats(sec: number, bpm: number, ts: [number, number]): BarsBeats {
  const beats = secondToBeat(Math.max(0, sec), bpm)
  const beatsPerBar = ts[0]
  const bars = Math.floor(beats / beatsPerBar)
  const beatInBar = beats - bars * beatsPerBar
  const beat = Math.floor(beatInBar)
  const tick = Math.round((beatInBar - beat) * PPQ)
  return { bars, beat, tick }
}

export function formatBarsBeats(sec: number, bpm: number, ts: [number, number], padBars = 3): string {
  const { bars, beat, tick } = secondToBarsBeats(sec, bpm, ts)
  return `${String(bars + 1).padStart(padBars, '0')}:${String(beat + 1).padStart(2, '0')}:${String(
    tick
  ).padStart(3, '0')}`
}

export function formatClock(sec: number): string {
  const s = Math.max(0, sec)
  const m = Math.floor(s / 60)
  const rest = s - m * 60
  const secs = Math.floor(rest)
  const tenths = Math.floor((rest - secs) * 10)
  return `${m}:${String(secs).padStart(2, '0')}.${tenths}`
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

export function freqToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440)
}
