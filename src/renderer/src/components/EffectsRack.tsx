import { useProjectStore } from '@/state/projectStore'
import { useUIStore } from '@/state/uiStore'
import { FX_TYPES, FX_DEFS, FX_LABELS } from '@/audio/effects'
import { fxParamId } from '@/utils/automation'
import type { FxInstance } from '@shared/types'
import Slider from './Slider'

export default function EffectsRack(): JSX.Element {
  const trackId = useUIStore((s) => s.fxTrackId)
  const setFxTrack = useUIStore((s) => s.setFxTrack)
  const project = useProjectStore((s) => s.project)

  const isMaster = trackId === 'master'
  const track = project.tracks.find((t) => t.id === trackId)
  const list = isMaster ? project.master.effects : track?.effects ?? []
  const title = isMaster ? '主输出' : track?.name ?? ''

  const store = useProjectStore.getState()

  const addFx = (type: FxInstance['type']): void => {
    if (!trackId) return
    useProjectStore.getState().addFx(trackId, type)
  }

  const updateParam = (fxId: string, paramId: string, v: number): void => {
    if (!trackId) return
    useProjectStore.getState().mutatePreview((draft) => {
      const listRef = isMaster ? draft.master.effects : draft.tracks.find((t) => t.id === trackId)?.effects
      const fx = listRef?.find((f) => f.id === fxId)
      if (fx) fx.params[paramId] = v
    })
  }

  const updateMix = (fxId: string, v: number): void => {
    if (!trackId) return
    useProjectStore.getState().mutatePreview((draft) => {
      const listRef = isMaster ? draft.master.effects : draft.tracks.find((t) => t.id === trackId)?.effects
      const fx = listRef?.find((f) => f.id === fxId)
      if (fx) fx.mix = v
    })
  }

  return (
    <aside className="rack">
      <div className="rack-header">
        <span>效果器 — {title}</span>
        <button className="ts-x" onClick={() => setFxTrack(null)}>
          ×
        </button>
      </div>
      <div className="rack-body">
        {list.length === 0 && <div className="rack-empty">暂无效果器，从下方添加</div>}
        {list.map((fx, i) => {
          const def = FX_DEFS[fx.type]
          return (
            <div key={fx.id} className="fx-card">
              <div className="fx-head">
                <button
                  className={`fx-bypass ${fx.enabled ? 'on' : ''}`}
                  title={fx.enabled ? '旁通' : '启用'}
                  onClick={() => store.updateFx(trackId!, fx.id, { enabled: !fx.enabled })}
                >
                  {fx.enabled ? '启用' : '旁通'}
                </button>
                <span className="fx-name">
                  {i + 1}. {FX_LABELS[fx.type]}
                </span>
                <div className="fx-ops">
                  <button className="ts-x" disabled={i === 0} onClick={() => store.moveFx(trackId!, fx.id, -1)}>
                    ↑
                  </button>
                  <button className="ts-x" disabled={i === list.length - 1} onClick={() => store.moveFx(trackId!, fx.id, 1)}>
                    ↓
                  </button>
                  <button className="ts-x" onClick={() => store.removeFx(trackId!, fx.id)}>
                    ×
                  </button>
                </div>
              </div>
              <div className="fx-params">
                {def.params.map((p) => (
                  <div key={p.id} className="param-row">
                    {!isMaster && (
                      <button
                        className="fx-auto-btn"
                        title="为该参数打开自动化轨道"
                        onClick={() => {
                          useUIStore.getState().setAutomationParam(trackId!, fxParamId(fx.id, p.id))
                          useUIStore.getState().setAutomationVisible(trackId!, true)
                        }}
                      >
                        A
                      </button>
                    )}
                    <span className="param-label">{p.label}</span>
                    <Slider
                      value={fx.params[p.id] ?? p.default}
                      min={p.min}
                      max={p.max}
                      step={p.step}
                      log={p.log}
                      disabled={!fx.enabled}
                      onChange={(v) => updateParam(fx.id, p.id, v)}
                    />
                    <span className="param-value">
                      {p.log ? (fx.params[p.id] ?? p.default).toFixed(0) : (fx.params[p.id] ?? p.default).toFixed(2)}
                      {p.unit}
                    </span>
                  </div>
                ))}
                {(fx.type === 'delay' || fx.type === 'reverb' || fx.type === 'distortion' || fx.type === 'filter') && (
                  <div className="param-row">
                    <span className="param-label">湿/干</span>
                    <Slider value={fx.mix} min={0} max={1} step={0.01} disabled={!fx.enabled} onChange={(v) => updateMix(fx.id, v)} />
                    <span className="param-value">{fx.mix.toFixed(2)}</span>
                  </div>
                )}
              </div>
            </div>
          )
        })}
        <div className="fx-add">
          <span className="param-label">添加效果器</span>
          <select
            className="preset-select"
            value=""
            onChange={(e) => {
              if (e.target.value) {
                addFx(e.target.value as FxInstance['type'])
                e.target.value = ''
              }
            }}
          >
            <option value="">选择类型…</option>
            {FX_TYPES.map((t) => (
              <option key={t} value={t}>
                {FX_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
      </div>
    </aside>
  )
}
