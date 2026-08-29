// 自动化包络：插值、节点操作（可单测）

import type { AutomationPoint, AutomationLane, Track } from '@shared/types'
import { FX_DEFS, FX_LABELS } from '@/audio/effects'

export const MAX_AUTOMATION_POINTS = 10000

export const AUTO_VOLUME = 'volume'
export const AUTO_PAN = 'pan'

export function fxParamId(fxId: string, key: string): string {
  return `fx:${fxId}:${key}`
}

export interface ParsedParamId {
  kind: 'volume' | 'pan' | 'fx'
  fxId?: string
  key?: string
}

export function parseParamId(paramId: string): ParsedParamId {
  if (paramId === AUTO_VOLUME) return { kind: 'volume' }
  if (paramId === AUTO_PAN) return { kind: 'pan' }
  const parts = paramId.split(':')
  if (parts.length === 3 && parts[0] === 'fx') {
    return { kind: 'fx', fxId: parts[1], key: parts[2] }
  }
  return { kind: 'volume' }
}

/** 线性插值；首点前取首点值（hold），末点后取末点值；空曲线返回 null */
export function interpolate(points: AutomationPoint[], time: number): number | null {
  if (points.length === 0) return null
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

function normalize(points: AutomationPoint[], max: number): AutomationPoint[] {
  const sorted = [...points].sort((a, b) => a.time - b.time)
  const merged: AutomationPoint[] = []
  for (const p of sorted) {
    const last = merged[merged.length - 1]
    if (last && Math.abs(last.value - p.value) < 1e-9) {
      last.time = p.time
    } else {
      merged.push({ time: p.time, value: p.value })
    }
  }
  if (merged.length > max) return merged.slice(merged.length - max)
  return merged
}

/** 在 time 处插入/替换节点（相近时间的旧节点被替换），返回排序去重后的新数组 */
export function upsertPoint(
  points: AutomationPoint[],
  time: number,
  value: number,
  max = MAX_AUTOMATION_POINTS
): AutomationPoint[] {
  const next = points.filter((p) => Math.abs(p.time - time) > 0.005)
  next.push({ time, value })
  return normalize(next, max)
}

/** 移动指定索引节点（拖拽场景），内部重新排序与去重 */
export function movePoint(
  points: AutomationPoint[],
  index: number,
  time: number,
  value: number,
  max = MAX_AUTOMATION_POINTS
): AutomationPoint[] {
  const next = points.map((p, i) => (i === index ? { time, value } : { ...p }))
  return normalize(next, max)
}

export function deletePoint(points: AutomationPoint[], index: number): AutomationPoint[] {
  return points.filter((_, i) => i !== index)
}

export function clearLane(lane: AutomationLane): AutomationLane {
  return { ...lane, points: [] }
}

/** 参数值域；fx 参数取自 FX_DEFS，找不到时返回 null（调用方按需钳制或跳过） */
export function paramRange(
  track: Track | null,
  paramId: string
): { min: number; max: number } | null {
  const parsed = parseParamId(paramId)
  if (parsed.kind === 'volume') return { min: 0, max: 1.5 }
  if (parsed.kind === 'pan') return { min: -1, max: 1 }
  if (parsed.kind === 'fx' && track) {
    const fx = track.effects.find((f) => f.id === parsed.fxId)
    if (fx) {
      const def = FX_DEFS[fx.type].params.find((p) => p.id === parsed.key)
      if (def) return { min: def.min, max: def.max }
    }
  }
  return null
}

/** 按值域钳制（无值域时原样返回） */
export function clampAutomationValue(track: Track | null, paramId: string, v: number): number {
  const range = paramRange(track, paramId)
  if (!range) return v
  return Math.min(range.max, Math.max(range.min, v))
}

/** 该轨道可自动化的参数候选列表 */
export function automationCandidates(track: Track): { id: string; label: string }[] {
  const list: { id: string; label: string }[] = [
    { id: AUTO_VOLUME, label: '音量' },
    { id: AUTO_PAN, label: '声像' }
  ]
  for (const fx of track.effects) {
    const def = FX_DEFS[fx.type]
    for (const p of def.params) {
      list.push({ id: fxParamId(fx.id, p.id), label: `${FX_LABELS[fx.type]} · ${p.label}` })
    }
  }
  return list
}

/** 查找并确保 lane 存在 */
export function ensureLane(lanes: AutomationLane[], paramId: string): AutomationLane {
  let lane = lanes.find((l) => l.paramId === paramId)
  if (!lane) {
    lane = { paramId, points: [] }
    lanes.push(lane)
  }
  return lane
}
