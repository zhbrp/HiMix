import { useEffect } from 'react'
import { useProjectStore } from '@/state/projectStore'
import { useTransportStore } from '@/state/transportStore'
import { useUIStore } from '@/state/uiStore'
import { getEngine } from '@/audio/instance'
import { initMidi } from '@/audio/midiInput'
import TransportBar from '@/components/TransportBar'
import Arrangement from '@/components/Arrangement'
import PianoRoll from '@/components/PianoRoll'
import Mixer from '@/components/Mixer'
import EffectsRack from '@/components/EffectsRack'
import InstrumentPanel from '@/components/InstrumentPanel'
import Library from '@/components/Library'
import Toasts from '@/components/Toasts'
import { installShortcuts } from '@/utils/shortcuts'
import { handleMenuAction, restoreRecovery } from '@/utils/actions'

export default function App(): JSX.Element {
  const libraryOpen = useUIStore((s) => s.libraryOpen)
  const mixerOpen = useUIStore((s) => s.mixerOpen)
  const pianoRollOpen = useUIStore((s) => s.pianoRollOpen)
  const fxTrackId = useUIStore((s) => s.fxTrackId)
  const instrumentTrackId = useUIStore((s) => s.instrumentTrackId)

  useEffect(() => {
    getEngine().syncProject(useProjectStore.getState().project)
    getEngine().setMetronome(useTransportStore.getState().metronomeOn)

    const unsubProject = useProjectStore.subscribe((s) => {
      getEngine().syncProject(s.project)
      window.himix.setTitle(s.project.name).catch(() => undefined)
    })
    const unsubMetro = useTransportStore.subscribe((s) => {
      getEngine().setMetronome(s.metronomeOn)
    })
    const unsubShortcuts = installShortcuts()
    const unsubMenu = window.himix.onMenuAction((a) => handleMenuAction(a))

    let raf = 0
    const loop = (): void => {
      useTransportStore.getState().setPosition(getEngine().position)
      getEngine().updateMeters()
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)

    window.himix.setTitle(useProjectStore.getState().project.name).catch(() => undefined)
    void initMidi().then((ok) => useUIStore.getState().setMidiAvailable(ok))
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((ds) => {
        useUIStore
          .getState()
          .setAudioInputs(ds.filter((d) => d.kind === 'audioinput'))
      })
      .catch(() => undefined)

    void restoreRecovery()

    return () => {
      cancelAnimationFrame(raf)
      unsubProject()
      unsubMetro()
      unsubShortcuts()
      unsubMenu()
    }
  }, [])

  return (
    <div className="app">
      <TransportBar />
      <div className="main-area">
        {libraryOpen && <Library />}
        <div className="center-area">
          <Arrangement />
          {pianoRollOpen && <PianoRoll />}
        </div>
        {fxTrackId && <EffectsRack />}
        {instrumentTrackId && <InstrumentPanel />}
      </div>
      {mixerOpen && <Mixer />}
      <Toasts />
    </div>
  )
}
