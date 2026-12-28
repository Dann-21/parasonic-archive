// Does the work away from the page, so the page never freezes.
// The recording is read piece by piece and never leaves the computer.

import { Decimator, Spectrum, toDb } from './dsp'
import { judge, ultrasonicBands } from './judge'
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
  const edges = ultrasonicBands(info.rate)
  const by = decimationFor(info.rate)
  const size = info.rate > 130000 ? 32768 : 8192
  const tracks = Array.from({ length: info.channels }, () => ({
    sum: 0, peak: 0, clipped: 0, run: 0,
    decimator: new Decimator(info.rate, by), high: new Spectrum(info.rate, size, edges),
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
    const slow = new Spectrum(info.rate / by, 2048, [[infrasound.low, infrasound.high]])
    const deep = t.decimator.end()
    low.push(deep)
    slow.push(deep)
    return { slow, fast: { bands: t.high.bands, edges }, level: toDb(t.sum / info.frames), peak: 20 * Math.log10(t.peak || 1e-10), clipped: t.clipped, curve: curve(low, t.high) }
  })
}

// Raises the start and lowers the end smoothly, in place
function fade(x, first, frames, length) {
  for (let i = 0; i < x.length; i++) {
    const edge = Math.min(first + i, frames - 1 - first - i)
    if (edge < length) x[i] *= 0.5 - 0.5 * Math.cos((Math.PI * edge) / length)
  }
}

async function convert(file, info, channel, mirror, fadeSeconds, report) {
  const pieces = []
  let peak = 0, frames = 0, sum = 0
  const emit = (y) => {
    for (let i = 0; i < y.length; i++) {
      const v = Math.abs(y[i])
      if (v > peak) peak = v
      sum += v * v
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
  return { data, frames, gain: 20 * Math.log10(gain), level: toDb(sum / frames), bars: [...bars].map((v) => Math.sqrt(v) / loudest), seconds: frames / mirror.rate }
}

async function look(file, info, kind, say) {
  const tracks = await inspect(file, info, (s) => say('Reading', s))
  const md5 = await checksum(file)
  // the loudest channel is used; one that is 30 dB quieter was not plugged in,
  // and shows what the recorder adds by itself
  const channel = tracks.reduce((best, t, i) => (t.level > tracks[best].level ? i : best), 0)
  const empty = tracks.findIndex((t) => t.level < tracks[channel].level - 30)
  const { curve: points, slow, fast, peak, clipped } = tracks[channel]
  const noise = empty >= 0 ? tracks[empty].curve : null
  return {
    name: file.name, md5, rate: info.rate, bits: info.bits, channels: info.channels, seconds: info.seconds,
    recorder: info.recorder, date: info.date, time: info.time, channel: channel + 1, peak, clipped, curve: points, noise,
    holds: judge({ curve: points, noise, rate: info.rate, kind, slow, fast }),
  }
}

// "known" is what an earlier look at the same file found, "force" makes a
// sound even where nothing useful was found
async function run({ file, wanted, speeds, sensor, known, force }) {
  const say = (stage, share) => postMessage({ type: 'progress', stage, share })
  const info = await readHeader(file)
  say('Reading', 0)
  const source = known || await look(file, info, sensor.kind, say)
  postMessage({ type: 'source', source })

  const base = file.name.replace(/\.[^.]+$/, '')
  const software = `Parasonic Mirror ${VERSION}`
  for (const kind of wanted) {
    const holds = source.holds[kind]
    if (!holds.present && !(force && holds.reason !== 'geophone' && holds.reason !== 'rate')) {
      postMessage({ type: 'result', kind })
      continue
    }
    const low = kind === 'infrasound'
    const speed = speeds[kind] || (low ? infrasound.speed : slowdownFor(info.rate))
    const mirror = low ? infrasoundMirror(info.rate, speed) : ultrasoundMirror(info.rate, speed)
    const stage = low ? 'Raising the infrasound' : 'Lowering the ultrasound'
    const made = await convert(file, info, source.channel - 1, mirror, (low ? infrasound : ultrasound).fade, (s) => say(stage, s))
    const band = low ? [infrasound.low, infrasound.high] : [ultrasound.low, info.rate / 2]
    const octaves = Math.log2(speed)
    const change = `${speed} times ${low ? 'faster' : 'slower'}, ${octaves} ${octaves === 1 ? 'octave' : 'octaves'} ${low ? 'up' : 'down'}`
    const filter = low ? `linear-phase band-pass ${band[0]}-${band[1]} Hz` : `linear-phase high-pass ${band[0]} Hz`
    const note = `Made from ${file.name} (MD5 ${source.md5}), channel ${source.channel}. ${[sensor.label, sensor.name, sensor.parameters].filter(Boolean).join(', ')}. ${filter}, ${TAPS} taps. ${change}. Gain ${made.gain.toFixed(1)} dB.`
    const bytes = made.frames * 3
    postMessage({
      type: 'result', kind, name: `${base}_${low ? 'INF' : 'ULT'}_${speed}x.wav`,
      blob: new Blob([header(mirror.rate, bytes, note, software), ...made.data, new Uint8Array(bytes % 2)], { type: 'audio/wav' }),
      rate: Math.round(mirror.rate), seconds: made.seconds, gain: made.gain, level: made.level, bars: made.bars, speed, octaves, change, filter, band,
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
