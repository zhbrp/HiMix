// 全局动作：播放/录音/导入/保存/打开/导出/剪贴板等

import type { Project, Clip, AssetMeta } from '@shared/types'
import { uid, PROJECT_FORMAT, PROJECT_VERSION } from '@shared/types'
import { useProjectStore } from '@/state/projectStore'
import { useTransportStore } from '@/state/transportStore'
import { useSelectionStore } from '@/state/selectionStore'
import { useUIStore } from '@/state/uiStore'
import { getEngine, resetEngine, getRecorder } from '@/audio/instance'
import { computePeaks } from '@/audio/peaks'
import { audioBufferToWav } from '@/audio/wav'
import { renderProjectToBuffer } from '@/audio/export'
import { startMidiCapture, stopMidiCapture, eventsToNotes } from '@/audio/midiInput'
import { snapValue } from '@/utils/snap'

// ---------- 播放控制 ----------

export async function ensureContext(): Promise<void> {
  await getEngine().resume()
}

export function togglePlay(): void {
  const engine = getEngine()
  engine.togglePlay()
  useTransportStore.getState().setPlaying(engine.playing)
}

export function stopPlayback(): void {
  const engine = getEngine()
  engine.stop()
  useTransportStore.getState().setPlaying(false)
}

export function seekTo(pos: number): void {
  getEngine().seek(pos)
}

export function goToStart(): void {
  seekTo(0)
}

// ---------- 录音 ----------

interface RecordSession {
  startPos: number
}

let recordSession: RecordSession | null = null

export async function toggleRecord(): Promise<void> {
  if (useTransportStore.getState().recording) {
    await stopRecording()
  } else {
    await startRecording()
  }
}

async function startRecording(): Promise<void> {
  const ui = useUIStore.getState()
  const project = useProjectStore.getState().project
  const armed = project.tracks.filter((t) => t.armed)
  if (armed.length === 0) {
    ui.toast('请先为要录音的轨道开启录音预备（轨道头部 ● 按钮）', 'error')
    return
  }
  await ensureContext()
  const engine = getEngine()
  const recorder = getRecorder()

  let audioOk = false
  for (const t of armed) {
    if (t.type !== 'audio') continue
    const g = engine.getGraph(t.id)
    if (!g) continue
    const ok = await recorder.startTrack(t.id, t.inputDeviceId, g.input)
    if (ok) audioOk = true
  }
  if (armed.some((t) => t.type === 'audio') && !audioOk) {
    ui.toast('无法访问录音输入设备', 'error')
    return
  }

  recordSession = { startPos: engine.position }
  if (armed.some((t) => t.type === 'midi')) startMidiCapture()

  useTransportStore.getState().setRecording(true)
  if (!engine.playing) {
    engine.play()
    useTransportStore.getState().setPlaying(true)
  }
  ui.toast('正在录音…', 'info')
}

async function stopRecording(): Promise<void> {
  const ui = useUIStore.getState()
  const session = recordSession
  recordSession = null
  useTransportStore.getState().setRecording(false)
  if (!session) return

  const engine = getEngine()
  const recorder = getRecorder()
  const results = await recorder.stopAll()
  const project = useProjectStore.getState().project

  const midiEvents = stopMidiCapture()
  const midiNotes = eventsToNotes(midiEvents)
  const armedMidi = project.tracks.filter((t) => t.type === 'midi' && t.armed)

  // 一次性提交所有资产与剪辑
  const store = useProjectStore.getState()
  store.mutate((draft) => {
    for (const [trackId, buf] of results) {
      if (!buf) continue
      const track = draft.tracks.find((t) => t.id === trackId)
      if (!track) continue
      const assetId = uid()
      draft.assets[assetId] = {
        id: assetId,
        fileName: `录音-${new Date().toLocaleTimeString('zh-CN', { hour12: false })}.wav`,
        ext: 'wav',
        duration: buf.duration,
        size: 0,
        channels: buf.numberOfChannels,
        sampleRate: buf.sampleRate,
        peaks: computePeaks(buf)
      }
      engine.setBuffer(assetId, buf)
      const bytes = audioBufferToWav(buf, 16)
      void window.himix.writeStagedAsset(assetId, 'wav', bytes).catch(() => undefined)
      track.clips.push({
        id: uid(),
        type: 'audio',
        start: session.startPos,
        duration: buf.duration,
        offset: 0,
        gain: 1,
        fadeIn: 0,
        fadeOut: 0,
        assetId
      })
    }
    if (midiNotes.length > 0) {
      let maxEnd = 0
      for (const n of midiNotes) maxEnd = Math.max(maxEnd, n.time + n.duration)
      for (const t of armedMidi) {
        const track = draft.tracks.find((x) => x.id === t.id)
        if (track) {
          track.clips.push({
            id: uid(),
            type: 'midi',
            start: session.startPos,
            duration: Math.max(0.5, maxEnd),
            offset: 0,
            gain: 1,
            notes: midiNotes.map((n) => ({ ...n }))
          })
        }
      }
    }
  })

  ui.toast('录音完成', 'success')
}

