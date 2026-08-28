import { useEffect, useRef, useState } from 'react'
import { useProjectStore } from '@/state/projectStore'
import { useSelectionStore } from '@/state/selectionStore'
import { useUIStore } from '@/state/uiStore'
import { snapStepSeconds, snapValue } from '@/utils/snap'
import { quantizeNotes } from '@/utils/notes'
import type { EditTool } from '@/state/selectionStore'
import type { Note } from '@shared/types'

const KEY_W = 64
const ROW_H = 7
const LOW = 36
const HIGH = 96
const VEL_H = 56
const NOTE_AREA_H = (HIGH - LOW) * ROW_H

const NOTE_COLORS: Record<number, string> = {
  0: '#f87171',
  2: '#fbbf24',
  4: '#4ade80',
  5: '#2dd4bf',
  7: '#60a5fa',
  9: '#c084fc',
  11: '#f472b6'
}

function noteColor(pitch: number): string {
  return NOTE_COLORS[pitch % 12] ?? '#94a3b8'
}

interface Drag {
  kind: 'move' | 'resize' | 'pencil' | 'marquee' | 'velocity'
  startX: number
  startY: number
  x1: number
  y1: number
  originTimes: Map<number, number>
  originPitches: Map<number, number>
  startDur: number
  resizeIdx?: number
}

