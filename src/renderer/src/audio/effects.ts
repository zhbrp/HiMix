// 效果器：节点构建与参数定义

import type { FxInstance, FxType } from '@shared/types'
import { createImpulse } from './impulse'
import { dbToLinear } from '@/utils/format'

export interface FxParamDef {
  id: string
  label: string
  min: number
  max: number
  step: number
  unit: string
  default: number
  log?: boolean
}

export interface FxDef {
  label: string
  params: FxParamDef[]
}

export const FX_TYPES: FxType[] = ['eq3', 'compressor', 'delay', 'reverb', 'distortion', 'filter']

export const FX_DEFS: Record<FxType, FxDef> = {
  eq3: {
    label: '三段 EQ',
    params: [
      { id: 'lowGain', label: '低频增益', min: -18, max: 18, step: 0.1, unit: 'dB', default: 0 },
      { id: 'lowFreq', label: '低频频率', min: 20, max: 800, step: 1, unit: 'Hz', default: 250, log: true },
      { id: 'midGain', label: '中频增益', min: -18, max: 18, step: 0.1, unit: 'dB', default: 0 },
      { id: 'midFreq', label: '中频频率', min: 100, max: 8000, step: 1, unit: 'Hz', default: 1200, log: true },
      { id: 'midQ', label: '中频 Q', min: 0.1, max: 12, step: 0.05, unit: '', default: 1 },
      { id: 'highGain', label: '高频增益', min: -18, max: 18, step: 0.1, unit: 'dB', default: 0 },
      { id: 'highFreq', label: '高频频率', min: 800, max: 16000, step: 1, unit: 'Hz', default: 6000, log: true }
    ]
  },
  compressor: {
    label: '压缩器',
    params: [
      { id: 'threshold', label: '阈值', min: -60, max: 0, step: 0.1, unit: 'dB', default: -18 },
      { id: 'ratio', label: '压缩比', min: 1, max: 20, step: 0.1, unit: ':1', default: 3 },
      { id: 'knee', label: '拐点', min: 0, max: 40, step: 0.1, unit: 'dB', default: 20 },
      { id: 'attack', label: '启动', min: 0.001, max: 1, step: 0.001, unit: 's', default: 0.01 },
      { id: 'release', label: '释放', min: 0.001, max: 1, step: 0.001, unit: 's', default: 0.2 },
      { id: 'makeup', label: '补偿增益', min: -12, max: 24, step: 0.1, unit: 'dB', default: 0 }
    ]
  },
  delay: {
    label: '延迟',
    params: [
      { id: 'time', label: '时间', min: 0.01, max: 2, step: 0.001, unit: 's', default: 0.375 },
      { id: 'feedback', label: '反馈', min: 0, max: 0.95, step: 0.01, unit: '', default: 0.35 },
      { id: 'tone', label: '音色', min: 200, max: 12000, step: 10, unit: 'Hz', default: 6000, log: true }
    ]
  },
  reverb: {
    label: '混响',
    params: [{ id: 'decay', label: '衰减', min: 0.1, max: 10, step: 0.05, unit: 's', default: 1.8 }]
  },
  distortion: {
    label: '失真',
    params: [
      { id: 'drive', label: '驱动', min: 1, max: 100, step: 0.1, unit: '', default: 8 },
      { id: 'output', label: '输出', min: -18, max: 18, step: 0.1, unit: 'dB', default: 0 }
    ]
  },
  filter: {
    label: '滤波器',
    params: [
      { id: 'cutoff', label: '截止频率', min: 20, max: 20000, step: 1, unit: 'Hz', default: 8000, log: true },
      { id: 'q', label: 'Q 值', min: 0.1, max: 18, step: 0.05, unit: '', default: 0.8 }
    ]
  }
}

export const FX_LABELS: Record<FxType, string> = Object.fromEntries(
  FX_TYPES.map((t) => [t, FX_DEFS[t].label])
) as Record<FxType, string>

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

function getParam(fx: FxInstance, id: string, def: number): number {
  const v = fx.params[id]
  return typeof v === 'number' && isFinite(v) ? v : def
}

