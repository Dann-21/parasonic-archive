import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { equipment, recognise } from '../shared/sensors'
import { layouts } from '../shared/ambisonic'
import { spaceFromBlob, useSpace } from '../shared/useSpace'
import { BAR_HEIGHT, barsPath } from '../shared/bars'
import { VERSION, infrasound, ultrasound } from '../mirror/method'
import { hertz, spectrumSvg } from '../mirror/spectrum'
import { aboutInfrasound, aboutUltrasound, speedAdvice, speedLabel } from '../mirror/words'
import { bandsOf, download, downloadAll, downloadTones, madeOf, pictureName, pictureOf, table } from '../mirror/save'
import { CloseIcon, PlayButton } from './Icons'
import Around from './Around'
import Plate from './Plate'
import './MirrorView.css'

const types = {
  directional: { label: 'Directional mic', usual: 'ultrasound' },
  condenser: { label: 'Condenser mic', usual: 'ultrasound' },
  omni: { label: 'Omni mic', usual: 'ultrasound' },
  ambisonic: { label: 'Ambisonic mic', usual: 'ultrasound' },
  detector: { label: 'Ultrasonic detector', usual: 'ultrasound', slower: 8 },
  geophone: { label: 'Geophone', usual: 'infrasound' },
  hydrophone: { label: 'Hydrophone', usual: 'both' },
  other: { label: 'Other kind of microphone', usual: 'both' },
}
const goals = { infrasound: 'Infrasound', ultrasound: 'Ultrasound', both: 'Both' }
const methods = { infrasound, ultrasound }
const sameSensor = (a, b) => ['kind', 'name', 'recorder', 'parameters', 'layout'].every((k) => a[k] === b[k])
const sameFile = (a, b) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified
const kindsOf = (goal) => (goal === 'both' ? ['infrasound', 'ultrasound'] : [goal])

const clock = (s) => (s < 10 ? `${s.toFixed(1)} seconds` : s < 60 ? `${Math.round(s)} seconds` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`)
const size = (bytes) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${Math.round(bytes / 1e6)} MB`)

function DownloadIcon() {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M8 1V10M4 6.5L8 10.5L12 6.5M2 14.5H14" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
}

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
      <PlayButton playing={playing} label={result.name} onClick={() => onPlay(playing ? null : result.blob)} />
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

// Four channels need headphones and a direction to face
function SpacePlayer({ result, playing, onPlay }) {
  const ended = useCallback(() => onPlay(null), [onPlay])
  const { state, progress, angle, open, play, pause, seek, turn } = useSpace(ended)
  const path = useMemo(() => barsPath(result.bars), [result.bars])

  useEffect(() => { if (!playing) pause() }, [playing, pause])

  function toggle() {
    if (playing) { onPlay(null); return }
    onPlay(result.blob)
    if (state === 'open') play()
    else open(result.rate, spaceFromBlob(result.blob, result.frames), () => progress)
  }

  return (
    <div className="mirror-space">
      <Around angle={angle} sounding={playing && state === 'open'} active={state === 'open'} color="var(--air)" label={'Direction to face in ' + result.name} onTurn={turn}>
        {state !== 'open' && <span>{state === 'failed' ? 'It could not be played' : 'Play, then drag the rings to turn. Needs headphones.'}</span>}
      </Around>
      <div className="mirror-player">
        <PlayButton playing={playing} loading={state === 'loading'} label={result.name} onClick={toggle} />
        <div className="waveform">
          <svg aria-hidden="true" viewBox={`0 0 160 ${BAR_HEIGHT}`} preserveAspectRatio="none"><path d={path} /></svg>
          <svg aria-hidden="true" className="played" viewBox={`0 0 160 ${BAR_HEIGHT}`} preserveAspectRatio="none" style={{ clipPath: `inset(0 ${100 - progress * 100}% 0 0)` }}><path d={path} /></svg>
          <input type="range" min="0" max="1000" value={Math.round(progress * 1000)} aria-label={'Position in ' + result.name} onChange={(e) => seek(Number(e.target.value) / 1000)} />
        </div>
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
      <div ref={boxRef} role="img" dangerouslySetInnerHTML={{ __html: svg }} aria-label={`Spectrum of ${source.name}. The file ends at ${hertz(source.rate / 2)}.`}></div>
      <figcaption>
        How strong each frequency is, from the lowest on the left to the highest on the right. {madeOf(job).length > 0 && 'Yellow is the part that was mirrored.'}
        {source.noise && ' The dashed line is a channel with nothing plugged in, which shows the noise of the recorder itself.'}
      </figcaption>
    </figure>
  )
}

