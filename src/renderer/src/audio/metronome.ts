// 节拍器

export class Metronome {
  constructor(
    private ctx: BaseAudioContext,
    private output: AudioNode
  ) {}

  schedule(from: number, to: number, whenBase: number, bpm: number, ts: [number, number]): void {
    const beatLen = 60 / bpm
    if (beatLen <= 0) return
    const beatsPerBar = ts[0]
    let beat = Math.ceil(from / beatLen - 1e-9)
    while (beat * beatLen < to) {
      const when = whenBase + (beat * beatLen - from)
      const accent = beat % beatsPerBar === 0
      this.click(when, accent ? 1760 : 1175, accent ? 0.3 : 0.18)
      beat++
    }
  }

  private click(when: number, freq: number, vol: number): void {
    const osc = this.ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = freq
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, when)
    g.gain.exponentialRampToValueAtTime(vol, when + 0.002)
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.045)
    osc.connect(g)
    g.connect(this.output)
    osc.start(when)
    osc.stop(when + 0.06)
  }
}
