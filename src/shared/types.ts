// HiMix 工程数据模型（主进程与渲染进程共享）

export const PROJECT_FORMAT = 'himix-project'
export const PROJECT_VERSION = 1

export interface TransportSettings {
  bpm: number
  /** [分子, 分母]，如 [4, 4] */
  timeSignature: [number, number]
  loopEnabled: boolean
  /** 循环区间（秒） */
  loopStart: number
  loopEnd: number
}

export interface MasterSettings {
  volume: number
  effects: FxInstance[]
  automation: AutomationLane[]
}

/** 自动化包络节点 */
export interface AutomationPoint {
  /** 绝对时间（秒） */
  time: number
  value: number
}

/** 自动化曲线：paramId = 'volume' | 'pan' | 'fx:<fxId>:<paramKey>' */
export interface AutomationLane {
  paramId: string
  points: AutomationPoint[]
}

export type FxType = 'eq3' | 'compressor' | 'delay' | 'reverb' | 'distortion' | 'filter'

export interface FxInstance {
  id: string
  type: FxType
  /** 效果参数（数值），具体含义由各效果器定义 */
  params: Record<string, number>
  /** 湿/干混合 0..1 */
  mix: number
  enabled: boolean
}

export interface InstrumentSettings {
  preset: string
  /** 主振荡器波形 */
  waveform: OscillatorType
  /** 第二振荡器波形 */
  osc2: OscillatorType
  /** 第二振荡器去谐（音分） */
  detune: number
  /** 第二振荡器混合比 0..1 */
  osc2Mix: number
  attack: number
  decay: number
  sustain: number
  release: number
  filterType: BiquadFilterType
  filterCutoff: number
  filterRes: number
  /** 滤波包络量 0..1 */
  filterEnv: number
  volume: number
}

export interface Note {
  /** MIDI 音高 0..127，60 = C4 */
  pitch: number
  /** 相对剪辑起点的秒数 */
  time: number
  duration: number
  /** 力度 0..127 */
  velocity: number
}

export interface ClipBase {
  id: string
  /** 在时间线上的起点（秒） */
  start: number
  /** 时长（秒） */
  duration: number
  /** 素材内偏移（秒），音频剪辑有效 */
  offset: number
  /** 剪辑增益 0..2 */
  gain: number
  color?: string
}

export interface AudioClip extends ClipBase {
  type: 'audio'
  assetId: string
  fadeIn: number
  fadeOut: number
}

export interface MidiClip extends ClipBase {
  type: 'midi'
  notes: Note[]
}

export type Clip = AudioClip | MidiClip

export interface Track {
  id: string
  name: string
  type: 'audio' | 'midi'
  color: string
  mute: boolean
  solo: boolean
  /** 录音预备 */
  armed: boolean
  /** 0..1.5 */
  volume: number
  /** -1..1 */
  pan: number
  inputDeviceId: string | null
  instrument: InstrumentSettings | null
  effects: FxInstance[]
  clips: Clip[]
  automation: AutomationLane[]
}

export interface AssetMeta {
  id: string
  fileName: string
  ext: string
  duration: number
  size: number
  channels: number
  sampleRate: number
  /** 波形峰值 [min,max] 交错，用于渲染 */
  peaks: number[]
}

export interface Project {
  format: typeof PROJECT_FORMAT
  version: number
  name: string
  transport: TransportSettings
  master: MasterSettings
  tracks: Track[]
  assets: Record<string, AssetMeta>
}

export function createEmptyProject(name = '未命名工程'): Project {
  const track: Track = {
    id: uid(),
    name: '轨道 1',
    type: 'audio',
    color: '#3b82f6',
    mute: false,
    solo: false,
    armed: false,
    volume: 1,
    pan: 0,
    inputDeviceId: null,
    instrument: null,
    effects: [],
    clips: [],
    automation: []
  }
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    name,
    transport: {
      bpm: 120,
      timeSignature: [4, 4],
      loopEnabled: false,
      loopStart: 0,
      loopEnd: 8
    },
    master: { volume: 1, effects: [], automation: [] },
    tracks: [track],
    assets: {}
  }
}

let idCounter = 0
export function uid(): string {
  idCounter = (idCounter + 1) % 0xffff
  return (
    Date.now().toString(36) +
    '-' +
    Math.random().toString(36).slice(2, 8) +
    '-' +
    idCounter.toString(36)
  )
}

export function cloneProject(p: Project): Project {
  return JSON.parse(JSON.stringify(p)) as Project
}

export function defaultInstrument(): InstrumentSettings {
  return {
    preset: 'synthLead',
    waveform: 'sawtooth',
    osc2: 'square',
    detune: 7,
    osc2Mix: 0.35,
    attack: 0.01,
    decay: 0.18,
    sustain: 0.6,
    release: 0.22,
    filterType: 'lowpass',
    filterCutoff: 5200,
    filterRes: 0.8,
    filterEnv: 0.25,
    volume: 0.85
  }
}

export const INSTRUMENT_PRESETS: { name: string; label: string; patch: Partial<InstrumentSettings> }[] = [
  { name: 'synthLead', label: '合成主音', patch: { waveform: 'sawtooth', osc2: 'square', osc2Mix: 0.35, detune: 7, attack: 0.01, decay: 0.18, sustain: 0.6, release: 0.22, filterType: 'lowpass', filterCutoff: 5200, filterRes: 0.8, filterEnv: 0.25 } },
  { name: 'pianoish', label: '钢琴感', patch: { waveform: 'triangle', osc2: 'triangle', osc2Mix: 0.5, detune: 4, attack: 0.002, decay: 1.2, sustain: 0.0, release: 0.35, filterType: 'lowpass', filterCutoff: 9000, filterRes: 0.3, filterEnv: 0.1 } },
  { name: 'bass', label: '贝斯', patch: { waveform: 'sine', osc2: 'sawtooth', osc2Mix: 0.15, detune: 6, attack: 0.004, decay: 0.12, sustain: 0.8, release: 0.08, filterType: 'lowpass', filterCutoff: 900, filterRes: 1.2, filterEnv: 0.3 } },
  { name: 'pad', label: '铺垫', patch: { waveform: 'sawtooth', osc2: 'sawtooth', osc2Mix: 0.6, detune: 12, attack: 0.6, decay: 0.8, sustain: 0.85, release: 1.2, filterType: 'lowpass', filterCutoff: 2600, filterRes: 0.6, filterEnv: 0.5 } },
  { name: 'pluck', label: '弹拨', patch: { waveform: 'square', osc2: 'square', osc2Mix: 0.2, detune: 5, attack: 0.002, decay: 0.5, sustain: 0.0, release: 0.15, filterType: 'lowpass', filterCutoff: 4000, filterRes: 1.5, filterEnv: 0.4 } }
]
