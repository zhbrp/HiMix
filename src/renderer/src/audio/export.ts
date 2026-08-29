// 离线渲染导出

import type { Project, AudioClip, MidiClip, InstrumentSettings, AutomationLane } from '@shared/types'
import { defaultInstrument } from '@shared/types'
import { buildFxGroups, type FxNodeGroup } from './effects'
import { Synth } from './synth'
import type { AudioEngine } from './engine'
import { parseParamId } from '@/utils/automation'

export const EXPORT_SAMPLE_RATE = 44100

/** 导出时自动化曲线的采样步长（秒）——离线渲染逐点 setValueAtTime 近似插值 */
const AUTOMATION_STEP = 0.01

export function projectLength(project: Project): number {
  let max = 4
  for (const t of project.tracks) {
    for (const c of t.clips) {
      max = Math.max(max, c.start + c.duration)
    }
    for (const lane of t.automation) {
      for (const p of lane.points) {
        max = Math.max(max, p.time + 1)
      }
    }
  }
  return max
}

export async function renderProjectToBuffer(project: Project, engine: AudioEngine): Promise<AudioBuffer | null> {
  const sr = EXPORT_SAMPLE_RATE
  const length = Math.ceil((projectLength(project) + 2) * sr)
  const ctx = new OfflineAudioContext(2, length, sr)
  const renderLen = length / sr

  const masterGain = ctx.createGain()
  masterGain.gain.value = project.master.volume
  const masterGroups = buildFxGroups(ctx, project.master.effects)
  if (masterGroups.length === 0) {
    masterGain.connect(ctx.destination)
  } else {
    masterGain.connect(masterGroups[0].input)
    masterGroups[masterGroups.length - 1].output.connect(ctx.destination)
  }

  const anySolo = project.tracks.some((t) => t.solo)

  for (const track of project.tracks) {
    if (track.mute || (anySolo && !track.solo)) continue
    const bus = ctx.createGain()
    const groups = buildFxGroups(ctx, track.effects)
    const pan = ctx.createStereoPanner()
    pan.pan.value = track.pan
    const vol = ctx.createGain()
    vol.gain.value = track.volume

    let fxTail: AudioNode = bus
    if (groups.length > 0) {
      bus.connect(groups[0].input)
      fxTail = groups[groups.length - 1].output
    }
    fxTail.connect(pan)
    pan.connect(vol)
    vol.connect(masterGain)

    // 自动化曲线（覆盖静态值）
    const fxMap = new Map<string, FxNodeGroup>()
    track.effects.forEach((fx, i) => {
      const grp = groups[i]
      if (grp) fxMap.set(fx.id, grp)
    })
    scheduleLaneAutomation(ctx, track.automation, renderLen, {
      volume: vol.gain,
      pan: pan.pan,
      fx: fxMap
    })

    const synth =
      track.type === 'midi'
        ? new Synth(ctx, track.instrument ?? (defaultInstrument() as InstrumentSettings), bus)
        : null

    for (const clip of track.clips) {
      if (clip.type === 'audio') {
        scheduleAudioExport(ctx, clip, bus, engine)
      } else if (synth) {
        scheduleMidiExport(synth, clip)
      }
    }
  }

  // 主输出自动化
  const masterFxMap = new Map<string, FxNodeGroup>()
  project.master.effects.forEach((fx, i) => {
    const grp = masterGroups[i]
    if (grp) masterFxMap.set(fx.id, grp)
  })
  scheduleLaneAutomation(ctx, project.master.automation, renderLen, {
    volume: masterGain.gain,
    pan: null,
    fx: masterFxMap
  })

  try {
    return await ctx.startRendering()
  } catch {
    return null
  }
}

interface LaneTargets {
  volume: AudioParam | null
  pan: AudioParam | null
  fx: Map<string, FxNodeGroup>
}

/** 按曲线逐点采样调度（setValueAtTime，兼容 a-rate 与 k-rate 参数） */
function scheduleLaneAutomation(
  ctx: OfflineAudioContext,
  lanes: AutomationLane[],
  renderLen: number,
  targets: LaneTargets
): void {
  for (const lane of lanes) {
    if (lane.points.length === 0) continue
    const parsed = parseParamId(lane.paramId)
    let target: AudioParam | null = null
    if (parsed.kind === 'volume') target = targets.volume
    else if (parsed.kind === 'pan') target = targets.pan
    else if (parsed.kind === 'fx') {
      const grp = targets.fx.get(parsed.fxId ?? '')
      target = (grp && parsed.key && grp.automation[parsed.key]) || null
    }
    if (!target) continue

    const points = lane.points
    const end = Math.min(renderLen, points[points.length - 1].time)
    // 首点前 hold
    target.setValueAtTime(points[0].value, 0)
    let t = 0
    while (t < end) {
      const v = interpolateExport(points, t)
      target.setValueAtTime(v, t)
      t += AUTOMATION_STEP
    }
    // 末点后 hold
    target.setValueAtTime(points[points.length - 1].value, Math.max(end, 0))
    void ctx
  }
}

function interpolateExport(points: { time: number; value: number }[], time: number): number {
  if (time <= points[0].time) return points[0].value
  const last = points[points.length - 1]
  if (time >= last.time) return last.value
  let lo = 0
  let hi = points.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (points[mid].time <= time) lo = mid
    else hi = mid
  }
  const p0 = points[lo]
  const p1 = points[hi]
  const span = p1.time - p0.time
  const t = span > 0 ? (time - p0.time) / span : 0
  return p0.value + (p1.value - p0.value) * t
}

function scheduleAudioExport(ctx: OfflineAudioContext, clip: AudioClip, bus: GainNode, engine: AudioEngine): void {
  const buf = engine.getBuffer(clip.assetId)
  if (!buf) return
  const src = ctx.createBufferSource()
  src.buffer = buf
  const g = ctx.createGain()
  g.gain.setValueAtTime(clip.gain, clip.start)
  if (clip.fadeIn > 0) {
    g.gain.setValueAtTime(0, clip.start)
    g.gain.linearRampToValueAtTime(clip.gain, clip.start + clip.fadeIn)
  }
  if (clip.fadeOut > 0) {
    g.gain.setValueAtTime(clip.gain, clip.start + clip.duration - clip.fadeOut)
    g.gain.linearRampToValueAtTime(0, clip.start + clip.duration)
  }
  src.connect(g)
  g.connect(bus)
  src.start(clip.start, clip.offset, clip.duration)
}

function scheduleMidiExport(synth: Synth, clip: MidiClip): void {
  for (let i = 0; i < clip.notes.length; i++) {
    const note = clip.notes[i]
    const t = clip.start + note.time
    synth.noteOn(t, note.pitch, (note.velocity / 127) * clip.gain, `${clip.id}:${i}`)
    synth.noteOff(t + note.duration, note.pitch, `${clip.id}:${i}`)
  }
}
