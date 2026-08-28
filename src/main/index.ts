import { app, BrowserWindow, Menu, shell } from 'electron'
import { join } from 'path'
import { registerIpc } from './ipc'

let mainWindow: BrowserWindow | null = null

function sendAction(action: string): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('menu:action', action)
  }
}

function buildMenu(): void {
  const isMac = process.platform === 'darwin'
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [{ label: app.name, submenu: [{ role: 'about' as const }, { type: 'separator' as const, }, { role: 'quit' as const }] }]
      : []),
    {
      label: '文件',
      submenu: [
        { label: '新建工程', click: () => sendAction('new') },
        { label: '打开工程…', click: () => sendAction('open') },
        { type: 'separator' },
        { label: '保存', click: () => sendAction('save') },
        { label: '另存为…', click: () => sendAction('saveAs') },
        { type: 'separator' },
        { label: '导入音频…', click: () => sendAction('importAudio') },
        { type: 'separator' },
        { label: '导出 WAV…', click: () => sendAction('export') },
        { type: 'separator' },
        isMac ? { role: 'close' as const } : { label: '退出', role: 'quit' }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', click: () => sendAction('undo') },
        { label: '重做', click: () => sendAction('redo') },
        { type: 'separator' },
        { label: '复制', click: () => sendAction('copy') },
        { label: '粘贴', click: () => sendAction('paste') },
        { label: '剪切', click: () => sendAction('cut') },
        { label: '克隆', click: () => sendAction('duplicate') },
        { label: '删除', click: () => sendAction('delete') },
        { type: 'separator' },
        { label: '全选', click: () => sendAction('selectAll') },
        { label: '分割', click: () => sendAction('split') }
      ]
    },
    {
      label: '视图',
      submenu: [
        { label: '放大时间轴', click: () => sendAction('zoomIn') },
        { label: '缩小时间轴', click: () => sendAction('zoomOut') },
        { type: 'separator' },
        { label: '钢琴卷帘', click: () => sendAction('togglePianoRoll') },
        { label: '混音台', click: () => sendAction('toggleMixer') },
        { label: '素材库', click: () => sendAction('toggleLibrary') }
      ]
    },
    {
      label: '帮助',
      submenu: [
        { label: '关于 HiMix', click: () => sendAction('about') },
        {
          label: 'GitHub / 文档',
          click: () => shell.openExternal('https://github.com/')
        }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1100,
    minHeight: 680,
    show: false,
    backgroundColor: '#131519',
    title: 'HiMix',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  registerIpc()
  buildMenu()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
