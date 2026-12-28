// The method, in one place. Changing a number here changes the method,
// so change the version with it.

import { Decimator, Interpolator, StreamFilter, bandpass, highpass } from './dsp'

export const VERSION = '1.1'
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

// Lowers ultrasound: remove everything below 20 kHz, then play it slower
export function ultrasoundMirror(rate, speed = ultrasound.speed) {
  const filter = new StreamFilter(highpass(ultrasound.low, rate, TAPS))
  const fill = Math.max(1, Math.round(48000 / (rate / speed)))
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

// Measures how strong any one frequency is, away from the edges
function strengthOf(y, rate) {
  const from = Math.floor(y.length * 0.2)
  const n = Math.floor(y.length * 0.6)
  return (f) => {
    let c = 0, s = 0
    for (let i = 0; i < n; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)
      const a = (2 * Math.PI * f * i) / rate
      c += w * y[from + i] * Math.cos(a)
      s += w * y[from + i] * Math.sin(a)
    }
    return (Math.hypot(c, s) / n) * 4
  }
}

function runTone(make, rate, seconds, tones) {
  const x = new Float64Array(Math.floor(rate * seconds))
  for (let i = 0; i < x.length; i++) tones.forEach((f) => { x[i] += 0.2 * Math.sin((2 * Math.PI * f * i) / rate) })
  const mirror = make(rate)
  const parts = []
  const emit = (y) => parts.push(y)
  mirror.push(x, emit)
  mirror.end(emit)
  const y = new Float64Array(parts.reduce((s, p) => s + p.length, 0))
  let at = 0
  parts.forEach((p) => { y.set(p, at); at += p.length })
  return { level: strengthOf(y, mirror.rate), length: y.length / mirror.rate }
}

// Known tones go in, and must come out where the arithmetic says: 10 Hz at
// 160 Hz, 40 kHz at 10 kHz, and audible tones not at all.
export function selfTest() {
  const near = (v, goal, tolerance) => Math.abs(v - goal) <= tolerance
  const low = runTone(infrasoundMirror, 48000, 24, [10, 100])
  const high = runTone(ultrasoundMirror, 192000, 0.5, [40000, 10000])
  return near(low.level(160), 0.2, 0.004) && low.level(1600) < 1e-4 && near(low.length, 24 / 16, 0.01)
    && near(high.level(10000), 0.2, 0.004) && high.level(2500) < 1e-4 && near(high.length, 2, 0.01)
}
