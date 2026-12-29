import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { pages } from '../data/pages'
import { recordings } from '../data/recordings'
import { catColors, elementsForRecording } from '../shared/archive'
import { usePlayer } from '../shared/usePlayer'
import { spaceFromSite, useSpace } from '../shared/useSpace'
import Around from './Around'
import Download from './Download'
import { PlayButton } from './Icons'
import { CategoryTag, ElementTags } from './Tags'
import Waveform from './Waveform'
import './RecordingView.css'

// One sound. It starts at once as ordinary stereo; "from inside" loads its four
// channels and goes on from the same moment.
function Sound({ sound, space, color, stream, active, onActive, children }) {
  const inside = useSpace()
  const { state } = inside
  const open = state === 'open'
  const streaming = stream.trackId === sound.id
  const playing = open ? inside.playing : streaming && stream.playing
  const progress = open ? inside.progress : streaming ? stream.progress : 0

  // only one sound is heard at a time
  const { pause } = inside
  useEffect(() => { if (!active) pause() }, [active, pause])

  function toggle() {
    onActive(sound.id)
    if (!open) stream.toggle(sound)
    else if (inside.playing) inside.pause()
    else { stream.pause(); inside.play() }
  }

  // the stereo goes on until the four channels are there, and hands over
  const reached = useRef(0)
  useEffect(() => { reached.current = progress })
  function enter() {
    onActive(sound.id)
    inside.open(space.rate, spaceFromSite(sound.audioFile, space.rate), () => { stream.pause(); return reached.current }, space.gain)
  }

  return (
    <section className="page-sound">
      <Around angle={inside.angle} sounding={playing} active={open} color={color} label={'Direction to face in ' + sound.title} onTurn={inside.turn}>
        {space && !open && (
          <button type="button" className="page-enter" disabled={state === 'loading'} onClick={enter}>
            {state === 'loading' ? 'Loading' : 'Listen from inside'}
            <small>{state === 'failed' ? 'It did not load. Try again' : `headphones, ${space.megabytes} MB`}</small>
          </button>
        )}
      </Around>
      <div className="page-words">
        {children}
        <div className="page-player">
          <PlayButton playing={playing} loading={streaming && stream.loading} label={sound.title} onClick={toggle} />
          <Waveform recording={sound} progress={progress} onSeek={(r, f) => { onActive(r.id); if (open) inside.seek(f); else stream.seek(r, f) }} />
        </div>
        <Download sound={sound} label={space ? 'Download, four-channel AmbiX WAV' : /\.flac$/.test(sound.audioFile) ? 'Download FLAC' : 'Download WAV'} />
        <p className="page-hint">{open ? 'Drag the yellow point around the rings, or use the arrow keys, to turn.' : space ? 'Plays in stereo, facing the front.' : sound.hint || 'One channel: waves this long give no direction to hear.'}</p>
      </div>
    </section>
  )
}

export default function RecordingView() {
  const { number } = useParams()
  const stream = usePlayer()
  const [activeId, setActiveId] = useState(null)
  const onActive = useCallback((id) => setActiveId(id), [])
  const page = pages[number]
  // a conducted sound and its infrasound share a number: both are in the list
  const own = recordings.filter((r) => r.page === number)
  const recording = own[0]
  const mirror = own.find((r) => r.frequencyCategory === 'Infrasound') || recording

  useEffect(() => {
    if (!recording) return
    const before = document.title
    document.title = `${recording.title}, ${number}`
    window.scrollTo({ top: 0 })
    return () => { document.title = before }
  }, [recording, number])

  if (!page || !recording) {
    return (
      <main className="parasonic page">
        <h1>No such page</h1>
        <p>There is no recording with the number {number}. <Link to="/">Go to the list</Link></p>
      </main>
    )
  }

  const inList = recording !== mirror
  const original = inList ? { ...recording, ...page.original } : page.original
  const shared = { stream, onActive }
  const originalSound = original && (
    <Sound sound={original} space={original.space} color={inList ? catColors[recording.frequencyCategory] : 'var(--blue)'} active={activeId === original.id} {...shared}>
      <h2>Original</h2>
      <p>{original.text}</p>
    </Sound>
  )
  return (
    <main className="parasonic page">
      <header>
        <h1>{recording.title}</h1>
        <p className="page-meta">{own.map((r) => <CategoryTag key={r.id} category={r.frequencyCategory} />)} {number}, {recording.location}, {recording.date}</p>
        <p className="page-text">{page.text}</p>
        <ElementTags elements={elementsForRecording(recording)} />
      </header>

      {inList && originalSound}
      <Sound sound={{ ...mirror, hint: page.mirrorHint }} space={page.space} color={catColors[mirror.frequencyCategory]} active={activeId === mirror.id} {...shared}>
        <h2>Mirror</h2>
        <p>{page.mirrorText}</p>
      </Sound>
      {!inList && originalSound}

      <section className="page-facts">
        <h2>Recording</h2>
        <div>
          <dl>
            {page.facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
            <div><dt>Licence</dt><dd><a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Free to use, also commercially, when the recordist is named.</dd></div>
          </dl>
          <p className="page-cite">To cite it: {page.recordist} ({page.year}). {recording.title} ({number}) [Sound recording]. The Parasonic. https://parasonicarchive.net/recording/{number}</p>
          <p><Link to="/mirror">How a mirror is made, and tested</Link></p>
        </div>
      </section>
    </main>
  )
}
