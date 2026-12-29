import { useEffect, useRef, useState } from 'react'
import './Download.css'

const size = (bytes) => `${Math.max(1, Math.round(bytes / 1e6))} MB`

// Saves the full WAV of a recording. It is fetched first, because a link to
// another address would open the sound instead of saving it.
export default function Download({ sound, label = 'Download', icon = false }) {
  const [state, setState] = useState('') // '', a share between 0 and 1, or 'failed'
  const stopRef = useRef(null)
  useEffect(() => () => stopRef.current?.abort(), [])
  const busy = typeof state === 'number'
  const name = decodeURIComponent(sound.audioFile.split('/').pop())

  async function save() {
    if (busy) { stopRef.current.abort(); return }
    const stop = new AbortController()
    stopRef.current = stop
    setState(0)
    try {
      const response = await fetch(`${sound.audioFile}?save=${window.location.hostname}`, { signal: stop.signal })
      if (!response.ok) throw new Error('not found')
      const all = Number(response.headers.get('content-length')) || 0
      const parts = []
      let got = 0
      const reader = response.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        parts.push(value)
        got += value.length
        if (all) setState(Math.floor((got / all) * 100) / 100)
      }
      const url = URL.createObjectURL(new Blob(parts, { type: 'audio/wav' }))
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      setState('')
    } catch {
      setState(stop.signal.aborted ? '' : 'failed')
    }
  }

  const words = busy ? `${Math.round(state * 100)}%, stop` : state === 'failed' ? 'Try again' : label
  const drawing = <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M8 1V10M4 6.5L8 10.5L12 6.5M2 14.5H14" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
  return (
    <button
      type="button" className={'download' + (icon ? ' small' : '')} onClick={save}
      title={`${name}, CC BY 4.0`} aria-label={`${busy ? 'Stop downloading' : 'Download'} ${sound.title}`}
    >
      {icon ? (busy ? `${Math.round(state * 100)}%` : state === 'failed' ? 'Retry' : drawing) : <>{drawing} {words}{sound.bytes && !busy ? <span>{size(sound.bytes)}</span> : null}</>}
    </button>
  )
}
