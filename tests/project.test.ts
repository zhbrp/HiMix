import { describe, expect, it } from 'vitest'
import { createEmptyProject, cloneProject, uid, defaultInstrument } from '../src/shared/types'
import { fxSignature } from '../src/renderer/src/audio/effects'

describe('工程数据模型', () => {
  it('createEmptyProject 生成合法工程', () => {
    const p = createEmptyProject()
    expect(p.format).toBe('himix-project')
    expect(p.version).toBe(1)
    expect(p.tracks.length).toBe(1)
    expect(p.tracks[0].type).toBe('audio')
    expect(p.transport.bpm).toBe(120)
    expect(Object.keys(p.assets)).toHaveLength(0)
  })

  it('cloneProject 深拷贝', () => {
    const p = createEmptyProject()
    p.tracks[0].clips.push({
      id: 'x',
      type: 'audio',
      start: 1,
      duration: 2,
      offset: 0,
      gain: 1,
      fadeIn: 0,
      fadeOut: 0,
      assetId: 'a1'
    })
    const c = cloneProject(p)
    c.tracks[0].clips[0].start = 99
    expect(p.tracks[0].clips[0].start).toBe(1)
    expect(c.tracks[0].clips[0].start).toBe(99)
  })

  it('uid 唯一', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => uid()))
    expect(ids.size).toBe(1000)
  })

  it('defaultInstrument 含预设', () => {
    const inst = defaultInstrument()
    expect(inst.preset).toBe('synthLead')
    expect(inst.attack).toBeGreaterThan(0)
    expect(inst.release).toBeGreaterThan(0)
  })
})

describe('效果签名', () => {
  it('参数变化不改变签名（就地 patch），结构变化改变签名', () => {
    const fx: import('../src/shared/types').FxInstance = {
      id: '1',
      type: 'eq3',
      params: { lowGain: 0, lowFreq: 250 },
      mix: 1,
      enabled: true
    }
    const fx2: import('../src/shared/types').FxInstance = { ...fx, params: { lowGain: 3, lowFreq: 250 } }
    expect(fxSignature([fx])).toBe(fxSignature([fx2]))
    const fx3: import('../src/shared/types').FxInstance = { ...fx, enabled: false }
    expect(fxSignature([fx])).not.toBe(fxSignature([fx3]))
  })

  it('顺序变化改变签名', () => {
    const a: import('../src/shared/types').FxInstance = { id: '1', type: 'eq3', params: {}, mix: 1, enabled: true }
    const b: import('../src/shared/types').FxInstance = { id: '2', type: 'delay', params: { time: 1 }, mix: 1, enabled: true }
    expect(fxSignature([a, b])).not.toBe(fxSignature([b, a]))
  })
})
