import { describe, expect, it } from 'vitest'
import { encodeWav, audioBufferToWav } from '../src/renderer/src/audio/wav'

describe('WAV 编码', () => {
  it('16 位单声道头信息正确', () => {
    const data = new Float32Array([0, 0.5, -0.5, 1, -1])
    const wav = encodeWav({ sampleRate: 44100, channels: 1, bits: 16, channelData: [data] })
    expect(wav[0]).toBe(0x52) // R
    expect(wav[1]).toBe(0x49) // I
    expect(wav[2]).toBe(0x46) // F
    expect(wav[3]).toBe(0x46) // F
    expect(wav[8]).toBe(0x57) // W
    const view = new DataView(wav.buffer)
    expect(view.getUint32(24, true)).toBe(44100) // sampleRate
    expect(view.getUint16(22, true)).toBe(1) // channels
    expect(view.getUint16(34, true)).toBe(16) // bits
    expect(view.getUint32(40, true)).toBe(data.length * 2) // dataSize
    expect(wav.length).toBe(44 + data.length * 2)
  })

  it('16 位采样值编码正确', () => {
    const data = new Float32Array([0, 1, -1, 0.5, -0.5])
    const wav = encodeWav({ sampleRate: 8000, channels: 1, bits: 16, channelData: [data] })
    const view = new DataView(wav.buffer)
    expect(view.getInt16(44, true)).toBe(0)
    expect(view.getInt16(46, true)).toBe(32767)
    expect(view.getInt16(48, true)).toBe(-32768)
    expect(view.getInt16(50, true)).toBe(Math.floor(0.5 * 32767))
    expect(view.getInt16(52, true)).toBe(-Math.floor(0.5 * 32768))
  })

  it('24 位立体声交错正确', () => {
    const l = new Float32Array([1, 0])
    const r = new Float32Array([0, 1])
    const wav = encodeWav({ sampleRate: 44100, channels: 2, bits: 24, channelData: [l, r] })
    const view = new DataView(wav.buffer)
    expect(view.getUint16(22, true)).toBe(2)
    expect(view.getUint16(34, true)).toBe(24)
    expect(view.getUint32(40, true)).toBe(2 * 2 * 3)
    // 第一个采样：L=32767*256? 24bit 满刻度 0x7FFFFF
    expect(view.getUint8(44)).toBe(0xff)
    expect(view.getUint8(45)).toBe(0xff)
    expect(view.getUint8(46)).toBe(0x7f)
    // 第二个采样 L=0
    expect(view.getUint8(47)).toBe(0)
  })

  it('audioBufferToWav 兼容 AudioBuffer 形状', () => {
    const fakeBuf = {
      sampleRate: 44100,
      numberOfChannels: 1,
      getChannelData: () => new Float32Array([0, 0.1, -0.1])
    } as unknown as AudioBuffer
    const wav = audioBufferToWav(fakeBuf, 16)
    expect(wav.length).toBe(44 + 3 * 2)
  })
})
