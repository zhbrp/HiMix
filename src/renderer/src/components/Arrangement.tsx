import { useEffect, useRef } from 'react'
import { useProjectStore } from '@/state/projectStore'
import { useTransportStore } from '@/state/transportStore'
import { useUIStore } from '@/state/uiStore'
import { useSelectionStore } from '@/state/selectionStore'
import { beatToSecond } from '@/utils/time'
import { SNAP_DIVISIONS, SNAP_LABELS, snapValue } from '@/utils/snap'
import { projectLength } from '@/audio/export'
import { getEngine } from '@/audio/instance'
import { seekTo, importFileList } from '@/utils/actions'
import TrackStrip from './TrackStrip'
import ClipView from './ClipView'
import AutomationLane, { AUTO_LANE_H } from './AutomationLane'

export const HEADER_W = 190
export const RULER_H = 30

function Playhead({ scrollRef }: { scrollRef: React.RefObject<HTMLDivElement | null> }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let raf = 0
    const loop = (): void => {
      const engine = getEngine()
      const pos = engine.position
      const zoomX = useUIStore.getState().zoomX
      if (ref.current) ref.current.style.left = `${HEADER_W + pos * zoomX}px`
      const ui = useUIStore.getState()
      const sc = scrollRef.current
      if (sc && ui.autoScroll && engine.playing) {
        const x = HEADER_W + pos * zoomX
        const right = sc.scrollLeft + sc.clientWidth
        if (x > right - 60) sc.scrollLeft = x - sc.clientWidth * 0.3
        else if (x < sc.scrollLeft + HEADER_W) sc.scrollLeft = Math.max(0, x - HEADER_W - 60)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [scrollRef])

  return <div className="playhead" ref={ref} />
}

export default function Arrangement(): JSX.Element {
  const project = useProjectStore((s) => s.project)
  const zoomX = useUIStore((s) => s.zoomX)
  const trackHeight = useUIStore((s) => s.trackHeight)
  const snapDivision = useUIStore((s) => s.snapDivision)
  const automationVisible = useUIStore((s) => s.automationVisible)
  const addTrack = useProjectStore((s) => s.addTrack)
  const setLoop = useProjectStore((s) => s.setLoop)
  const scrollRef = useRef<HTMLDivElement>(null)
  const rulerRef = useRef<HTMLCanvasElement>(null)
  const gridRef = useRef<HTMLCanvasElement>(null)
  const loopDrag = useRef<'start' | 'end' | null>(null)

  const { bpm, timeSignature, loopEnabled, loopStart, loopEnd } = project.transport
  const ts = timeSignature
  const timelineWidth = Math.max(projectLength(project) * zoomX + 600, 2000)
  const contentWidth = HEADER_W + timelineWidth

  // 轨道行累计高度（含可见的自动化轨道）
  const rowTops: number[] = []
  const rowHeights: number[] = []
  let acc = RULER_H
  for (const track of project.tracks) {
    rowTops.push(acc)
    const h = trackHeight + (automationVisible[track.id] ? AUTO_LANE_H : 0)
    rowHeights.push(h)
    acc += h
  }
  const contentHeight = acc
  const beatSec = beatToSecond(1, bpm)
  const beatsPerBar = ts[0]

  // 网格画布
  useEffect(() => {
    const canvas = gridRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.max(1, Math.floor(contentWidth * dpr))
    canvas.height = Math.max(1, Math.floor(contentHeight * dpr))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, contentWidth, contentHeight)
    ctx.fillStyle = '#15181d'
    ctx.fillRect(0, 0, contentWidth, contentHeight)

    project.tracks.forEach((_, i) => {
      if (i % 2 === 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.02)'
        ctx.fillRect(HEADER_W, RULER_H + i * trackHeight, timelineWidth, trackHeight)
      }
    })

    const beatPx = beatSec * zoomX
    const stepBeats = beatPx >= 12 ? 1 : beatsPerBar
    const maxBeat = Math.ceil(timelineWidth / zoomX / beatSec)
    for (let b = 0; b <= maxBeat; b += stepBeats) {
      const x = HEADER_W + b * beatSec * zoomX
      ctx.beginPath()
      ctx.moveTo(x, RULER_H)
      ctx.lineTo(x, contentHeight)
      ctx.strokeStyle = b % beatsPerBar === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.04)'
      ctx.stroke()
    }

    // 循环区间
    if (loopEnabled && loopEnd > loopStart) {
      const x0 = HEADER_W + loopStart * zoomX
      const x1 = HEADER_W + loopEnd * zoomX
      ctx.fillStyle = 'rgba(250,204,21,0.08)'
      ctx.fillRect(x0, RULER_H, x1 - x0, contentHeight - RULER_H)
      ctx.fillStyle = 'rgba(250,204,21,0.35)'
      ctx.fillRect(x0, RULER_H, 2, contentHeight - RULER_H)
      ctx.fillRect(x1 - 2, RULER_H, 2, contentHeight - RULER_H)
    }
  }, [contentWidth, contentHeight, zoomX, trackHeight, bpm, ts, timelineWidth, loopEnabled, loopStart, loopEnd, project.tracks.length])

  // 标尺画布
  useEffect(() => {
    const canvas = rulerRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.max(1, Math.floor(contentWidth * dpr))
    canvas.height = Math.max(1, Math.floor(RULER_H * dpr))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, contentWidth, RULER_H)
    ctx.fillStyle = '#20242c'
    ctx.fillRect(0, 0, contentWidth, RULER_H)

    const beatPx = beatSec * zoomX
    const maxBeat = Math.ceil(timelineWidth / zoomX / beatSec)
    ctx.font = '10.5px system-ui, sans-serif'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#9aa4b2'
    for (let b = 0; b <= maxBeat; b++) {
      const x = HEADER_W + b * beatSec * zoomX
      if (b % beatsPerBar === 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.4)'
        ctx.beginPath()
        ctx.moveTo(x, RULER_H - 11)
        ctx.lineTo(x, RULER_H)
        ctx.stroke()
        const barNo = Math.floor(b / beatsPerBar) + 1
        ctx.fillText(String(barNo), x + 4, RULER_H / 2 + 1)
      } else if (beatPx >= 12) {
        ctx.strokeStyle = 'rgba(255,255,255,0.16)'
        ctx.beginPath()
        ctx.moveTo(x, RULER_H - 5)
        ctx.lineTo(x, RULER_H)
        ctx.stroke()
      }
    }
    // 标尺左侧信息区
    ctx.fillStyle = '#262b34'
    ctx.fillRect(0, 0, HEADER_W, RULER_H)
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'
    ctx.beginPath()
    ctx.moveTo(HEADER_W - 0.5, 0)
    ctx.lineTo(HEADER_W - 0.5, RULER_H)
    ctx.stroke()
    ctx.fillStyle = '#7d8794'
    ctx.fillText('小节:拍:刻度', 8, RULER_H / 2 + 1)
  }, [contentWidth, zoomX, bpm, ts, timelineWidth])

  const seekFromRuler = (e: React.PointerEvent): void => {
    const canvas = rulerRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const sec = (x - HEADER_W) / zoomX
    seekTo(Math.max(0, sec))
  }

  const onLoopPointerDown = (edge: 'start' | 'end') => (e: React.PointerEvent): void => {
    e.stopPropagation()
    e.preventDefault()
    loopDrag.current = edge
    useProjectStore.getState().mutatePreview(() => undefined)
    const onMove = (ev: PointerEvent): void => {
      const sc = scrollRef.current
      if (!sc) return
      const rect = sc.getBoundingClientRect()
      const sec = (ev.clientX - rect.left + sc.scrollLeft - HEADER_W) / zoomX
      const { project: p } = useProjectStore.getState()
      const { bpm: bp, timeSignature: tss } = p.transport
      const snap = snapValue(sec, bp, useUIStore.getState().snapDivision)
      useProjectStore.getState().mutatePreview((draft) => {
        if (loopDrag.current === 'start') {
          draft.transport.loopStart = Math.max(0, Math.min(snap, draft.transport.loopEnd - 0.25))
        } else {
          draft.transport.loopEnd = Math.max(snap, draft.transport.loopStart + 0.25)
        }
      })
    }
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      useProjectStore.getState().commitPreview()
      loopDrag.current = null
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const onDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    const files = Array.from(e.dataTransfer.files)
    if (files.length === 0) return
    const sc = scrollRef.current
    if (!sc) return
    const rect = sc.getBoundingClientRect()
    const sec = (e.clientX - rect.left + sc.scrollLeft - HEADER_W) / zoomX
    let yOff = e.clientY - rect.top + sc.scrollTop - RULER_H
    let idx = 0
    while (idx < rowHeights.length && yOff > rowHeights[idx]) {
      yOff -= rowHeights[idx]
      idx++
    }
    const track = project.tracks[Math.min(idx, project.tracks.length - 1)]
    void importFileList(files, sec, track?.id)
  }

  const onWheel = (e: React.WheelEvent): void => {
    if (!e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    const ui = useUIStore.getState()
    ui.setZoomX(ui.zoomX * (e.deltaY < 0 ? 1.15 : 1 / 1.15))
  }

  const onLanePointerDown = (): void => {
    useSelectionStore.getState().clearSelection()
  }

  return (
    <div className="arrangement">
      <div className="arr-toolbar">
        <button className="btn small" onClick={() => addTrack('audio')}>
          ＋ 音频轨
        </button>
        <button className="btn small" onClick={() => addTrack('midi')}>
          ＋ MIDI 轨
        </button>
        <span className="tb-sep" />
        <span className="tb-label">吸附</span>
        <select
          className="snap-select"
          value={snapDivision}
          onChange={(e) => useUIStore.getState().setSnapDivision(e.target.value as typeof snapDivision)}
        >
          {SNAP_DIVISIONS.map((d) => (
            <option key={d} value={d}>
              {SNAP_LABELS[d]}
            </option>
          ))}
        </select>
        <span className="tb-sep" />
        <button className="btn small" onClick={() => useUIStore.getState().setZoomX(useUIStore.getState().zoomX * 1.3)}>
          ＋
        </button>
        <button className="btn small" onClick={() => useUIStore.getState().setZoomX(useUIStore.getState().zoomX / 1.3)}>
          －
        </button>
        <span className="tb-sep" />
        <span className="tb-label">轨高</span>
        <input
          type="range"
          className="slider track-height-slider"
          min={40}
          max={200}
          step={4}
          value={trackHeight}
          onChange={(e) => useUIStore.getState().setTrackHeight(parseInt(e.target.value, 10))}
        />
        <span className="tb-hint">双击 MIDI 剪辑打开钢琴卷帘 · 拖放音频文件到时间线导入</span>
      </div>

      <div className="arr-scroll" ref={scrollRef} onWheel={onWheel} onDrop={onDrop} onDragOver={(e) => e.preventDefault()}>
        <div className="arr-content" style={{ width: contentWidth, height: contentHeight }}>
          <canvas ref={gridRef} className="arr-grid" style={{ width: contentWidth, height: contentHeight }} />
          <div className="ruler" style={{ width: contentWidth }}>
            <canvas
              ref={rulerRef}
              className="ruler-canvas"
              style={{ width: contentWidth, height: RULER_H }}
              onPointerDown={seekFromRuler}
            />
            {loopEnabled && (
              <>
                <div
                  className="loop-handle loop-start"
                  style={{ left: HEADER_W + loopStart * zoomX }}
                  onPointerDown={onLoopPointerDown('start')}
                />
                <div
                  className="loop-handle loop-end"
                  style={{ left: HEADER_W + loopEnd * zoomX }}
                  onPointerDown={onLoopPointerDown('end')}
                />
              </>
            )}
          </div>

          {project.tracks.map((track, i) => (
            <div key={track.id} className="track-row" style={{ top: rowTops[i], height: rowHeights[i] }}>
              <div className="track-strip-wrap" style={{ height: rowHeights[i] }}>
                <TrackStrip track={track} index={i} />
              </div>
              <div className="track-body" style={{ width: timelineWidth, height: rowHeights[i] }}>
                <div className="lane" style={{ width: timelineWidth, height: trackHeight }} onPointerDown={onLanePointerDown}>
                  {track.clips.map((clip) => (
                    <ClipView key={clip.id} track={track} clip={clip} zoomX={zoomX} trackHeight={trackHeight} />
                  ))}
                </div>
                {automationVisible[track.id] && (
                  <AutomationLane track={track} zoomX={zoomX} bpm={bpm} ts={ts} width={timelineWidth} top={trackHeight} />
                )}
              </div>
            </div>
          ))}

          <Playhead scrollRef={scrollRef} />
        </div>
      </div>
    </div>
  )
}
