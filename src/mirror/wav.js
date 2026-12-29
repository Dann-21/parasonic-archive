// Reads and writes WAV files, including the long ones made by field recorders

import { layoutFrom } from '../shared/ambisonic'

export class NotWav extends Error {}

const text = (view, at, n) => {
  let s = ''
  for (let i = 0; i < n; i++) s += String.fromCharCode(view.getUint8(at + i))
  return s
}

export async function readHeader(file) {
  const view = async (at, n) => new DataView(await file.slice(at, at + n).arrayBuffer())
  if (file.size < 44) throw new NotWav()
  const top = await view(0, 12)
  const kind = text(top, 0, 4)
  if (!['RIFF', 'RF64', 'BW64'].includes(kind) || text(top, 8, 4) !== 'WAVE') throw new NotWav()

  const info = { recorder: '', date: '', time: '' }
  let notes = ''
  let longData = 0
  let at = 12
  while (at + 8 <= file.size) {
    const head = await view(at, 8)
    const id = text(head, 0, 4)
    const size = head.getUint32(4, true)
    const body = at + 8
    if (id === 'ds64') {
      const v = await view(body, 24)
      longData = v.getUint32(8, true) + v.getUint32(12, true) * 2 ** 32
    } else if (id === 'fmt ') {
      const v = await view(body, Math.min(size, 40))
      info.format = v.getUint16(0, true)
      info.channels = v.getUint16(2, true)
      info.rate = v.getUint32(4, true)
      info.frame = v.getUint16(12, true)
      info.bits = v.getUint16(14, true)
      if (info.format === 0xfffe && size >= 26) info.format = v.getUint16(24, true)
    } else if (id === 'bext' && size >= 338) {
      const v = await view(body, Math.min(size, 8192))
      notes += text(v, 0, v.byteLength)
      const clean = (from, n) => text(v, from, n).split('\0')[0].trim()
      info.recorder = clean(256, 32)
      info.date = clean(320, 10)
      info.time = clean(330, 8)
    } else if (id === 'iXML' || id === 'LIST') {
      const v = await view(body, Math.min(size, 16384))
      notes += text(v, 0, v.byteLength)
    } else if (id === 'data') {
      const left = file.size - body
      const stated = size === 0xffffffff ? longData : size
      info.start = body
      info.bytes = stated > 0 && stated <= left ? stated : left
      break
    }
    at = body + size + (size % 2)
  }
  const known = (info.format === 1 && [16, 24, 32].includes(info.bits)) || (info.format === 3 && [32, 64].includes(info.bits))
  if (!info.start || !known) throw new NotWav()
  info.frames = Math.floor(info.bytes / info.frame)
  info.seconds = info.frames / info.rate
  info.layout = info.channels === 4 ? layoutFrom(notes) : ''
  return info
}

// Turns raw bytes into one array per channel, between -1 and 1
export function decode(buffer, info) {
  const { channels, bits, format, frame } = info
  const n = Math.floor(buffer.byteLength / frame)
  const v = new DataView(buffer)
  const width = bits / 8
  return Array.from({ length: channels }, (_, c) => {
    const out = new Float64Array(n)
    let at = c * width
    for (let i = 0; i < n; i++, at += frame) {
      if (format === 3) out[i] = bits === 32 ? v.getFloat32(at, true) : v.getFloat64(at, true)
      else if (bits === 16) out[i] = v.getInt16(at, true) / 32768
      else if (bits === 24) out[i] = (v.getUint16(at, true) + v.getInt8(at + 2) * 65536) / 8388608
      else out[i] = v.getInt32(at, true) / 2147483648
    }
    return out
  })
}

// 24-bit samples of one channel, leaving room between them for the others
export function encode(samples, gain, out = new Uint8Array(samples.length * 3), channel = 0, channels = 1) {
  for (let i = 0, at = channel * 3; i < samples.length; i++, at += channels * 3) {
    const s = Math.max(-8388608, Math.min(8388607, Math.round(samples[i] * gain * 8388608)))
    out[at] = s & 255
    out[at + 1] = (s >> 8) & 255
    out[at + 2] = (s >> 16) & 255
  }
  return out
}

// The header carries a note on how the file was made, so it travels with it
export function header(rate, bytes, note, software, channels = 1) {
  const pad = (s) => { const b = new TextEncoder().encode(s + '\0'); return b.length % 2 ? Uint8Array.from([...b, 0]) : b }
  const items = [['ISFT', pad(software)], ['ICMT', pad(note)]]
  const listSize = 4 + items.reduce((s, [, b]) => s + 8 + b.length, 0)
  const size = 12 + 24 + 8 + listSize + 8
  const v = new DataView(new ArrayBuffer(size))
  const put = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)))
  put(0, 'RIFF'); v.setUint32(4, size - 8 + bytes + (bytes % 2), true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true)
  v.setUint16(20, 1, true); v.setUint16(22, channels, true); v.setUint32(24, Math.round(rate), true)
  v.setUint32(28, Math.round(rate) * 3 * channels, true); v.setUint16(32, 3 * channels, true); v.setUint16(34, 24, true)
  put(36, 'LIST'); v.setUint32(40, listSize, true); put(44, 'INFO')
  let at = 48
  items.forEach(([id, b]) => {
    put(at, id)
    v.setUint32(at + 4, b.length, true)
    new Uint8Array(v.buffer).set(b, at + 8)
    at += 8 + b.length
  })
  put(at, 'data'); v.setUint32(at + 4, bytes, true)
  return v.buffer
}
