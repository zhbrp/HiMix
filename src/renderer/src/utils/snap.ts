// 网格吸附工具

export type SnapDivision = '1/4' | '1/8' | '1/16' | '1/32' | 'off'

export const SNAP_DIVISIONS: SnapDivision[] = ['1/4', '1/8', '1/16', '1/32', 'off']

export const SNAP_LABELS: Record<SnapDivision, string> = {
  '1/4': '1/4',
  '1/8': '1/8',
  '1/16': '1/16',
  '1/32': '1/32',
  off: '关闭'
}

/** 每种吸附对应的拍数 */
export const SNAP_BEATS: Record<SnapDivision, number> = {
  '1/4': 1,
  '1/8': 0.5,
  '1/16': 0.25,
  '1/32': 0.125,
  off: 0
}

export function snapStepSeconds(bpm: number, division: SnapDivision): number {
  const beats = SNAP_BEATS[division]
  if (beats <= 0) return 0
  return (beats * 60) / bpm
}

export function snapValue(sec: number, bpm: number, division: SnapDivision): number {
  const step = snapStepSeconds(bpm, division)
  if (step <= 0) return sec
  return Math.round(sec / step) * step
}

export function snapUp(sec: number, bpm: number, division: SnapDivision): number {
  const step = snapStepSeconds(bpm, division)
  if (step <= 0) return sec
  return Math.ceil(sec / step) * step
}

export function snapDown(sec: number, bpm: number, division: SnapDivision): number {
  const step = snapStepSeconds(bpm, division)
  if (step <= 0) return sec
  return Math.floor(sec / step) * step
}
