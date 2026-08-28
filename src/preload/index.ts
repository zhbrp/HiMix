import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron'
import type {
  ImportedAudioFile,
  SaveProjectPayload,
  SaveProjectResult,
  ImportResult,
  AppInfo
} from '@shared/ipc'

export interface HimixApi {
  importAudio: () => Promise<ImportResult>
  openProject: () => Promise<{ canceled: boolean; filePath?: string; content?: string }>
  writeStagedAsset: (id: string, ext: string, bytes: Uint8Array) => Promise<boolean>
  readStagedAsset: (id: string, ext: string) => Promise<Uint8Array | null>
  readProjectAsset: (dir: string, id: string, ext: string) => Promise<Uint8Array | null>
  readProjectFile: (filePath: string) => Promise<string | null>
  saveProject: (payload: SaveProjectPayload) => Promise<SaveProjectResult>
  saveAutosave: (projectJson: string) => Promise<boolean>
  readRecovery: () => Promise<string | null>
  clearRecovery: () => Promise<void>
  exportWav: (bytes: Uint8Array, suggestedName: string) => Promise<{ canceled: boolean }>
  appInfo: () => Promise<AppInfo>
  setTitle: (title: string) => Promise<void>
  onMenuAction: (cb: (action: string) => void) => () => void
}

const api: HimixApi = {
  importAudio: () => ipcRenderer.invoke('dialog:importAudio'),
  openProject: () => ipcRenderer.invoke('dialog:openProject'),
  writeStagedAsset: (id, ext, bytes) => ipcRenderer.invoke('asset:writeStaged', id, ext, bytes),
  readStagedAsset: (id, ext) => ipcRenderer.invoke('asset:readStaged', id, ext),
  readProjectAsset: (dir, id, ext) => ipcRenderer.invoke('asset:readFromDir', dir, id, ext),
  readProjectFile: (filePath) => ipcRenderer.invoke('project:read', filePath),
  saveProject: (payload) => ipcRenderer.invoke('project:save', payload),
  saveAutosave: (projectJson) => ipcRenderer.invoke('project:saveAutosave', projectJson),
  readRecovery: () => ipcRenderer.invoke('recovery:read'),
  clearRecovery: () => ipcRenderer.invoke('recovery:clear'),
  exportWav: (bytes, suggestedName) => ipcRenderer.invoke('export:wav', bytes, suggestedName),
  appInfo: () => ipcRenderer.invoke('app:info'),
  setTitle: (title) => ipcRenderer.invoke('window:setTitle', title),
  onMenuAction: (cb) => {
    const listener = (_e: IpcRendererEvent, action: string): void => cb(action)
    ipcRenderer.on('menu:action', listener)
    return () => {
      ipcRenderer.removeListener('menu:action', listener)
    }
  }
}

contextBridge.exposeInMainWorld('himix', api)
