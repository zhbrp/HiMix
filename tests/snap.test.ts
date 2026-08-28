import { describe, expect, it } from 'vitest'
import { snapValue, snapUp, snapDown, snapStepSeconds } from '../src/renderer/src/utils/snap'

describe('网格吸附', () => {
  it('1/16 步长', () => {
    // 120bpm：1/16 = 0.125s
    expect(snapStepSeconds(120, '1/16')).toBeCloseTo(0.125)
    expect(snapValue(0.2, 120, '1/16')).toBeCloseTo(0.25)
    expect(snapValue(0.12, 120, '1/16')).toBeCloseTo(0.125)
    expect(snapValue(0.061, 120, '1/16')).toBeCloseTo(0)
  })

  it('关闭吸附时原样返回', () => {
    expect(snapValue(0.137, 120, 'off')).toBe(0.137)
  })

  it('snapUp / snapDown', () => {
    expect(snapUp(0.2, 120, '1/16')).toBeCloseTo(0.25)
    expect(snapDown(0.2, 120, '1/16')).toBeCloseTo(0.125)
  })

  it('不同 BPM 步长', () => {
    expect(snapStepSeconds(60, '1/4')).toBeCloseTo(1)
    expect(snapStepSeconds(240, '1/4')).toBeCloseTo(0.25)
  })
})
