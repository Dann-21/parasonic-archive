import { useCallback, useEffect, useRef, useState } from 'react'
import * as Tone from 'tone'
import { recordings } from '../data/recordings'
import { catColors, previewUrlFor } from '../shared/archive'
import { CEILING_DB, createDrive, createLimiter } from '../shared/dynamics'
import { CategoryTag } from './Tags'
import { CloseIcon, PlayButton } from './Icons'
import './MixerView.css'

const MAX_LAYERS = 4
const KNOB_RINGS = [0, 1, 2, 3, 4, 5]

const startSettings = {
  volume: 0.8, reverb: 0, phaser: 0, delay: 0, delayCharacter: 'medium', distortion: 0, filter: 0, transpose: 0,
}
const emptyLayer = () => ({ recording: null, status: 'empty', playing: false, ...startSettings })

const percent = (v) => `${Math.round(v * 100)}%`
const knobs = [
  { key: 'volume', label: 'Volume', min: 0, max: 1, show: percent },
  { key: 'reverb', label: 'Reverb', min: 0, max: 1, show: percent },
  { key: 'phaser', label: 'Phaser', min: 0, max: 1, show: percent },
  { key: 'delay', label: 'Delay', min: 0, max: 1, show: percent },
  { key: 'distortion', label: 'Drive', min: 0, max: 1, show: percent },
  { key: 'transpose', label: 'Transpose', min: -12, max: 12, step: 1, show: (v) => `${v > 0 ? '+' : ''}${v.toFixed(0)} st` },
  { key: 'filter', label: 'Filter', min: -1, max: 1, show: (v) => (Math.abs(v) < 0.03 ? 'Open' : v > 0 ? 'High-pass' : 'Low-pass') },
]

function interleave(left, right) {
  const length = left.length + right.length
  const result = new Float32Array(length)
  let index = 0, inputIndex = 0
  while (index < length) {
    result[index++] = left[inputIndex]
    result[index++] = right[inputIndex]
    inputIndex++
  }
  return result
}

function encodeWAV(samples, sampleRate, numChannels) {
  const bytesPerSample = 2
  const blockAlign = numChannels * bytesPerSample
  const buffer = new ArrayBuffer(44 + samples.length * bytesPerSample)
  const view = new DataView(buffer)
  function writeString(offset, string) {
    for (let i = 0; i < string.length; i++) view.setUint8(offset + i, string.charCodeAt(i))
  }
  writeString(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * bytesPerSample, true)
  writeString(8, 'WAVE')
  writeString(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, numChannels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * blockAlign, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, 16, true)
  writeString(36, 'data')
  view.setUint32(40, samples.length * bytesPerSample, true)
  let offset = 44
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return new Blob([view], { type: 'audio/wav' })
}

function audioBufferToWav(buffer) {
  const samples = buffer.numberOfChannels === 2
    ? interleave(buffer.getChannelData(0), buffer.getChannelData(1))
    : buffer.getChannelData(0)
  return encodeWAV(samples, buffer.sampleRate, buffer.numberOfChannels)
}

function applySetting(chain, key, value) {
  if (key === 'volume') chain.volume.gain.rampTo(value, 0.03)
  else if (key === 'reverb' || key === 'phaser' || key === 'delay') chain[key].wet.rampTo(value, 0.03)
  else if (key === 'distortion') chain.drive.set(value)
  else if (key === 'transpose') chain.player.playbackRate = Math.pow(2, value / 12)
  else if (key === 'filter') {
    // left closes from the top (low-pass), right closes from the bottom (high-pass)
    chain.filter.type = value > 0 ? 'highpass' : 'lowpass'
    chain.filter.frequency.rampTo(value > 0 ? 20 + value * 2000 : 20000 + value * 18000, 0.03)
  } else if (key === 'delayCharacter') {
    const [time, feedback] = { short: [0.08, 0.2], medium: [0.25, 0.35], long: [0.5, 0.5] }[value]
    chain.delay.delayTime.value = time
    chain.delay.feedback.value = feedback
  }
}

// A small plate: the contact point shows the value. Drag up or right for more,
// down or left for less, double-click to put it back.
function Knob({ label, value, min, max, step, start, color, onChange, text }) {
  const dragRef = useRef(null)
  const range = max - min
  const angle = ((135 + ((value - min) / range) * 270) * Math.PI) / 180
  const ux = Math.cos(angle), uy = Math.sin(angle)
  const fine = step || range / 100

  function set(v) {
    const rounded = step ? Math.round(v / step) * step : v
    onChange(Math.min(max, Math.max(min, rounded)))
  }

  return (
    <div className="knob">
      <div
        className="knob-face"
        style={{ color }}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={text}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          dragRef.current = { x: e.clientX, y: e.clientY, value }
        }}
        onPointerMove={(e) => {
          const from = dragRef.current
          if (from) set(from.value + ((e.clientX - from.x + from.y - e.clientY) / 150) * range)
        }}
        onPointerUp={() => { dragRef.current = null }}
        onPointerCancel={() => { dragRef.current = null }}
        onDoubleClick={() => onChange(start)}
        onKeyDown={(e) => {
          const move = { ArrowRight: 1, ArrowUp: 1, PageUp: 10, ArrowLeft: -1, ArrowDown: -1, PageDown: -10 }[e.key]
          if (move) { e.preventDefault(); set(value + move * fine) }
        }}
      >
        <svg aria-hidden="true" viewBox="-42 -42 84 84">
          <g fill="none" stroke="currentColor" strokeWidth="1.5">
            {KNOB_RINGS.map((i) => <circle key={i} r={36 * (1 - i * 0.16)} cx={i * 0.16 * 36 * ux} cy={i * 0.16 * 36 * uy} />)}
          </g>
          <circle r="5" cx={36 * ux} cy={36 * uy} className="knob-dot" />
        </svg>
      </div>
      <span className="knob-label">{label}</span>
      <span className="knob-value">{text}</span>
    </div>
  )
}

