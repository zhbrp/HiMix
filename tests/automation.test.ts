import { describe, expect, it } from 'vitest'
import {
  interpolate,
  upsertPoint,
  movePoint,
  deletePoint,
  clearLane,
  fxParamId,
  parseParamId,
  paramRange,
  clampAutomationValue,
  automationCandidates,
  ensureLane
} from '../src/renderer/src/utils/automation'
import type { Track } from '../src/shared/types'

const points = [
  { time: 1, value: 0 },
  { time: 2, value: 1 },
  { time: 4, value: 3 }
]

describe('自动化插值', () => {
  it('首点之前取首点值（hold）', () => {
    expect(interpolate(points, 0)).toBe(0)
    expect(interpolate(points, 1)).toBe(0)
  })

  it('段内线性插值', () => {
    expect(interpolate(points, 1.5)).toBeCloseTo(0.5)
    expect(interpolate(points, 3)).toBeCloseTo(2)
  })

  it('末点之后取末点值（hold）', () => {
    expect(interpolate(points, 5)).toBe(3)
    expect(interpolate(points, 4)).toBe(3)
  })

  it('空曲线返回 null', () => {
    expect(interpolate([], 1)).toBeNull()
  })
})

describe('节点操作', () => {
  it('upsert 插入并排序，替换相邻时间节点', () => {
    const r = upsertPoint([{ time: 1, value: 0 }, { time: 3, value: 2 }], 2, 1)
    expect(r).toEqual([
      { time: 1, value: 0 },
      { time: 2, value: 1 },
      { time: 3, value: 2 }
    ])
    const r2 = upsertPoint(r, 1.999, 5)
    // 原 time=2 的节点被替换：2.0 附近只剩新节点
    expect(r2).toHaveLength(3)
    const near = r2.filter((p) => Math.abs(p.time - 2) < 0.01)
    expect(near).toHaveLength(1)
    expect(near[0].value).toBe(5)
  })

  it('upsert 合并相邻同值节点', () => {
    const r = upsertPoint([{ time: 1, value: 0.5 }, { time: 2, value: 0.5 }], 3, 0.5)
    expect(r).toEqual([{ time: 3, value: 0.5 }])
  })

  it('upsert 超限截断', () => {
    let r: { time: number; value: number }[] = []
    for (let i = 0; i < 20; i++) r = upsertPoint(r, i, i, 10)
    expect(r.length).toBe(10)
    expect(r[0].time).toBe(10)
  })

  it('movePoint 移动并重排序', () => {
    const r = movePoint(points, 2, 0.5, 9)
    expect(r[0]).toEqual({ time: 0.5, value: 9 })
    expect(r).toHaveLength(3)
  })

  it('deletePoint / clearLane', () => {
    expect(deletePoint(points, 1)).toEqual([
      { time: 1, value: 0 },
      { time: 4, value: 3 }
    ])
    const lane = { paramId: 'volume', points }
    expect(clearLane(lane).points).toEqual([])
    expect(lane.points).toHaveLength(3) // 不改原对象
  })
})

describe('paramId 编码与值域', () => {
  const track: Track = {
    id: 't1',
    name: 't',
    type: 'audio',
    color: '#fff',
    mute: false,
    solo: false,
    armed: false,
    volume: 1,
    pan: 0,
    inputDeviceId: null,
    instrument: null,
    effects: [
      { id: 'e1', type: 'eq3', params: { lowGain: 0, lowFreq: 250 }, mix: 1, enabled: true }
    ],
    clips: [],
    automation: []
  }

  it('fxParamId / parseParamId', () => {
    expect(fxParamId('e1', 'lowGain')).toBe('fx:e1:lowGain')
    expect(parseParamId('volume').kind).toBe('volume')
    expect(parseParamId('pan').kind).toBe('pan')
    const p = parseParamId('fx:e1:lowGain')
    expect(p.kind).toBe('fx')
    expect(p.fxId).toBe('e1')
    expect(p.key).toBe('lowGain')
  })

  it('paramRange 与钳制', () => {
    expect(paramRange(track, 'volume')).toEqual({ min: 0, max: 1.5 })
    expect(paramRange(track, 'pan')).toEqual({ min: -1, max: 1 })
    expect(paramRange(track, 'fx:e1:lowGain')).toEqual({ min: -18, max: 18 })
    expect(clampAutomationValue(track, 'volume', 9)).toBe(1.5)
    expect(clampAutomationValue(track, 'fx:e1:lowGain', 100)).toBe(18)
    expect(paramRange(track, 'fx:missing:lowGain')).toBeNull()
  })

  it('automationCandidates 包含音量/声像与效果参数', () => {
    const c = automationCandidates(track)
    expect(c[0]).toEqual({ id: 'volume', label: '音量' })
    expect(c[1]).toEqual({ id: 'pan', label: '声像' })
    expect(c.some((x) => x.id === 'fx:e1:lowGain')).toBe(true)
  })

  it('ensureLane 复用或创建', () => {
    const lanes = [{ paramId: 'volume', points: [{ time: 0, value: 1 }] }]
    expect(ensureLane(lanes, 'volume')).toBe(lanes[0])
    const created = ensureLane(lanes, 'pan')
    expect(created).toEqual({ paramId: 'pan', points: [] })
    expect(lanes).toHaveLength(2)
  })
})
