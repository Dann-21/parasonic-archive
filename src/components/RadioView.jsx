import { useCallback, useEffect, useRef, useState } from 'react'
import { recordings } from '../data/recordings'
import { allEntities, connectedTo, elementColors, entityElements, matchesElement, previewUrlFor } from '../shared/archive'
import Plate from './Plate'
import './RadioView.css'

const elementStations = ['Electricity', 'Water', 'Wind', 'Biological', 'Ground', 'Metal', 'Heat']

function shuffle(arr) {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function recordingsFor(station, mode) {
  if (mode === 'elements') return recordings.filter((r) => matchesElement(r, station))
  const near = connectedTo(station)
  return recordings.filter((r) => r.entities.some((e) => e === station || near.has(e)))
}

const angleOf = (index, count) => ((-90 + (index * 360) / count) * Math.PI) / 180

export default function RadioView() {
  const [objectStations] = useState(() => shuffle(allEntities)) // a new order on every visit
  const [power, setPower] = useState(false)
  const [mode, setMode] = useState('elements')
  const [index, setIndex] = useState(6)
  const [volume, setVolume] = useState(0.8)
  const [sounding, setSounding] = useState(false)
  const [trouble, setTrouble] = useState(false)

  const audioRef = useRef(null)
  const queueRef = useRef([])
  const lastRef = useRef(null)
  const failsRef = useRef(0)
  const tunedRef = useRef({ station: 'Heat', mode: 'elements' })
  const timerRef = useRef(0)
  const plateRef = useRef(null)
  const draggingRef = useRef(false)

  const stations = mode === 'elements' ? elementStations : objectStations
  const station = stations[index]

  // plays the station's recordings in random order, for ever
  const playNext = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    if (queueRef.current.length === 0) {
      const { station: name, mode: kind } = tunedRef.current
      queueRef.current = shuffle(recordingsFor(name, kind))
      if (queueRef.current.length > 1 && queueRef.current[0].id === lastRef.current) queueRef.current.push(queueRef.current.shift())
    }
    const next = queueRef.current.shift()
    if (!next) return
    lastRef.current = next.id
    audio.src = previewUrlFor(next)
    audio.play().catch(() => {})
  }, [])

  useEffect(() => {
    const audio = new Audio()
    audioRef.current = audio
    const playing = () => { failsRef.current = 0; setTrouble(false); setSounding(true) }
    const quiet = () => setSounding(false)
    const failed = () => {
      if (!audio.getAttribute('src')) return
      setSounding(false)
      failsRef.current += 1
      if (failsRef.current < 4) playNext()
      else setTrouble(true)
    }
    audio.addEventListener('playing', playing)
    audio.addEventListener('waiting', quiet)
    audio.addEventListener('pause', quiet)
    audio.addEventListener('ended', playNext)
    audio.addEventListener('error', failed)
    return () => {
      clearTimeout(timerRef.current)
      audio.removeEventListener('playing', playing)
      audio.removeEventListener('waiting', quiet)
      audio.removeEventListener('pause', quiet)
      audio.removeEventListener('ended', playNext)
      audio.removeEventListener('error', failed)
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      audioRef.current = null
    }
  }, [playNext])

  useEffect(() => { if (audioRef.current) audioRef.current.volume = volume }, [volume])

  function togglePower() {
    clearTimeout(timerRef.current)
    failsRef.current = 0
    setTrouble(false)
    if (power) {
      audioRef.current.pause()
      setPower(false)
    } else {
      setPower(true)
      queueRef.current = []
      playNext()
    }
  }

  function tune(nextIndex, nextMode = mode) {
    if (nextIndex === index && nextMode === mode) return
    setIndex(nextIndex)
    setMode(nextMode)
    tunedRef.current = { mode: nextMode, station: (nextMode === 'elements' ? elementStations : objectStations)[nextIndex] }
    queueRef.current = []
    failsRef.current = 0
    setTrouble(false)
    if (!power) return
    // sweeping past stations stays silent until the dial rests on one
    audioRef.current.pause()
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(playNext, 260)
  }

  function tuneAt(event) {
    const box = plateRef.current.getBoundingClientRect()
    const degrees = (Math.atan2(event.clientY - box.top - box.height / 2, event.clientX - box.left - box.width / 2) * 180) / Math.PI
    const count = stations.length
    tune(((Math.round((degrees + 90) / (360 / count)) % count) + count) % count)
  }

  function handleKey(event) {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    tune((index + step + stations.length) % stations.length)
  }

  const longest = Math.max(...station.split(' ').map((w) => w.length))
  const color = elementColors[mode === 'elements' ? station : entityElements[station]?.[0]] || elementColors.Metal

  let line = 'Off. The plate is at rest.'
  if (trouble) line = 'The recordings are not loading. Check your connection, then press Stop and Listen.'
  else if (power && mode === 'elements') line = `Everything the archive holds of ${station.toLowerCase()}, one recording after another.`
  else if (power) line = 'Every recording that has touched this object, or something it touched.'

  return (
    <div className={'radio' + (power ? ' on' : '')}>
      <div className="radio-side">
        <div className="radio-words" aria-live="polite">
          <h1 className="radio-station" style={{ '--letters': Math.max(longest, 5), color: power ? color : undefined }}>{station}</h1>
          <p>{line}</p>
        </div>
        <div className="radio-controls">
          <button type="button" className="radio-power" onClick={togglePower}>{power ? 'Stop' : 'Listen'}</button>
          <label className="radio-volume">
            Volume
            <input type="range" min="0" max="100" value={Math.round(volume * 100)} onChange={(e) => setVolume(Number(e.target.value) / 100)} />
          </label>
          <div className="radio-switch" role="group" aria-label="Tune by">
            <button type="button" title="Objects" aria-label="Objects" aria-pressed={mode === 'entities'} onClick={() => mode !== 'entities' && tune(0, 'entities')}>NT</button>
            <button type="button" title="Elements" aria-label="Elements" aria-pressed={mode === 'elements'} onClick={() => mode !== 'elements' && tune(0, 'elements')}>MT</button>
          </div>
        </div>
      </div>

      <div className="radio-dial">
        <div
          className="radio-plate"
          ref={plateRef}
          role="slider"
          tabIndex={0}
          aria-label="Tuning"
          aria-valuemin={1}
          aria-valuemax={stations.length}
          aria-valuenow={index + 1}
          aria-valuetext={station}
          onKeyDown={handleKey}
          onPointerDown={(e) => { draggingRef.current = true; e.currentTarget.setPointerCapture(e.pointerId); tuneAt(e) }}
          onPointerMove={(e) => { if (draggingRef.current) tuneAt(e) }}
          onPointerUp={() => { draggingRef.current = false }}
          onPointerCancel={() => { draggingRef.current = false }}
        >
          <Plate angle={angleOf(index, stations.length)} sounding={power && sounding} volume={volume} color={color} />
          {mode === 'entities' && (
            <svg aria-hidden="true" className="radio-ticks" viewBox="-116 -116 232 232">
              {stations.map((name, i) => {
                const a = angleOf(i, stations.length)
                return <line key={name} x1={Math.cos(a) * 105} y1={Math.sin(a) * 105} x2={Math.cos(a) * 109} y2={Math.sin(a) * 109} />
              })}
            </svg>
          )}
        </div>
        {mode === 'elements' && stations.map((name, i) => {
          const a = angleOf(i, stations.length)
          const c = Math.cos(a), s = Math.sin(a)
          return (
            <button
              key={name}
              type="button"
              className={'radio-label' + (i === index ? ' tuned' : '')}
              style={{ '--c': c, '--s': s, '--shift': Math.abs(c) < 0.5 ? '-50%' : c > 0 ? '0%' : '-100%' }}
              onClick={() => tune(i)}
            >
              {name}
            </button>
          )
        })}
      </div>
    </div>
  )
}
