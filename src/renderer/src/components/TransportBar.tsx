import { useState } from 'react'
import { useProjectStore } from '@/state/projectStore'
import { useTransportStore } from '@/state/transportStore'
import { useUIStore } from '@/state/uiStore'
import { formatBarsBeats, formatClock } from '@/utils/time'
import { togglePlay, toggleRecord, stopPlayback } from '@/utils/actions'

const TIME_SIGNATURES: [number, number][] = [
  [4, 4],
  [3, 4],
  [2, 4],
  [6, 8],
  [5, 4],
  [7, 8]
]

function BpmInput(): JSX.Element {
  const bpm = useProjectStore((s) => s.project.transport.bpm)
  const setBpm = useProjectStore((s) => s.setBpm)
  const [text, setText] = useState(String(bpm))

  return (
    <input
      className="bpm-input"
      type="number"
      min={20}
      max={300}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const v = parseFloat(e.target.value)
        if (isFinite(v) && v >= 20 && v <= 300) setBpm(v)
      }}
      onBlur={() => {
        const v = parseFloat(text)
        if (!isFinite(v) || v < 20 || v > 300) {
          setText(String(bpm))
        } else {
          setBpm(v)
          setText(String(v))
        }
      }}
    />
  )
}

export default function TransportBar(): JSX.Element {
  const project = useProjectStore((s) => s.project)
  const setLoop = useProjectStore((s) => s.setLoop)
  const setTimeSignature = useProjectStore((s) => s.setTimeSignature)
  const playing = useTransportStore((s) => s.playing)
  const recording = useTransportStore((s) => s.recording)
  const metronomeOn = useTransportStore((s) => s.metronomeOn)
  const position = useTransportStore((s) => s.position)
  const saved = useProjectStore((s) => s.saved)
  const automationWrite = useUIStore((s) => s.automationWrite)

  const { bpm, timeSignature, loopEnabled, loopStart, loopEnd } = project.transport
  const ts = timeSignature
  const tapTimes = useState<number[]>([])

  const handleTap = (): void => {
    const now = performance.now()
    const list = [...tapTimes[0], now].filter((t) => now - t < 3000)
    tapTimes[1](list)
    if (list.length >= 4) {
      const intervals: number[] = []
      for (let i = 1; i < list.length; i++) intervals.push(list[i] - list[i - 1])
      const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length
      const newBpm = 60000 / avg
      if (newBpm >= 40 && newBpm <= 240) {
        useProjectStore.getState().setBpm(Math.round(newBpm * 10) / 10)
        tapTimes[1]([list[list.length - 1]])
      }
    }
  }

  return (
    <div className="transport-bar">
      <div className="tb-buttons">
        <button className={`tb-btn ${playing ? 'active' : ''}`} title="播放/暂停（空格）" onClick={() => togglePlay()}>
          {playing ? '⏸' : '▶'}
        </button>
        <button className="tb-btn" title="停止" onClick={() => stopPlayback()}>
          ⏹
        </button>
        <button
          className={`tb-btn ${recording ? 'recording' : ''}`}
          title="录音（需要轨道开启录音预备）"
          onClick={() => void toggleRecord()}
        >
          ●
        </button>
      </div>

      <div className="tb-position">
        <span className="pos-bbt">{formatBarsBeats(position, bpm, ts)}</span>
        <span className="pos-clock">{formatClock(position)}</span>
      </div>

      <div className="tb-tempo">
        <span className="tb-label">BPM</span>
        <BpmInput />
        <select
          className="ts-select"
          value={`${ts[0]}/${ts[1]}`}
          onChange={(e) => {
            const [n, d] = e.target.value.split('/').map(Number)
            setTimeSignature([n, d])
          }}
        >
          {TIME_SIGNATURES.map(([n, d]) => (
            <option key={`${n}/${d}`} value={`${n}/${d}`}>
              {n}/{d}
            </option>
          ))}
        </select>
      </div>

      <div className="tb-loop">
        <button
          className={`tb-btn small ${loopEnabled ? 'active' : ''}`}
          title="循环开关"
          onClick={() => setLoop({ loopEnabled: !loopEnabled })}
        >
          🔁 循环
        </button>
        {loopEnabled && (
          <span className="loop-range">
            {formatBarsBeats(loopStart, bpm, ts)} – {formatBarsBeats(loopEnd, bpm, ts)}
          </span>
        )}
      </div>

      <div className="tb-right">
        <button
          className={`tb-btn small ${automationWrite ? 'active' : ''}`}
          title="自动化写入：播放中拖动音量/声像推子自动记录曲线"
          onClick={() => useUIStore.getState().setAutomationWrite(!automationWrite)}
        >
          ✎ 写入
        </button>
        <button className={`tb-btn small ${metronomeOn ? 'active' : ''}`} title="节拍器" onClick={() => useTransportStore.getState().toggleMetronome()}>
          节拍器
        </button>
        <button className="tb-btn small" title="打点测速（连点 4 次）" onClick={handleTap}>
          👆 打点
        </button>
        <span className="project-name" title={project.name}>
          {project.name}
          {!saved && <span className="unsaved-dot">•</span>}
        </span>
      </div>
    </div>
  )
}
