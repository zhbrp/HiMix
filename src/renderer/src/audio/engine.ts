// 音频引擎：AudioContext 管理、轨道总线图、播放状态、电平表

import type { Project, Track, InstrumentSettings, AutomationLane } from '@shared/types'
import { defaultInstrument } from '@shared/types'
import { buildFxGroups, fxSignature, type FxNodeGroup } from './effects'
import { Synth } from './synth'
import { Metronome } from './metronome'
import { Scheduler } from './scheduler'
import { useMeterStore } from '@/state/meterStore'
import { interpolate, paramRange } from '@/utils/automation'

interface TrackGraph {
  trackId: string
  trackType: 'audio' | 'midi'
  input: GainNode
  chainIn: GainNode
  chainOut: GainNode
  pan: StereoPannerNode
  vol: GainNode
  out: GainNode
  meter: AnalyserNode
  fxSig: string
  fxGroups: FxNodeGroup[]
  synth: Synth | null
}

export interface LoopInfo {
  enabled: boolean
  start: number
  end: number
}

export class AudioEngine {
  readonly ctx: AudioContext
  private masterGain: GainNode
  private masterChainIn: GainNode
  private masterChainOut: GainNode
  private masterMeter: AnalyserNode
  private masterFxSig = ''
  private masterFxGroups: FxNodeGroup[] = []
  private graphs = new Map<string, TrackGraph>()
  private buffers = new Map<string, AudioBuffer>()
  private scheduler: Scheduler
  private metronome: Metronome

  private _playing = false
  private _position = 0
  private _anchorPos = 0
  private _anchorTime = 0
  private loop: LoopInfo = { enabled: false, start: 0, end: 8 }
  private bpm = 120
  private ts: [number, number] = [4, 4]
  private _metronomeOn = false

  /** 自动化参数 setter 注册表：ref(trackId|'master') -> paramId -> setter */
  private autoSetters = new Map<string, Map<string, (v: number) => void>>()

  /** 当前工程引用（调度器使用） */
  projectRef: Project

  constructor(project: Project) {
    this.projectRef = project
    this.ctx = new AudioContext({ latencyHint: 'interactive' })
    this.masterGain = this.ctx.createGain()
    this.masterChainIn = this.ctx.createGain()
    this.masterChainOut = this.ctx.createGain()
    this.masterMeter = this.ctx.createAnalyser()
    this.masterMeter.fftSize = 256

    this.masterGain.connect(this.masterChainIn)
    this.masterChainOut.connect(this.masterMeter)
    this.masterMeter.connect(this.ctx.destination)

    this.scheduler = new Scheduler(this)
    this.metronome = new Metronome(this.ctx, this.masterGain)
  }

  get playing(): boolean {
    return this._playing
  }

  get position(): number {
    if (!this._playing) return this._position
    let pos = this._anchorPos + (this.ctx.currentTime - this._anchorTime)
    const { enabled, start, end } = this.loop
    if (enabled && end > start) {
      const len = end - start
      if (pos >= end) pos = start + mod(pos - start, len)
      else if (pos < start) pos = end - mod(start - pos, len)
    }
    return pos
  }

  get loopInfo(): LoopInfo {
    return this.loop
  }

  get bpmValue(): number {
    return this.bpm
  }

  get timeSignature(): [number, number] {
    return this.ts
  }

  get metronomeOn(): boolean {
    return this._metronomeOn
  }

  setMetronome(on: boolean): void {
    this._metronomeOn = on
  }

