import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sensorById, sensors } from '../shared/sensors'
import { BAR_HEIGHT, barsPath } from '../shared/bars'
import { VERSION } from '../mirror/method'
import { hertz, spectrumSvg } from '../mirror/spectrum'
import { bandsOf, download, pictureName, pictureOf, saveAll, table } from '../mirror/save'
import { PlayButton } from './Icons'
import Plate from './Plate'
import './MirrorView.css'

const kinds = { microphone: 'Microphones', geophone: 'Geophones', hydrophone: 'Hydrophones' }
const usual = { microphone: ['ultrasound'], geophone: ['infrasound'], hydrophone: ['infrasound', 'ultrasound'] }
const others = {
  microphone: { kind: 'microphone', name: '', low: 20, high: 20000 },
  geophone: { kind: 'geophone', name: '', low: 10, high: 1000 },
  hydrophone: { kind: 'hydrophone', name: '', low: 10, high: 100000 },
}

function remembered() {
  try {
    return JSON.parse(localStorage.getItem('mirror-sensor')) || {}
  } catch {
    return {}
  }
}

const clock = (s) => (s < 10 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)}:${String(Math.round(s % 60) % 60).padStart(2, '0')}`)

function Player({ result, playing, onPlay }) {
  const audioRef = useRef(null)
  const [progress, setProgress] = useState(0)
  const path = useMemo(() => barsPath(result.bars), [result.bars])

  useEffect(() => {
    const url = URL.createObjectURL(result.blob)
    const audio = new Audio(url)
    audioRef.current = audio
    const tick = () => setProgress(audio.duration ? audio.currentTime / audio.duration : 0)
    const ended = () => { setProgress(0); onPlay(null) }
    audio.addEventListener('timeupdate', tick)
    audio.addEventListener('ended', ended)
    return () => {
      audio.removeEventListener('timeupdate', tick)
      audio.removeEventListener('ended', ended)
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      URL.revokeObjectURL(url)
    }
  }, [result.blob, onPlay])

  useEffect(() => {
    if (playing) audioRef.current.play().catch(() => onPlay(null))
    else audioRef.current.pause()
  }, [playing, onPlay])

  return (
    <div className="mirror-player">
      <PlayButton playing={playing} label={result.name} onClick={() => onPlay(playing ? null : result.name)} />
      <div className="waveform">
        <svg aria-hidden="true" viewBox={`0 0 160 ${BAR_HEIGHT}`} preserveAspectRatio="none"><path d={path} /></svg>
        <svg aria-hidden="true" className="played" viewBox={`0 0 160 ${BAR_HEIGHT}`} preserveAspectRatio="none" style={{ clipPath: `inset(0 ${100 - progress * 100}% 0 0)` }}><path d={path} /></svg>
        <input
          type="range" min="0" max="1000" value={Math.round(progress * 1000)} aria-label={'Position in ' + result.name}
          onChange={(e) => { const a = audioRef.current; if (a.duration) a.currentTime = (Number(e.target.value) / 1000) * a.duration }}
        />
      </div>
    </div>
  )
}

function Spectrum({ job }) {
  const boxRef = useRef(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    watcher.observe(boxRef.current)
    return () => watcher.disconnect()
  }, [])
  const { source, sensor } = job
  const svg = width ? spectrumSvg({ source, sensor, bands: bandsOf(job), width }) : ''
  return (
    <figure className="mirror-spectrum">
      <div
        ref={boxRef} role="img" dangerouslySetInnerHTML={{ __html: svg }}
        aria-label={`Spectrum of ${source.name}. The file ends at ${hertz(source.rate / 2)}. ${sensor.name} is trusted to ${hertz(sensor.high)}.`}
      ></div>
      <figcaption>
        Level in dB below the maximum, for each Hz. Yellow is what was kept.
        {source.noise && ' The dashed line is a channel with nothing plugged in: the noise of the recorder itself.'}
      </figcaption>
    </figure>
  )
}

function Result({ result: r, source, sensor, playing, onPlay }) {
  const low = r.kind === 'infrasound'
  const title = low ? 'Infrasound, raised' : 'Ultrasound, lowered'
  if (!r.blob) return <div className="mirror-result"><h3>{title}</h3><p>{r.missing} Record at 96 or 192 kHz to reach the ultrasound.</p></div>
  const top = source.rate / 2
  return (
    <div className="mirror-result">
      <h3>{title}</h3>
      <p>
        {r.change[0].toUpperCase() + r.change.slice(1)}, {clock(r.seconds)} long. {low ? '10 Hz is heard at 160 Hz.' : `${hertz(Math.min(top, 40000))} is heard at ${hertz(Math.min(top, 40000) / r.speed)}.`}
      </p>
      <Player result={r} playing={playing} onPlay={onPlay} />
      <p>
        {r.present
          ? `There is more here than steady equipment noise: the level ${low ? 'below 20 Hz' : 'above 20 kHz'} moves by ${r.moves} dB during the recording.`
          : 'The level hardly moves and nothing stands out, so this may be only the noise of the equipment. Compare it with a quiet minute recorded the same way.'}
      </p>
      {low && sensor.kind === 'microphone' && r.present && <p className="mirror-warn">In the open air, much of this can be wind pressing on the microphone.</p>}
      {!low && top < 40000 && <p className="mirror-warn">The file was recorded at {source.rate / 1000} kHz, so only the range from 20 to {top / 1000} kHz could be kept. Record at 96 or 192 kHz to reach higher.</p>}
      {!low && sensor.high < top && <p className="mirror-warn">Above {hertz(sensor.high)} this sensor can no longer be trusted.</p>}
      <button type="button" className="pill" onClick={() => download(r.blob, r.name)}>Save {r.name}</button>
    </div>
  )
}

function Job({ job, playing, onPlay }) {
  const { source, results, sensor } = job
  return (
    <article className="mirror-job">
      <h2>{job.file.name}</h2>
      {source && (
        <p className="mirror-facts">
          {[sensor.name, source.recorder, `${source.rate / 1000} kHz, ${source.bits}-bit`, clock(source.seconds), source.date].filter(Boolean).join(', ')}
          {source.channels > 1 && `, channel ${source.channel} of ${source.channels}`}
        </p>
      )}
      {(job.state === 'waiting' || job.state === 'working') && (
        <p role="status">{job.state === 'waiting' ? 'Waiting' : `${job.stage || 'Reading'}, ${Math.round((job.share || 0) * 100)}%`}</p>
      )}
      {job.state === 'failed' && (
        <p className="mirror-warn">
          {job.wav ? 'This file could not be read to the end. Copy it again from the recorder and try once more.' : 'This is not a WAV file this page can read. MP3 and similar formats remove most ultrasound, so use the original from the recorder.'}
        </p>
      )}
      {source && <Spectrum job={job} />}
      {source?.clipped > 0 && <p className="mirror-warn">The recording is cut off at its loudest in {source.clipped} {source.clipped === 1 ? 'place' : 'places'}. This can create ultrasound that was never there.</p>}
      <div className="mirror-results">
        {results.map((r) => <Result key={r.kind} result={r} source={source} sensor={sensor} playing={playing === r.name} onPlay={onPlay} />)}
      </div>
      {job.state === 'done' && <button type="button" className="mirror-link" onClick={async () => download(await pictureOf(job), pictureName(job))}>Save the spectrum as a picture</button>}
    </article>
  )
}

export default function MirrorView() {
  const [choice, setChoice] = useState(() => { const id = remembered().id; return sensorById(id) || others[id] ? id : 'so104' })
  const [custom, setCustom] = useState(() => ({ ...others, ...remembered().custom }))
  const [wanted, setWanted] = useState(() => usual[(sensorById(choice) || others[choice]).kind])
  const [jobs, setJobs] = useState([])
  const [tested, setTested] = useState(null)
  const [over, setOver] = useState(false)
  const [playing, setPlaying] = useState(null)
  const [saving, setSaving] = useState('')
  const workerRef = useRef(null)
  const inputRef = useRef(null)

  const sensor = sensorById(choice) || { ...custom[choice], name: custom[choice].name.trim() || `Unnamed ${choice}` }
  const own = !sensorById(choice)
  const current = jobs.find((j) => j.state === 'working')
  const next = current ? null : jobs.find((j) => j.state === 'waiting')
  const finished = jobs.filter((j) => j.state === 'done')

  useEffect(() => {
    const worker = new Worker(new URL('../mirror/worker.js', import.meta.url), { type: 'module' })
    workerRef.current = worker
    const change = (fn) => setJobs((all) => all.map((j) => (j.state === 'working' ? fn(j) : j)))
    worker.onmessage = ({ data }) => {
      if (data.type === 'tested') setTested(data.passed)
      else if (data.type === 'progress') change((j) => ({ ...j, stage: data.stage, share: data.share }))
      else if (data.type === 'source') change((j) => ({ ...j, source: data.source }))
      else if (data.type === 'result') change((j) => ({ ...j, results: [...j.results, data] }))
      else if (data.type === 'done') change((j) => ({ ...j, state: 'done' }))
      else if (data.type === 'failed') change((j) => ({ ...j, state: 'failed', wav: data.wav }))
    }
    worker.onerror = () => { setTested(false); change((j) => ({ ...j, state: 'failed', wav: true })) }
    worker.postMessage({ type: 'test' })
    return () => worker.terminate()
  }, [])

  // recordings are done one at a time, in the order they came
  useEffect(() => {
    if (!next || tested !== true) return
    setJobs((all) => all.map((j) => (j.id === next.id ? { ...j, state: 'working' } : j)))
    workerRef.current.postMessage({ type: 'run', file: next.file, wanted: next.wanted, sensor: next.sensor })
  }, [next, tested])

  useEffect(() => {
    try {
      localStorage.setItem('mirror-sensor', JSON.stringify({ id: choice, custom }))
    } catch { /* only a convenience */ }
  }, [choice, custom])

  const play = useCallback((name) => setPlaying(name), [])

  function choose(id) {
    setChoice(id)
    setWanted(usual[(sensorById(id) || others[id]).kind])
  }

  function add(files) {
    const chosen = [...files].map((file) => ({ id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`, file, sensor, wanted, state: 'waiting', results: [] }))
    setJobs((all) => [...all, ...chosen])
  }

  function limit(key, value) {
    const number = Number(value)
    if (number > 0) setCustom((c) => ({ ...c, [choice]: { ...c[choice], [key]: number } }))
  }

  const ready = wanted.length > 0 && tested !== false

  return (
    <main className="parasonic mirror">
      <div className="mirror-top">
        <div className="mirror-words">
          <h1>Mirror</h1>
          <p className="mirror-intro">
            Turns a field recording into its parasonic mirror: infrasound raised, or ultrasound lowered, until it can be heard.
            Everything happens on your computer. Nothing is uploaded.
          </p>

          <label className="mirror-field">
            <span>What was it recorded with?</span>
            <select value={choice} onChange={(e) => choose(e.target.value)}>
              {Object.entries(kinds).map(([kind, label]) => (
                <optgroup key={kind} label={label}>
                  {sensors.filter((s) => s.kind === kind).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  <option value={kind}>Another {kind}</option>
                </optgroup>
              ))}
            </select>
          </label>
          {own ? (
            <div className="mirror-own">
              <label><span>Its name</span><input type="text" value={custom[choice].name} placeholder="Maker and model" onChange={(e) => setCustom((c) => ({ ...c, [choice]: { ...c[choice], name: e.target.value } }))} /></label>
              <label><span>Lowest, Hz</span><input key={choice + 'low'} type="number" min="0.1" step="any" defaultValue={custom[choice].low} onChange={(e) => limit('low', e.target.value)} /></label>
              <label><span>Highest, Hz</span><input key={choice + 'high'} type="number" min="1" step="any" defaultValue={custom[choice].high} onChange={(e) => limit('high', e.target.value)} /></label>
            </div>
          ) : (
            <p className="mirror-basis">Trusted from {hertz(sensor.low)} to {hertz(sensor.high)}, as {sensor.basis}.</p>
          )}

          <fieldset className="mirror-want">
            <legend>What should be made?</legend>
            {[['infrasound', 'Infrasound, 16 times faster'], ['ultrasound', 'Ultrasound, 4 times slower']].map(([kind, label]) => (
              <label key={kind}>
                <input type="checkbox" checked={wanted.includes(kind)} onChange={() => setWanted((w) => (w.includes(kind) ? w.filter((k) => k !== kind) : [...w, kind]))} />
                {label}
              </label>
            ))}
          </fieldset>
        </div>

        <div
          className={'mirror-drop' + (over ? ' over' : '')}
          onDragOver={(e) => { e.preventDefault(); setOver(true) }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); if (ready) add(e.dataTransfer.files) }}
        >
          <Plate angle={wanted.includes('ultrasound') ? -Math.PI / 2 : Math.PI / 2} sounding={Boolean(current) || over} volume={1} color={wanted.includes('ultrasound') ? 'var(--air)' : 'var(--blue)'} />
          <button type="button" disabled={!ready} onClick={() => inputRef.current.click()}>Drop WAV files here<br />or choose them</button>
          <input ref={inputRef} type="file" accept=".wav,.WAV,audio/wav" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = '' }} />
        </div>
      </div>

      <p className="mirror-test" role="status">
        {tested === null && 'Testing the method with known tones.'}
        {tested === true && 'Tested a moment ago with known tones: 10 Hz came out at 160 Hz, 40 kHz at 10 kHz, and audible tones were removed.'}
        {tested === false && 'The test with known tones failed in this browser, so nothing will be made. Try a recent version of Chrome, Edge, Firefox or Safari.'}
      </p>

      {finished.length > 0 && (
        <div className="mirror-save">
          <button
            type="button" className="pill record" disabled={Boolean(saving) && saving !== 'Saved'}
            onClick={async () => {
              setSaving('Saving')
              try { setSaving(await saveAll(finished) ? 'Saved' : '') } catch { setSaving('Not saved. Choose another folder and try again.') }
            }}
          >
            Save everything
          </button>
          <button type="button" className="pill" onClick={() => download(table(finished), 'parasonic-mirror.csv')}>Save the table only</button>
          <span role="status">{saving}</span>
        </div>
      )}

      {jobs.map((job) => <Job key={job.id} job={job} playing={playing} onPlay={play} />)}

      <section className="mirror-method">
        <h2>Method</h2>
        <div>
          <p>The recording is filtered once and then played at another speed. Nothing else is done to it. Every frequency is multiplied by the same number, so the original pitch can always be worked out from the one that is heard.</p>
          <dl>
            <dt>Infrasound</dt><dd>1 to 20 Hz is kept and played 16 times faster, four octaves up. Divide what you hear by 16.</dd>
            <dt>Ultrasound</dt><dd>Everything above 20 kHz is kept and played 4 times slower, two octaves down. Multiply what you hear by 4. Only files recorded above 192 kHz, with a sensor that reaches beyond 80 kHz, are played 8 times slower.</dd>
            <dt>Filter</dt><dd>Linear phase, 8191 taps, more than 100 dB of rejection.</dd>
            <dt>Edges</dt><dd>The start and end of the original are faded, over half a second for infrasound and a hundredth of a second for ultrasound, so that the cut does not make a click.</dd>
            <dt>Level</dt><dd>One gain for the whole file, so that its loudest point is at &minus;3 dB. The gain is written in the table.</dd>
            <dt>Sensor</dt><dd>Its limits are marked on the spectrum and written in the table. They are not corrected.</dd>
          </dl>
          <p>Seismologists call this audification, and bat researchers call it time expansion. The pitch is not shifted with the duration kept, because that breaks slow waves into pieces and moves them to frequencies that were never there.</p>
          <p className="mirror-cite">To cite it: Farrugia, D. (2026). Parasonic Mirror (version {VERSION}) [Software]. https://parasonicarchive.net/mirror</p>
        </div>
      </section>
    </main>
  )
}
