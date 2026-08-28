import { useProjectStore } from '@/state/projectStore'
import { useTransportStore } from '@/state/transportStore'
import { useUIStore } from '@/state/uiStore'
import { uid } from '@shared/types'
import { getEngine } from '@/audio/instance'
import { snapValue } from '@/utils/snap'
import { importAudio } from '@/utils/actions'

export default function Library(): JSX.Element {
  const assets = useProjectStore((s) => s.project.assets)
  const items = Object.values(assets)

  const placeAtPlayhead = (assetId: string): void => {
    const { project } = useProjectStore.getState()
    const pos = snapValue(
      useTransportStore.getState().position,
      project.transport.bpm,
      useUIStore.getState().snapDivision
    )
    const track = project.tracks.find((t) => t.type === 'audio') ?? project.tracks[0]
    const meta = project.assets[assetId]
    if (!track || !meta) return
    useProjectStore.getState().mutate((draft) => {
      const t = draft.tracks.find((x) => x.id === track.id)
      if (t) {
        t.clips.push({
          id: uid(),
          type: 'audio',
          start: pos,
          duration: meta.duration,
          offset: 0,
          gain: 1,
          fadeIn: 0,
          fadeOut: 0,
          assetId
        })
      }
    })
    useUIStore.getState().toast('已放置到播放头位置', 'success')
  }

  const formatSize = (n: number): string => {
    if (n <= 0) return ''
    if (n > 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
    return `${(n / 1024).toFixed(0)} KB`
  }

  return (
    <aside className="library">
      <div className="lib-header">
        <span>素材库</span>
        <button className="btn small" onClick={() => void importAudio()}>
          ＋ 导入音频…
        </button>
      </div>
      <div className="lib-body">
        {items.length === 0 ? (
          <div className="lib-empty">
            尚无音频素材
            <br />
            点击「导入音频…」或直接拖放音频文件到时间线
          </div>
        ) : (
          items.map((a) => (
            <div key={a.id} className="lib-item" title={`${a.fileName} · ${a.duration.toFixed(2)}s`} onDoubleClick={() => placeAtPlayhead(a.id)}>
              <div className="lib-item-name">♪ {a.fileName}</div>
              <div className="lib-item-meta">
                {a.duration.toFixed(2)}s · {a.channels === 1 ? '单声道' : '立体声'}
                {a.size > 0 && ` · ${formatSize(a.size)}`}
                {getEngine().hasBuffer(a.id) ? '' : ' · 未加载'}
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  )
}
