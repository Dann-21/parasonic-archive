import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { recognise } from '../shared/sensors'
import { BAR_HEIGHT, barsPath } from '../shared/bars'
import { VERSION, infrasound, ultrasound } from '../mirror/method'
import { hertz, spectrumSvg } from '../mirror/spectrum'
import { aboutInfrasound, aboutUltrasound, speedAdvice, speedLabel } from '../mirror/words'
import { bandsOf, download, downloadAll, madeOf, pictureName, pictureOf, table } from '../mirror/save'
import { CloseIcon, PlayButton } from './Icons'
import Plate from './Plate'
import './MirrorView.css'

const types = {
  directional: { label: 'Directional mic', usual: 'ultrasound' },
  condenser: { label: 'Condenser mic', usual: 'ultrasound' },
  omni: { label: 'Omni mic', usual: 'ultrasound' },
  detector: { label: 'Ultrasonic detector', usual: 'ultrasound', slower: 8 },
  geophone: { label: 'Geophone', usual: 'infrasound' },
  hydrophone: { label: 'Hydrophone', usual: 'both' },
  other: { label: 'Other kind of microphone', usual: 'both' },
}
const goals = { infrasound: 'Infrasound', ultrasound: 'Ultrasound', both: 'Both' }
const methods = { infrasound, ultrasound }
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

function Result({ job, result: r, busy, playing, onPlay, onRemake }) {
  const low = r.kind === 'infrasound'
  const name = low ? 'infrasound' : 'ultrasound'
  if (!r.blob) {
    const steady = low || job.source.holds.ultrasound.reason === 'steady'
    return (
      <div className="mirror-result none">
        <h3>No {name} to mirror</h3>
        <p>Nothing was made, because this recording holds no useful {name}.</p>
        {steady && <button type="button" className="mirror-link" disabled={busy} onClick={() => onRemake(job.id, r.kind, null, true)}>I know there is some. Make it anyway</button>}
      </div>
    )
  }
  return (
    <div className="mirror-result">
      <h3>{low ? 'Infrasound, raised' : 'Ultrasound, lowered'}</h3>
      <Player result={r} playing={playing} onPlay={onPlay} />
      <p>{r.speed} times {low ? 'faster' : 'slower'}, {clock(r.seconds)} long. {low ? `10 Hz is heard at ${hertz(10 * r.speed)}.` : `${hertz(20000)} is heard at ${hertz(20000 / r.speed)}.`}</p>
      {low && ['directional', 'condenser', 'omni'].includes(job.sensor.kind) && <p className="mirror-warn">In the open air, much of this can be wind pressing on the microphone.</p>}
      <div className="mirror-actions">
        <button type="button" className="mirror-download" onClick={() => download(r.blob, r.name)}><DownloadIcon /> Download <span>WAV, {size(r.blob.size)}</span></button>
        <label>
          <span>Speed</span>
          <select value={r.speed} disabled={busy} onChange={(e) => onRemake(job.id, r.kind, Number(e.target.value), true)}>
            {methods[r.kind].speeds.map((s) => <option key={s} value={s}>{s} times {low ? 'faster' : 'slower'}</option>)}
          </select>
        </label>
      </div>
    </div>
  )
}

