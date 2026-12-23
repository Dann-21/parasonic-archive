import { useCallback, useEffect, useRef, useState } from 'react'
import { previewUrlFor } from './archive'

// One audio element per page. It streams, so a sound starts
// while the rest of the file is still arriving.
export function usePlayer() {
  const audioRef = useRef(null)
  const trackRef = useRef(null)
  const [trackId, setTrackId] = useState(null)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    const audio = new Audio()
    audio.preload = 'none'
    audioRef.current = audio
    const on = {
      play: () => { setPlaying(true); setLoading(audio.readyState < 3) },
      playing: () => setLoading(false),
      waiting: () => setLoading(true),
      pause: () => { setPlaying(false); setLoading(false) },
      error: () => { setPlaying(false); setLoading(false) },
      ended: () => { setPlaying(false); setProgress(0) },
      timeupdate: () => setProgress(audio.duration ? audio.currentTime / audio.duration : 0),
    }
    Object.entries(on).forEach(([name, fn]) => audio.addEventListener(name, fn))
    return () => {
      Object.entries(on).forEach(([name, fn]) => audio.removeEventListener(name, fn))
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      audioRef.current = null
      trackRef.current = null
    }
  }, [])

  const play = useCallback((recording) => {
    const audio = audioRef.current
    if (!audio) return
    if (trackRef.current !== recording.id) {
      trackRef.current = recording.id
      audio.src = previewUrlFor(recording)
      setTrackId(recording.id)
      setProgress(0)
    }
    audio.play().catch(() => {})
  }, [])

  const pause = useCallback(() => audioRef.current?.pause(), [])

  const toggle = useCallback((recording) => {
    const audio = audioRef.current
    if (audio && trackRef.current === recording.id && !audio.paused) audio.pause()
    else play(recording)
  }, [play])

  const seek = useCallback((recording, fraction) => {
    const audio = audioRef.current
    if (!audio) return
    const jump = () => { if (Number.isFinite(audio.duration)) audio.currentTime = fraction * audio.duration }
    if (trackRef.current === recording.id && audio.readyState > 0) {
      jump()
      audio.play().catch(() => {})
    } else {
      play(recording)
      audio.addEventListener('loadedmetadata', jump, { once: true })
    }
  }, [play])

  return { trackId, playing, loading, progress, play, pause, toggle, seek }
}
