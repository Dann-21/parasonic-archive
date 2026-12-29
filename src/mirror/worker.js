// Does the work away from the page, so the page never freezes.
// The recording is read piece by piece and never leaves the computer.

import { Agreement, Decimator, Spectrum, toDb, together } from './dsp'
import { judge, ultrasonicBands } from './judge'
import { Md5 } from './md5'
import { SPACE_RATE, TAPS, VERSION, decimationFor, infrasound, infrasoundMirror, selfTest, ultrasound, ultrasoundMirror } from './method'
import { equipment } from '../shared/sensors'
import { capsules, layouts, toAmbix } from '../shared/ambisonic'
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

async function inspect(file, info, layout, report) {
  const edges = ultrasonicBands(info.rate)
  const by = decimationFor(info.rate)
  const size = info.rate > 130000 ? 32768 : 8192
  const tracks = Array.from({ length: info.channels }, () => ({
    sum: 0, peak: 0, clipped: 0, run: 0,
    decimator: new Decimator(info.rate, by), high: new Spectrum(info.rate, size, edges),
  }))
  const agreeing = layout && edges.length > 0 ? new Agreement(info.rate, edges, info.channels) : null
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
    agreeing?.push(capsules(channels, layout))
    report(share)
  })
  const agreement = agreeing?.end()
  const deeps = tracks.map((t) => t.decimator.end())
  const pressure = layout ? together(capsules(deeps, layout), info.rate / by) : null
  return tracks.map((t, c) => {
    const low = new Spectrum(info.rate / by, 4096)
    const slow = new Spectrum(info.rate / by, 2048, [[infrasound.low, infrasound.high]])
    const deep = deeps[c]
    low.push(deep)
    slow.push(deep)
    return { agreement, pressure, slow, fast: { bands: t.high.bands, edges }, level: toDb(t.sum / info.frames), peak: 20 * Math.log10(t.peak || 1e-10), clipped: t.clipped, curve: curve(low, t.high) }
  })
}

// Raises the start and lowers the end smoothly, in place
function fade(x, first, frames, length) {
  for (let i = 0; i < x.length; i++) {
    const edge = Math.min(first + i, frames - 1 - first - i)
    if (edge < length) x[i] *= 0.5 - 0.5 * Math.cos((Math.PI * edge) / length)
  }
}

// "pick" takes from each piece the channels to keep, and there is one mirror
// for each of them. They share one gain, or the directions would change.
async function convert(file, info, pick, mirrors, fadeSeconds, report) {
  const pieces = mirrors.map(() => [])
  let peak = 0, frames = 0, sum = 0
  const emits = mirrors.map((_, c) => (y) => {
    for (let i = 0; i < y.length; i++) {
      const v = Math.abs(y[i])
      if (v > peak) peak = v
      if (c === 0) sum += v * v
    }
    if (c === 0) frames += y.length
    pieces[c].push(new Blob([Float32Array.from(y)]))
  })
  const fadeLength = Math.min(info.frames / 4, fadeSeconds * info.rate)
  let read = 0
  await eachPiece(file, info, (channels, share) => {
    pick(channels).forEach((x, c) => {
      fade(x, read, info.frames, fadeLength)
      mirrors[c].push(x, emits[c])
    })
    read += channels[0].length
    report(share)
  })
  mirrors.forEach((mirror, c) => mirror.end(emits[c]))

  const gain = peak > 0 ? PEAK / peak : 1
  const bars = new Float64Array(160)
  const data = []
  let at = 0
  for (let p = 0; p < pieces[0].length; p++) {
    const parts = await Promise.all(pieces.map(async (own) => new Float32Array(await own[p].arrayBuffer())))
    const [y] = parts
    for (let i = 0; i < y.length; i++) {
      const bar = Math.min(159, Math.floor(((at + i) / frames) * 160))
      bars[bar] += y[i] * y[i]
    }
    at += y.length
    const bytes = new Uint8Array(y.length * 3 * parts.length)
    parts.forEach((part, c) => encode(part, gain, bytes, c, parts.length))
    data.push(new Blob([bytes]))
  }
  const loudest = Math.sqrt(Math.max(...bars)) || 1
  return { data, frames, gain: 20 * Math.log10(gain), level: toDb(sum / frames), bars: [...bars].map((v) => Math.sqrt(v) / loudest), seconds: frames / mirrors[0].rate }
}

