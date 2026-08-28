// 音频录音：麦克风输入 → MediaRecorder → AudioBuffer

export class AudioRecorder {
  private active = new Map<
    string,
    {
      recorder: MediaRecorder
      chunks: Blob[]
      stream: MediaStream
      source: MediaStreamAudioSourceNode
      monitor: GainNode
    }
  >()

  constructor(private ctx: AudioContext) {}

  async startTrack(trackId: string, deviceId: string | null, monitorTarget: AudioNode): Promise<boolean> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId ? { deviceId: { exact: deviceId } } : true
      })
      const source = this.ctx.createMediaStreamSource(stream)
      const monitor = this.ctx.createGain()
      monitor.gain.value = 0.85
      source.connect(monitor)
      monitor.connect(monitorTarget)

      const msd = this.ctx.createMediaStreamDestination()
      source.connect(msd)

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : ''
      const recorder = new MediaRecorder(msd.stream, mimeType ? { mimeType } : undefined)
      const chunks: Blob[] = []
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data)
      }
      recorder.start()
      this.active.set(trackId, { recorder, chunks, stream, source, monitor })
      return true
    } catch {
      return false
    }
  }

  isRecording(trackId: string): boolean {
    return this.active.has(trackId)
  }

  async stopTrack(trackId: string): Promise<AudioBuffer | null> {
    const a = this.active.get(trackId)
    if (!a) return null
    this.active.delete(trackId)
    const { recorder, chunks, stream, source, monitor } = a

    const done = new Promise<Blob>((resolve) => {
      if (recorder.state !== 'inactive') {
        recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }))
        recorder.stop()
      } else {
        resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }))
      }
    })

    source.disconnect()
    monitor.disconnect()
    stream.getTracks().forEach((t) => t.stop())

    const blob = await done
    try {
      const ab = await blob.arrayBuffer()
      return await this.ctx.decodeAudioData(ab)
    } catch {
      return null
    }
  }

  async stopAll(): Promise<Map<string, AudioBuffer | null>> {
    const results = new Map<string, AudioBuffer | null>()
    for (const id of [...this.active.keys()]) {
      results.set(id, await this.stopTrack(id))
    }
    return results
  }
}
