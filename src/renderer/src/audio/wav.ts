// WAV 编码（16/24 位 PCM）

export interface WavData {
  sampleRate: number
  channels: number
  bits: 16 | 24
  /** 每个声道一个 Float32Array（-1..1） */
  channelData: Float32Array[]
}

function writeString(view: DataView, offset: number, s: string): number {
  for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
  return offset + s.length
}

export function encodeWav(data: WavData): Uint8Array {
  const { sampleRate, channels, bits, channelData } = data
  const numFrames = channelData[0]?.length ?? 0
  const bytesPerSample = bits / 8
  const blockAlign = channels * bytesPerSample
  const dataSize = numFrames * blockAlign
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)

  let offset = 0
  offset = writeString(view, offset, 'RIFF')
  view.setUint32(offset, 36 + dataSize, true)
  offset += 4
  offset = writeString(view, offset, 'WAVE')
  offset = writeString(view, offset, 'fmt ')
  view.setUint32(offset, 16, true)
  offset += 4
  view.setUint16(offset, 1, true) // PCM
  offset += 2
  view.setUint16(offset, channels, true)
  offset += 2
  view.setUint32(offset, sampleRate, true)
  offset += 4
  view.setUint32(offset, sampleRate * blockAlign, true)
  offset += 4
  view.setUint16(offset, blockAlign, true)
  offset += 2
  view.setUint16(offset, bits, true)
  offset += 2
  offset = writeString(view, offset, 'data')
  view.setUint32(offset, dataSize, true)
  offset += 4

  if (bits === 16) {
    for (let i = 0; i < numFrames; i++) {
      for (let c = 0; c < channels; c++) {
        const s = Math.max(-1, Math.min(1, channelData[c]?.[i] ?? 0))
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
        offset += 2
      }
    }
  } else {
    for (let i = 0; i < numFrames; i++) {
      for (let c = 0; c < channels; c++) {
        const s = Math.max(-1, Math.min(1, channelData[c]?.[i] ?? 0))
        const v = s < 0 ? s * 0x800000 : s * 0x7fffff
        view.setUint8(offset, v & 0xff)
        view.setUint8(offset + 1, (v >> 8) & 0xff)
        view.setUint8(offset + 2, (v >> 16) & 0xff)
        offset += 3
      }
    }
  }

  return new Uint8Array(buffer)
}

export function audioBufferToWav(buf: AudioBuffer, bits: 16 | 24 = 16): Uint8Array {
  const channelData: Float32Array[] = []
  for (let c = 0; c < buf.numberOfChannels; c++) {
    channelData.push(buf.getChannelData(c))
  }
  return encodeWav({
    sampleRate: buf.sampleRate,
    channels: buf.numberOfChannels,
    bits,
    channelData
  })
}