async function look(file, info, layout, kind, say) {
  const tracks = await inspect(file, info, layout, (s) => say('Reading', s))
  const md5 = await checksum(file)
  // the loudest channel is used; one that is 30 dB quieter was not plugged in,
  // and shows what the recorder adds by itself
  const channel = tracks.reduce((best, t, i) => (t.level > tracks[best].level ? i : best), 0)
  const empty = layout ? -1 : tracks.findIndex((t) => t.level < tracks[channel].level - 30)
  const { curve: points, slow, fast, peak, clipped, agreement, pressure } = tracks[channel]
  const noise = empty >= 0 ? tracks[empty].curve : null
  return {
    name: file.name, md5, rate: info.rate, bits: info.bits, channels: info.channels, seconds: info.seconds,
    recorder: info.recorder, date: info.date, time: info.time, layout, channel: channel + 1, peak, clipped, curve: points, noise,
    holds: judge({ curve: points, noise, rate: info.rate, kind, slow, fast, agreement, pressure }),
  }
}

// "wanted" lists the versions to make, each with its kind and speed; "force"
// makes one even where nothing useful was found. "known" is what an earlier
// look at the same file found.
async function run({ file, wanted, sensor, known }) {
  const say = (stage, share) => postMessage({ type: 'progress', stage, share })
  const info = await readHeader(file)
  say('Reading', 0)
  const layout = info.channels === 4 ? sensor.layout || info.layout : ''
  const source = known || await look(file, info, layout, sensor.kind, say)
  postMessage({ type: 'source', source })

  const base = file.name.replace(/\.[^.]+$/, '')
  const software = `Parasonic Mirror ${VERSION}`
  for (const { kind, speed, force } of wanted) {
    const holds = source.holds[kind]
    if (!holds.present && !(force && holds.reason !== 'geophone' && holds.reason !== 'rate')) {
      postMessage({ type: 'result', kind, speed })
      continue
    }
    const low = kind === 'infrasound'
    // Waves below 20 Hz are longer than 17 metres, so a microphone this small
    // cannot tell where they come from. Its capsules are added into one pressure.
    const spatial = layout && !low
    const make = () => (low ? infrasoundMirror(info.rate, speed) : ultrasoundMirror(info.rate, speed, spatial ? SPACE_RATE : undefined))
    const mirrors = Array.from({ length: spatial ? 4 : 1 }, make)
    const [mirror] = mirrors
    const pick = spatial ? (channels) => toAmbix(channels, layout) : layout ? (channels) => [toAmbix(channels, layout)[0]] : (channels) => [channels[source.channel - 1]]
    const stage = low ? 'Raising the infrasound' : 'Lowering the ultrasound'
    const made = await convert(file, info, pick, mirrors, (low ? infrasound : ultrasound).fade, (s) => say(stage, s))
    const band = low ? [infrasound.low, infrasound.high] : [ultrasound.low, info.rate / 2]
    const octaves = Math.log2(speed)
    const change = `${speed} times ${low ? 'faster' : 'slower'}, ${octaves} ${octaves === 1 ? 'octave' : 'octaves'} ${low ? 'up' : 'down'}`
    const filter = low ? `linear-phase band-pass ${band[0]}-${band[1]} Hz` : `linear-phase high-pass ${band[0]} Hz`
    const note = `Made from ${file.name} (MD5 ${source.md5}), ${layout ? `all four channels (${layouts[layout]}), ${spatial ? 'written as AmbiX (W Y Z X, SN3D)' : 'added into one pressure signal (W)'}` : `channel ${source.channel}`}. ${equipment(sensor)}. ${filter}, ${TAPS} taps. ${change}. Gain ${made.gain.toFixed(1)} dB.`
    const bytes = made.frames * 3 * mirrors.length
    postMessage({
      type: 'result', kind, name: `${base}_${low ? 'INF' : 'ULT'}_${speed}x${spatial ? '_AmbiX' : ''}.wav`,
      blob: new Blob([header(mirror.rate, bytes, note, software, mirrors.length), ...made.data, new Uint8Array(bytes % 2)], { type: 'audio/wav' }),
      rate: Math.round(mirror.rate), seconds: made.seconds, gain: made.gain, level: made.level, bars: made.bars, speed, octaves, change, filter, band, frames: made.frames, space: Boolean(spatial),
    })
  }
}

onmessage = async ({ data }) => {
  if (data.type === 'test') {
    postMessage({ type: 'tested', ...selfTest() })
    return
  }
  try {
    await run(data)
    postMessage({ type: 'done' })
  } catch (error) {
    postMessage({ type: 'failed', wav: !(error instanceof NotWav) })
  }
}
