// Draws the spectrum of a recording as an SVG text, for the page and for saving

const safe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
export const hertz = (f) => (f >= 1000 ? `${Math.round(f / 100) / 10} kHz` : `${Math.round(f * 10) / 10} Hz`)

export function spectrumSvg({ source, sensor, bands, width, font = '' }) {
  const small = width < 620
  const height = small ? 300 : 380
  const size = small ? 13 : 15
  const box = { left: small ? 40 : 56, right: width - 10, top: 58, bottom: height - 34 }
  const last = Math.max(100000, source.rate / 2)
  const x = (f) => box.left + (Math.log10(Math.max(1, f)) / Math.log10(last)) * (box.right - box.left)
  const values = [...source.curve, ...(source.noise || [])].map(([, db]) => db)
  const high = Math.ceil((Math.max(...values) + 4) / 20) * 20
  const low = Math.max(-200, Math.floor((Math.min(...values) - 2) / 20) * 20)
  const y = (db) => box.top + ((high - db) / (high - low)) * (box.bottom - box.top)
  const line = (points) => points.map(([f, db], i) => `${i ? 'L' : 'M'}${x(f).toFixed(1)} ${y(db).toFixed(1)}`).join('')
  const label = (px, py, words, color, anchor = 'middle', extra = '') => `<text x="${px.toFixed(1)}" y="${py}" fill="${color}" text-anchor="${anchor}" ${extra}>${safe(words)}</text>`
  const area = (a, b, color, opacity) => `<rect x="${x(a).toFixed(1)}" y="${box.top}" width="${Math.max(0, x(b) - x(a)).toFixed(1)}" height="${box.bottom - box.top}" fill="${color}" fill-opacity="${opacity}"/>`

  const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="'M PLUS 1mn', monospace" font-size="${size}">`]
  if (font) out.push(`<style>@font-face{font-family:'M PLUS 1mn';src:url(${font})}</style><rect width="${width}" height="${height}" fill="#0a1533"/>`)
  out.push(area(20, 20000, '#2b4180', 0.42))
  for (let db = high; db >= low; db -= 20) {
    out.push(`<path d="M${box.left} ${y(db).toFixed(1)}H${box.right}" stroke="#2b4180"/>`)
    if (!small || db % 40 === 0) out.push(label(box.left - 7, y(db) + 5, db, '#a9bbd8', 'end'))
  }
  const steps = small ? [1, 20, 1000, 20000] : [1, 10, 20, 100, 1000, 10000, 20000]
  steps.forEach((f) => out.push(`<path d="M${x(f).toFixed(1)} ${box.bottom}v5" stroke="#5f78ad"/>`, label(x(f), box.bottom + 22, f === 1 ? '1 Hz' : hertz(f), '#a9bbd8', f === 1 ? 'start' : f === 20000 && !small ? 'start' : 'middle')))

  // nothing exists above half the sample rate
  const limit = source.rate / 2
  if (limit < last) out.push(area(limit, last, '#050a1c', 0.85))
  bands.forEach(([a, b]) => {
    const inside = source.curve.filter(([f]) => f >= a && f <= b)
    if (inside.length > 1) out.push(`<path d="${line(inside)}L${x(inside.at(-1)[0]).toFixed(1)} ${box.bottom}L${x(inside[0][0]).toFixed(1)} ${box.bottom}Z" fill="#f2c53d" fill-opacity="0.3"/>`)
  })
  if (source.noise) out.push(`<path d="${line(source.noise)}" fill="none" stroke="#8fa0c4" stroke-width="1.5" stroke-dasharray="4 4"/>`)
  out.push(`<path d="${line(source.curve)}" fill="none" stroke="#e4ebf3" stroke-width="2"/>`)
  bands.forEach(([a, b]) => out.push(`<path d="${line(source.curve.filter(([f]) => f >= a && f <= b))}" fill="none" stroke="#f2c53d" stroke-width="3"/>`))

  // the sensor and the recorder each have a last frequency
  const mark = (f, words, py, color) => {
    const px = x(f)
    const anchor = px > box.right - words.length * size * 0.28 ? 'end' : 'middle'
    out.push(`<path d="M${px.toFixed(1)} 49V${box.bottom}" stroke="${color}" stroke-width="2"/>`, label(anchor === 'end' ? box.right : px, py, words, color, anchor))
  }
  if (sensor.high) mark(sensor.high, small ? `mic ${hertz(sensor.high)}` : `microphone trusted to ${hertz(sensor.high)}`, 18, '#d9b48c')
  mark(limit, small ? `file ${hertz(limit)}` : `file ends at ${hertz(limit)}`, 42, '#5c8ff0')
  out.push(label(small ? box.left : (x(20) + x(20000)) / 2, small ? 42 : box.top + 22, 'heard by people', '#a9bbd8', small ? 'start' : 'middle'))
  out.push('</svg>')
  return out.join('')
}

async function asData(url) {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer())
  let s = ''
  bytes.forEach((b) => { s += String.fromCharCode(b) })
  return `data:font/woff;base64,${btoa(s)}`
}

export async function spectrumPng(options) {
  const font = await asData('/fonts/mplus-1mn-regular.woff').catch(() => '')
  const width = 1200
  const url = URL.createObjectURL(new Blob([spectrumSvg({ ...options, width, font: font || 'none' })], { type: 'image/svg+xml' }))
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = width * 2
  canvas.height = image.height * 2
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  URL.revokeObjectURL(url)
  return new Promise((done) => canvas.toBlob(done, 'image/png'))
}
