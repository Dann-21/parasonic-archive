import { useCallback, useEffect, useRef, useState } from 'react'
import { decode } from '../mirror/wav'
import { SpacePlayer } from './space'

// Reads a four-channel WAV made on the Mirror page, piece by piece
export function spaceFromBlob(blob, frames) {
  const info = { channels: 4, bits: 24, format: 1, frame: 12 }
  const start = blob.size - frames * info.frame
  const read = async (at, count) => {
    const bytes = await blob.slice(start + at * info.frame, start + (at + count) * info.frame).arrayBuffer()
    return decode(bytes, info).map((x) => Float32Array.from(x))
  }
  return async () => ({ frames, read })
}

// Loads the four channels of a recording from the site: two stereo MP3s, one
// with W and Y, the other with Z and X
export function spaceFromSite(audioFile, rate) {
  const parts = audioFile.split('/')
  const name = parts.pop().replace(/\.wav$/i, '')
  return async () => {
    const channels = []
    for (const pair of ['WY', 'ZX']) {
      const response = await fetch(`${[...parts, 'previews', `${name}_${pair}.mp3`].join('/')}?mix=${window.location.hostname}`)
      if (!response.ok) throw new Error('not found')
      const sound = await new OfflineAudioContext(2, 1, rate).decodeAudioData(await response.arrayBuffer())
      // whole numbers take half the memory
      for (let c = 0; c < 2; c++) {
        const from = sound.getChannelData(c)
        const to = new Int16Array(from.length)
        for (let i = 0; i < from.length; i++) to[i] = Math.max(-1, Math.min(1, from[i])) * 32767
        channels.push(to)
      }
    }
    const read = async (at, count) => channels.map((x) => Float32Array.from(x.subarray(at, at + count), (v) => v / 32767))
    return { frames: Math.min(...channels.map((x) => x.length)), read }
  }
}

// One ambisonic sound at a time, with the direction the listener faces
export function useSpace(onEnd) {
  const playerRef = useRef(null)
  const turnRef = useRef(0)
  const roundRef = useRef(0)
  const [state, setState] = useState('closed') // closed, loading, open, failed
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)
  const [angle, setAngle] = useState(0)

  const close = useCallback(() => {
    roundRef.current += 1
    playerRef.current?.close()
    playerRef.current = null
    setState('closed')
    setPlaying(false)
  }, [])
  useEffect(() => close, [close])

  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => { const p = playerRef.current; if (p) setProgress(p.frame / p.frames) }, 100)
    return () => clearInterval(timer)
  }, [playing])

  // Has to be called from a click, or the browser keeps the sound off.
  // "begin" is asked for the starting point once everything has arrived.
  // "gain" makes it as loud as the stereo version of the same sound.
  const open = useCallback(async (rate, load, begin, gain) => {
    const round = ++roundRef.current
    const context = new AudioContext({ sampleRate: rate })
    context.resume()
    setState('loading')
    try {
      const { frames, read } = await load()
      if (round !== roundRef.current) { context.close(); return }
      const player = new SpacePlayer(context, { rate, frames, read, gain, onEnd: () => { setPlaying(false); setProgress(0); onEnd?.() } })
      playerRef.current = player
      player.turn(turnRef.current)
      const from = begin()
      setProgress(from)
      if (from > 0) await player.seek(from)
      setState('open')
      setPlaying(true)
      await player.play()
    } catch {
      context.close()
      if (round === roundRef.current) setState('failed')
    }
  }, [onEnd])

  const play = useCallback(() => { setPlaying(true); playerRef.current?.play() }, [])
  const pause = useCallback(() => { setPlaying(false); playerRef.current?.pause() }, [])
  const seek = useCallback((fraction) => { setProgress(fraction); playerRef.current?.seek(fraction) }, [])
  const turn = useCallback((value) => {
    turnRef.current = value
    setAngle(value)
    playerRef.current?.turn(value)
  }, [])

  return { state, playing, progress, angle, open, play, pause, seek, turn, close }
}
