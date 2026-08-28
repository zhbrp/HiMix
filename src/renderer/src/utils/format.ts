// 电平 / 增益换算与展示格式

export function linearToDb(v: number): number {
  if (v <= 0.0001) return -Infinity
  return 20 * Math.log10(v)
}

export function dbToLinear(db: number): number {
  return Math.pow(10, db / 20)
}

export function formatDb(v: number): string {
  const db = linearToDb(v)
  if (!isFinite(db)) return '-∞ dB'
  return `${db.toFixed(1)} dB`
}

/** 推子位置(0..1) <-> 线性音量：-60dB..+6dB */
export function faderToVolume(pos: number): number {
  const db = -60 + pos * 66
  return dbToLinear(db)
}

export function volumeToFader(v: number): number {
  const db = linearToDb(v)
  const clamped = Math.min(6, Math.max(-60, db))
  return (clamped + 60) / 66
}

export function formatSecondsClock(sec: number): string {
  const s = Math.max(0, sec)
  const m = Math.floor(s / 60)
  const rest = s - m * 60
  return `${m}:${rest.toFixed(1).padStart(4, '0')}`
}
