// Does the work away from the page, so the page never freezes.
// The recording is read piece by piece and never leaves the computer.

import { Decimator, Spectrum, percentile, toDb } from './dsp'
import { Md5 } from './md5'
import { TAPS, VERSION, decimationFor, infrasound, infrasoundMirror, selfTest, slowdownFor, ultrasound, ultrasoundMirror } from './method'
import { NotWav, decode, encode, header, readHeader } from './wav'

const PIECE = 2 ** 18 // samples read at a time
const PEAK = 10 ** (-3 / 20) // the loudest point of every result

async function eachPiece(file, info, work) {
  for (let done = 0; done < info.frames; done += PIECE) {
    const count = Math.min(PIECE, info.frames - done)
    const from = info.start + done * info.frame
    const buffer = await file.slice(from, from + count * info.frame).arrayBuffer()
    work(decode(buffer, info), done / info.frames)
  }
}

async function checksum(file) {
  const md5 = new Md5()
  for (let at = 0; at < file.size; at += 2 ** 22) md5.push(await file.slice(at, at + 2 ** 22).arrayBuffer())
  return md5.end()
}

// Joins the fine view of the low end with the wide view of the rest,
// as about 40 points per octave
function curve(low, high) {
  const lows = low.density()
  const highs = high.density()
  const points = []
  for (let f = 1; f < high.rate / 2; f *= 2 ** (1 / 40)) {
    const [d, step] = f < 150 ? [lows, low.rate / low.n] : [highs, high.rate / high.n]
    const a = Math.max(1, Math.round((f / 2 ** (1 / 80)) / step))
    const b = Math.max(a, Math.round((f * 2 ** (1 / 80)) / step))
    let s = 0, n = 0
    for (let i = a; i <= b && i < d.length; i++) { s += d[i]; n += 1 }
    if (n) points.push([Math.round(f * 100) / 100, Math.round(toDb(s / n) * 10) / 10])
  }
  return points
}

async function inspect(file, info, report) {
  const by = decimationFor(info.rate)
  const size = info.rate > 130000 ? 32768 : 8192
  const tracks = Array.from({ length: info.channels }, () => ({
    sum: 0, peak: 0, clipped: 0, run: 0,
    decimator: new Decimator(info.rate, by), high: new Spectrum(info.rate, size),
  }))
  const top = info.format === 3 ? 1 : 1 - 2 ** (2 - info.bits)
  await eachPiece(file, info, (channels, share) => {
    channels.forEach((x, c) => {
      const t = tracks[c]
      for (let i = 0; i < x.length; i++) {
        const v = Math.abs(x[i])
        t.sum += v * v
        if (v > t.peak) t.peak = v
        // three samples in a row at the very top mean the sound was cut off
        if (v >= top) { t.run += 1; if (t.run === 3) t.clipped += 1 } else t.run = 0
      }
      t.decimator.push(x)
      t.high.push(x)
    })
    report(share)
  })
  return tracks.map((t) => {
    const low = new Spectrum(info.rate / by, 4096)
    low.push(t.decimator.end())
    return { level: toDb(t.sum / info.frames), peak: 20 * Math.log10(t.peak || 1e-10), clipped: t.clipped, curve: curve(low, t.high) }
  })
}

// Is there more in the band than the steady noise of the equipment? Either the
// level moves, or one tone stands well above the frequencies around it. The
// very beginning and end are left out, because they are faded.
function verdict(levels, points, from, to) {
  const inner = levels.length > 4 ? levels.slice(1, -1) : levels
  const moves = percentile(inner, 0.95) - percentile(inner, 0.1)
  const band = points.filter(([f]) => f >= from && f <= to)
  const stands = band.some(([f, db]) => {
    const near = band.filter(([g]) => g > f / 1.3 && g < f * 1.3).map(([, v]) => v)
    return db - percentile(near, 0.5) >= 12
  })
  return { moves: Math.round(moves), present: moves >= 6 || stands }
}

// Raises the start and lowers the end smoothly, in place
function fade(x, first, frames, length) {
  for (let i = 0; i < x.length; i++) {
    const edge = Math.min(first + i, frames - 1 - first - i)
    if (edge < length) x[i] *= 0.5 - 0.5 * Math.cos((Math.PI * edge) / length)
  }
}

