import { useEffect, useState } from 'react'
import type { Track } from '@shared/types'
import { useProjectStore } from '@/state/projectStore'
import { useUIStore } from '@/state/uiStore'

export default function TrackStrip({ track, index }: { track: Track; index: number }): JSX.Element {
  const toggleTrackFlag = useProjectStore((s) => s.toggleTrackFlag)
  const renameTrack = useProjectStore((s) => s.renameTrack)
  const setTrackColor = useProjectStore((s) => s.setTrackColor)
  const setTrackInput = useProjectStore((s) => s.setTrackInput)
  const removeTrack = useProjectStore((s) => s.removeTrack)
  const setFxTrack = useUIStore((s) => s.setFxTrack)
  const setInstrumentTrack = useUIStore((s) => s.setInstrumentTrack)
  const audioInputs = useUIStore((s) => s.audioInputs)
  const fxOpen = useUIStore((s) => s.fxTrackId === track.id)
  const instOpen = useUIStore((s) => s.instrumentTrackId === track.id)
  const autoOpen = useUIStore((s) => s.automationVisible[track.id] ?? false)

  const [name, setName] = useState(track.name)
  useEffect(() => setName(track.name), [track.name])

  const commitName = (): void => {
    const v = name.trim()
    if (v && v !== track.name) renameTrack(track.id, v)
    else setName(track.name)
  }

  return (
    <div className="track-strip" style={{ borderLeftColor: track.color }}>
      <div className="ts-top">
        <input
          className="ts-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
        />
        <input
          type="color"
          className="ts-color"
          value={track.color}
          title="轨道颜色"
          onChange={(e) => setTrackColor(track.id, e.target.value)}
        />
        <button className="ts-x" title="删除轨道" onClick={() => removeTrack(track.id)}>
          ×
        </button>
      </div>
      <div className="ts-flags">
        <button className={`flag mute ${track.mute ? 'on' : ''}`} title="静音 (M)" onClick={() => toggleTrackFlag(track.id, 'mute')}>
          M
        </button>
        <button className={`flag solo ${track.solo ? 'on' : ''}`} title="独奏 (S)" onClick={() => toggleTrackFlag(track.id, 'solo')}>
          S
        </button>
        <button className={`flag arm ${track.armed ? 'on' : ''}`} title="录音预备" onClick={() => toggleTrackFlag(track.id, 'armed')}>
          ●
        </button>
      </div>
      <div className="ts-actions">
        <button
          className={`ts-btn ${autoOpen ? 'active' : ''}`}
          title="自动化包络轨道"
          onClick={() => useUIStore.getState().toggleAutomationVisible(track.id)}
        >
          Auto
        </button>
        <button className={`ts-btn ${fxOpen ? 'active' : ''}`} title="效果器" onClick={() => setFxTrack(fxOpen ? null : track.id)}>
          FX
        </button>
        {track.type === 'midi' && (
          <button
            className={`ts-btn ${instOpen ? 'active' : ''}`}
            title="乐器设置"
            onClick={() => setInstrumentTrack(instOpen ? null : track.id)}
          >
            乐器
          </button>
        )}
      </div>
      {track.type === 'audio' && (
        <select
          className="ts-input"
          title="录音输入设备"
          value={track.inputDeviceId ?? ''}
          onChange={(e) => setTrackInput(track.id, e.target.value || null)}
        >
          <option value="">默认输入</option>
          {audioInputs.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `输入 ${index + 1}`}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}