// Three rings, filled one by one: a little, some, a lot
function Amount({ amount }) {
  return (
    <svg aria-hidden="true" className="mirror-amount" viewBox="0 0 44 44">
      {[20, 13, 6].map((r, i) => <circle key={r} r={r} cx="22" cy={42 - r} className={i >= 3 - amount ? 'on' : ''} />)}
    </svg>
  )
}

function Holds({ title, about }) {
  return (
    <div className="mirror-holds">
      <Amount amount={about.amount} />
      <div>
        <h3>{title}: {about.title.toLowerCase()}</h3>
        <p>{about.text}</p>
      </div>
    </div>
  )
}

// One version of the recording, at one speed
function Take({ take: r, playing, onPlay, onDrop }) {
  const low = r.kind === 'infrasound'
  const title = `${r.speed} times ${low ? 'faster' : 'slower'}`
  return (
    <li className="mirror-take">
      <h4>{title}</h4>
      <p>{clock(r.seconds)} long. {low ? `10 Hz is heard at ${hertz(10 * r.speed)}.` : `${hertz(20000)} is heard at ${hertz(20000 / r.speed)}.`}</p>
      {r.space ? <SpacePlayer result={r} playing={playing} onPlay={onPlay} /> : <Player result={r} playing={playing} onPlay={onPlay} />}
      <div className="mirror-actions">
        <button type="button" className="mirror-plain" onClick={() => download(r.blob, r.name)}><DownloadIcon /> Download <span>{r.space ? 'AmbiX WAV' : 'WAV'}, {size(r.blob.size)}</span></button>
        <button type="button" className="mirror-link" aria-label={`Remove the version ${title}`} onClick={() => onDrop(r)}>Remove</button>
      </div>
    </li>
  )
}

// All the versions of one kind, the first one made on top
function Series({ job, kind, busy, playing, onPlay, onMake, onDrop }) {
  const low = kind === 'infrasound'
  const takes = madeOf(job).filter((r) => r.kind === kind)
  const none = job.results.find((r) => r.kind === kind && !r.blob)
  if (takes.length === 0) {
    if (!none) return null
    const steady = low || job.source.holds.ultrasound.reason === 'steady'
    return (
      <div className="mirror-result none">
        <h3>No {kind} to mirror</h3>
        <p>Nothing was made, because this recording holds no useful {kind}.</p>
        {steady && <button type="button" className="mirror-link" disabled={busy} onClick={() => onMake(job.id, kind, none.speed)}>Make it anyway</button>}
      </div>
    )
  }
  const others = methods[kind].speeds.filter((s) => !takes.some((r) => r.speed === s))
  return (
    <div className="mirror-result">
      <h3>{low ? 'Infrasound, raised' : 'Ultrasound, lowered'}{takes.length > 1 && <span>{takes.length} versions</span>}</h3>
      {low && ['directional', 'condenser', 'omni', 'ambisonic'].includes(job.sensor.kind) && !job.source.layout && <p className="mirror-warn">In the open air, much of this can be wind pressing on the microphone.</p>}
      <ol className="mirror-takes">
        {takes.map((r) => <Take key={r.speed} take={r} playing={playing === r.blob} onPlay={onPlay} onDrop={(t) => onDrop(job.id, t)} />)}
      </ol>
      {others.length > 0 && (
        <div className="mirror-others" role="group" aria-label={`Add another speed of the ${kind}`}>
          <span>Add another speed</span>
          {others.map((s) => <button key={s} type="button" disabled={busy} aria-label={`Add ${s} times ${low ? 'faster' : 'slower'}`} onClick={() => onMake(job.id, kind, s)}>{s}×</button>)}
        </div>
      )}
    </div>
  )
}

