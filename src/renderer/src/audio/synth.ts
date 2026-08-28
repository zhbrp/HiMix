// 虚拟乐器：复音振荡器合成器（ADSR + 滤波包络）

import type { InstrumentSettings } from '@shared/types'
import { midiToFreq } from '@/utils/time'

interface Voice {
  key: string
  osc1: OscillatorNode
  osc2: OscillatorNode
  amp: GainNode
  when: number
  peak: number
  release: number
}

export class Synth {
  settings: InstrumentSettings
  private voices = new Map<string, Voice>()

  constructor(
    private ctx: BaseAudioContext,
    settings: InstrumentSettings,
    private output: AudioNode
  ) {
    this.settings = settings
  }

  setSettings(s: InstrumentSettings): void {
    this.settings = s
  }

  noteOn(when: number, pitch: number, velocity: number, key: string): void {
    const s = this.settings
    const freq = midiToFreq(pitch)
    const peak = Math.min(1, Math.max(0.0001, velocity)) * Math.max(0, s.volume)

    const osc1 = this.ctx.createOscillator()
    osc1.type = s.waveform
    osc1.frequency.value = freq
    const osc2 = this.ctx.createOscillator()
    osc2.type = s.osc2
    osc2.frequency.value = freq
    osc2.detune.value = s.detune
    const mix = this.ctx.createGain()
    mix.gain.value = Math.min(1, Math.max(0, s.osc2Mix))

    const filter = this.ctx.createBiquadFilter()
    filter.type = s.filterType
    filter.frequency.value = Math.min(20000, Math.max(20, s.filterCutoff))
    filter.Q.value = s.filterRes

    const amp = this.ctx.createGain()
    amp.gain.value = 0

    osc1.connect(filter)
    osc2.connect(mix)
    mix.connect(filter)
    filter.connect(amp)
    amp.connect(this.output)

    const attack = Math.max(0.001, s.attack)
    const decay = Math.max(0.01, s.decay)

    amp.gain.setValueAtTime(0.0001, when)
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + attack)
    amp.gain.setTargetAtTime(Math.max(0.0002, peak * s.sustain), when + attack + decay, decay / 4 + 0.005)

    if (s.filterEnv > 0.001) {
      const base = Math.min(20000, Math.max(20, s.filterCutoff))
      const envTarget = Math.min(20000, base * (1 + s.filterEnv * 7))
      filter.frequency.setValueAtTime(base, when)
      filter.frequency.exponentialRampToValueAtTime(envTarget, when + attack)
      filter.frequency.setTargetAtTime(base, when + attack + decay, decay / 4 + 0.005)
    }

    osc1.start(when)
    osc2.start(when)
    this.voices.set(key, { key, osc1, osc2, amp, when, peak, release: Math.max(0.01, s.release) })
  }

  noteOff(when: number, _pitch: number, key: string): void {
    const v = this.voices.get(key)
    if (!v) return
    this.releaseVoice(v, when)
    this.voices.delete(key)
  }

  killAll(): void {
    const now = this.ctx.currentTime
    for (const v of [...this.voices.values()]) {
      this.releaseVoice(v, now)
    }
    this.voices.clear()
  }

  private releaseVoice(v: Voice, when: number): void {
    try {
      v.amp.gain.cancelScheduledValues(Math.max(when, v.when + 0.001))
      v.amp.gain.setTargetAtTime(0.0001, Math.max(when, v.when + 0.001), v.release / 3)
      const stop = Math.max(when, v.when + 0.001) + v.release * 2 + 0.05
      v.osc1.stop(stop)
      v.osc2.stop(stop)
    } catch {
      // 已停止的节点忽略
    }
  }

  dispose(): void {
    this.killAll()
  }
}
