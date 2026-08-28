import { useEffect, useRef } from 'react'
import type { Clip, Track } from '@shared/types'
import { useProjectStore } from '@/state/projectStore'
import { useSelectionStore } from '@/state/selectionStore'
import { useUIStore } from '@/state/uiStore'
import { snapValue } from '@/utils/snap'

interface DragState {
  mode: 'move' | 'resize' | 'gain' | 'fadeIn' | 'fadeOut'
  edge: 'left' | 'right' | null
  startX: number
  startY: number
  refs: { trackId: string; clipId: string }[]
  origins: { ref: { trackId: string; clipId: string }; start: number; trackIndex: number }[]
  startGain: number
  startFade: number
}

function Waveform({ assetId, width, height, color }: { assetId: string; width: number; height: number; color: string }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.max(1, Math.floor(width * dpr))
    canvas.height = Math.max(1, Math.floor(height * dpr))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)

    const meta = useProjectStore.getState().project.assets[assetId]
    if (!meta || meta.peaks.length < 2) return
    const peaks = meta.peaks
    const mid = height / 2
    const bucketW = width / (peaks.length / 2)

    ctx.fillStyle = color
    ctx.globalAlpha = 0.85
    for (let i = 0; i < peaks.length; i += 2) {
      const min = Math.max(-1, Math.min(1, peaks[i]))
      const max = Math.max(-1, Math.min(1, peaks[i + 1]))
      const x = i / 2 * bucketW
      const y0 = mid - max * mid
      const y1 = mid - min * mid
      ctx.fillRect(x, y0, Math.max(1, bucketW), Math.max(1, y1 - y0))
    }
    ctx.globalAlpha = 1
  }, [assetId, width, height, color])

  return <canvas ref={ref} className="waveform" style={{ width, height }} />
}