function Job({ job, chosen, playing, onPlay, onMake, onDrop, onRelabel, onRemove }) {
  const [packing, setPacking] = useState('')
  const { source, results, sensor } = job
  const busy = job.state === 'waiting' || job.state === 'working'
  const takes = madeOf(job)
  const base = job.file.name.replace(/\.[^.]+$/, '')
  const progress = busy && <p role="status" className="mirror-busy">{job.state === 'waiting' ? 'Waiting for its turn' : `${job.stage || 'Reading'}, ${Math.round((job.share || 0) * 100)}%`}</p>

  async function saveThese() {
    setPacking('Packing the ZIP')
    try {
      await downloadAll([job], `${base}_mirror.zip`)
      setPacking('')
    } catch {
      setPacking('The ZIP could not be made. Download the versions one by one instead.')
    }
  }

  return (
    <article className="mirror-job">
      <div className="mirror-job-head">
        <h2>{job.file.name}</h2>
        {!busy && <button type="button" className="icon-btn" aria-label={'Remove ' + job.file.name} onClick={() => onRemove(job.id)}><CloseIcon /></button>}
      </div>
      {source && (
        <p className="mirror-facts">
          {equipment(sensor)}<br />
          The file: {[`${source.rate / 1000} kHz, ${source.bits}-bit`, clock(source.seconds), source.date].filter(Boolean).join(', ')}
          {source.layout ? `, four channels in ${layouts[source.layout].split(':')[0]}, all kept` : source.channels > 1 && `, channel ${source.channel} of ${source.channels}`}
        </p>
      )}
      {source && sensor.kind === 'ambisonic' && !source.layout && (
        <p className="mirror-warn">{source.channels === 4 ? 'The file doesn’t say in which order its four channels are, so only the loudest was used. Choose the order above, then change it here.' : `An ambisonic recording has four channels. This file has ${source.channels}, so its loudest was used and the directions are lost.`}</p>
      )}
      {job.state === 'done' && !sameSensor(sensor, chosen) && (
        <button type="button" className="mirror-link" onClick={() => onRelabel(job.id)}>Not right? Change it to: {equipment(chosen)}</button>
      )}
      {job.state === 'ready' && <p className="mirror-facts">Ready, {size(job.file.size)}. Nothing has been made yet.</p>}
      {results.length === 0 && progress}
      {(job.state === 'failed' || job.broken) && (
        <p className="mirror-warn">
          {job.wav ? 'This file could not be read to the end. Copy it again from the recorder and try once more.' : 'This is not a WAV file this page can read. MP3 and similar formats remove most ultrasound, so use the original from the recorder.'}
        </p>
      )}
      {source && (
        <>
          <Spectrum job={job} />
          <div className="mirror-pair">
            <Holds title="Infrasound" about={aboutInfrasound(source)} />
            <Holds title="Ultrasound" about={aboutUltrasound(source, sensor)} />
          </div>
          {source.clipped > 0 && <p className="mirror-warn">The recording is cut off at its loudest in {source.clipped} {source.clipped === 1 ? 'place' : 'places'}. This can create ultrasound that was never there.</p>}
        </>
      )}
      <div className="mirror-pair">
        {['infrasound', 'ultrasound'].map((kind) => <Series key={kind} job={job} kind={kind} busy={busy} playing={playing} onPlay={onPlay} onMake={onMake} onDrop={onDrop} />)}
      </div>
      {results.length > 0 && progress}
      {job.state === 'done' && (
        <div className="mirror-links">
          {takes.length > 1 && <button type="button" className="mirror-plain" disabled={packing === 'Packing the ZIP'} onClick={saveThese}>Download these {takes.length} versions, one ZIP</button>}
          <button type="button" className="mirror-link" onClick={async () => download(await pictureOf(job), pictureName(job))}>Download the spectrum as a picture</button>
          <button type="button" className="mirror-link" onClick={() => download(table([job]), `${base}_table.csv`)}>Download the settings as a table</button>
          <span role="status">{packing}</span>
        </div>
      )}
    </article>
  )
}

