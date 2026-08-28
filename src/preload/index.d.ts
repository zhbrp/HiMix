import type { HimixApi } from './index'

declare global {
  interface Window {
    himix: HimixApi
  }
}

export {}
