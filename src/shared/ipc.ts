// 主进程 <-> 渲染进程 IPC 契约

export interface ImportedAudioFile {
  name: string
  ext: string
  data: Uint8Array
}

export interface SaveProjectPayload {
  /** 已有路径；saveAs 时忽略 */
  filePath: string | null
  saveAs: boolean
  projectJson: string
  /** 需要复制到工程目录的资产 id 列表 */
  assetIds: string[]
}

export interface SaveProjectResult {
  canceled: boolean
  filePath?: string
}

export interface ImportResult {
  canceled: boolean
  files: ImportedAudioFile[]
}

export interface AppInfo {
  version: string
  electron: string
  platform: string
}