const pitch = (hz, digits) => (hz >= 1000 ? `${(hz / 1000).toFixed(digits && 3)} kHz` : `${hz.toFixed(digits)} Hz`)
const level = (db) => `${Math.abs(db) < 0.005 ? '' : db < 0 ? '\u2212' : '+'}${Math.abs(db).toFixed(2)} dB`

// What the page measured when it opened, next to what other programs give
function Test({ results }) {
  return (
    <section className="mirror-method">
      <h2>Test</h2>
      <div>
        <p>A true mirror multiplies every frequency by the same number, keeps its strength and lets nothing else through. Three comparisons show that this one does.</p>

        <h3>With arithmetic</h3>
        <p>Tones of known pitch are sent through each time this page opens. The result is then searched for its strongest tones, which have to be where the multiplication says.</p>
        {results ? ['infrasound', 'ultrasound'].map((kind) => (
          <table key={kind} className="mirror-table">
            <caption>{kind === 'infrasound' ? `Infrasound, ${results[kind].speed} times faster` : `Ultrasound, ${results[kind].speed} times slower`}, measured now in this browser</caption>
            <thead><tr><th scope="col">Sent in</th><th scope="col">Expected</th><th scope="col">Measured</th><th scope="col">Level</th></tr></thead>
            <tbody>
              {results[kind].rows.map((r) => (
                <tr key={r.sent}><th scope="row">{pitch(r.sent, 0)}</th><td>{pitch(r.goal, 2)}</td><td>{pitch(r.heard, 2)}</td><td>{level(r.level)}</td></tr>
              ))}
              <tr><th scope="row">{pitch(results[kind].removed.sent, 0)}</th><td>removed</td><td>removed</td><td>&minus;{Math.abs(results[kind].removed.level).toFixed(0)} dB</td></tr>
            </tbody>
          </table>
        )) : <p className="mirror-busy">Measuring</p>}

        <h3>With the usual pitch shift</h3>
        <p>Music programs change the pitch and keep the length. To do so they cut the sound into short pieces, often shorter than one slow wave. 10 Hz and 11 Hz, sent in together, show what that does:</p>
        <table className="mirror-table wrap">
          <thead><tr><th scope="col">16 times higher</th><th scope="col">Strongest tones</th><th scope="col">In the right place</th></tr></thead>
          <tbody>
            <tr><th scope="row">Expected</th><td>160 and 176 Hz</td><td>100%</td></tr>
            <tr><th scope="row">Mirror</th><td>160 and 176 Hz</td><td>100%</td></tr>
            <tr><th scope="row">Pitch shift, length kept</th><td>one, near 168 Hz</td><td>4%</td></tr>
          </tbody>
        </table>
        <p>The tone near 168 Hz was never in the recording. In five field recordings, the same pitch shift moved the balance between frequencies by 4 to 14 dB where it was worst. Mirror moved it by less than 0.1 dB. The price of being exact is time: a minute of infrasound becomes almost four seconds.</p>

        <h3>With a second program</h3>
        <p>The method was written again from its description, with other tools, and given the same files: an ocean, a guardrail, the ground under a tree and a rising test tone. The two results differ by a signal at least 87 dB weaker than the sound, more than 20,000 times smaller.</p>

        <h3>What it doesn't show</h3>
        <p>Levels are relative, because field microphones are seldom calibrated. The test proves where a frequency comes from, not what made it: an electronic whine is mirrored as faithfully as a bat.</p>

        <p className="mirror-small">Pitch shift: Rubber Band library, through FFmpeg 6.1. Second program: SciPy 1.18. Both compared on 29 December 2026.</p>
        <div className="mirror-links">
          <button type="button" className="mirror-link" onClick={() => downloadTones('infrasound')}>Download the infrasound tones</button>
          <button type="button" className="mirror-link" onClick={() => downloadTones('ultrasound')}>Download the ultrasound tones</button>
        </div>
      </div>
    </section>
  )
}

