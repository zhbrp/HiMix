import { app, dialog, ipcMain, BrowserWindow } from 'electron'
import { readFile, writeFile, mkdir, copyFile, unlink } from 'fs/promises'
import { join, extname, basename } from 'path'
import type { ImportedAudioFile, SaveProjectPayload, SaveProjectResult, ImportResult } from '@shared/ipc'

const ASSET_ID_RE = /^[a-z0-9-]{8,64}$/i
const AUDIO_EXT = ['.wav', '.mp3', '.ogg', '.flac', '.opus', '.m4a', '.aac', '.aiff', '.aif']

function stagedAssetsDir(): string {
  return join(app.getPath('userData'), 'assets')
}

function autosavePath(): string {
  return join(app.getPath('userData'), 'himix-autosave.json')
}

function assetFilePath(dir: string, id: string, ext: string): string {
  const cleanExt = ext.replace(/[^a-zA-Z0-9.]/g, '').replace(/^\.+/, '')
  return join(dir, `${id}.${cleanExt || 'bin'}`)
}

function toUint8(buf: Buffer): Uint8Array {
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
}

async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true })
}

function getWindow(): BrowserWindow | null {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null
}

export function registerIpc(): void {
  // ---------- 音频导入 ----------
  ipcMain.handle('dialog:importAudio', async (): Promise<ImportResult> => {
    const win = getWindow()
    const result = win
      ? await dialog.showOpenDialog(win, {
          title: '导入音频文件',
          properties: ['openFile', 'multiSelections'],
          filters: [
            { name: '音频文件', extensions: ['wav', 'mp3', 'ogg', 'flac', 'opus', 'm4a', 'aac', 'aiff', 'aif'] },
            { name: '所有文件', extensions: ['*'] }
          ]
        })
      : await dialog.showOpenDialog({
          title: '导入音频文件',
          properties: ['openFile', 'multiSelections'],
          filters: [{ name: '音频文件', extensions: ['wav', 'mp3', 'ogg', 'flac', 'opus', 'm4a', 'aac', 'aiff', 'aif'] }]
        })

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true, files: [] }
    }

    const files: ImportedAudioFile[] = []
    for (const p of result.filePaths) {
      try {
        const buf = await readFile(p)
        files.push({
          name: basename(p),
          ext: extname(p).replace(/^\./, '').toLowerCase() || 'wav',
          data: toUint8(buf)
        })
      } catch {
        // 跳过读取失败的文件
      }
    }
    return { canceled: false, files }
  })

  // ---------- 资产暂存区（未保存工程的资产） ----------
  ipcMain.handle('asset:writeStaged', async (_e, id: string, ext: string, bytes: Uint8Array): Promise<boolean> => {
    if (!ASSET_ID_RE.test(id)) return false
    await ensureDir(stagedAssetsDir())
    await writeFile(assetFilePath(stagedAssetsDir(), id, ext), Buffer.from(bytes))
    return true
  })

  ipcMain.handle('asset:readStaged', async (_e, id: string, ext: string): Promise<Uint8Array | null> => {
    if (!ASSET_ID_RE.test(id)) return null
    try {
      const buf = await readFile(assetFilePath(stagedAssetsDir(), id, ext))
      return toUint8(buf)
    } catch {
      return null
    }
  })

  // ---------- 工程目录内资产 ----------
  ipcMain.handle('asset:readFromDir', async (_e, dir: string, id: string, ext: string): Promise<Uint8Array | null> => {
    if (!ASSET_ID_RE.test(id)) return null
    try {
      const buf = await readFile(assetFilePath(dir, id, ext))
      return toUint8(buf)
    } catch {
      return null
    }
  })

  // ---------- 工程文件读写 ----------
  ipcMain.handle('dialog:openProject', async (): Promise<{ canceled: boolean; filePath?: string; content?: string }> => {
    const win = getWindow()
    const result = win
      ? await dialog.showOpenDialog(win, {
          title: '打开工程',
          properties: ['openFile'],
          filters: [
            { name: 'HiMix 工程', extensions: ['himix'] },
            { name: '所有文件', extensions: ['*'] }
          ]
        })
      : await dialog.showOpenDialog({
          title: '打开工程',
          properties: ['openFile'],
          filters: [{ name: 'HiMix 工程', extensions: ['himix'] }]
        })
    if (result.canceled || result.filePaths.length === 0) return { canceled: true }
    try {
      const content = await readFile(result.filePaths[0], 'utf-8')
      return { canceled: false, filePath: result.filePaths[0], content }
    } catch {
      return { canceled: true }
    }
  })

  ipcMain.handle('project:read', async (_e, filePath: string): Promise<string | null> => {
    try {
      return await readFile(filePath, 'utf-8')
    } catch {
      return null
    }
  })

  ipcMain.handle(
    'project:save',
    async (_e, payload: SaveProjectPayload): Promise<SaveProjectResult> => {
      let filePath = payload.filePath
      if (!filePath || payload.saveAs) {
        const win = getWindow()
        const result = win
          ? await dialog.showSaveDialog(win, {
              title: '保存工程',
              defaultPath: 'himix-project.himix',
              filters: [{ name: 'HiMix 工程', extensions: ['himix'] }]
            })
          : await dialog.showSaveDialog({
              title: '保存工程',
              defaultPath: 'himix-project.himix',
              filters: [{ name: 'HiMix 工程', extensions: ['himix'] }]
            })
        if (result.canceled || !result.filePath) return { canceled: true }
        filePath = result.filePath
      }

      const dir = join(filePath, '..')
      const assetsDir = join(dir, 'assets')
      await ensureDir(assetsDir)

      for (const id of payload.assetIds) {
        if (!ASSET_ID_RE.test(id)) continue
        const meta = safeReadAssetMeta(payload.projectJson, id)
        if (!meta) continue
        const src = assetFilePath(stagedAssetsDir(), id, meta.ext)
        try {
          await copyFile(src, assetFilePath(assetsDir, id, meta.ext))
        } catch {
          // 暂存区缺少该资产时跳过复制
        }
      }

      await writeFile(filePath, payload.projectJson, 'utf-8')
      return { canceled: false, filePath }
    }
  )

  ipcMain.handle('project:saveAutosave', async (_e, projectJson: string): Promise<boolean> => {
    try {
      await writeFile(autosavePath(), projectJson, 'utf-8')
      return true
    } catch {
      return false
    }
  })

  ipcMain.handle('recovery:read', async (): Promise<string | null> => {
    try {
      return await readFile(autosavePath(), 'utf-8')
    } catch {
      return null
    }
  })

  ipcMain.handle('recovery:clear', async (): Promise<void> => {
    try {
      await unlink(autosavePath())
    } catch {
      // 不存在则忽略
    }
  })

  // ---------- 导出 WAV ----------
  ipcMain.handle('export:wav', async (_e, bytes: Uint8Array, suggestedName: string): Promise<{ canceled: boolean }> => {
    const win = getWindow()
    const result = win
      ? await dialog.showSaveDialog(win, {
          title: '导出 WAV',
          defaultPath: suggestedName || 'export.wav',
          filters: [{ name: 'WAV 音频', extensions: ['wav'] }]
        })
      : await dialog.showSaveDialog({
          title: '导出 WAV',
          defaultPath: 'export.wav',
          filters: [{ name: 'WAV 音频', extensions: ['wav'] }]
        })
    if (result.canceled || !result.filePath) return { canceled: true }
    await writeFile(result.filePath, Buffer.from(bytes))
    return { canceled: false }
  })

  // ---------- 窗口与应用信息 ----------
  ipcMain.handle('window:setTitle', (_e, title: string) => {
    const win = getWindow()
    if (win) win.setTitle(title ? `HiMix — ${title}` : 'HiMix')
  })

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    platform: process.platform
  }))
}

function safeReadAssetMeta(projectJson: string, id: string): { ext: string } | null {
  try {
    const parsed = JSON.parse(projectJson) as { assets?: Record<string, { ext?: string }> }
    const meta = parsed.assets?.[id]
    if (!meta || typeof meta.ext !== 'string') return null
    return { ext: meta.ext.replace(/[^a-zA-Z0-9.]/g, '') }
  } catch {
    return null
  }
}

export { AUDIO_EXT }