  async resume(): Promise<void> {
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume()
      } catch {
        // 忽略
      }
    }
  }

  play(): void {
    if (this._playing) return
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined)
    }
    this._playing = true
    this._anchorPos = this.position
    this._anchorTime = this.ctx.currentTime
    this.scheduler.start()
  }

  stop(): void {
    if (!this._playing) return
    this._playing = false
    this._position = this.position
    this.scheduler.stop()
  }

  seek(pos: number): void {
    this._position = Math.max(0, pos)
    if (this._playing) {
      this._anchorPos = this._position
      this._anchorTime = this.ctx.currentTime
    }
    this.scheduler.reset()
    this.applyAutomation(this.position)
  }

  togglePlay(): boolean {
    if (this._playing) this.stop()
    else this.play()
    return this._playing
  }

  // ---------- 缓冲缓存 ----------
  setBuffer(id: string, buf: AudioBuffer): void {
    this.buffers.set(id, buf)
  }

  getBuffer(id: string): AudioBuffer | undefined {
    return this.buffers.get(id)
  }

  hasBuffer(id: string): boolean {
    return this.buffers.has(id)
  }

  deleteBuffer(id: string): void {
    this.buffers.delete(id)
  }

  getGraph(trackId: string): TrackGraph | undefined {
    return this.graphs.get(trackId)
  }

  // ---------- 工程图同步 ----------
  syncProject(project: Project): void {
    this.projectRef = project
    this.bpm = project.transport.bpm
    this.ts = project.transport.timeSignature
    this.loop = {
      enabled: project.transport.loopEnabled,
      start: project.transport.loopStart,
      end: project.transport.loopEnd
    }
    this.masterGain.gain.value = project.master.volume

    // 主通道效果链
    const masterSig = fxSignature(project.master.effects)
    if (masterSig !== this.masterFxSig) {
      this.masterChainIn.disconnect()
      const groups = buildFxGroups(this.ctx, project.master.effects)
      if (groups.length === 0) {
        this.masterChainIn.connect(this.masterChainOut)
      } else {
        this.masterChainIn.connect(groups[0].input)
        groups[groups.length - 1].output.connect(this.masterChainOut)
      }
      this.masterFxGroups = groups
      this.masterFxSig = masterSig
    } else {
      for (let i = 0; i < project.master.effects.length; i++) {
        const grp = this.masterFxGroups[i]
        if (grp) grp.patch(project.master.effects[i].params, project.master.effects[i].mix)
      }
    }

    const seen = new Set<string>()
    for (const track of project.tracks) {
      seen.add(track.id)
      let g = this.graphs.get(track.id)
      if (!g) {
        g = this.createTrackGraph(track)
        this.graphs.set(track.id, g)
      }
      this.syncTrack(g, track)
    }

    for (const id of [...this.graphs.keys()]) {
      if (!seen.has(id)) {
        this.scheduler.cancelTrackSources(id)
        this.disposeTrackGraph(this.graphs.get(id)!)
        this.graphs.delete(id)
      }
    }

    this.updateGates(project)
    this.rebuildAutoSetters(project)
    this.applyAutomation(this.position)
  }

  // ---------- 自动化 ----------

  /** 构建参数 setter 注册表（syncProject 后调用，成本低） */
  private rebuildAutoSetters(project: Project): void {
    const setters = new Map<string, Map<string, (v: number) => void>>()

    // 主输出
    const masterMap = new Map<string, (v: number) => void>()
    masterMap.set('volume', (v) => {
      this.masterGain.gain.setTargetAtTime(clamp(v, 0, 1.5), this.ctx.currentTime, 0.02)
    })
    project.master.effects.forEach((fx, i) => {
      const grp = this.masterFxGroups[i]
      if (!grp) return
      for (const key of Object.keys(grp.automation)) {
        masterMap.set(`fx:${fx.id}:${key}`, (v) => {
          const f = this.projectRef.master.effects.find((x) => x.id === fx.id)
          const g = this.masterFxGroups[this.projectRef.master.effects.indexOf(f!)]
          if (g && f) g.patch({ ...f.params, [key]: v }, f.mix)
        })
      }
    })
    setters.set('master', masterMap)

    // 各轨道
    for (const track of project.tracks) {
      const map = new Map<string, (v: number) => void>()
      const g = this.graphs.get(track.id)
      if (!g) continue
      map.set('volume', (v) => {
        g.vol.gain.setTargetAtTime(clamp(v, 0, 1.5), this.ctx.currentTime, 0.02)
      })
      map.set('pan', (v) => {
        g.pan.pan.setTargetAtTime(clamp(v, -1, 1), this.ctx.currentTime, 0.02)
      })
      track.effects.forEach((fx, i) => {
        const grp = g.fxGroups[i]
        if (!grp) return
        for (const key of Object.keys(grp.automation)) {
          map.set(`fx:${fx.id}:${key}`, (v) => {
            const trackRef = this.projectRef.tracks.find((t) => t.id === track.id)
            const graph = trackRef ? this.graphs.get(track.id) : undefined
            const idx = trackRef?.effects.findIndex((f) => f.id === fx.id) ?? -1
            const f = trackRef?.effects[idx]
            const group = graph?.fxGroups[idx]
            if (group && f) group.patch({ ...f.params, [key]: v }, f.mix)
          })
        }
      })
      setters.set(track.id, map)
    }

    this.autoSetters = setters
  }

  /** 按当前播放位置应用所有自动化曲线（控制速率，scheduler tick 与 seek 时调用） */
  applyAutomation(position: number): void {
    const project = this.projectRef
    this.applyLaneAutomation('master', project.master.automation, position, null)
    for (const track of project.tracks) {
      this.applyLaneAutomation(track.id, track.automation, position, track)
    }
  }

  private applyLaneAutomation(
    ref: string,
    lanes: AutomationLane[],
    position: number,
    track: Track | null
  ): void {
    const setters = this.autoSetters.get(ref)
    if (!setters) return
    for (const lane of lanes) {
      if (lane.points.length === 0) continue
      const v = interpolate(lane.points, position)
      if (v === null) continue
      const setter = setters.get(lane.paramId)
      if (setter) setter(clampParam(lane.paramId, track, v))
    }
  }

  private createTrackGraph(track: Track): TrackGraph {
    const ctx = this.ctx
    const input = ctx.createGain()
    const chainIn = ctx.createGain()
    const chainOut = ctx.createGain()
    const pan = ctx.createStereoPanner()
    pan.pan.value = track.pan
    const vol = ctx.createGain()
    vol.gain.value = track.volume
    const out = ctx.createGain()
    out.gain.value = 1
    const meter = ctx.createAnalyser()
    meter.fftSize = 256

    input.connect(chainIn)
    chainOut.connect(pan)
    pan.connect(vol)
    vol.connect(out)
    out.connect(meter)
    meter.connect(this.masterGain)

    const synth =
      track.type === 'midi'
        ? new Synth(ctx, track.instrument ?? defaultInstrument(), input)
        : null

    const g: TrackGraph = {
      trackId: track.id,
      trackType: track.type,
      input,
      chainIn,
      chainOut,
      pan,
      vol,
      out,
      meter,
      fxSig: '',
      fxGroups: [],
      synth
    }
    this.rebuildFxChain(g, track)
    return g
  }

  private rebuildFxChain(g: TrackGraph, track: Track): void {
    g.chainIn.disconnect()
    const groups = buildFxGroups(this.ctx, track.effects)
    if (groups.length === 0) {
      g.chainIn.connect(g.chainOut)
    } else {
      g.chainIn.connect(groups[0].input)
      groups[groups.length - 1].output.connect(g.chainOut)
    }
    g.fxGroups = groups
    g.fxSig = fxSignature(track.effects)
  }

  private syncTrack(g: TrackGraph, track: Track): void {
    const sig = fxSignature(track.effects)
    if (sig !== g.fxSig) {
      this.rebuildFxChain(g, track)
    } else {
      for (let i = 0; i < track.effects.length; i++) {
        const grp = g.fxGroups[i]
        if (grp) grp.patch(track.effects[i].params, track.effects[i].mix)
      }
    }
    g.pan.pan.value = track.pan
    g.vol.gain.value = track.volume
    if (g.synth) {
      g.synth.setSettings(track.instrument ?? defaultInstrument())
    }
  }

  private disposeTrackGraph(g: TrackGraph): void {
    if (g.synth) g.synth.dispose()
    try {
      g.input.disconnect()
      g.chainIn.disconnect()
      g.chainOut.disconnect()
      g.pan.disconnect()
      g.vol.disconnect()
      g.out.disconnect()
      g.meter.disconnect()
    } catch {
      // 忽略
    }
  }

  private updateGates(project: Project): void {
    const anySolo = project.tracks.some((t) => t.solo)
    for (const track of project.tracks) {
      const g = this.graphs.get(track.id)
      if (!g) continue
      const audible = anySolo ? track.solo : !track.mute
      g.out.gain.setTargetAtTime(audible ? 1 : 0, this.ctx.currentTime, 0.01)
    }
  }

  // ---------- 电平表 ----------
  updateMeters(): void {
    for (const [id, g] of this.graphs) {
      useMeterStore.getState().setTrack(id, readPeak(g.meter))
    }
    useMeterStore.getState().setMaster(readPeak(this.masterMeter))
  }

  // ---------- 节拍器 ----------
  scheduleMetronome(from: number, to: number, whenBase: number): void {
    this.metronome.schedule(from, to, whenBase, this.bpm, this.ts)
  }

  dispose(): void {
    this.scheduler.stop()
    for (const id of [...this.graphs.keys()]) {
      this.disposeTrackGraph(this.graphs.get(id)!)
    }
    this.graphs.clear()
    void this.ctx.close()
  }
}

function readPeak(analyser: AnalyserNode): number {
  const buf = new Uint8Array(analyser.fftSize)
  analyser.getByteTimeDomainData(buf)
  let max = 0
  for (let i = 0; i < buf.length; i++) {
    const v = Math.abs(buf[i] - 128) / 128
    if (v > max) max = v
  }
  return max
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

function clampParam(paramId: string, track: Track | null, v: number): number {
  const range = paramRange(track, paramId)
  if (!range) return v
  return Math.min(range.max, Math.max(range.min, v))
}
