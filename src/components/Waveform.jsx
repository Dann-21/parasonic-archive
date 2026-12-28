import { useMemo } from 'react'
import waves from '../data/waves.json'
import { BAR_HEIGHT as HEIGHT, barsPath } from '../shared/bars'

const LEVELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

function pathFor(id) {
  const wave = waves[id]
  if (!wave) return { path: `M0 ${HEIGHT / 2 - 0.5}H160V${HEIGHT / 2 + 0.5}H0Z`, seconds: 0 }
  return { path: barsPath([...wave[1]].map((c) => LEVELS.indexOf(c) / 63)), seconds: wave[0] }
}

function clock(seconds) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

// Draws the measured waveform and fills it as the sound plays.
// The slider on top makes it seekable by mouse, finger and keyboard.
export default function Waveform({ recording, progress = 0, onSeek }) {
  const { path, seconds } = useMemo(() => pathFor(recording.id), [recording.id])
  return (
    <div className="waveform">
      <svg aria-hidden="true" viewBox={`0 0 160 ${HEIGHT}`} preserveAspectRatio="none"><path d={path} /></svg>
      <svg aria-hidden="true" className="played" viewBox={`0 0 160 ${HEIGHT}`} preserveAspectRatio="none" style={{ clipPath: `inset(0 ${100 - progress * 100}% 0 0)` }}><path d={path} /></svg>
      <input
        type="range" min="0" max="1000"
        value={Math.round(progress * 1000)}
        aria-label={'Position in ' + recording.title}
        aria-valuetext={`${clock(progress * seconds)} of ${clock(seconds)}`}
        onChange={(e) => onSeek(recording, Number(e.target.value) / 1000)}
      />
    </div>
  )
}
