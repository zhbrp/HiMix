import { useProjectStore } from '@/state/projectStore'
import { useUIStore } from '@/state/uiStore'
import { INSTRUMENT_PRESETS } from '@shared/types'
import Slider from './Slider'

function ParamRow({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
  log = false
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  onChange: (v: number) => void
  log?: boolean
}): JSX.Element {
  return (
    <div className="param-row">
      <span className="param-label">{label}</span>
      <Slider value={value} min={min} max={max} step={step} log={log} onChange={onChange} />
      <span className="param-value">
        {log ? value.toFixed(0) : value.toFixed(2)}
        {unit ?? ''}
      </span>
    </div>
  )
}

export default function InstrumentPanel(): JSX.Element {
  const trackId = useUIStore((s) => s.instrumentTrackId)
  const project = useProjectStore((s) => s.project)
  const setInstrument = useProjectStore((s) => s.setTrackInstrument)
  const setInstrumentTrack = useUIStore((s) => s.setInstrumentTrack)

  const track = project.tracks.find((t) => t.id === trackId)
  const inst = track?.instrument
  if (!track || !inst) return <></>

  const set = (patch: Partial<typeof inst>): void => {
    useProjectStore.getState().setTrackInstrument(track.id, patch)
  }

  return (
    <aside className="rack instrument-panel">
      <div className="rack-header">
        <span>乐器 — {track.name}</span>
        <button className="ts-x" onClick={() => setInstrumentTrack(null)}>
          ×
        </button>
      </div>
      <div className="rack-body">
        <div className="param-row">
          <span className="param-label">预设</span>
          <select
            className="preset-select"
            value={inst.preset}
            onChange={(e) => {
              const p = INSTRUMENT_PRESETS.find((x) => x.name === e.target.value)
              if (p) set({ ...p.patch, preset: p.name })
            }}
          >
            {INSTRUMENT_PRESETS.map((p) => (
              <option key={p.name} value={p.name}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <div className="param-row">
          <span className="param-label">主波形</span>
          <select className="preset-select" value={inst.waveform} onChange={(e) => set({ waveform: e.target.value as OscillatorType })}>
            {['sine', 'square', 'sawtooth', 'triangle'].map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </div>
        <div className="param-row">
          <span className="param-label">副波形</span>
          <select className="preset-select" value={inst.osc2} onChange={(e) => set({ osc2: e.target.value as OscillatorType })}>
            {['sine', 'square', 'sawtooth', 'triangle'].map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </div>
        <ParamRow label="副波混合" value={inst.osc2Mix} min={0} max={1} step={0.01} onChange={(v) => set({ osc2Mix: v })} />
        <ParamRow label="去谐" value={inst.detune} min={0} max={50} step={1} unit="ct" onChange={(v) => set({ detune: v })} />
        <div className="param-row">
          <span className="param-label">滤波器</span>
          <select className="preset-select" value={inst.filterType} onChange={(e) => set({ filterType: e.target.value as BiquadFilterType })}>
            {['lowpass', 'highpass', 'bandpass', 'notch'].map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
        <ParamRow label="截止频率" value={inst.filterCutoff} min={40} max={18000} step={1} unit="Hz" log onChange={(v) => set({ filterCutoff: v })} />
        <ParamRow label="共振" value={inst.filterRes} min={0.1} max={18} step={0.05} onChange={(v) => set({ filterRes: v })} />
        <ParamRow label="滤波包络" value={inst.filterEnv} min={0} max={1} step={0.01} onChange={(v) => set({ filterEnv: v })} />
        <div className="rack-section">ADSR 包络</div>
        <ParamRow label="起音" value={inst.attack} min={0.001} max={2} step={0.001} unit="s" onChange={(v) => set({ attack: v })} />
        <ParamRow label="衰减" value={inst.decay} min={0.01} max={3} step={0.01} unit="s" onChange={(v) => set({ decay: v })} />
        <ParamRow label="延音" value={inst.sustain} min={0} max={1} step={0.01} onChange={(v) => set({ sustain: v })} />
        <ParamRow label="释音" value={inst.release} min={0.01} max={4} step={0.01} unit="s" onChange={(v) => set({ release: v })} />
        <ParamRow label="音量" value={inst.volume} min={0} max={1.5} step={0.01} onChange={(v) => set({ volume: v })} />
      </div>
    </aside>
  )
}