function RecordingPicker({ onSelect, onClose }) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const found = recordings.filter((r) => !q || r.title.toLowerCase().includes(q) || r.frequencyCategory.toLowerCase().includes(q) || r.location.toLowerCase().includes(q))
  return (
    <div className="picker-overlay" onClick={onClose} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <div className="picker-panel" role="dialog" aria-label="Choose a recording" onClick={(e) => e.stopPropagation()}>
        <div className="picker-head">
          <input className="search-input" type="search" placeholder="Search recordings" aria-label="Search recordings" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><CloseIcon /></button>
        </div>
        <div className="picker-list">
          {found.map((r) => (
            <button key={r.id} type="button" className="picker-item" onClick={() => onSelect(r)}>
              <span>{r.title}</span>
              <span className="picker-meta"><CategoryTag category={r.frequencyCategory} /> {r.location}</span>
            </button>
          ))}
          {found.length === 0 && <p className="picker-none">Nothing matches. Try an object, a city or a type, like EMF.</p>}
        </div>
      </div>
    </div>
  )
}

function Layer({ index, layer, onAssign, onRemove, onUpdate }) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const { recording, status, playing } = layer

  if (!recording) {
    return (
      <div className="layer empty">
        <button type="button" className="add-layer" onClick={() => setPickerOpen(true)}>
          <svg aria-hidden="true" width="56" height="56" viewBox="0 0 56 56">
            <circle cx="28" cy="28" r="27" fill="none" stroke="var(--edge)" strokeWidth="1.5" />
            <path d="M28 18V38M18 28H38" stroke="currentColor" strokeWidth="2" />
          </svg>
          Add a recording
        </button>
        {pickerOpen && (
          <RecordingPicker
            onSelect={(r) => { onAssign(index, r); setPickerOpen(false) }}
            onClose={() => setPickerOpen(false)}
          />
        )}
      </div>
    )
  }

  const color = playing ? catColors[recording.frequencyCategory] : 'var(--dim)'
  const note = { loading: 'Loading', failed: 'Did not load. Remove it and try again.' }[status]

  return (
    <div className={'layer' + (playing ? ' on' : '')}>
      <div className="layer-head">
        <PlayButton playing={playing} loading={status === 'loading'} label={recording.title} onClick={() => status === 'ready' && onUpdate(index, 'playing', !playing)} />
        <div className="layer-name">
          <h2 className={recording.title.length > 24 ? 'long' : ''} style={{ color }}>{recording.title}</h2>
          <p>{note || `${recording.frequencyCategory}, ${recording.location.split(',')[0]}`}</p>
        </div>
        <button type="button" className="icon-btn" aria-label={'Remove ' + recording.title} onClick={() => onRemove(index)}><CloseIcon /></button>
      </div>
      <div className="layer-knobs">
        {knobs.map((k) => (
          <div key={k.key} className="knob-cell">
            <Knob
              label={k.label} min={k.min} max={k.max} step={k.step} start={startSettings[k.key]}
              value={layer[k.key]} text={k.show(layer[k.key])} color={color}
              onChange={(v) => onUpdate(index, k.key, v)}
            />
            {k.key === 'delay' && (
              <select aria-label="Delay length" value={layer.delayCharacter} onChange={(e) => onUpdate(index, 'delayCharacter', e.target.value)}>
                <option value="short">Short</option>
                <option value="medium">Medium</option>
                <option value="long">Long</option>
              </select>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export default function MixerView() {
  const [layers, setLayers] = useState(() => Array.from({ length: MAX_LAYERS }, emptyLayer))
  const [isRecording, setIsRecording] = useState(false)
  const [limited, setLimited] = useState(true) // always on when the page opens
  const chainsRef = useRef([])
  const masterRef = useRef(null)
  const streamRef = useRef(null)
  const recorderRef = useRef(null)
  const ticketsRef = useRef([])

  const patch = useCallback((index, change) => {
    setLayers((prev) => prev.map((l, i) => (i === index ? { ...l, ...change } : l)))
  }, [])

  function chainFor(index) {
    if (!masterRef.current) {
      const master = createLimiter()
      const stream = Tone.getContext().rawContext.createMediaStreamDestination()
      master.set(limited)
      master.output.toDestination()
      master.output.connect(stream)
      masterRef.current = master
      streamRef.current = stream
    }
    if (!chainsRef.current[index]) {
      const chain = {
        player: new Tone.Player({ loop: true, fadeIn: 0.03, fadeOut: 0.05 }),
        volume: new Tone.Gain(startSettings.volume),
        phaser: new Tone.Phaser({ frequency: 0.5, octaves: 3, baseFrequency: 350, wet: 0 }),
        delay: new Tone.FeedbackDelay({ delayTime: 0.25, feedback: 0.35, wet: 0 }),
        reverb: new Tone.Reverb({ decay: 3, wet: 0 }),
        drive: createDrive(),
        filter: new Tone.Filter({ type: 'lowpass', frequency: 20000 }),
      }
      chain.player.connect(chain.drive.input)
      chain.drive.output.chain(chain.volume, chain.phaser, chain.delay, chain.reverb, chain.filter, masterRef.current.input)
      chainsRef.current[index] = chain
    }
    return chainsRef.current[index]
  }

  async function assignRecording(index, recording) {
    const ticket = (ticketsRef.current[index] || 0) + 1
    ticketsRef.current[index] = ticket
    patch(index, { ...emptyLayer(), recording, status: 'loading' })
    try {
      await Tone.start()
      // looping without a gap needs the whole file; the suffix keeps this copy
      // apart from the streamed one, which browsers cache without sharing rights
      const response = await fetch(`${previewUrlFor(recording)}?mix=${window.location.hostname}`)
      if (!response.ok) throw new Error(`${response.status}`)
      const sound = await Tone.getContext().rawContext.decodeAudioData(await response.arrayBuffer())
      if (ticketsRef.current[index] !== ticket) return
      const chain = chainFor(index)
      chain.player.stop()
      chain.player.buffer = new Tone.ToneAudioBuffer(sound)
      chain.drive.measure(sound)
      Object.entries(startSettings).forEach(([key, value]) => applySetting(chain, key, value))
      patch(index, { status: 'ready' })
    } catch {
      if (ticketsRef.current[index] === ticket) patch(index, { status: 'failed' })
    }
  }

  function removeRecording(index) {
    ticketsRef.current[index] = (ticketsRef.current[index] || 0) + 1
    chainsRef.current[index]?.player.stop()
    patch(index, emptyLayer())
  }

  function updateLayer(index, key, value) {
    patch(index, { [key]: value })
    const chain = chainsRef.current[index]
    if (!chain) return
    if (key !== 'playing') applySetting(chain, key, value)
    else if (value) chain.player.start()
    else chain.player.stop()
  }

  function toggleLimiter() {
    masterRef.current?.set(!limited)
    setLimited(!limited)
  }

  function stopAll() {
    chainsRef.current.forEach((chain) => chain?.player.stop())
    setLayers((prev) => prev.map((l) => ({ ...l, playing: false })))
  }

  function toggleRecording() {
    if (isRecording) {
      recorderRef.current.stop()
      setIsRecording(false)
      return
    }
    const chunks = []
    const recorder = new MediaRecorder(streamRef.current.stream)
    recorder.ondataavailable = (e) => chunks.push(e.data)
    recorder.onstop = async () => {
      const blob = new Blob(chunks, { type: chunks[0]?.type || 'audio/webm' })
      const sound = await Tone.getContext().rawContext.decodeAudioData(await blob.arrayBuffer())
      const url = URL.createObjectURL(audioBufferToWav(sound))
      const a = document.createElement('a')
      a.href = url
      a.download = `parasonic-mix-${Date.now()}.wav`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
    recorderRef.current = recorder
    recorder.start()
    setIsRecording(true)
  }

  useEffect(() => () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
    ticketsRef.current = ticketsRef.current.map((t) => (t || 0) + 1)
    chainsRef.current.forEach((chain) => { if (chain) Object.values(chain).forEach((node) => node.dispose()) })
    chainsRef.current = []
    masterRef.current?.dispose()
    masterRef.current = null
  }, [])

  const ready = layers.some((l) => l.status === 'ready')

  return (
    <div className="mixer">
      <div className="mixer-buttons">
        <button
          type="button" role="switch" aria-checked={limited} aria-label="Limiter" className="pill limiter"
          title={limited ? 'Protects speakers and ears. Switch off to push the sound to the maximum.' : 'Nothing holds the level back. Turn your speakers down first.'}
          onClick={toggleLimiter}
        >
          {limited ? `Limiter on, ${CEILING_DB} dB`.replace('-', '\u2212') : 'Limiter off'}
        </button>
        <button type="button" className="pill" onClick={stopAll}>Stop all</button>
        <button type="button" className={'pill record' + (isRecording ? ' active' : '')} disabled={!ready && !isRecording} onClick={toggleRecording}>
          {isRecording ? 'Stop and download' : 'Record mix'}
        </button>
      </div>
      {layers.map((layer, i) => (
        <Layer key={i} index={i} layer={layer} onAssign={assignRecording} onRemove={removeRecording} onUpdate={updateLayer} />
      ))}
    </div>
  )
}