// ---------- 导入 ----------

interface IngestItem {
  name: string
  data: Uint8Array
}

/** 将音频字节解码为资产并放置剪辑 */
export async function ingestAudio(
  items: IngestItem[],
  targetTime?: number,
  targetTrackId?: string
): Promise<number> {
  const ui = useUIStore.getState()
  const engine = getEngine()
  const project = useProjectStore.getState().project
  const pos =
    targetTime !== undefined
      ? snapValue(targetTime, project.transport.bpm, useUIStore.getState().snapDivision)
      : snapValue(useTransportStore.getState().position, project.transport.bpm, useUIStore.getState().snapDivision)
  let placed = 0

  for (const f of items) {
    try {
      const ab = f.data.buffer.slice(f.data.byteOffset, f.data.byteOffset + f.data.byteLength) as ArrayBuffer
      const buf = await engine.ctx.decodeAudioData(ab)
      const assetId = uid()
      const ext = (f.name.split('.').pop() || 'wav').toLowerCase()
      const meta: AssetMeta = {
        id: assetId,
        fileName: f.name,
        ext,
        duration: buf.duration,
        size: f.data.byteLength,
        channels: buf.numberOfChannels,
        sampleRate: buf.sampleRate,
        peaks: computePeaks(buf)
      }
      useProjectStore.getState().mutate((draft) => {
        draft.assets[assetId] = meta
      })
      engine.setBuffer(assetId, buf)
      await window.himix.writeStagedAsset(assetId, ext, f.data)

      const track = targetTrackId
        ? project.tracks.find((t) => t.id === targetTrackId && t.type === 'audio')
        : project.tracks.find((t) => t.type === 'audio') ?? project.tracks[0]
      if (track) {
        const clipStart = pos + placed * 0.25
        useProjectStore.getState().mutate((draft) => {
          const t = draft.tracks.find((x) => x.id === track.id)
          if (t) {
            t.clips.push({
              id: uid(),
              type: 'audio',
              start: clipStart,
              duration: buf.duration,
              offset: 0,
              gain: 1,
              fadeIn: 0,
              fadeOut: 0,
              assetId
            })
          }
        })
        placed++
      }
    } catch {
      ui.toast(`无法解码音频文件：${f.name}`, 'error')
    }
  }
  return placed
}

export async function importFileList(files: File[], targetTime?: number, targetTrackId?: string): Promise<void> {
  const items: IngestItem[] = []
  for (const file of files) {
    const isAudio =
      /audio/i.test(file.type) || /\.(wav|mp3|ogg|flac|opus|m4a|aac|aiff|aif)$/i.test(file.name)
    if (!isAudio) continue
    try {
      items.push({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) })
    } catch {
      // 跳过读取失败的文件
    }
  }
  if (items.length === 0) return
  const placed = await ingestAudio(items, targetTime, targetTrackId)
  if (placed > 0) useUIStore.getState().toast(`已导入 ${placed} 个音频剪辑`, 'success')
}

export async function importAudio(): Promise<void> {
  const result = await window.himix.importAudio()
  if (result.canceled || result.files.length === 0) return
  const placed = await ingestAudio(
    result.files.map((f) => ({ name: f.name, data: f.data })),
    undefined,
    undefined
  )
  if (placed > 0) useUIStore.getState().toast(`已导入 ${placed} 个音频剪辑`, 'success')
}

// ---------- 保存 / 打开 / 新建 ----------

export async function saveProject(saveAs = false): Promise<void> {
  const ui = useUIStore.getState()
  const { project, filePath } = useProjectStore.getState()
  const assetIds = Object.keys(project.assets)
  const res = await window.himix.saveProject({
    filePath,
    saveAs,
    projectJson: JSON.stringify(project),
    assetIds
  })
  if (!res.canceled && res.filePath) {
    useProjectStore.getState().setProject(project, res.filePath, true)
    ui.toast(`已保存到 ${res.filePath}`, 'success')
  }
}