export default function PianoRoll(): JSX.Element {
  const activeClip = useSelectionStore((s) => s.activeClip)
  const project = useProjectStore((s) => s.project)
  const zoomX = useUIStore((s) => s.zoomX)
  const tool = useSelectionStore((s) => s.tool)
  const snapDivision = useUIStore((s) => s.snapDivision)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<Drag | null>(null)
  const [selNotes, setSelNotes] = useState<Set<number>>(new Set())
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)

  const track = project.tracks.find((t) => t.id === activeClip?.trackId)
  const clip = track?.clips.find((c) => c.id === activeClip?.clipId)
  const notes = clip?.type === 'midi' ? clip.notes : []

  // 目标剪辑被删除时自动关闭
  useEffect(() => {
    if (activeClip && (!track || !clip || clip.type !== 'midi')) {
      useUIStore.getState().setPianoRollOpen(false)
      useSelectionStore.getState().setActiveClip(null)
    }
  }, [activeClip?.trackId, activeClip?.clipId, track?.id, clip?.id, clip?.type])

  if (!track || !clip || clip.type !== 'midi') {
    return <div className="piano-roll pr-empty">双击时间线上的 MIDI 剪辑以编辑音符</div>
  }

  const bpm = project.transport.bpm
  const step = snapStepSeconds(bpm, snapDivision)
  const canvasW = Math.max(800, KEY_W + Math.max(clip?.duration ?? 4, 4) * zoomX + 200)
  const canvasH = NOTE_AREA_H + VEL_H

  useEffect(() => {
    setSelNotes(new Set())
  }, [activeClip?.clipId])

  // ---------- 绘制 ----------
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.max(1, Math.floor(canvasW * dpr))
    canvas.height = Math.max(1, Math.floor(canvasH * dpr))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, canvasW, canvasH)

    // 背景
    ctx.fillStyle = '#14171c'
    ctx.fillRect(0, 0, canvasW, canvasH)

    // 半音行
    for (let p = LOW; p < HIGH; p++) {
      const y = pitchToY(p)
      const black = [1, 3, 6, 8, 10].includes(p % 12)
      ctx.fillStyle = black ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.015)'
      ctx.fillRect(KEY_W, y, canvasW - KEY_W, ROW_H)
      // 行线
      ctx.strokeStyle = 'rgba(255,255,255,0.05)'
      ctx.beginPath()
      ctx.moveTo(KEY_W, y + ROW_H)
      ctx.lineTo(canvasW, y + ROW_H)
      ctx.stroke()
      // C 标记
      if (p % 12 === 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.16)'
        ctx.beginPath()
        ctx.moveTo(KEY_W, y)
        ctx.lineTo(canvasW, y)
        ctx.stroke()
      }
    }

    // 键盘
    for (let p = LOW; p < HIGH; p++) {
      const y = pitchToY(p)
      const black = [1, 3, 6, 8, 10].includes(p % 12)
      ctx.fillStyle = black ? '#1a1d24' : '#262b34'
      ctx.fillRect(0, y, KEY_W, ROW_H)
      ctx.strokeStyle = 'rgba(255,255,255,0.1)'
      ctx.beginPath()
      ctx.moveTo(0, y + ROW_H)
      ctx.lineTo(KEY_W, y + ROW_H)
      ctx.stroke()
      if (p % 12 === 0) {
        ctx.fillStyle = '#8b95a3'
        ctx.font = '9px system-ui'
        ctx.textBaseline = 'middle'
        ctx.fillText(`C${Math.floor(p / 12) - 1}`, 6, y + ROW_H / 2 + 1)
      }
    }

    // 纵向网格
    ctx.fillStyle = 'rgba(255,255,255,0.09)'
    if (step > 0) {
      const maxT = canvasW / zoomX
      for (let t = 0; t <= maxT; t += step) {
        const x = KEY_W + t * zoomX
        ctx.fillRect(x, 0, 1, NOTE_AREA_H)
      }
    }

    // 速度区背景
    ctx.fillStyle = '#1c2027'
    ctx.fillRect(KEY_W, NOTE_AREA_H, canvasW - KEY_W, VEL_H)
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'
    ctx.beginPath()
    ctx.moveTo(0, NOTE_AREA_H)
    ctx.lineTo(canvasW, NOTE_AREA_H)
    ctx.stroke()

    // 音符
    if (notes) {
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i]
        const x = timeToX(n.time)
        const y = pitchToY(n.pitch)
        const w = Math.max(2, n.duration * zoomX)
        const selected = selNotes.has(i)
        ctx.fillStyle = noteColor(n.pitch)
        ctx.globalAlpha = selected ? 1 : 0.75
        ctx.fillRect(x, y + 0.5, w, ROW_H - 1)
        ctx.globalAlpha = 1
        if (selected) {
          ctx.strokeStyle = '#ffffff'
          ctx.lineWidth = 1
          ctx.strokeRect(x - 0.5, y, w + 1, ROW_H)
          ctx.lineWidth = 1
        }
        // 速度条
        const vh = Math.max(2, (n.velocity / 127) * (VEL_H - 6))
        ctx.fillStyle = selected ? '#fde047' : '#64748b'
        ctx.fillRect(x, NOTE_AREA_H + VEL_H - vh - 3, Math.max(2, w), vh)
      }
    }

    // 选框
    if (marquee) {
      const x = Math.min(marquee.x0, marquee.x1)
      const y = Math.min(marquee.y0, marquee.y1)
      const w = Math.abs(marquee.x1 - marquee.x0)
      const h = Math.abs(marquee.y1 - marquee.y0)
      ctx.strokeStyle = '#60a5fa'
      ctx.fillStyle = 'rgba(96,165,250,0.15)'
      ctx.fillRect(x, y, w, h)
      ctx.strokeRect(x, y, w, h)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasW, canvasH, zoomX, step, notes, selNotes, marquee])

  const pitchToY = (pitch: number): number => (HIGH - 1 - pitch) * ROW_H
  const yToPitch = (y: number): number => HIGH - 1 - Math.floor(y / ROW_H)
  const timeToX = (t: number): number => KEY_W + t * zoomX
  const xToTime = (x: number): number => (x - KEY_W) / zoomX

  const hitTest = (time: number, pitch: number): number => {
    if (!notes) return -1
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i]
      if (pitch === n.pitch && time >= n.time - 0.03 && time <= n.time + n.duration + 0.03) return i
    }
    return -1
  }

  const editNotes = (fn: (ns: Note[]) => void): void => {
    if (!activeClip) return
    useProjectStore.getState().editMidiNotes(activeClip.trackId, activeClip.clipId, fn)
  }

  const onPointerDown = (e: React.PointerEvent): void => {
    if (e.button !== 0 || !activeClip) return
    ;(e.currentTarget as HTMLElement).focus()
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const time = xToTime(x)
    const pitch = yToPitch(y)

    // 速度区
    if (y > NOTE_AREA_H) {
      const idx = hitTest(time, pitch)
      if (idx >= 0) {
        if (!selNotes.has(idx)) setSelNotes(new Set([idx]))
        dragRef.current = {
          kind: 'velocity',
          startX: x,
          startY: y,
          x1: x,
          y1: y,
          originTimes: new Map(),
          originPitches: new Map(),
          startDur: 0
        }
        applyVelocity(e)
      }
      return
    }

    if (x < KEY_W) return

    if (tool === 'pencil') {
      const snapped = step > 0 ? snapValue(time, bpm, snapDivision) : time
      const dur = step > 0 ? Math.max(step, 0.05) : 0.25
      editNotes((ns) => {
        ns.push({ pitch: Math.max(0, Math.min(127, pitch)), time: snapped, duration: dur, velocity: 100 })
      })
      dragRef.current = {
        kind: 'pencil',
        startX: x,
        startY: y,
        x1: x,
        y1: y,
        originTimes: new Map(),
        originPitches: new Map(),
        startDur: dur
      }
      return
    }

    if (tool === 'erase') {
      const idx = hitTest(time, pitch)
      if (idx >= 0) {
        editNotes((ns) => {
          ns.splice(idx, 1)
        })
      }
      return
    }

    // select 工具
    const idx = hitTest(time, pitch)
    if (idx >= 0) {
      const selected = selNotes.has(idx)
      const next = new Set(e.shiftKey ? selNotes : new Set<number>())
      if (e.shiftKey && selected) next.delete(idx)
      else next.add(idx)
      setSelNotes(next)
      const n = notes[idx]
      const originTimes = new Map<number, number>()
      const originPitches = new Map<number, number>()
      next.forEach((i) => {
        originTimes.set(i, notes[i].time)
        originPitches.set(i, notes[i].pitch)
      })
      // 右边缘 → 调整时长
      const localX = time - n.time
      const edgePx = 5 / Math.max(zoomX, 1)
      const isEdge = localX > n.duration - edgePx
      dragRef.current = {
        kind: isEdge ? 'resize' : 'move',
        startX: x,
        startY: y,
        x1: x,
        y1: y,
        originTimes: isEdge ? new Map([[idx, n.time]]) : originTimes,
        originPitches: isEdge ? new Map([[idx, n.pitch]]) : originPitches,
        startDur: n.duration,
        resizeIdx: isEdge ? idx : undefined
      }
    } else {
      if (!e.shiftKey) setSelNotes(new Set())
      dragRef.current = {
        kind: 'marquee',
        startX: x,
        startY: y,
        x1: x,
        y1: y,
        originTimes: new Map(),
        originPitches: new Map(),
        startDur: 0
      }
      setMarquee({ x0: x, y0: y, x1: x, y1: y })
    }
  }

  const onPointerMove = (e: React.PointerEvent): void => {
    const d = dragRef.current
    if (!d) return
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top

    if (d.kind === 'velocity') {
      applyVelocity(e)
      return
    }

    if (d.kind === 'marquee') {
      d.x1 = x
      d.y1 = y
      setMarquee({ x0: d.startX, y0: d.startY, x1: x, y1: y })
      return
    }

    if (d.kind === 'pencil') {
      const start = xToTime(d.startX)
      const end = xToTime(x)
      const snappedStart = step > 0 ? snapValue(start, bpm, snapDivision) : start
      const snappedEnd = step > 0 ? snapValue(end, bpm, snapDivision) : end
      const dur = Math.max(0.05, snappedEnd - snappedStart)
      editNotes((ns) => {
        const last = ns[ns.length - 1]
        if (last) last.duration = dur
      })
      return
    }

    if (d.kind === 'move') {
      const dt = xToTime(x) - xToTime(d.startX)
      const dp = -(y - d.startY) / ROW_H
      editNotes((ns) => {
        for (const i of d.originTimes.keys()) {
          const n = ns[i]
          if (!n) continue
          const base = d.originTimes.get(i) ?? n.time
          const newTime = step > 0 ? snapValue(base + dt, bpm, snapDivision) : base + dt
          n.time = Math.max(0, newTime)
          const baseP = d.originPitches.get(i) ?? n.pitch
          n.pitch = Math.max(0, Math.min(127, Math.round(baseP + dp)))
        }
      })
      return
    }

    if (d.kind === 'resize' && d.resizeIdx !== undefined) {
      const i = d.resizeIdx
      const base = d.originTimes.get(i) ?? 0
      const dt = xToTime(x) - xToTime(d.startX)
      const newEnd = step > 0 ? snapValue(base + d.startDur + dt, bpm, snapDivision) : base + d.startDur + dt
      editNotes((ns) => {
        const n = ns[i]
        if (n) n.duration = Math.max(0.02, newEnd - n.time)
      })
      return
    }
  }

  const onPointerUp = (): void => {
    const d = dragRef.current
    dragRef.current = null
    if (d?.kind === 'marquee') {
      // 选框选择
      const x0 = Math.min(d.startX, d.x1)
      const x1 = Math.max(d.startX, d.x1)
      const y0 = Math.min(d.startY, d.y1)
      const y1 = Math.max(d.startY, d.y1)
      const t0 = xToTime(x0)
      const t1 = xToTime(x1)
      const p0 = yToPitch(y1)
      const p1 = yToPitch(y0)
      const next = new Set<number>()
      if (notes) {
        for (let i = 0; i < notes.length; i++) {
          const n = notes[i]
          if (n.time + n.duration >= t0 && n.time <= t1 && n.pitch >= p0 && n.pitch <= p1) next.add(i)
        }
      }
      setSelNotes(next)
      setMarquee(null)
    }
    if (d && d.kind !== 'marquee') {
      useProjectStore.getState().commitPreview()
    }
  }

  const applyVelocity = (e: React.PointerEvent): void => {
    const d = dragRef.current
    if (!d) return
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const y = e.clientY - rect.top
    const vel = Math.round(Math.max(1, Math.min(127, 127 * (1 - (y - NOTE_AREA_H) / VEL_H))))
    let targets: Set<number>
    if (selNotes.size > 0) {
      targets = selNotes
    } else {
      const idx = hitTest(xToTime(e.clientX - rect.left), yToPitch(y))
      targets = idx >= 0 ? new Set([idx]) : new Set()
    }
    if (targets.size === 0) return
    editNotes((ns) => {
      for (const i of targets) {
        if (ns[i]) ns[i].velocity = vel
      }
    })
  }

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      e.stopPropagation()
      if (selNotes.size === 0) return
      const indices = [...selNotes].sort((a, b) => b - a)
      editNotes((ns) => {
        for (const i of indices) ns.splice(i, 1)
      })
      setSelNotes(new Set())
    }
  }

  const quantize = (): void => {
    if (step <= 0) return
    editNotes((ns) => {
      const idxs = selNotes.size > 0 ? [...selNotes] : ns.map((_, i) => i)
      const quantized = quantizeNotes(
        idxs.map((i) => ns[i]),
        step
      )
      idxs.forEach((i, k) => {
        if (ns[i]) ns[i].time = quantized[k].time
      })
    })
  }

  const setTool = (t: EditTool): void => {
    useSelectionStore.getState().setTool(t)
  }

  const close = (): void => {
    useUIStore.getState().setPianoRollOpen(false)
    useSelectionStore.getState().setActiveClip(null)
  }

  return (
    <div className="piano-roll">
      <div className="pr-header">
        <span className="pr-title">钢琴卷帘 — {track?.name ?? ''}</span>
        <div className="pr-tools">
          {(['select', 'pencil', 'erase'] as EditTool[]).map((t) => (
            <button
              key={t}
              className={`pr-tool ${tool === t ? 'active' : ''}`}
              onClick={() => setTool(t)}
            >
              {t === 'select' ? '选择' : t === 'pencil' ? '画笔' : '擦除'}
            </button>
          ))}
          <button className="pr-tool" onClick={quantize} title="量化选中音符到网格">
            量化
          </button>
          <span className="pr-hint">拖拽移动 · 边缘改时长 · 底部调力度 · Delete 删除</span>
        </div>
        <button className="ts-x" onClick={close}>
          ×
        </button>
      </div>
      <div className="pr-scroll" ref={wrapRef} onWheel={(e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault()
          const ui = useUIStore.getState()
          ui.setZoomX(ui.zoomX * (e.deltaY < 0 ? 1.15 : 1 / 1.15))
        }
      }}>
        <canvas
          ref={canvasRef}
          tabIndex={0}
          className="pr-canvas"
          style={{ width: canvasW, height: canvasH }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onKeyDown={onKeyDown}
        />
      </div>
    </div>
  )
}
