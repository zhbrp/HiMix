// 离线渲染导出

import type { Project, AudioClip, MidiClip, InstrumentSettings } from '@shared/types'
import { defaultInstrument } from '@shared/types'
import { applyFxChain } from './effects'
import { Synth } from './synth'
import type { AudioEngine } from './engine'

export const EXPORT_SAMPLE_RATE = 44100

export function projectLength(project: Project): number {
  let max = 4
  for (const t of project.tracks) {
    for (const c of t.clips) {
      max = Math.max(max, c.start + c.duration)
    }
  }
  return max
}

export async function renderProjectToBuffer(project: Project, engine: AudioEngine): Promise<AudioBuffer | null> {
  const sr = EXPORT_SAMPLE_RATE
  const length = Math.ceil((projectLength(project) + 2) * sr)
  const ctx = new OfflineAudioContext(2, length, sr)

  const masterGain = ctx.createGain()
  masterGain.gain.value = project.master.volume
  const masterOut = applyFxChain(ctx, project.master.effects, masterGain)
  masterOut.connect(ctx.destination)

  const anySolo = project.tracks.some((t) => t.solo)

  for (const track of project.tracks) {
    if (track.mute || (anySolo && !track.solo)) continue
    const bus = ctx.createGain()
    const fxOut = applyFxChain(ctx, track.effects, bus)
    const pan = ctx.createStereoPanner()
    pan.pan.value = track.pan
    const vol = ctx.createGain()
    vol.gain.value = track.volume
    fxOut.connect(pan)
    pan.connect(vol)
    vol.connect(masterGain)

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

  try {
    return await ctx.startRendering()
  } catch {
    return null
  }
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
