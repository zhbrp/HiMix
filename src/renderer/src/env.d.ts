// 渲染进程环境声明

import type { HimixApi } from '../../preload/index'

declare global {
  interface Window {
    himix: HimixApi
  }

  interface MIDIMessageEvent extends Event {
    data: Uint8Array
  }
  interface MIDIInput {
    onmidimessage: ((ev: MIDIMessageEvent) => void) | null
    name: string
    manufacturer?: string
  }
  interface MIDIAccess {
    inputs: Map<string, MIDIInput>
    onstatechange: (() => void) | null
  }
  interface Navigator {
    requestMIDIAccess?: (opts?: { sysex: boolean }) => Promise<MIDIAccess>
  }
}

export {}
