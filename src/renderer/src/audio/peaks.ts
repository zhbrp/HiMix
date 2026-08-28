// 波形峰值计算（用于剪辑波形渲染）

export function computePeaks(buf: AudioBuffer, maxBuckets = 2400): number[] {
  const channels = buf.numberOfChannels
  const len = buf.length
  const buckets = Math.min(maxBuckets, Math.max(64, Math.floor(len / 256)))
  const per = len / buckets
  const out = new Array<number>(buckets * 2)

  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * per)
    const end = Math.min(len, Math.floor((b + 1) * per))
    let min = 1
    let max = -1
    for (let c = 0; c < channels; c++) {
      const data = buf.getChannelData(c)
      for (let i = start; i < end; i++) {
        const v = data[i]
        if (v < min) min = v
        if (v > max) max = v
      }
    }
    out[b * 2] = min
    out[b * 2 + 1] = max
  }
  return out
}
