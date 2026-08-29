import { useRef, useState } from 'react'
import type { Track } from '@shared/types'
import { useProjectStore } from '@/state/projectStore'
import { useMeterStore } from '@/state/meterStore'
import { useUIStore } from '@/state/uiStore'
import { useTransportStore } from '@/state/transportStore'
import { faderToVolume, volumeToFader, formatDb } from '@/utils/format'
import { upsertPoint } from '@/utils/automation'
import { getEngine } from '@/audio/instance'
import Slider from './Slider'

/** 写入模式：播放中在当前位置记录自动化节点（预览提交） */
function writeAutomationPoint(trackId: string, paramId: string, value: number): void {
  const ui = useUIStore.getState()
  ui.setAutomationParam(trackId, paramId)
  ui.setAutomationVisible(trackId, true)
  const time = getEngine().position
  useProjectStore.getState().mutatePreview((d) => {
    const t = d.tracks.find((x) => x.id === trackId)
    if (!t) return
    let lane = t.automation.find((l) => l.paramId === paramId)
    if (!lane) {
      lane = { paramId, points: [] }
      t.automation.push(lane)
    }
    lane.points = upsertPoint(lane.points, time, value)
  })
}

function Fader({ value, onChange }: { value: number; onChange: (v: number) => void }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const pos = volumeToFader(value)

  const update = (clientY: number): void => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const p = 1 - (clientY - rect.top) / rect.height
    onChange(Math.min(1.02, Math.max(0, p)))
  }

  return (
    <div
      className="fader"
      ref={ref}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        dragging.current = true
        useProjectStore.getState().mutatePreview(() => undefined)
        update(e.clientY)
      }}
      onPointerMove={(e) => {
        if (dragging.current) update(e.clientY)
      }}
      onPointerUp={() => {
        if (dragging.current) {
          dragging.current = false
          useProjectStore.getState().commitPreview()
        }
      }}
    >
      <div className="fader-track">
        <div className="fader-fill" style={{ height: `${pos * 100}%` }} />
        <div className="fader-thumb" style={{ bottom: `calc(${pos * 100}% - 6px)` }} />
      </div>
      <div className="fader-scale">
        {[0, 0.25, 0.5, 0.75, 1].map((p) => (
          <span key={p} className="fader-tick" style={{ bottom: `${p * 100}%` }} />
        ))}
      </div>
    </div>
  )
}

function Meter({ level }: { level: number }): JSX.Element {
  const pct = Math.min(100, level * 100)
  const hot = level > 0.9
  return (
    <div className="meter">
      <div
        className={`meter-fill ${hot ? 'hot' : ''}`}
        style={{ height: `${Math.max(1, pct)}%` }}
      />
    </div>
  )
}

function ChannelStrip({ track, level }: { track: Track; level: number }): JSX.Element {
  const toggleTrackFlag = useProjectStore((s) => s.toggleTrackFlag)
  const setFxTrack = useUIStore((s) => s.setFxTrack)
  const fxOpen = useUIStore((s) => s.fxTrackId === track.id)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(track.name)

  const previewVolume = (v: number): void => {
    const ui = useUIStore.getState()
    const playing = useTransportStore.getState().playing
    if (ui.automationWrite && playing) {
      writeAutomationPoint(track.id, 'volume', v)
      return
    }
    useProjectStore.getState().mutatePreview((d) => {
      const t = d.tracks.find((x) => x.id === track.id)
      if (t) t.volume = v
    })
  }

  const previewPan = (v: number): void => {
    const ui = useUIStore.getState()
    const playing = useTransportStore.getState().playing
    if (ui.automationWrite && playing) {
      writeAutomationPoint(track.id, 'pan', v)
      return
    }
    useProjectStore.getState().mutatePreview((d) => {
      const t = d.tracks.find((x) => x.id === track.id)
      if (t) t.pan = v
    })
  }

  return (
    <div className="channel" style={{ borderTopColor: track.color }}>
      <div className="ch-top">
        {editing ? (
          <input
            className="ch-name-input"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => {
              setEditing(false)
              if (name.trim() && name.trim() !== track.name) useProjectStore.getState().renameTrack(track.id, name.trim())
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            }}
          />
        ) : (
          <span className="ch-name" title="双击重命名" onDoubleClick={() => setEditing(true)}>
            {track.name}
          </span>
        )}
      </div>
      <div className="ch-flags">
        <button className={`flag mute ${track.mute ? 'on' : ''}`} onClick={() => toggleTrackFlag(track.id, 'mute')}>
          M
        </button>
        <button className={`flag solo ${track.solo ? 'on' : ''}`} onClick={() => toggleTrackFlag(track.id, 'solo')}>
          S
        </button>
        <button className={`flag arm ${track.armed ? 'on' : ''}`} title="录音预备" onClick={() => toggleTrackFlag(track.id, 'armed')}>
          ●
        </button>
      </div>
      <button className={`ch-fx ${fxOpen ? 'active' : ''}`} onClick={() => setFxTrack(fxOpen ? null : track.id)}>
        FX {track.effects.filter((f) => f.enabled).length > 0 ? `(${track.effects.filter((f) => f.enabled).length})` : ''}
      </button>
      <div className="ch-fader-row">
        <Fader value={track.volume} onChange={(p) => previewVolume(faderToVolume(p))} />
        <Meter level={level} />
      </div>
      <div className="ch-pan">
        <span className="ch-pan-label">PAN</span>
        <Slider value={track.pan} min={-1} max={1} step={0.01} className="pan-slider" onChange={previewPan} />
        <span className="ch-pan-value">{track.pan.toFixed(2)}</span>
      </div>
      <div className="ch-value">{formatDb(track.volume)}</div>
    </div>
  )
}

function MasterStrip({ level }: { level: number }): JSX.Element {
  const master = useProjectStore((s) => s.project.master)
  const setFxTrack = useUIStore((s) => s.setFxTrack)
  const fxOpen = useUIStore((s) => s.fxTrackId === 'master')

  const previewVolume = (v: number): void => {
    useProjectStore.getState().mutatePreview((d) => {
      d.master.volume = v
    })
  }

  return (
    <div className="channel master-channel">
      <div className="ch-top">
        <span className="ch-name">主输出</span>
      </div>
      <div className="ch-flags" />
      <button className={`ch-fx ${fxOpen ? 'active' : ''}`} onClick={() => setFxTrack(fxOpen ? null : 'master')}>
        FX {master.effects.filter((f) => f.enabled).length > 0 ? `(${master.effects.filter((f) => f.enabled).length})` : ''}
      </button>
      <div className="ch-fader-row">
        <Fader value={master.volume} onChange={(p) => previewVolume(faderToVolume(p))} />
        <Meter level={level} />
      </div>
      <div className="ch-pan">
        <span className="ch-pan-label">输出</span>
      </div>
      <div className="ch-value">{formatDb(master.volume)}</div>
    </div>
  )
}

export default function Mixer(): JSX.Element {
  const tracks = useProjectStore((s) => s.project.tracks)
  const meters = useMeterStore((s) => s.tracks)
  const masterLevel = useMeterStore((s) => s.master)

  return (
    <div className="mixer">
      <div className="mixer-scroll">
        {tracks.map((t) => (
          <ChannelStrip key={t.id} track={t} level={meters[t.id] ?? 0} />
        ))}
        <MasterStrip level={masterLevel} />
      </div>
    </div>
  )
}
