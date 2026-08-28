import { describe, expect, it } from 'vitest'
import { beatToSecond, secondToBeat, secondToBarsBeats, formatBarsBeats, midiToFreq, clamp } from '../src/renderer/src/utils/time'

describe('时间换算', () => {
  it('beatToSecond / secondToBeat 互逆', () => {
    expect(beatToSecond(1, 120)).toBeCloseTo(0.5)
    expect(beatToSecond(4, 60)).toBeCloseTo(4)
    expect(secondToBeat(0.5, 120)).toBeCloseTo(1)
    expect(secondToBeat(beatToSecond(3, 90), 90)).toBeCloseTo(3)
  })

  it('秒 -> 小节:拍:刻度', () => {
    // 120bpm 4/4：每小节 2 秒
    expect(secondToBarsBeats(0, 120, [4, 4])).toEqual({ bars: 0, beat: 0, tick: 0 })
    const r1 = secondToBarsBeats(2, 120, [4, 4])
    expect(r1.bars).toBe(1)
    expect(r1.beat).toBe(0)
    // 2.25s = 4.5 拍 → 第 2 小节第 1 拍半（240 刻度）
    const r2 = secondToBarsBeats(2.25, 120, [4, 4])
    expect(r2.bars).toBe(1)
    expect(r2.beat).toBe(0)
    expect(r2.tick).toBe(240)
    expect(secondToBarsBeats(-1, 120, [4, 4]).bars).toBe(0)
  })

  it('formatBarsBeats 格式', () => {
    expect(formatBarsBeats(0, 120, [4, 4])).toBe('001:01:000')
    expect(formatBarsBeats(2, 120, [4, 4])).toBe('002:01:000')
  })

  it('midiToFreq', () => {
    expect(midiToFreq(69)).toBeCloseTo(440)
    expect(midiToFreq(60)).toBeCloseTo(261.63, 1)
  })

  it('clamp', () => {
    expect(clamp(5, 0, 10)).toBe(5)
    expect(clamp(-1, 0, 10)).toBe(0)
    expect(clamp(11, 0, 10)).toBe(10)
  })
})