export interface FxNodeGroup {
  input: AudioNode
  output: AudioNode
  /** 可就地自动化的 AudioParam 映射（paramKey -> AudioParam） */
  automation: Record<string, AudioParam>
  /** 就地更新参数与湿干比（不重建节点） */
  patch: (params: Record<string, number>, mix: number) => void
}

/** 单个效果节点（湿路径） */
function buildFxNode(ctx: BaseAudioContext, fx: FxInstance): FxNodeGroup {
  switch (fx.type) {
    case 'eq3': {
      const low = ctx.createBiquadFilter()
      low.type = 'lowshelf'
      low.frequency.value = getParam(fx, 'lowFreq', 250)
      low.gain.value = getParam(fx, 'lowGain', 0)
      const mid = ctx.createBiquadFilter()
      mid.type = 'peaking'
      mid.frequency.value = getParam(fx, 'midFreq', 1200)
      mid.Q.value = getParam(fx, 'midQ', 1)
      mid.gain.value = getParam(fx, 'midGain', 0)
      const high = ctx.createBiquadFilter()
      high.type = 'highshelf'
      high.frequency.value = getParam(fx, 'highFreq', 6000)
      high.gain.value = getParam(fx, 'highGain', 0)
      low.connect(mid)
      mid.connect(high)
      return {
        input: low,
        output: high,
        automation: {
          lowGain: low.gain,
          lowFreq: low.frequency,
          midGain: mid.gain,
          midFreq: mid.frequency,
          midQ: mid.Q,
          highGain: high.gain,
          highFreq: high.frequency
        },
        patch: (p) => {
          low.frequency.value = getParam({ ...fx, params: p }, 'lowFreq', 250)
          low.gain.value = getParam({ ...fx, params: p }, 'lowGain', 0)
          mid.frequency.value = getParam({ ...fx, params: p }, 'midFreq', 1200)
          mid.Q.value = getParam({ ...fx, params: p }, 'midQ', 1)
          mid.gain.value = getParam({ ...fx, params: p }, 'midGain', 0)
          high.frequency.value = getParam({ ...fx, params: p }, 'highFreq', 6000)
          high.gain.value = getParam({ ...fx, params: p }, 'highGain', 0)
        }
      }
    }
    case 'compressor': {
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = getParam(fx, 'threshold', -18)
      comp.ratio.value = getParam(fx, 'ratio', 3)
      comp.knee.value = getParam(fx, 'knee', 20)
      comp.attack.value = getParam(fx, 'attack', 0.01)
      comp.release.value = getParam(fx, 'release', 0.2)
      const makeup = ctx.createGain()
      makeup.gain.value = dbToLinear(getParam(fx, 'makeup', 0))
      comp.connect(makeup)
      return {
        input: comp,
        output: makeup,
        automation: {
          threshold: comp.threshold,
          ratio: comp.ratio,
          knee: comp.knee,
          attack: comp.attack,
          release: comp.release,
          makeup: makeup.gain
        },
        patch: (p) => {
          const params = { ...fx.params, ...p }
          comp.threshold.value = params.threshold ?? -18
          comp.ratio.value = params.ratio ?? 3
          comp.knee.value = params.knee ?? 20
          comp.attack.value = params.attack ?? 0.01
          comp.release.value = params.release ?? 0.2
          makeup.gain.value = dbToLinear(params.makeup ?? 0)
        }
      }
    }
    case 'delay': {
      const delay = ctx.createDelay(2)
      delay.delayTime.value = getParam(fx, 'time', 0.375)
      const feedback = ctx.createGain()
      feedback.gain.value = getParam(fx, 'feedback', 0.35)
      const tone = ctx.createBiquadFilter()
      tone.type = 'lowpass'
      tone.frequency.value = getParam(fx, 'tone', 6000)
      const input = ctx.createGain()
      input.connect(delay)
      input.connect(tone)
      delay.connect(feedback)
      feedback.connect(delay)
      delay.connect(tone)
      return {
        input,
        output: tone,
        automation: {
          time: delay.delayTime,
          feedback: feedback.gain,
          tone: tone.frequency
        },
        patch: (p) => {
          const params = { ...fx.params, ...p }
          delay.delayTime.value = params.time ?? 0.375
          feedback.gain.value = params.feedback ?? 0.35
          tone.frequency.value = params.tone ?? 6000
        }
      }
    }
    case 'reverb': {
      const conv = ctx.createConvolver()
      conv.buffer = createImpulse(ctx, getParam(fx, 'decay', 1.8), 2.2)
      return {
        input: conv,
        output: conv,
        automation: {},
        patch: (p) => {
          const params = { ...fx.params, ...p }
          const decay = params.decay ?? 1.8
          if (Math.abs(decay - getParam(fx, 'decay', 1.8)) > 0.001) {
            conv.buffer = createImpulse(ctx, decay, 2.2)
          }
        }
      }
    }
    case 'distortion': {
      const ws = ctx.createWaveShaper()
      ws.curve = makeDistortionCurve(getParam(fx, 'drive', 8))
      ws.oversample = '4x'
      const out = ctx.createGain()
      out.gain.value = dbToLinear(getParam(fx, 'output', 0))
      ws.connect(out)
      return {
        input: ws,
        output: out,
        automation: { output: out.gain },
        patch: (p) => {
          const params = { ...fx.params, ...p }
          ws.curve = makeDistortionCurve(params.drive ?? 8)
          out.gain.value = dbToLinear(params.output ?? 0)
        }
      }
    }
    case 'filter': {
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = getParam(fx, 'cutoff', 8000)
      f.Q.value = getParam(fx, 'q', 0.8)
      return {
        input: f,
        output: f,
        automation: { cutoff: f.frequency, q: f.Q },
        patch: (p) => {
          const params = { ...fx.params, ...p }
          f.frequency.value = params.cutoff ?? 8000
          f.Q.value = params.q ?? 0.8
        }
      }
    }
  }
}