async function convert(file, info, channel, mirror, windowSeconds, fadeSeconds, report) {
  const pieces = []
  const levels = []
  let peak = 0, frames = 0, sum = 0, count = 0
  const perLevel = Math.max(1, Math.round((windowSeconds * mirror.rate) / mirror.factor))
  const emit = (y) => {
    for (let i = 0; i < y.length; i++) {
      const v = Math.abs(y[i])
      if (v > peak) peak = v
      sum += v * v
      count += 1
      if (count === perLevel) { levels.push(toDb(sum / count)); sum = 0; count = 0 }
    }
    frames += y.length
    pieces.push(new Blob([Float32Array.from(y)]))
  }
  const fadeLength = Math.min(info.frames / 4, fadeSeconds * info.rate)
  let read = 0
  await eachPiece(file, info, (channels, share) => {
    const x = channels[channel]
    fade(x, read, info.frames, fadeLength)
    read += x.length
    mirror.push(x, emit)
    report(share)
  })
  mirror.end(emit)
  if (levels.length === 0) levels.push(toDb(sum / Math.max(1, count)))

  const gain = peak > 0 ? PEAK / peak : 1
  const bars = new Float64Array(160)
  const data = []
  let at = 0
  for (const piece of pieces) {
    const y = new Float32Array(await piece.arrayBuffer())
    for (let i = 0; i < y.length; i++) {
      const bar = Math.min(159, Math.floor(((at + i) / frames) * 160))
      bars[bar] += y[i] * y[i]
    }
    at += y.length
    data.push(new Blob([encode(y, gain)]))
  }
  const loudest = Math.sqrt(Math.max(...bars)) || 1
  return { data, frames, gain: 20 * Math.log10(gain), levels, bars: [...bars].map((v) => Math.sqrt(v) / loudest), seconds: frames / mirror.rate }
}

async function run({ file, wanted, sensor }) {
  const say = (stage, share) => postMessage({ type: 'progress', stage, share })
  const info = await readHeader(file)
  say('Reading', 0)
  const tracks = await inspect(file, info, (s) => say('Reading', s))
  const md5 = await checksum(file)

  // the loudest channel is used; one that is 30 dB quieter was not plugged in,
  // and shows what the recorder adds by itself
  const channel = tracks.reduce((best, t, i) => (t.level > tracks[best].level ? i : best), 0)
  const empty = tracks.findIndex((t) => t.level < tracks[channel].level - 30)
  const reach = Math.min(info.rate / 2, sensor.high)
  const source = {
    name: file.name, md5, rate: info.rate, bits: info.bits, channels: info.channels, seconds: info.seconds,
    recorder: info.recorder, date: info.date, time: info.time, channel: channel + 1, peak: tracks[channel].peak,
    clipped: tracks[channel].clipped, curve: tracks[channel].curve, noise: empty >= 0 ? tracks[empty].curve : null, reach,
  }
  postMessage({ type: 'source', source })

  const base = file.name.replace(/\.[^.]+$/, '')
  const software = `Parasonic Mirror ${VERSION}`
  for (const kind of wanted) {
    if (kind === 'ultrasound' && info.rate / 2 <= ultrasound.low * 1.02) {
      postMessage({ type: 'result', kind, missing: `This file was recorded at ${info.rate / 1000} kHz, so it holds nothing above ${info.rate / 2000} kHz.` })
      continue
    }
    const low = kind === 'infrasound'
    const speed = low ? infrasound.speed : slowdownFor(info.rate, sensor.high)
    const mirror = low ? infrasoundMirror(info.rate, speed) : ultrasoundMirror(info.rate, speed)
    mirror.factor = low ? speed : 1 / speed
    const stage = low ? 'Raising the infrasound' : 'Lowering the ultrasound'
    const made = await convert(file, info, channel, mirror, low ? 1 : 0.1, (low ? infrasound : ultrasound).fade, (s) => say(stage, s))
    const band = low ? [infrasound.low, infrasound.high] : [ultrasound.low, info.rate / 2]
    const octaves = Math.log2(speed)
    const change = low ? `${speed} times faster, ${octaves} octaves up` : `${speed} times slower, ${octaves} octaves down`
    const filter = low ? `linear-phase band-pass ${band[0]}-${band[1]} Hz` : `linear-phase high-pass ${band[0]} Hz`
    const note = `Made from ${file.name} (MD5 ${md5}), channel ${channel + 1}. ${sensor.name}. ${filter}, ${TAPS} taps. ${change}. Gain ${made.gain.toFixed(1)} dB.`
    const bytes = made.frames * 3
    postMessage({
      type: 'result', kind, name: `${base}_${low ? 'INF' : 'ULT'}.wav`,
      blob: new Blob([header(mirror.rate, bytes, note, software), ...made.data, new Uint8Array(bytes % 2)], { type: 'audio/wav' }),
      rate: Math.round(mirror.rate), seconds: made.seconds, gain: made.gain, bars: made.bars, speed, octaves, change, filter, band,
      level: toDb(made.levels.reduce((s, v) => s + 10 ** (v / 10), 0) / made.levels.length),
      ...verdict(made.levels, source.curve, ...band),
    })
  }
}

onmessage = async ({ data }) => {
  if (data.type === 'test') {
    postMessage({ type: 'tested', passed: selfTest() })
    return
  }
  try {
    await run(data)
    postMessage({ type: 'done' })
  } catch (error) {
    postMessage({ type: 'failed', wav: !(error instanceof NotWav) })
  }
}
