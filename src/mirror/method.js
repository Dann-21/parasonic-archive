// The method, in one place. Changing a number here changes the method,
// so change the version with it.

import { Decimator, FFT, Interpolator, StreamFilter, bandpass, highpass, join } from './dsp'

export const VERSION = '1.3'
export const TAPS = 8191

// "fade" is in seconds of the original. A recording that starts or stops
// suddenly would otherwise begin and end with a click that was never there.
export const infrasound = { low: 1, high: 20, speed: 16, speeds: [4, 8, 16, 32], fade: 0.5 }
export const ultrasound = { low: 20000, speed: 4, highRateSpeed: 8, speeds: [2, 4, 8, 16, 32], fade: 0.01 }

// The recommended speed: files made above 192 kHz hold frequencies that would
// still be too high to hear when played only four times slower
export const slowdownFor = (rate) => (rate > 192000 ? ultrasound.highRateSpeed : ultrasound.speed)

// How many samples are filled in, and how many are left out before that, so
// that the result has the usual 48 or 44.1 kHz whatever the speed
const fillFor = (speed) => Math.ceil(48 / speed)
export const decimationFor = (rate, speed = infrasound.speed) => speed * fillFor(speed) * Math.max(1, Math.round(rate / 48000))

// Raises infrasound: keep 1 to 20 Hz, then play it faster
export function infrasoundMirror(rate, speed = infrasound.speed) {
  const by = decimationFor(rate, speed)
  const slowRate = rate / by
  const fill = fillFor(speed)
  const decimator = new Decimator(rate, by)
  const steps = [new StreamFilter(bandpass(infrasound.low, infrasound.high, slowRate, TAPS)), new Interpolator(fill)]
  return {
    speed,
    rate: slowRate * speed * fill,
    push: (x) => decimator.push(x),
    end: (emit) => {
      const [filter, interpolator] = steps
      const slow = decimator.end()
      filter.push(slow, (y) => interpolator.push(y, emit))
      filter.end((y) => interpolator.push(y, emit))
      interpolator.end(emit)
    },
  }
}

// Four channels are written at 24 kHz where that holds everything, which
// halves the file
export const SPACE_RATE = 24000

// Lowers ultrasound: remove everything below 20 kHz, then play it slower
export function ultrasoundMirror(rate, speed = ultrasound.speed, usual = 48000) {
  const filter = new StreamFilter(highpass(ultrasound.low, rate, TAPS))
  const fill = Math.max(1, Math.round(usual / (rate / speed)))
  const interpolator = new Interpolator(fill)
  return {
    speed,
    rate: (rate / speed) * fill,
    push: (x, emit) => filter.push(x, (y) => interpolator.push(y, emit)),
    end: (emit) => {
      filter.end((y) => interpolator.push(y, emit))
      interpolator.end(emit)
    },
  }
}

// The test: known tones are sent through, and the result is searched for its
// strongest tones without being told where they should be. 10 and 11 Hz are
// sent together because methods that cut sound into grains melt them into one.
export const testTones = {
  infrasound: { rate: 48000, seconds: 24, kept: [5, 10, 11, 19], removed: 100 },
  ultrasound: { rate: 192000, seconds: 0.5, kept: [25000, 40000, 60000], removed: 10000 },
}
const LEVEL = 0.15

export function makeTones(kind) {
  const { rate, seconds, kept, removed } = testTones[kind]
  const x = new Float64Array(Math.floor(rate * seconds))
  for (const f of [...kept, removed]) for (let i = 0; i < x.length; i++) x[i] += LEVEL * Math.sin((2 * Math.PI * f * i) / rate)
  return x
}

// Size of every frequency in a sound, leaving out its edges
function sizes(y) {
  const from = Math.floor(y.length * 0.1)
  const count = Math.floor(y.length * 0.8)
  const n = 2 ** Math.ceil(Math.log2(count * 4))
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  let sum = 0
  for (let i = 0; i < count; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / count)
    sum += w
    re[i] = w * y[from + i]
  }
  new FFT(n).run(re, im)
  return Float64Array.from({ length: n / 2 }, (_, i) => (2 * Math.hypot(re[i], im[i])) / sum)
}

function strongest(size, step, count) {
  const left = size.slice()
  const found = []
  for (let k = 0; k < count; k++) {
    let at = 1
    for (let i = 2; i < left.length - 1; i++) if (left[i] > left[at]) at = i
    const [a, b, c] = [size[at - 1], size[at], size[at + 1]].map(Math.log)
    const shift = (0.5 * (a - c)) / (a - 2 * b + c)
    found.push({ heard: (at + shift) * step, level: 20 * Math.log10(Math.exp(b - 0.25 * (a - c) * shift) / LEVEL) })
    left.fill(0, Math.max(0, Math.floor(at * 0.96)), Math.ceil(at * 1.04))
  }
  return found.sort((x, y) => x.heard - y.heard)
}

function testOne(kind) {
  const { rate, seconds, kept, removed } = testTones[kind]
  const low = kind === 'infrasound'
  const { speed } = low ? infrasound : ultrasound
  const mirror = low ? infrasoundMirror(rate) : ultrasoundMirror(rate)
  const parts = []
  mirror.push(makeTones(kind), (y) => parts.push(y))
  mirror.end((y) => parts.push(y))
  const y = join(parts)
  const size = sizes(y)
  const step = mirror.rate / (size.length * 2)
  const goal = (f) => (low ? f * speed : f / speed)
  const found = strongest(size, step, kept.length)
  const rows = kept.map((sent, i) => ({ sent, goal: goal(sent), ...found[i] }))
  const place = Math.round(goal(removed) / step)
  const rest = 20 * Math.log10(Math.max(1e-9, ...size.subarray(Math.floor(place * 0.99), Math.ceil(place * 1.01))) / LEVEL)
  const length = low ? seconds / speed : seconds * speed
  return {
    speed, rows, removed: { sent: removed, level: rest },
    passed: rows.every((r) => Math.abs(r.heard / r.goal - 1) < 1e-4 && Math.abs(r.level) < 0.05) && rest < -80 && Math.abs(y.length / mirror.rate - length) < 0.01,
  }
}

export function selfTest() {
  const results = { infrasound: testOne('infrasound'), ultrasound: testOne('ultrasound') }
  return { passed: results.infrasound.passed && results.ultrasound.passed, results }
}