function makeDistortionCurve(drive: number): Float32Array<ArrayBuffer> {
  const n = 4096
  const curve = new Float32Array(n)
  const k = Math.max(0.01, drive) * 1.5
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1
    curve[i] = Math.tanh(x * k) / Math.tanh(k)
  }
  return curve
}

/** 带湿/干混合的效果组 */
export function buildFxGroup(ctx: BaseAudioContext, fx: FxInstance): FxNodeGroup {
  const input = ctx.createGain()
  if (!fx.enabled) return { input, output: input, automation: {}, patch: () => undefined }

  const dry = ctx.createGain()
  const wet = ctx.createGain()
  const sum = ctx.createGain()
  const applyMix = (mix: number): void => {
    const m = clamp(mix, 0, 1)
    dry.gain.value = 1 - m
    wet.gain.value = m
  }
  applyMix(fx.mix)

  const node = buildFxNode(ctx, fx)
  input.connect(dry)
  dry.connect(sum)
  input.connect(node.input)
  node.output.connect(wet)
  wet.connect(sum)
  return {
    input,
    output: sum,
    automation: node.automation,
    patch: (params, mix) => {
      node.patch(params, mix)
      applyMix(mix)
    }
  }
}

/** 按顺序串联效果链，返回末端节点 */
export function applyFxChain(ctx: BaseAudioContext, fxList: FxInstance[], input: AudioNode): AudioNode {
  let node: AudioNode = input
  for (const fx of fxList) {
    const group = buildFxGroup(ctx, fx)
    node.connect(group.input)
    node = group.output
  }
  return node
}

/** 构建整条效果链，返回各组（可用于就地 patch） */
export function buildFxGroups(ctx: BaseAudioContext, fxList: FxInstance[]): FxNodeGroup[] {
  const groups: FxNodeGroup[] = []
  for (const fx of fxList) {
    groups.push(buildFxGroup(ctx, fx))
  }
  for (let i = 0; i + 1 < groups.length; i++) {
    groups[i].output.connect(groups[i + 1].input)
  }
  return groups
}

/** 效果链签名：结构（类型/开关/顺序）变化才需要重建节点图；参数变化走 patch */
export function fxSignature(list: FxInstance[]): string {
  return list.map((f) => `${f.type}:${f.enabled ? 1 : 0}`).join('|')
}