export default function MirrorView() {
  const [type, setType] = useState('omni')
  const [mic, setMic] = useState('')
  const [recorder, setRecorder] = useState('')
  const [parameters, setParameters] = useState('')
  const [layout, setLayout] = useState('')
  const [goal, setGoal] = useState('ultrasound')
  const [speeds, setSpeeds] = useState({ infrasound: infrasound.speed, ultrasound: ultrasound.speed })
  const [jobs, setJobs] = useState([])
  const [tested, setTested] = useState(null)
  const [test, setTest] = useState(null)
  const [over, setOver] = useState(false)
  const [playing, setPlaying] = useState(null)
  const [packing, setPacking] = useState('')
  const workerRef = useRef(null)
  const inputRef = useRef(null)
  const startRef = useRef(null)

  const kinds = kindsOf(goal)
  const current = jobs.find((j) => j.state === 'working')
  const next = current ? null : jobs.find((j) => j.state === 'waiting')
  const finished = jobs.filter((j) => j.state === 'done')
  const made = finished.reduce((s, j) => s + madeOf(j).length, 0)
  const left = jobs.filter((j) => j.state === 'waiting' || j.state === 'working').length
  const ready = tested !== false

  // the choices as they are now; they count when "Mirror" is pressed
  const sensor = { kind: type, label: types[type].label, name: mic.trim(), recorder: recorder.trim(), parameters: parameters.trim(), layout: type === 'ambisonic' ? layout : '', high: recognise(mic)?.high }
  // the versions a recording doesn't have yet
  const missing = (job) => kinds
    .filter((kind) => !(job.sensor.kind === 'geophone' && kind === 'ultrasound'))
    .filter((kind) => !job.results.some((r) => r.kind === kind && (!r.blob || r.speed === speeds[kind])))
    .map((kind) => ({ kind, speed: speeds[kind], force: job.results.some((r) => r.kind === kind) }))
  const fresh = jobs.filter((j) => j.state === 'ready')
  const extendable = finished.filter((j) => missing(j).length > 0)
  const again = extendable.filter((j) => j.again)
  const targets = fresh.length + again.length > 0 ? [...fresh, ...again] : extendable
  const canStart = ready && left === 0 && targets.length > 0
  const count = `${targets.length} ${targets.length === 1 ? 'recording' : 'recordings'}`

  useEffect(() => {
    const worker = new Worker(new URL('../mirror/worker.js', import.meta.url), { type: 'module' })
    workerRef.current = worker
    const change = (fn) => setJobs((all) => all.map((j) => (j.state === 'working' ? fn(j) : j)))
    worker.onmessage = ({ data }) => {
      if (data.type === 'tested') { setTested(data.passed); setTest(data.results) }
      else if (data.type === 'progress') change((j) => ({ ...j, stage: data.stage, share: data.share }))
      else if (data.type === 'source') change((j) => ({ ...j, source: data.source }))
      else if (data.type === 'result') change((j) => ({ ...j, results: [...j.results.filter((r) => r.kind !== data.kind || (r.blob && r.speed !== data.speed)), data] }))
      else if (data.type === 'done') change((j) => ({ ...j, state: 'done', broken: false }))
      else if (data.type === 'failed') change((j) => ({ ...j, ...(madeOf(j).length > 0 ? { state: 'done', broken: true } : { state: 'failed' }), wav: data.wav }))
    }
    worker.onerror = () => { setTested(false); change((j) => ({ ...j, state: 'failed', wav: true })) }
    worker.postMessage({ type: 'test' })
    return () => worker.terminate()
  }, [])

  // recordings are done one at a time, in the order they came
  useEffect(() => {
    if (!next || tested !== true) return
    setJobs((all) => all.map((j) => (j.id === next.id ? { ...j, state: 'working', stage: '', share: 0 } : j)))
    workerRef.current.postMessage({ type: 'run', file: next.file, wanted: next.wanted, sensor: next.sensor, known: next.source })
  }, [next, tested])

  const play = useCallback((blob) => setPlaying(blob), [])
  const remove = useCallback((id) => setJobs((all) => all.filter((j) => j.id !== id)), [])
  const make = useCallback((id, kind, speed) => setJobs((all) => all.map((j) => (j.id === id ? { ...j, state: 'waiting', wanted: [{ kind, speed, force: true }] } : j))), [])
  const drop = useCallback((id, take) => {
    setPlaying((blob) => (blob === take.blob ? null : blob))
    setJobs((all) => all.map((j) => (j.id === id ? { ...j, results: j.results.filter((r) => r !== take) } : j)))
  }, [])

  function chooseType(id) {
    setType(id)
    setGoal(types[id].usual)
    setSpeeds((s) => ({ ...s, ultrasound: types[id].slower || ultrasound.speed }))
  }

  function add(files) {
    const chosen = [...files]
    setPacking('')
    // a recording that is already here stays one entry, and new versions go under it
    setJobs((all) => chosen.reduce((list, file) => {
      if (!list.some((j) => sameFile(j.file, file))) return [...list, { id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`, file, sensor, state: 'ready', results: [] }]
      return list.map((j) => (!sameFile(j.file, file) ? j : j.state === 'failed' ? { ...j, file, sensor, state: 'ready' } : { ...j, again: true }))
    }, all))
  }

  // the equipment is written inside every file, so all versions are made again
  function relabel(id) {
    const deaf = sensor.kind === 'geophone'
    setPlaying(null)
    setJobs((all) => all.map((j) => {
      if (j.id !== id) return j
      const wanted = j.results
        .filter((r) => r.kind === 'infrasound' || (!deaf && r.blob))
        .map((r) => ({ kind: r.kind, speed: r.speed, force: Boolean(r.blob) }))
      return {
        ...j, state: 'waiting', sensor, results: [],
        wanted: wanted.length > 0 ? wanted : [{ kind: deaf ? 'infrasound' : 'ultrasound', speed: speeds[deaf ? 'infrasound' : 'ultrasound'] }],
        // what was measured stays true, unless it is now a geophone or no longer one
        source: (j.sensor.kind === 'geophone') === deaf && j.sensor.layout === sensor.layout ? j.source : undefined,
      }
    }))
  }

  function start() {
    if (!canStart) return
    const ids = new Set(targets.map((j) => j.id))
    setPacking('')
    // a new recording takes the microphone chosen now; one that was done keeps its own
    setJobs((all) => all.map((j) => {
      if (!ids.has(j.id)) return { ...j, again: false }
      if (j.state === 'ready') return { ...j, state: 'waiting', sensor, wanted: kinds.map((kind) => ({ kind, speed: speeds[kind] })) }
      return { ...j, state: 'waiting', again: false, wanted: missing(j) }
    }))
  }

  // Enter starts from anywhere on the page, except on a control that uses it
  const startNow = useRef(start)
  useEffect(() => { startNow.current = start })
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Enter' || e.repeat || e.target.closest?.('button, a, select, textarea')) return
      e.preventDefault()
      startNow.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // after files are added, the button is ready under the Enter key
  useEffect(() => {
    if (fresh.length > 0) startRef.current?.focus({ preventScroll: true })
  }, [fresh.length])

  async function saveAll() {
    setPacking('Packing the ZIP')
    try {
      await downloadAll(finished)
      setPacking('')
    } catch {
      setPacking('The ZIP could not be made. Download the sounds one by one instead.')
    }
  }

  return (
    <main className="parasonic mirror">
      <div className="mirror-top">
        <div className="mirror-words">
          <h1>Mirror</h1>
          <p className="mirror-intro">
            Turns a field recording into its parasonic mirror: infrasound raised, or ultrasound lowered, until it can be heard.
            Everything happens on this computer. Nothing is uploaded.
          </p>

          <div className="mirror-fields">
            <label>
              <span>Kind of microphone</span>
              <select value={type} onChange={(e) => chooseType(e.target.value)}>
                {Object.entries(types).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}
              </select>
            </label>
            <label>
              <span>Specific microphone used</span>
              <input type="text" value={mic} placeholder="Maker and model" onChange={(e) => setMic(e.target.value)} />
            </label>
            <label>
              <span>Recorder used <em>(optional)</em></span>
              <input type="text" value={recorder} placeholder="Maker and model" onChange={(e) => setRecorder(e.target.value)} />
            </label>
            <label>
              <span>Parameters of recording <em>(optional)</em></span>
              <input type="text" value={parameters} placeholder="48 kHz, 16-bit" onChange={(e) => setParameters(e.target.value)} />
            </label>
            {type === 'ambisonic' && (
              <label>
                <span>Order of the four channels</span>
                <select value={layout} onChange={(e) => setLayout(e.target.value)}>
                  <option value="">As written in the file</option>
                  {Object.entries(layouts).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            )}
          </div>

          <fieldset className="mirror-goal">
            <legend>What to listen for</legend>
            <div>
              {Object.entries(goals).map(([id, label]) => (
                <label key={id} className={goal === id ? 'on' : ''}>
                  <input type="radio" name="goal" value={id} checked={goal === id} disabled={type === 'geophone' && id !== 'infrasound'} onChange={() => setGoal(id)} />
                  {label}
                </label>
              ))}
            </div>
            {type === 'geophone' && <p className="mirror-hint">A geophone doesn't pick up ultrasound.</p>}
          </fieldset>

          <div className="mirror-fields">
            {kinds.map((kind) => (
              <label key={kind}>
                <span>{kind === 'infrasound' ? 'Raise the infrasound' : 'Lower the ultrasound'}</span>
                <select value={speeds[kind]} onChange={(e) => setSpeeds((s) => ({ ...s, [kind]: Number(e.target.value) }))}>
                  {methods[kind].speeds.map((s) => <option key={s} value={s}>{speedLabel(kind, s)}</option>)}
                </select>
                <small className="mirror-hint">{speedAdvice[kind][speeds[kind]]}</small>
              </label>
            ))}
          </div>
        </div>

        <div className="mirror-side">
          <div
            className={'mirror-drop' + (over ? ' over' : '')}
            onDragOver={(e) => { e.preventDefault(); setOver(true) }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); if (ready) add(e.dataTransfer.files) }}
          >
            <Plate angle={goal === 'infrasound' ? Math.PI / 2 : -Math.PI / 2} sounding={Boolean(current) || over} volume={1} color={goal === 'infrasound' ? 'var(--blue)' : 'var(--air)'} />
            <button type="button" disabled={!ready} onClick={() => inputRef.current.click()}>
              <span>
                {jobs.length ? 'Drop more WAV files' : 'Drop WAV files here'}<br />or choose them
                <small>{kinds.join(' + ')}</small>
              </span>
            </button>
            <input ref={inputRef} type="file" accept=".wav,.WAV,audio/wav" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = '' }} />
          </div>
          <button ref={startRef} type="button" className="mirror-start" disabled={!canStart} onClick={start}>
            {left > 0 ? 'Working' : targets.length === 0 ? 'Mirror' : fresh.length > 0 ? `Mirror ${count}` : `Mirror ${count} again`}
            {canStart && <span>to {kinds.map((k) => `${k} ${speeds[k]}×`).join(' and ')}</span>}
          </button>
          <p className="mirror-hint">
            {left > 0 ? 'One recording at a time.'
              : fresh.length > 0 ? 'Check the choices, then press the button or Enter.'
                : targets.length > 0 ? 'The new version is added under the ones already made.'
                  : finished.length > 0 ? 'Done. Add more files, or choose another speed to add a version.' : 'Add files first.'}
          </p>
        </div>
      </div>

      {tested === false && <p className="mirror-warn" role="alert">The test with known tones failed in this browser, so nothing will be made. Try a recent version of Chrome, Edge, Firefox or Safari.</p>}

      {jobs.length > fresh.length && (
        <div className="mirror-all">
          <p role="status">
            {left > 0 ? `${jobs.length - left - fresh.length} of ${jobs.length - fresh.length} recordings done` : `${jobs.length - fresh.length} ${jobs.length - fresh.length === 1 ? 'recording' : 'recordings'}, ${made} ${made === 1 ? 'sound' : 'sounds'} made`}
          </p>
          <button type="button" className="mirror-download" disabled={made === 0 || left > 0 || packing === 'Packing the ZIP'} onClick={saveAll}><DownloadIcon /> {made === 1 ? 'Download' : 'Download all'} <span>{made === 1 ? 'WAV' : 'one ZIP'}</span></button>
          <button type="button" className="mirror-plain" onClick={() => inputRef.current.click()}>Add more files</button>
          <span role="status">{packing}</span>
        </div>
      )}

      {jobs.map((job) => <Job key={job.id} job={job} chosen={sensor} playing={playing} onPlay={play} onMake={make} onDrop={drop} onRelabel={relabel} onRemove={remove} />)}

      <section className="mirror-method">
        <h2>Method</h2>
        <div>
          <p>The recording is filtered once and then played at another speed. Nothing else is done to it. Every frequency is multiplied by the same number, so the original pitch can always be worked out from the one that is heard.</p>
          <dl>
            <dt>Infrasound</dt><dd>1 to 20 Hz is kept and played faster. Divide what is heard by the speed: at 16 times, 160 Hz was 10 Hz.</dd>
            <dt>Ultrasound</dt><dd>Everything above 20 kHz is kept and played slower. Multiply what is heard by the speed: at 4 times, 10 kHz was 40 kHz.</dd>
            <dt>Speed</dt><dd>16 times for infrasound and 4 times for ultrasound are recommended, so that recordings can be compared. Any other choice is written in the file name and in the table.</dd>
            <dt>Ambisonic</dt><dd>All four channels get the same filter, speed and gain, so every sound stays in its direction. The result is written as AmbiX. Infrasound is the exception: its waves are longer than 17 metres and give no direction, so the four capsules are added into one pressure signal.</dd>
            <dt>Useful or not</dt><dd>A sound is only made if the band holds more than equipment noise: its level has to change, or a tone has to stand out, or it has to lie clearly above the noise of the recorder. With an ambisonic microphone, ultrasound has to reach all four capsules, and infrasound has to push them together.</dd>
            <dt>Filter</dt><dd>Linear phase, 8191 taps, more than 100 dB of rejection.</dd>
            <dt>Edges</dt><dd>The start and end of the original are faded, over half a second for infrasound and a hundredth of a second for ultrasound, so that the cut does not make a click.</dd>
            <dt>Level</dt><dd>One gain for the whole file, so that its loudest point is at &minus;3 dB. The gain is written in the table.</dd>
          </dl>
          <p>Seismologists call this audification, and bat researchers call it time expansion.</p>
        </div>
      </section>

      <Test results={test} />
      <p className="mirror-cite">To cite it: Farrugia, D. (2026). Parasonic Mirror (version {VERSION}) [Software]. https://parasonicarchive.net/mirror</p>
    </main>
  )
}
