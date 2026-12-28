// Signal processing for the mirror: filter once, then change only the speed.
// Plain functions with no browser parts, so they can be tested on their own.

function bessel0(x) {
  let sum = 1
  let term = 1
  for (let k = 1; term > sum * 1e-17; k++) {
    term *= (x / (2 * k)) ** 2
    sum += term
  }
  return sum
}

// Linear-phase low-pass: a sinc with a Kaiser window. "taps" is always odd.
export function lowpass(cutoff, rate, taps, beta = 11.5) {
  const h = new Float64Array(taps)
  const mid = (taps - 1) / 2
  const w = (2 * cutoff) / rate
  let sum = 0
  for (let i = 0; i < taps; i++) {
    const t = i - mid
    const sinc = t === 0 ? w : Math.sin(Math.PI * w * t) / (Math.PI * t)
    h[i] = sinc * bessel0(beta * Math.sqrt(1 - (t / (mid + 1)) ** 2))
    sum += h[i]
  }
  for (let i = 0; i < taps; i++) h[i] /= sum
  return h
}

export function highpass(cutoff, rate, taps) {
  const h = lowpass(cutoff, rate, taps).map((v) => -v)
  h[(taps - 1) / 2] += 1
  return h
}

export function bandpass(low, high, rate, taps) {
  const a = lowpass(high, rate, taps)
  const b = lowpass(low, rate, taps)
  return a.map((v, i) => v - b[i])
}

// In-place radix-2 transform
export class FFT {
  constructor(n) {
    this.n = n
    this.cos = new Float64Array(n / 2)
    this.sin = new Float64Array(n / 2)
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n)
      this.sin[i] = Math.sin((2 * Math.PI * i) / n)
    }
    const bits = Math.log2(n)
    this.rev = new Uint32Array(n)
    for (let i = 0; i < n; i++) this.rev[i] = (this.rev[i >> 1] >> 1) | ((i & 1) << (bits - 1))
  }

  run(re, im, inverse = false) {
    const { n, rev, cos, sin } = this
    for (let i = 0; i < n; i++) {
      const j = rev[i]
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t
        t = im[i]; im[i] = im[j]; im[j] = t
      }
    }
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2
      const step = n / size
      for (let k = 0; k < half; k++) {
        const c = cos[k * step]
        const s = inverse ? sin[k * step] : -sin[k * step]
        for (let a = k; a < n; a += size) {
          const b = a + half
          const tr = re[b] * c - im[b] * s
          const ti = re[b] * s + im[b] * c
          re[b] = re[a] - tr
          im[b] = im[a] - ti
          re[a] += tr
          im[a] += ti
        }
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n }
  }
}

// Filters a sound of any length piece by piece (overlap-save). The delay of
// the filter is taken out, so the result lines up with the original.
export class StreamFilter {
  constructor(h) {
    this.taps = h.length
    this.n = 2 ** Math.ceil(Math.log2(h.length * 4))
    this.hop = 2 * Math.floor((this.n - this.taps + 1) / 2)
    this.fft = new FFT(this.n)
    this.hr = new Float64Array(this.n)
    this.hi = new Float64Array(this.n)
    this.hr.set(h)
    this.fft.run(this.hr, this.hi)
    this.re = new Float64Array(this.n)
    this.im = new Float64Array(this.n)
    this.past = new Float64Array(this.taps - 1)
    this.waiting = new Float64Array(this.hop)
    this.filled = 0
    this.skip = (this.taps - 1) / 2
    this.owed = 0
  }

  block(emit) {
    const { n, taps, hop, re, im, hr, hi } = this
    re.fill(0)
    im.fill(0)
    re.set(this.past)
    re.set(this.waiting, taps - 1)
    this.past.set(re.subarray(hop, hop + taps - 1))
    this.fft.run(re, im)
    for (let i = 0; i < n; i++) {
      const r = re[i] * hr[i] - im[i] * hi[i]
      im[i] = re[i] * hi[i] + im[i] * hr[i]
      re[i] = r
    }
    this.fft.run(re, im, true)
    let from = taps - 1
    let to = from + hop
    const drop = Math.min(this.skip, hop)
    this.skip -= drop
    from += drop
    to = Math.min(to, from + this.owed)
    if (to > from) {
      this.owed -= to - from
      emit(re.slice(from, to))
    }
  }