export async function openProject(): Promise<void> {
  const ui = useUIStore.getState()
  const { saved } = useProjectStore.getState()
  if (!saved && !window.confirm('当前工程有未保存的更改，继续打开将丢失这些更改。是否继续？')) return
  const res = await window.himix.openProject()
  if (res.canceled || !res.filePath || !res.content) return
  let parsed: Project
  try {
    parsed = JSON.parse(res.content) as Project
  } catch {
    ui.toast('工程文件已损坏，无法解析', 'error')
    return
  }
  if (parsed.format !== PROJECT_FORMAT) {
    ui.toast('不是有效的 HiMix 工程文件', 'error')
    return
  }
  const project = migrateProject(parsed)
  const dir = dirOf(res.filePath)
  resetEngine()
  const engine = getEngine()
  let failed = 0
  for (const meta of Object.values(project.assets)) {
    const bytes = await window.himix.readProjectAsset(dir, meta.id, meta.ext)
    if (bytes) {
      try {
        const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
        const buf = await engine.ctx.decodeAudioData(ab)
        engine.setBuffer(meta.id, buf)
      } catch {
        failed++
      }
    } else {
      failed++
    }
  }
  useProjectStore.getState().setProject(project, res.filePath, true)
  if (failed > 0) ui.toast(`${failed} 个音频资源加载失败`, 'error')
  else ui.toast('工程已打开', 'success')
}

export function newProject(): void {
  const { saved } = useProjectStore.getState()
  if (!saved && !window.confirm('当前工程有未保存的更改，新建将丢失这些更改。是否继续？')) return
  resetEngine()
  useProjectStore.getState().newProject()
}

// ---------- 导出 ----------

export async function exportWav(): Promise<void> {
  const ui = useUIStore.getState()
  ui.toast('正在离线渲染…', 'info')
  const { project } = useProjectStore.getState()
  const engine = getEngine()
  const rendered = await renderProjectToBuffer(project, engine)
  if (!rendered) {
    ui.toast('渲染失败', 'error')
    return
  }
  const bytes = audioBufferToWav(rendered, 16)
  const res = await window.himix.exportWav(bytes, `${sanitize(project.name) || 'himix'}.wav`)
  if (!res.canceled) ui.toast('导出完成', 'success')
}

// ---------- 剪贴板与编辑 ----------

export function copySelection(): void {
  const { project } = useProjectStore.getState()
  const { clipRefs } = useSelectionStore.getState()
  if (clipRefs.length === 0) return
  const clips = clipRefs
    .map((r) => project.tracks.find((t) => t.id === r.trackId)?.clips.find((c) => c.id === r.clipId))
    .filter((c): c is Clip => Boolean(c))
  if (clips.length === 0) return
  useSelectionStore.getState().setClipboard({
    trackId: clipRefs[0].trackId,
    clips: JSON.parse(JSON.stringify(clips)) as Clip[]
  })
}

export function cutSelection(): void {
  copySelection()
  deleteSelection()
}

export function deleteSelection(): void {
  const { clipRefs } = useSelectionStore.getState()
  if (clipRefs.length === 0) return
  useProjectStore.getState().removeClips(clipRefs)
  useSelectionStore.getState().clearSelection()
}

export function pasteClipboard(): void {
  const { clipboard } = useSelectionStore.getState()
  if (!clipboard || clipboard.clips.length === 0) return
  const { project } = useProjectStore.getState()
  const pos = snapValue(
    useTransportStore.getState().position,
    project.transport.bpm,
    useUIStore.getState().snapDivision
  )
  const srcTrack = project.tracks.find((t) => t.id === clipboard.trackId)
  const type = srcTrack?.type ?? clipboard.clips[0]?.type ?? 'audio'
  let targetId = srcTrack && srcTrack.type === type ? clipboard.trackId : ''
  if (!targetId) targetId = project.tracks.find((t) => t.type === type)?.id ?? ''
  if (!targetId) return

  const minStart = Math.min(...clipboard.clips.map((c) => c.start))
  useProjectStore.getState().mutate((draft) => {
    const t = draft.tracks.find((x) => x.id === targetId)
    if (!t) return
    for (const c of clipboard.clips) {
      const copy = JSON.parse(JSON.stringify(c)) as Clip
      copy.id = uid()
      copy.start = pos + (c.start - minStart)
      t.clips.push(copy)
    }
  })
}

export function selectAllClips(): void {
  const { project } = useProjectStore.getState()
  const refs = project.tracks.flatMap((t) => t.clips.map((c) => ({ trackId: t.id, clipId: c.id })))
  useSelectionStore.getState().setRefs(refs)
}

