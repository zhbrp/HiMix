// 引擎与录音器单例

import { AudioEngine } from './engine'
import { AudioRecorder } from './recorder'
import { useProjectStore } from '@/state/projectStore'

let engine: AudioEngine | null = null
let recorder: AudioRecorder | null = null

export function getEngine(): AudioEngine {
  if (!engine) {
    engine = new AudioEngine(useProjectStore.getState().project)
  }
  return engine
}

export function resetEngine(): void {
  engine?.dispose()
  engine = new AudioEngine(useProjectStore.getState().project)
}

export function getRecorder(): AudioRecorder {
  if (!recorder) {
    recorder = new AudioRecorder(getEngine().ctx)
  }
  return recorder
}
