// 全局键盘快捷键

import {
  togglePlay,
  undoAction,
  redoAction,
  saveProject,
  openProject,
  newProject,
  exportWav,
  copySelection,
  pasteClipboard,
  cutSelection,
  duplicateSelection,
  selectAllClips,
  deleteSelection,
  splitAtPlayhead,
  seekTo,
  zoomIn,
  zoomOut
} from './actions'
import { useSelectionStore } from '@/state/selectionStore'

export function installShortcuts(): () => void {
  const onKey = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return
    }
    const ctrl = e.ctrlKey || e.metaKey
    const key = e.key.toLowerCase()

    if (key === ' ' && !ctrl) {
      e.preventDefault()
      togglePlay()
      return
    }
    if (ctrl && key === 'z' && !e.shiftKey) {
      e.preventDefault()
      undoAction()
      return
    }
    if ((ctrl && key === 'z' && e.shiftKey) || (ctrl && key === 'y')) {
      e.preventDefault()
      redoAction()
      return
    }
    if (ctrl && key === 's' && e.shiftKey) {
      e.preventDefault()
      void saveProject(true)
      return
    }
    if (ctrl && key === 's') {
      e.preventDefault()
      void saveProject()
      return
    }
    if (ctrl && key === 'o') {
      e.preventDefault()
      void openProject()
      return
    }
    if (ctrl && key === 'n') {
      e.preventDefault()
      newProject()
      return
    }
    if (ctrl && key === 'e') {
      e.preventDefault()
      void exportWav()
      return
    }
    if (ctrl && key === 'c') {
      e.preventDefault()
      copySelection()
      return
    }
    if (ctrl && key === 'v') {
      e.preventDefault()
      pasteClipboard()
      return
    }
    if (ctrl && key === 'x') {
      e.preventDefault()
      cutSelection()
      return
    }
    if (ctrl && key === 'd') {
      e.preventDefault()
      duplicateSelection()
      return
    }
    if (ctrl && key === 'a') {
      e.preventDefault()
      selectAllClips()
      return
    }
    if (key === 'delete' || key === 'backspace') {
      e.preventDefault()
      deleteSelection()
      return
    }
    if (key === 's' && !ctrl) {
      e.preventDefault()
      splitAtPlayhead()
      return
    }
    if (key === 'home') {
      e.preventDefault()
      seekTo(0)
      return
    }
    if (key === '+' || key === '=') {
      e.preventDefault()
      zoomIn()
      return
    }
    if (key === '-') {
      e.preventDefault()
      zoomOut()
      return
    }
    if (key === 'escape') {
      useSelectionStore.getState().clearSelection()
      return
    }
  }

  window.addEventListener('keydown', onKey)
  return () => window.removeEventListener('keydown', onKey)
}
