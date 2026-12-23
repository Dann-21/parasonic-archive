// The two parts of the mixer that shape loudness: the drive and the limiter.

import * as Tone from 'tone'

export const CEILING_DB = -3

const RAMP = 0.03
const REACH = 40 // how far into the curve the drive can push
const toGain = (db) => Math.pow(10, db / 20)

function rmsOf(samples, shape = (x) => x) {
  let sum = 0
  samples.forEach((x) => { sum += shape(x) ** 2 })
  return Math.sqrt(sum / samples.length)
}

// Saturation without a rise in volume. Each recording is measured when it is
// loaded: the drive pushes it into the curve relative to its own loudness, so
// quiet ones distort too, then brings it back to the level it had before.
export function createDrive() {
  const input = new Tone.Gain(1)
  const output = new Tone.Gain(1)
  const clean = new Tone.Gain(1)
  const push = new Tone.Gain(0)
  const curve = new Tone.WaveShaper((x) => Math.tanh(x * REACH), 8193)
  const level = new Tone.Gain(0)
  curve.oversample = '4x'
  input.chain(clean, output)
  input.chain(push, curve, level, output)

  let samples = [0]
  let loudness = 0

  return {
    input,
    output,
    measure(buffer) {
      const data = buffer.getChannelData(0)
      const step = Math.max(1, Math.floor(data.length / 12000))
      samples = []
      for (let i = 0; i < data.length; i += step) samples.push(data[i])
      loudness = rmsOf(samples)
    },
    set(amount) {
      const on = amount > 0 && loudness > 0
      clean.gain.rampTo(on ? 0 : 1, RAMP)
      if (!on) {
        level.gain.rampTo(0, RAMP)
        return
      }
      const gain = (0.1 * Math.pow(80, amount)) / loudness
      const after = rmsOf(samples, (x) => Math.tanh(x * gain))
      push.gain.rampTo(gain / REACH, RAMP)
      // the added overtones sound brighter, so it comes back slightly lower
      level.gain.rampTo((loudness / after) * toGain(-2 * amount), RAMP)
    },
    dispose() {
      [input, output, clean, push, curve, level].forEach((node) => node.dispose())
    },
  }
}

// Holds everything the mixer sends out under CEILING_DB. A compressor turns
// loud passages down, and a last curve stops any peak that gets past it.
export function createLimiter() {
  const input = new Tone.Gain(1)
  const output = new Tone.Gain(1)
  const open = new Tone.Gain(0)
  const held = new Tone.Gain(1)

  const threshold = CEILING_DB - 2
  const ratio = 20
  const compressor = new Tone.Compressor({ threshold, ratio, knee: 0, attack: 0.002, release: 0.2 })
  // browsers quietly raise the level after compressing; this takes it back off
  const trim = new Tone.Gain(toGain(threshold * (1 - 1 / ratio) * 0.6))
  const top = toGain(CEILING_DB)
  const bend = top * 0.85
  const ceiling = new Tone.WaveShaper((x) => {
    const size = Math.abs(x)
    return size < bend ? x : Math.sign(x) * (bend + (top - bend) * Math.tanh((size - bend) / (top - bend)))
  }, 8193)

  input.chain(compressor, trim, ceiling, held, output)
  input.chain(open, output)

  return {
    input,
    output,
    set(on) {
      held.gain.rampTo(on ? 1 : 0, RAMP)
      open.gain.rampTo(on ? 0 : 1, RAMP)
    },
    dispose() {
      [input, output, open, held, compressor, trim, ceiling].forEach((node) => node.dispose())
    },
  }
}