  push(x, emit) {
    this.owed += x.length
    let at = 0
    while (at < x.length) {
      const take = Math.min(this.hop - this.filled, x.length - at)
      this.waiting.set(x.subarray(at, at + take), this.filled)
      this.filled += take
      at += take
      if (this.filled === this.hop) {
        this.block(emit)
        this.filled = 0
      }
    }
  }

  end(emit) {
    while (this.owed > 0) {
      this.waiting.fill(0, this.filled)
      this.filled = 0
      this.block(emit)
    }
  }
}

// Keeps one sample in "by", after removing what the lower rate cannot hold
export class Decimator {
  constructor(rate, by) {
    this.by = by
    const low = rate / by
    let taps = Math.ceil((105 / 14.36) * (rate / (low * 0.6)))
    if (taps % 2 === 0) taps += 1
    this.h = lowpass(low * 0.5, rate, taps)
    this.buffer = new Float64Array((taps - 1) / 2) // silence before the start
    this.out = []
  }

  push(x) {
    const joined = new Float64Array(this.buffer.length + x.length)
    joined.set(this.buffer)
    joined.set(x, this.buffer.length)
    const { h, by } = this
    const count = Math.max(0, Math.floor((joined.length - h.length) / by) + 1)
    const y = new Float64Array(count)
    for (let m = 0; m < count; m++) {
      let s = 0
      const at = m * by
      for (let k = 0; k < h.length; k++) s += h[k] * joined[at + k]
      y[m] = s
    }
    this.buffer = joined.slice(count * by)
    this.out.push(y)
  }

  end() {
    this.push(new Float64Array((this.h.length - 1) / 2))
    return join(this.out)
  }
}

export function join(parts) {
  const all = new Float64Array(parts.reduce((s, p) => s + p.length, 0))
  let at = 0
  parts.forEach((p) => { all.set(p, at); at += p.length })
  return all
}

// Fills in samples between the existing ones without adding any frequency
export class Interpolator {
  constructor(by) {
    this.by = by
    this.filter = by > 1 ? new StreamFilter(lowpass(0.5 * 0.985, by, 512 * by + 1).map((v) => v * by)) : null
  }

  push(x, emit) {
    if (!this.filter) return emit(x)
    const wide = new Float64Array(x.length * this.by)
    for (let i = 0; i < x.length; i++) wide[i * this.by] = x[i]
    return this.filter.push(wide, emit)
  }

  end(emit) {
    this.filter?.end(emit)
  }
}

// Average spectrum, in dB relative to full scale per Hz
export class Spectrum {
  // "bands" are pairs of frequencies whose level is also followed over time
  constructor(rate, n, bands = []) {
    this.rate = rate
    this.n = n
    this.fft = new FFT(n)
    this.bands = bands.map(([a, b]) => ({ from: Math.max(1, Math.ceil((a * n) / rate)), to: Math.min(n / 2, Math.floor((b * n) / rate)), power: [], even: [] }))
    this.window = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))
    this.scale = 2 / (rate * this.window.reduce((s, w) => s + w * w, 0))
    this.sum = new Float64Array(n / 2 + 1)
    this.count = 0
    this.rest = new Float64Array(0)
  }

  push(x) {
    const all = new Float64Array(this.rest.length + x.length)
    all.set(this.rest)
    all.set(x, this.rest.length)
    const { n } = this
    let at = 0
    for (; at + n <= all.length; at += n / 2) {
      const re = new Float64Array(n)
      const im = new Float64Array(n)
      for (let i = 0; i < n; i++) re[i] = all[at + i] * this.window[i]
      this.fft.run(re, im)
      for (let i = 0; i <= n / 2; i++) this.sum[i] += re[i] * re[i] + im[i] * im[i]
      this.bands.forEach((band) => {
        let power = 0, logs = 0
        for (let i = band.from; i <= band.to; i++) {
          const p = re[i] * re[i] + im[i] * im[i]
          power += p
          logs += Math.log10(p + 1e-30)
        }
        band.power.push(10 * Math.log10(power + 1e-30))
        band.even.push((10 * logs) / Math.max(1, band.to - band.from + 1)) // every frequency counts the same
      })
      this.count += 1
    }
    this.rest = all.slice(at)
  }

  // power per Hz at each step of rate / n
  density() {
    if (this.count === 0 && this.rest.length > 0) this.push(new Float64Array(this.n - this.rest.length))
    return this.sum.map((v) => (v * this.scale) / Math.max(1, this.count))
  }
}

export const toDb = (power) => 10 * Math.log10(Math.max(power, 1e-20))

export function percentile(values, share) {
  const sorted = Float64Array.from(values).sort()
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]
}