export function duplicateSelection(): void {
  const { clipRefs } = useSelectionStore.getState()
  if (clipRefs.length === 0) return
  useProjectStore.getState().duplicateClips(clipRefs)
}

export function splitAtPlayhead(): void {
  const pos = useTransportStore.getState().position
  const { clipRefs } = useSelectionStore.getState()
  useProjectStore.getState().splitClipsAt(pos, clipRefs.length > 0 ? clipRefs : undefined)
}

export function undoAction(): void {
  useProjectStore.getState().undo()
}

export function redoAction(): void {
  useProjectStore.getState().redo()
}

// ---------- 视图 ----------

export function zoomIn(): void {
  const s = useUIStore.getState()
  s.setZoomX(s.zoomX * 1.3)
}

export function zoomOut(): void {
  const s = useUIStore.getState()
  s.setZoomX(s.zoomX / 1.3)
}

// ---------- 菜单动作分发 ----------

export function handleMenuAction(action: string): void {
  switch (action) {
    case 'new':
      newProject()
      break
    case 'open':
      void openProject()
      break
    case 'save':
      void saveProject()
      break
    case 'saveAs':
      void saveProject(true)
      break
    case 'importAudio':
      void importAudio()
      break
    case 'export':
      void exportWav()
      break
    case 'undo':
      undoAction()
      break
    case 'redo':
      redoAction()
      break
    case 'copy':
      copySelection()
      break
    case 'paste':
      pasteClipboard()
      break
    case 'cut':
      cutSelection()
      break
    case 'duplicate':
      duplicateSelection()
      break
    case 'delete':
      deleteSelection()
      break
    case 'selectAll':
      selectAllClips()
      break
    case 'split':
      splitAtPlayhead()
      break
    case 'zoomIn':
      zoomIn()
      break
    case 'zoomOut':
      zoomOut()
      break
    case 'togglePianoRoll':
      useUIStore.getState().togglePianoRoll()
      break
    case 'toggleMixer':
      useUIStore.getState().toggleMixer()
      break
    case 'toggleLibrary':
      useUIStore.getState().toggleLibrary()
      break
    case 'about':
      void (async () => {
        const info = await window.himix.appInfo()
        useUIStore
          .getState()
          .toast(`HiMix v${info.version}（Electron ${info.electron}）· 数字音频工作站`, 'info')
      })()
      break
  }
}

// ---------- 崩溃恢复 ----------

export async function restoreRecovery(): Promise<void> {
  try {
    const json = await window.himix.readRecovery()
    if (!json) return
    const ok = window.confirm('检测到上次会话未保存的工程，是否恢复？')
    if (!ok) {
      await window.himix.clearRecovery()
      return
    }
    const parsed = JSON.parse(json) as Project
    if (parsed.format !== PROJECT_FORMAT) return
    const project = migrateProject(parsed)
    resetEngine()
    const engine = getEngine()
    for (const meta of Object.values(project.assets)) {
      const bytes = await window.himix.readStagedAsset(meta.id, meta.ext)
      if (!bytes) continue
      try {
        const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
        const buf = await engine.ctx.decodeAudioData(ab)
        engine.setBuffer(meta.id, buf)
      } catch {
        // 跳过
      }
    }
    useProjectStore.getState().setProject(project, null, false)
    useUIStore.getState().toast('已恢复上次未保存的工程', 'success')
  } catch {
    // 忽略恢复错误
  }
}

// ---------- 工具 ----------

function migrateProject(p: Project): Project {
  const project = JSON.parse(JSON.stringify(p)) as Project
  project.format = PROJECT_FORMAT
  project.version = PROJECT_VERSION
  project.transport.timeSignature = Array.isArray(project.transport.timeSignature)
    ? project.transport.timeSignature
    : [4, 4]
  project.master = {
    volume: project.master?.volume ?? 1,
    effects: project.master?.effects ?? [],
    automation: Array.isArray(project.master?.automation) ? project.master.automation : []
  }
  project.tracks = (project.tracks ?? []).map((t) => ({
    ...t,
    automation: Array.isArray(t.automation) ? t.automation : [],
    clips: (t.clips ?? []).map((c) => ({ ...c, offset: c.offset ?? 0, gain: c.gain ?? 1 }))
  }))
  return project
}

function dirOf(filePath: string): string {
  const parts = filePath.split(/[\\/]/)
  parts.pop()
  return parts.join('/') || '.'
}

function sanitize(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').trim()
}
