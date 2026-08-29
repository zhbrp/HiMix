import { useEffect, useRef } from 'react'
import type { Track } from '@shared/types'
import { useProjectStore } from '@/state/projectStore'
import { useUIStore } from '@/state/uiStore'
import { useSelectionStore } from '@/state/selectionStore'
import { beatToSecond } from '@/utils/time'
import { snapValue } from '@/utils/snap'
import { automationCandidates, paramRange, upsertPoint } from '@/utils/automation'

export const AUTO_LANE_H = 64
const HEADER_H = 22

interface DragState {
  mode: 'move' | 'pencil'
  index: number
  time0: number
}

export default function AutomationLane({
  track,
  zoomX,
  bpm,
  ts,
  width,
  top
}: {
  track: Track
  zoomX: number
  bpm: number
  ts: [number, number]
  width: number
  top: number
}): JSX.Element {
  const paramId = useUIStore((s) => s.automationParam[track.id] ?? 'volume')
  const tool = useSelectionStore((s) => s.tool)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const trackRef = useRef(track)
  trackRef.current = track

  const lane = track.automation.find((l) => l.paramId === paramId)
  const points = lane?.points ?? []
  const range = paramRange(track, paramId) ?? { min: 0, max: 1 }
  const pad = (range.max - range.min) * 0.14 || 0.1
  const lo = range.min - pad
  const hi = range.max + pad
  const height = AUTO_LANE_H - HEADER_H

  const valueToY = (v: number): number => height * (1 - (v - lo) / (hi - lo))
  const yToValue = (y: number): number => lo + (1 - y / height) * (hi - lo)

  // ---------- 绘制 ----------
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.max(1, Math.floor(width * dpr))
    canvas.height = Math.max(1, Math.floor(height * dpr))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)

    ctx.fillStyle = 'rgba(96,165,250,0.05)'
    ctx.fillRect(0, 0, width, height)

    // 拍网格
    const beatSec = beatToSecond(1, bpm)
    const beatPx = beatSec * zoomX
    const beatsPerBar = ts[0]
    const stepBeats = beatPx >= 12 ? 1 : beatsPerBar
    const maxBeat = Math.ceil(width / zoomX / beatSec)
    for (let b = 0; b <= maxBeat; b += stepBeats) {
      const x = b * beatSec * zoomX
      ctx.fillStyle = b % beatsPerBar === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.04)'
      ctx.fillRect(x, 0, 1, height)
    }

    // 中线与范围标注
    ctx.strokeStyle = 'rgba(255,255,255,0.1)'
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(0, height / 2)
    ctx.lineTo(width, height / 2)
    ctx.stroke()
    ctx.setLineDash([])

    ctx.fillStyle = '#8b95a3'
    ctx.font = '9px system-ui'
    ctx.textBaseline = 'top'
    ctx.fillText(String(range.max), 4, 2)
    ctx.textBaseline = 'bottom'
    ctx.fillText(String(range.min), 4, height - 2)

    if (points.length === 0) {
      ctx.fillStyle = '#5b6470'
      ctx.font = '11px system-ui'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('无自动化数据 — 用画笔工具点击添加节点', width / 2, height / 2 + 10)
      ctx.textAlign = 'left'
      return
    }

    // 折线
    ctx.strokeStyle = track.color
    ctx.lineWidth = 1.6
    ctx.beginPath()
    points.forEach((p, i) => {
      const x = p.time * zoomX
      const y = valueToY(p.value)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.stroke()

    // 填充
    ctx.lineTo(points[points.length - 1].time * zoomX, height)
    ctx.lineTo(points[0].time * zoomX, height)
    ctx.closePath()
    ctx.fillStyle = 'rgba(96,165,250,0.1)'
    ctx.fill()

    // 节点
    points.forEach((p) => {
      const x = p.time * zoomX
      const y = valueToY(p.value)
      ctx.beginPath()
      ctx.arc(x, y, 3.2, 0, Math.PI * 2)
      ctx.fillStyle = track.color
      ctx.fill()
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 1
      ctx.stroke()
    })
  }, [points, width, height, zoomX, bpm, ts, lo, hi, range.min, range.max, track.color])

  // ---------- 交互 ----------
  const hitTest = (x: number, y: number): number => {
    for (let i = points.length - 1; i >= 0; i--) {
      const px = points[i].time * zoomX
      const py = valueToY(points[i].value)
      if (Math.abs(px - x) < 7 && Math.abs(py - y) < 8) return i
    }
    return -1
  }

  const onPointerDown = (e: React.PointerEvent): void => {
    if (e.button !== 0) return
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    if (y < 0 || y > height) return

    const div = useUIStore.getState().snapDivision
    const time = snapValue(x / zoomX, bpm, div)
    const value = Math.min(range.max, Math.max(range.min, yToValue(y)))
    const idx = hitTest(x, y)

    if (tool === 'erase') {
      if (idx >= 0) useProjectStore.getState().deleteAutomationPoint(trackRef.current.id, paramId, idx)
      return
    }
    if (idx >= 0) {
      if (e.ctrlKey || e.metaKey) {
        useProjectStore.getState().deleteAutomationPoint(trackRef.current.id, paramId, idx)
        return
      }
      useProjectStore.getState().mutatePreview(() => undefined)
      dragRef.current = { mode: 'move', index: idx, time0: points[idx].time }
    } else {
      if (tool !== 'pencil') return
      // 预览中添加节点，松手时一次性提交（单个撤销条目）
      useProjectStore.getState().mutatePreview((draft) => {
        const t = draft.tracks.find((x) => x.id === trackRef.current.id)
        if (!t) return
        let l = t.automation.find((x) => x.paramId === paramId)
        if (!l) {
          l = { paramId, points: [] }
          t.automation.push(l)
        }
        l.points = upsertPoint(l.points, time, value)
      })
      dragRef.current = { mode: 'pencil', index: -1, time0: time }
    }
    const onMove = (ev: PointerEvent): void => onMovePoint(ev)
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      useProjectStore.getState().commitPreview()
      dragRef.current = null
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const onMovePoint = (e: PointerEvent): void => {
    const d = dragRef.current
    const canvas = canvasRef.current
    if (!d || !canvas) return
    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const div = useUIStore.getState().snapDivision
    const time = snapValue(x / zoomX, bpm, div)
    const value = Math.min(range.max, Math.max(range.min, yToValue(y)))
    const store = useProjectStore.getState()
    if (d.mode === 'pencil') {
      // 从最新工程中定位刚添加的节点（避免闭包引用旧列表）
      const project = store.project
      const t = project.tracks.find((tr) => tr.id === trackRef.current.id)
      const curLane = t?.automation.find((l) => l.paramId === paramId)
      const pts = curLane?.points ?? []
      const idx = d.index >= 0 ? d.index : pts.findIndex((p) => Math.abs(p.time - d.time0) < 0.01)
      if (idx < 0) return
      d.index = idx
      store.moveAutomationPoint(trackRef.current.id, paramId, idx, time, value)
    } else {
      store.moveAutomationPoint(trackRef.current.id, paramId, d.index, time, value)
    }
  }

  const onDoubleClick = (e: React.MouseEvent): void => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const div = useUIStore.getState().snapDivision
    const time = snapValue(x / zoomX, bpm, div)
    const value = Math.min(range.max, Math.max(range.min, yToValue(y)))
    useProjectStore.getState().upsertAutomationPoint(trackRef.current.id, paramId, time, value)
  }

  return (
    <div className="auto-lane" style={{ top, width, height: AUTO_LANE_H }}>
      <div className="auto-lane-header" style={{ width: width - 0 }}>
        <select
          className="auto-param-select"
          value={paramId}
          onChange={(e) => {
            const pid = e.target.value
            const ui = useUIStore.getState()
            ui.setAutomationParam(trackRef.current.id, pid)
            useProjectStore.getState().setAutomationLaneParam(trackRef.current.id, pid)
          }}
        >
          {automationCandidates(track).map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <button
          className="auto-clear"
          disabled={points.length === 0}
          onClick={() => useProjectStore.getState().clearAutomationLane(trackRef.current.id, paramId)}
        >
          清除
        </button>
        <span className="auto-hint">画笔=添加节点 · 拖动=移动 · Ctrl+点击=删除 · 双击=添加</span>
      </div>
      <canvas
        ref={canvasRef}
        className="auto-canvas"
        style={{ width, height }}
        onPointerDown={onPointerDown}
        onDoubleClick={onDoubleClick}
      />
    </div>
  )
}
