// Decides how much a recording holds below 20 Hz and above 20 kHz.
// Equipment noise is steady. Something that happened is not, or it is a tone
// that stands out, or it is louder than an unplugged channel of the same file.
// A river is steady too, so infrasound also counts when it lies far above the
// quietest part of the spectrum, further than any recorder's own hum.

import { percentile } from './dsp'
import { infrasound, ultrasound } from './method'

const moves = (levels) => (levels.length < 6 ? 0 : percentile(levels, 0.95) - percentile(levels, 0.1))

// steps of a sixth of an octave from 20 kHz to the end of the file
export function ultrasonicBands(rate) {
  const bands = []
  for (let f = ultrasound.low; f * 1.03 < rate / 2; f *= 2 ** (1 / 6)) bands.push([f, Math.min(f * 2 ** (1 / 6), rate / 2)])
  return bands
}

// the highest tone that stands 12 dB above what is around it, or 0
function highestTone(points, from, to) {
  const band = points.filter(([f]) => f >= from && f <= to)
  const tones = band.filter(([f, db]) => {
    const near = band.filter(([g]) => g > f / 1.3 && g < f * 1.3).map(([, v]) => v)
    return near.length > 4 && db - percentile(near, 0.5) >= 12
  })
  return tones.length ? tones.at(-1)[0] : 0
}

function overNoise(points, noise, from, to) {
  if (!noise) return null
  const gaps = points.map(([f, db], i) => [f, db - (noise[i]?.[1] ?? db)]).filter(([f]) => f >= from && f <= to).map(([, gap]) => gap)
  return gaps.length ? percentile(gaps, 0.5) : null
}

const strongest = (points, from, to) => points.filter(([f]) => f >= from && f <= to).reduce((best, p) => (p[1] > best[1] ? p : best), [0, -Infinity])[0]

function share(points, from, to) {
  let inside = 0, all = 0
  points.forEach(([f, db]) => {
    const p = f * 10 ** (db / 10) // the points are evenly spaced in octaves
    all += p
    if (f >= from && f <= to) inside += p
  })
  return all > 0 ? inside / all : 0
}

export function judge({ curve, noise, rate, kind, slow, fast }) {
  const top = rate / 2
  const [low] = slow.bands
  const lowMoves = Math.max(moves(low.even), moves(low.power) - 6)
  const lowTone = highestTone(curve, infrasound.low, infrasound.high)
  const lowNoise = overNoise(curve, noise, infrasound.low, infrasound.high)
  const lowShare = share(curve, infrasound.low, infrasound.high)
  const floor = percentile(curve.filter(([f]) => f > 500).map(([, db]) => db), 0.05)
  const lowLevel = percentile(curve.filter(([f]) => f >= 5 && f <= infrasound.high).map(([, db]) => db), 0.5)
  const lowPresent = lowMoves >= 6 || lowLevel - floor >= 30 || lowTone > 0 || (lowNoise !== null && lowNoise >= 6)
  const result = {
    infrasound: {
      present: lowPresent, moves: Math.round(lowMoves), share: lowShare, strongest: strongest(curve, infrasound.low, infrasound.high), noise: lowNoise,
      amount: !lowPresent ? 0 : lowShare >= 0.1 ? 3 : lowShare >= 0.01 ? 2 : 1,
    },
  }

  if (kind === 'geophone' || top <= ultrasound.low * 1.02) {
    result.ultrasound = { present: false, amount: 0, reason: kind === 'geophone' ? 'geophone' : 'rate' }
    return result
  }
  // the highest step in which something still happens
  let reach = 0
  let most = 0
  fast.bands.forEach(({ power }, i) => {
    const [a, b] = fast.edges[i]
    const m = moves(power)
    const gap = overNoise(curve, noise, a, b)
    if (m >= 6 || (gap !== null && gap >= 6)) reach = b
    most = Math.max(most, m)
  })
  reach = Math.max(reach, highestTone(curve, ultrasound.low, top))
  result.ultrasound = {
    present: reach > 0, reach, moves: Math.round(most), share: share(curve, ultrasound.low, top), strongest: strongest(curve, ultrasound.low, top),
    noise: overNoise(curve, noise, ultrasound.low, top), amount: reach >= 39000 ? 3 : reach >= 28000 ? 2 : reach > 0 ? 1 : 0, reason: 'steady',
  }
  return result
}
