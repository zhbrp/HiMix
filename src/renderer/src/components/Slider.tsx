import { useRef } from 'react'
import { useProjectStore } from '@/state/projectStore'

interface SliderProps {
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  onCommit?: () => void
  log?: boolean
  disabled?: boolean
  className?: string
}

/**
 * 通用滑杆：拖动期间使用预览变更（单个撤销条目），松开后提交。
 * onChange 由父组件负责调用 mutatePreview 更新工程。
 */
export default function Slider({
  value,
  min,
  max,
  step = 0.01,
  onChange,
  onCommit,
  log = false,
  disabled = false,
  className = ''
}: SliderProps): JSX.Element {
  const dirty = useRef(false)

  const ensureSnapshot = (): void => {
    if (!dirty.current) {
      useProjectStore.getState().mutatePreview(() => undefined)
      dirty.current = true
    }
  }

  const finish = (): void => {
    if (dirty.current) {
      useProjectStore.getState().commitPreview()
      dirty.current = false
      onCommit?.()
    }
  }

  const toRaw = (v: number): number => {
    if (log) {
      if (v <= 0) return min
      const t = (Math.log(v / min) / Math.log(max / min)) * (max - min) + min
      return Math.min(max, Math.max(min, t))
    }
    return v
  }

  const fromRaw = (raw: number): number => {
    if (log) {
      const t = (raw - min) / (max - min)
      return min * Math.pow(max / min, t)
    }
    return raw
  }

  return (
    <input
      type="range"
      className={`slider ${className}`}
      min={min}
      max={max}
      step={log ? (max - min) / 1000 : step}
      value={toRaw(value)}
      disabled={disabled}
      onChange={(e) => {
        ensureSnapshot()
        onChange(fromRaw(parseFloat(e.target.value)))
      }}
      onPointerUp={finish}
      onKeyUp={finish}
      onBlur={finish}
    />
  )
}
