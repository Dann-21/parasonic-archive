import { lazy, Suspense, useState } from 'react'
import RadioView from './RadioView'
import './ListView.css'

// the mixer brings its own audio engine, so it is only fetched when opened
const MixerView = lazy(() => import('./MixerView'))

export default function MusicView() {
  const [subView, setSubView] = useState('radio')

  return (
    <main className="parasonic">
      <div className="subnav">
        <button type="button" className={'subnav-tab' + (subView === 'radio' ? ' active' : '')} onClick={() => setSubView('radio')}>Radio</button>
        <button type="button" className={'subnav-tab' + (subView === 'mixer' ? ' active' : '')} onClick={() => setSubView('mixer')}>Live Mixer</button>
      </div>
      {subView === 'radio' ? <RadioView /> : (
        <Suspense fallback={<p className="page-wait">Loading the mixer</p>}><MixerView /></Suspense>
      )}
    </main>
  )
}
