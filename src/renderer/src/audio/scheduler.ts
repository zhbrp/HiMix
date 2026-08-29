// Lookahead 调度器：播放头推进 + 剪辑/节拍器调度

import type { AudioClip, MidiClip } from '@shared/types'
import type { AudioEngine } from './engine'

interface Seg {
  start: number
  end: number
  /** 该片段在绝对时间轴上的起点（用于计算 when） */
  absStart: number
}

export class Scheduler {
  private timer: number | null = null
  private lookahead = 0.12
  private nextSchedulePos = 0
  private sources = new Map<string, Set<AudioScheduledSourceNode>>()

  constructor(private engine: AudioEngine) {}

  start(): void {
    if (this.timer !== null) return
    this.nextSchedulePos = this.engine.position
    this.tick()
    this.timer = window.setInterval(() => this.tick(), 25)
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.cancelAll()
  }

  reset(): void {
    this.cancelAll()
    this.nextSchedulePos = this.engine.position
  }

  cancelTrackSources(trackId: string): void {
    const set = this.sources.get(trackId)
    if (!set) return
    for (const s of set) {
      try {
        s.stop()
      } catch {
        // 已停止
      }
    }
    set.clear()
  }

  private cancelAll(): void {
    for (const id of [...this.sources.keys()]) this.cancelTrackSources(id)
    const eng = this.engine
    for (const track of eng.projectRef.tracks) {
      const g = eng.getGraph(track.id)
      g?.synth?.killAll()
    }
  }

  private trackSources(trackId: string): Set<AudioScheduledSourceNode> {
    let set = this.sources.get(trackId)
    if (!set) {
      set = new Set()
      this.sources.set(trackId, set)
    }
    return set
  }

  private tick(): void {
    const eng = this.engine
    const pos = eng.position
    const now = eng.ctx.currentTime
    const from = this.nextSchedulePos
    const to = pos + this.lookahead
    if (to <= from) {
      this.nextSchedulePos = pos
      eng.applyAutomation(pos)
      return
    }
    const whenBase = now + (from - pos)
    const segs = this.buildSegments(from, to)
    for (const seg of segs) {
      this.scheduleSegment(seg, whenBase + (seg.absStart - from))
    }
    this.nextSchedulePos = to
    eng.applyAutomation(pos)
  }

  /** 将 [from, to] 拆分为（可能按循环区间包裹的）片段 */
  private buildSegments(from: number, to: number): Seg[] {
    const loop = this.engine.loopInfo
    if (!loop.enabled || loop.end <= loop.start) {
      return [{ start: from, end: to, absStart: from }]
    }
    const len = loop.end - loop.start
    const out: Seg[] = []
    let a = from
    let guard = 0
    while (a < to && guard < 64) {
      guard++
      const pos = loop.start + mod(a - loop.start, len)
      const remain = to - a
      const segEnd = Math.min(pos + remain, loop.end)
      out.push({ start: pos, end: segEnd, absStart: a })
      a += segEnd - pos
    }
    return out
  }

  private scheduleSegment(seg: Seg, whenBase: number): void {
    const eng = this.engine
    const project = eng.projectRef
    const anySolo = project.tracks.some((t) => t.solo)

    for (const track of project.tracks) {
      if (track.mute || (anySolo && !track.solo)) continue
      const g = eng.getGraph(track.id)
      if (!g) continue
      for (const clip of track.clips) {
        const clipEnd = clip.start + clip.duration
        if (clipEnd <= seg.start || clip.start >= seg.end) continue
        const s = Math.max(clip.start, seg.start)
        const e = Math.min(clipEnd, seg.end)
        const when = whenBase + (s - seg.start)
        const clipOffset = s - clip.start
        if (clip.type === 'audio') {
          this.scheduleAudio(track.id, clip, when, clipOffset, e - s)
        } else {
          this.scheduleMidi(track.id, clip, when, s, e)
        }
      }
    }

    if (eng.metronomeOn) {
      eng.scheduleMetronome(seg.start, seg.end, whenBase)
    }
  }

  private scheduleAudio(trackId: string, clip: AudioClip, when: number, clipOffset: number, dur: number): void {
    const eng = this.engine
    const buf = eng.getBuffer(clip.assetId)
    if (!buf) return
    const sourceOffset = clip.offset + clipOffset
    if (sourceOffset >= buf.duration || dur <= 0) return
    const actualDur = Math.min(dur, buf.duration - sourceOffset)
    if (actualDur <= 0.001) return

    const ctx = eng.ctx
    const src = ctx.createBufferSource()
    src.buffer = buf
    const g = ctx.createGain()
    g.gain.setValueAtTime(clip.gain, when)

    if (clip.fadeIn > 0 && clipOffset < clip.fadeIn) {
      g.gain.cancelScheduledValues(when)
      g.gain.setValueAtTime(0, when)
      g.gain.linearRampToValueAtTime(clip.gain, when + Math.min(clip.fadeIn - clipOffset, actualDur))
    }
    if (clip.fadeOut > 0) {
      const endInClip = clipOffset + actualDur
      const fadeStartInClip = clip.duration - clip.fadeOut
      if (endInClip > fadeStartInClip) {
        const fadeStartOff = Math.max(fadeStartInClip - clipOffset, 0)
        g.gain.linearRampToValueAtTime(0, when + Math.min(actualDur, fadeStartOff + clip.fadeOut))
      }
    }

    src.connect(g)
    const target = eng.getGraph(trackId)?.input
    if (!target) return
    g.connect(target)
    src.start(when, sourceOffset, actualDur)
    this.trackSources(trackId).add(src)
  }

  private scheduleMidi(trackId: string, clip: MidiClip, when: number, segStart: number, segEnd: number): void {
    const eng = this.engine
    const g = eng.getGraph(trackId)
    if (!g?.synth) return
    for (let i = 0; i < clip.notes.length; i++) {
      const note = clip.notes[i]
      const noteAbs = clip.start + note.time
      const noteAbsEnd = noteAbs + note.duration
      if (noteAbsEnd <= segStart || noteAbs >= segEnd) continue
      const start = Math.max(noteAbs, segStart)
      const end = Math.min(noteAbsEnd, segEnd)
      if (end <= start) continue
      const nWhen = when + (start - segStart)
      const nDur = end - start
      const key = `${clip.id}:${i}`
      g.synth.noteOn(nWhen, note.pitch, (note.velocity / 127) * clip.gain, key)
      g.synth.noteOff(nWhen + nDur, note.pitch, key)
    }
  }
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m
}
