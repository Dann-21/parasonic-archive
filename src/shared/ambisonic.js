// Ambisonic recordings hold a whole space in four channels. Direction lies in
// the balance between them, so they always have to be treated the same way.

// The three orders a four-channel file can have
export const layouts = {
  a: 'A-format: FLU, FRD, BLD, BRU',
  ambix: 'AmbiX: W, Y, Z, X',
  fuma: 'FuMa: W, X, Y, Z',
}

// Finds the order in the notes that a recorder leaves in the file
export function layoutFrom(words) {
  if (/ambix/i.test(words)) return 'ambix'
  if (/fuma/i.test(words)) return 'fuma'
  if (/ambisonics?[ -]?a\b|\bFLU\b[^]*\bFRD\b[^]*\bBLD\b[^]*\bBRU\b/i.test(words)) return 'a'
  return ''
}

// Everything is turned into AmbiX (W Y Z X, SN3D), the most common order.
// W is the whole sound; Y points left, Z up and X to the front.
const SIDE = Math.sqrt(3) / 2 // four capsules that each hear a half of the space
export function toAmbix([a, b, c, d], layout) {
  if (layout === 'ambix') return [a, b, c, d]
  if (layout === 'fuma') return [a.map((v) => v * Math.SQRT2), c, d, b]
  const [w, y, z, x] = Array.from({ length: 4 }, () => new Float64Array(a.length))
  for (let i = 0; i < a.length; i++) {
    w[i] = 0.5 * (a[i] + b[i] + c[i] + d[i])
    y[i] = SIDE * (a[i] - b[i] + c[i] - d[i])
    z[i] = SIDE * (a[i] - b[i] - c[i] + d[i])
    x[i] = SIDE * (a[i] + b[i] - c[i] - d[i])
  }
  return [w, y, z, x]
}

// The way back: what the four capsules heard, each on its own
export function capsules(channels, layout) {
  if (layout === 'a') return channels
  const [w, y, z, x] = toAmbix(channels, layout)
  const signs = [[1, 1, 1], [-1, -1, 1], [1, -1, -1], [-1, 1, -1]]
  return signs.map(([a, b, c]) => w.map((v, i) => 0.5 * (v + (a * y[i] + b * z[i] + c * x[i]) / Math.sqrt(3))))
}