export default function ClipView({ track, clip, zoomX, trackHeight }: { track: Track; clip: Clip; zoomX: number; trackHeight: number }): JSX.Element {
  const drag = useRef<DragState | null>(null)
  const selected = useSelectionStore((s) => s.clipRefs.some((r) => r.clipId === clip.id))

  const left = clip.start * zoomX
  const width = Math.max(4, clip.duration * zoomX)
  const clipHeight = trackHeight - 6

  useEffect(() => {
    return () => {
      if (drag.current) {
        window.removeEventListener('pointermove', onMoveRef.current)
        window.removeEventListener('pointerup', onUpRef.current)
        useProjectStore.getState().commitPreview()
        drag.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onMoveRef = useRef<(e: PointerEvent) => void>(() => undefined)
  const onUpRef = useRef<(e: PointerEvent) => void>(() => undefined)

  const onPointerDown = (e: React.PointerEvent): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    const sel = useSelectionStore.getState()
    const isSelected = sel.clipRefs.some((r) => r.clipId === clip.id)
    let refs = isSelected ? [...sel.clipRefs] : [{ trackId: track.id, clipId: clip.id }]
    if (e.shiftKey && !isSelected) refs.push({ trackId: track.id, clipId: clip.id })
    sel.setRefs(refs)

    const el = e.currentTarget as HTMLElement
    const rect = el.getBoundingClientRect()
    const localX = e.clientX - rect.left
    const localY = e.clientY - rect.top

    let mode: DragState['mode'] = 'move'
    let edge: DragState['edge'] = null
    if (clip.type === 'audio') {
      if (localY < 10 && localX < 14 && clip.fadeIn >= 0) mode = 'fadeIn'
      else if (localY < 10 && localX > rect.width - 14 && clip.fadeOut >= 0) mode = 'fadeOut'
      else if (localY < 10) mode = 'gain'
      else if (localX < 7) {
        mode = 'resize'
        edge = 'left'
      } else if (localX > rect.width - 7) {
        mode = 'resize'
        edge = 'right'
      }
    } else if (localX < 7) {
      mode = 'resize'
      edge = 'left'
    } else if (localX > rect.width - 7) {
      mode = 'resize'
      edge = 'right'
    }

    const { project } = useProjectStore.getState()
    const origins = refs.map((r) => {
      const t = project.tracks.find((x) => x.id === r.trackId)
      const c = t?.clips.find((x) => x.id === r.clipId)
      return {
        ref: r,
        start: c?.start ?? 0,
        trackIndex: project.tracks.findIndex((x) => x.id === r.trackId)
      }
    })

    drag.current = {
      mode,
      edge,
      startX: e.clientX,
      startY: e.clientY,
      refs,
      origins,
      startGain: clip.gain,
      startFade:
        clip.type === 'audio' ? (mode === 'fadeIn' ? clip.fadeIn : mode === 'fadeOut' ? clip.fadeOut : 0) : 0
    }

    onMoveRef.current = (ev) => onMove(ev)
    onUpRef.current = () => onUp()
    window.addEventListener('pointermove', onMoveRef.current)
    window.addEventListener('pointerup', onUpRef.current)
  }

  const onMove = (e: PointerEvent): void => {
    const d = drag.current
    if (!d) return
    const store = useProjectStore.getState()
    const { project } = store
    const bpm = project.transport.bpm
    const div = useUIStore.getState().snapDivision
    const dx = (e.clientX - d.startX) / zoomX
    const dy = e.clientY - d.startY

    if (d.mode === 'move') {
      const dts = d.origins.map((o) => {
        const snapped = snapValue(o.start + dx, bpm, div)
        return snapped - o.start
      })
      const dTrack = Math.round(dy / (trackHeight + 2))
      store.moveClips(d.refs, dts, dTrack)
      return
    }

    // 主剪辑（指针下的那个）
    const primary = d.origins.find((o) => o.ref.clipId === clip.id) ?? d.origins[0]
    if (!primary) return

    if (d.mode === 'resize') {
      const asset = clip.type === 'audio' ? project.assets[clip.assetId] : null
      if (d.edge === 'left') {
        let newStart = snapValue(primary.start + dx, bpm, div)
        newStart = Math.min(newStart, primary.start + clip.duration - 0.02)
        newStart = Math.max(0, newStart)
        let newDur = primary.start + clip.duration - newStart
        let newOffset = clip.offset + (newStart - primary.start)
        if (asset) {
          newOffset = Math.max(0, Math.min(newOffset, asset.duration - 0.01))
          newDur = Math.min(newDur, asset.duration - newOffset)
        }
        store.resizeClip(track.id, clip.id, 'left', newStart, newDur, newOffset)
      } else {
        const endRaw = primary.start + clip.duration + dx
        const end = snapValue(endRaw, bpm, div)
        let newDur = Math.max(0.02, end - primary.start)
        if (asset) newDur = Math.min(newDur, asset.duration - clip.offset)
        store.resizeClip(track.id, clip.id, 'right', primary.start, newDur, clip.offset)
      }
      return
    }

    if (d.mode === 'gain') {
      const gain = Math.min(2, Math.max(0, d.startGain + (d.startY - e.clientY) / 50))
      store.mutatePreview((draft) => {
        const t = draft.tracks.find((x) => x.id === track.id)
        const c = t?.clips.find((x) => x.id === clip.id)
        if (c) c.gain = gain
      })
      return
    }

    if (d.mode === 'fadeIn') {
      const fade = Math.min(clip.duration, Math.max(0, d.startFade + dx))
      store.mutatePreview((draft) => {
        const t = draft.tracks.find((x) => x.id === track.id)
        const c = t?.clips.find((x) => x.id === clip.id)
        if (c && c.type === 'audio') c.fadeIn = fade
      })
      return
    }

    if (d.mode === 'fadeOut') {
      const fade = Math.min(clip.duration, Math.max(0, d.startFade - dx))
      store.mutatePreview((draft) => {
        const t = draft.tracks.find((x) => x.id === track.id)
        const c = t?.clips.find((x) => x.id === clip.id)
        if (c && c.type === 'audio') c.fadeOut = fade
      })
      return
    }
  }

  const onUp = (): void => {
    window.removeEventListener('pointermove', onMoveRef.current)
    window.removeEventListener('pointerup', onUpRef.current)
    useProjectStore.getState().commitPreview()
    drag.current = null
  }

  const onDoubleClick = (): void => {
    if (clip.type === 'midi') {
      useSelectionStore.getState().setActiveClip({ trackId: track.id, clipId: clip.id })
      useUIStore.getState().setPianoRollOpen(true)
    }
  }

  const cls = `clip ${clip.type === 'audio' ? 'audio-clip' : 'midi-clip'} ${selected ? 'selected' : ''}`
  const style: React.CSSProperties = { left, width, height: clipHeight }

  if (clip.type === 'audio') {
    return (
      <div className={cls} style={style} onPointerDown={onPointerDown} onDoubleClick={onDoubleClick} title={clip.id}>
        <Waveform assetId={clip.assetId} width={width} height={clipHeight} color={track.color} />
        {clip.fadeIn > 0.001 && (
          <div className="clip-fade fade-in" style={{ width: clip.fadeIn * zoomX, height: clipHeight }} />
        )}
        {clip.fadeOut > 0.001 && (
          <div className="clip-fade fade-out" style={{ width: clip.fadeOut * zoomX, height: clipHeight }} />
        )}
        {clip.gain !== 1 && <div className="clip-gain-label">{clip.gain.toFixed(2)}</div>}
        <div className="clip-handle fade-handle-in" />
        <div className="clip-handle fade-handle-out" />
        <div className="clip-handle gain-handle" />
      </div>
    )
  }

  // MIDI 迷你视图
  const noteViews = clip.notes.slice(0, 400).map((n, i) => {
    const top = (1 - (n.pitch - 36) / 60) * (clipHeight - 6)
    return (
      <div
        key={i}
        className="midi-note-mini"
        style={{
          left: n.time * zoomX,
          width: Math.max(2, n.duration * zoomX),
          top,
          height: Math.max(2, (clipHeight - 6) / 60)
        }}
      />
    )
  })

  return (
    <div className={cls} style={style} onPointerDown={onPointerDown} onDoubleClick={onDoubleClick} title={clip.id}>
      <div className="midi-mini-notes">{noteViews}</div>
      <div className="midi-clip-label">♪ {clip.notes.length} 音符</div>
    </div>
  )
}