function Job({ job, playing, onPlay, onRemake, onRemove }) {
  const { source, results, sensor } = job
  const busy = job.state === 'waiting' || job.state === 'working'
  return (
    <article className="mirror-job">
      <div className="mirror-job-head">
        <h2>{job.file.name}</h2>
        {!busy && <button type="button" className="icon-btn" aria-label={'Remove ' + job.file.name} onClick={() => onRemove(job.id)}><CloseIcon /></button>}
      </div>
      {source && (
        <p className="mirror-facts">
          {[[sensor.label, sensor.name].filter(Boolean).join(': '), sensor.parameters, source.recorder, `${source.rate / 1000} kHz, ${source.bits}-bit`, clock(source.seconds), source.date].filter(Boolean).join(', ')}
          {source.channels > 1 && `, channel ${source.channel} of ${source.channels}`}
        </p>
      )}
      {job.state === 'ready' && <p className="mirror-facts">Ready, {size(job.file.size)}. Nothing has been made yet.</p>}
      {busy && <p role="status" className="mirror-busy">{job.state === 'waiting' ? 'Waiting for its turn' : `${job.stage || 'Reading'}, ${Math.round((job.share || 0) * 100)}%`}</p>}
      {job.state === 'failed' && (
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
        {results.map((r) => <Result key={r.kind} job={job} result={r} busy={busy} playing={Boolean(r.blob) && playing === r.blob} onPlay={onPlay} onRemake={onRemake} />)}
      </div>
      {job.state === 'done' && (
        <div className="mirror-links">
          <button type="button" className="mirror-link" onClick={async () => download(await pictureOf(job), pictureName(job))}>Download the spectrum as a picture</button>
          <button type="button" className="mirror-link" onClick={() => download(table([job]), `${job.file.name.replace(/\.[^.]+$/, '')}_table.csv`)}>Download the settings as a table</button>
        </div>
      )}
    </article>
  )
}

export default function MirrorView() {
  const [type, setType] = useState('omni')
  const [mic, setMic] = useState('')
  const [parameters, setParameters] = useState('')
  const [goal, setGoal] = useState('ultrasound')
  const [speeds, setSpeeds] = useState({ infrasound: infrasound.speed, ultrasound: ultrasound.speed })
  const [jobs, setJobs] = useState([])
  const [tested, setTested] = useState(null)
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
  const sensor = { kind: type, label: types[type].label, name: mic.trim(), parameters: parameters.trim(), high: recognise(mic)?.high }
  const setup = JSON.stringify([sensor, kinds, kinds.map((k) => speeds[k])])
  const fresh = jobs.filter((j) => j.state === 'ready')
  const outdated = finished.filter((j) => j.setup !== setup)
  const targets = fresh.length > 0 ? fresh : outdated
  const canStart = ready && left === 0 && targets.length > 0
  const count = `${targets.length} ${targets.length === 1 ? 'recording' : 'recordings'}`

  useEffect(() => {
    const worker = new Worker(new URL('../mirror/worker.js', import.meta.url), { type: 'module' })
    workerRef.current = worker
    const change = (fn) => setJobs((all) => all.map((j) => (j.state === 'working' ? fn(j) : j)))
    worker.onmessage = ({ data }) => {
      if (data.type === 'tested') setTested(data.passed)
      else if (data.type === 'progress') change((j) => ({ ...j, stage: data.stage, share: data.share }))
      else if (data.type === 'source') change((j) => ({ ...j, source: data.source }))
      else if (data.type === 'result') change((j) => ({ ...j, results: j.results.some((r) => r.kind === data.kind) ? j.results.map((r) => (r.kind === data.kind ? data : r)) : [...j.results, data] }))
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
    setJobs((all) => all.map((j) => (j.id === next.id ? { ...j, state: 'working', stage: '', share: 0 } : j)))
    workerRef.current.postMessage({ type: 'run', file: next.file, wanted: next.wanted, speeds: next.speeds, sensor: next.sensor, known: next.source, force: next.force })
  }, [next, tested])

  const play = useCallback((blob) => setPlaying(blob), [])
  const remove = useCallback((id) => setJobs((all) => all.filter((j) => j.id !== id)), [])
  const remake = useCallback((id, kind, speed, force) => {
    setPlaying(null)
    setJobs((all) => all.map((j) => (j.id === id ? { ...j, state: 'waiting', wanted: [kind], force, speeds: speed ? { ...j.speeds, [kind]: speed } : j.speeds } : j)))
  }, [])

  function chooseType(id) {
    setType(id)
    setGoal(types[id].usual)
    setSpeeds((s) => ({ ...s, ultrasound: types[id].slower || ultrasound.speed }))
  }

  function add(files) {
    const chosen = [...files].map((file) => ({ id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`, file, sensor, state: 'ready', results: [] }))
    setPacking('')
    setJobs((all) => [...all, ...chosen])
  }

  function start() {
    if (!canStart) return
    const ids = new Set(targets.map((j) => j.id))
    setPlaying(null)
    setPacking('')
    setJobs((all) => all.map((j) => {
      if (!ids.has(j.id)) return j
      // what was measured stays true, unless it is now said to be a geophone or no longer one
      const same = (j.sensor.kind === 'geophone') === (sensor.kind === 'geophone')
      return { ...j, state: 'waiting', sensor, wanted: kinds, speeds, setup, force: false, results: [], source: same ? j.source : undefined }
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
            Everything happens on your computer. Nothing is uploaded.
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
              <span>Parameters of recording <em>(optional)</em></span>
              <input type="text" value={parameters} placeholder="48 kHz, 16-bit" onChange={(e) => setParameters(e.target.value)} />
            </label>
          </div>

          <fieldset className="mirror-goal">
            <legend>What do you want to hear?</legend>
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
                {jobs.length ? 'Drop more WAV files' : 'Drop your WAV files here'}<br />or choose them
                <small>{kinds.join(' + ')}</small>
              </span>
            </button>
            <input ref={inputRef} type="file" accept=".wav,.WAV,audio/wav" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = '' }} />
          </div>
          <button ref={startRef} type="button" className="mirror-start" disabled={!canStart} onClick={start}>
            {left > 0 ? 'Working' : fresh.length > 0 ? `Mirror ${count}` : outdated.length > 0 ? `Mirror ${count} again` : 'Mirror'}
            {canStart && <span>to {kinds.join(' and ')}</span>}
          </button>
          <p className="mirror-hint">
            {left > 0 ? 'One recording at a time.'
              : fresh.length > 0 ? 'Check your choices, then press the button or Enter.'
                : outdated.length > 0 ? 'You changed your choices. Press the button or Enter to use them.'
                  : finished.length > 0 ? 'Done. Add more files, or change a choice to mirror them again.' : 'Add your files first.'}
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

      {jobs.map((job) => <Job key={job.id} job={job} playing={playing} onPlay={play} onRemake={remake} onRemove={remove} />)}

      <section className="mirror-method">
        <h2>Method</h2>
        <div>
          <p>The recording is filtered once and then played at another speed. Nothing else is done to it. Every frequency is multiplied by the same number, so the original pitch can always be worked out from the one that is heard.</p>
          <dl>
            <dt>Infrasound</dt><dd>1 to 20 Hz is kept and played faster. Divide what you hear by the speed: at 16 times, 160 Hz was 10 Hz.</dd>
            <dt>Ultrasound</dt><dd>Everything above 20 kHz is kept and played slower. Multiply what you hear by the speed: at 4 times, 10 kHz was 40 kHz.</dd>
            <dt>Speed</dt><dd>16 times for infrasound and 4 times for ultrasound are recommended, so that recordings can be compared. Any other choice is written in the file name and in the table.</dd>
            <dt>Useful or not</dt><dd>A sound is only made if the band holds more than equipment noise: its level has to change, or a tone has to stand out, or it has to lie clearly above the noise of the recorder.</dd>
            <dt>Filter</dt><dd>Linear phase, 8191 taps, more than 100 dB of rejection.</dd>
            <dt>Edges</dt><dd>The start and end of the original are faded, over half a second for infrasound and a hundredth of a second for ultrasound, so that the cut does not make a click.</dd>
            <dt>Level</dt><dd>One gain for the whole file, so that its loudest point is at &minus;3 dB. The gain is written in the table.</dd>
            <dt>Test</dt><dd>{tested === true ? 'Done when you opened this page: 10 Hz came out at 160 Hz, 40 kHz at 10 kHz, and audible tones were removed.' : 'Known tones are sent through each time this page opens.'}</dd>
          </dl>
          <p>Seismologists call this audification, and bat researchers call it time expansion. The pitch is not shifted with the duration kept, because that breaks slow waves into pieces and moves them to frequencies that were never there.</p>
          <p className="mirror-cite">To cite it: Farrugia, D. (2026). Parasonic Mirror (version {VERSION}) [Software]. https://parasonicarchive.net/mirror</p>
        </div>
      </section>
    </main>
  )
}
