// Puts files into one ZIP without compressing them: WAV files hardly shrink

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

async function crc32(blob) {
  let c = 0xffffffff
  for (let at = 0; at < blob.size; at += 2 ** 23) {
    const bytes = new Uint8Array(await blob.slice(at, at + 2 ** 23).arrayBuffer())
    for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

export const ZIP_LIMIT = 2 ** 32 - 2 ** 24 // the format stops at 4 GB

export async function zip(files) {
  const now = new Date()
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const parts = []
  const index = []
  let at = 0
  for (const [blob, name] of files) {
    const title = new TextEncoder().encode(name)
    const crc = await crc32(blob)
    const entry = (v, o) => {
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 6, time, true); v.setUint16(o + 8, day, true)
      v.setUint32(o + 10, crc, true); v.setUint32(o + 14, blob.size, true); v.setUint32(o + 18, blob.size, true); v.setUint16(o + 22, title.length, true)
    }
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    entry(local, 4)
    const central = new DataView(new ArrayBuffer(46))
    central.setUint32(0, 0x02014b50, true)
    central.setUint16(4, 20, true)
    entry(central, 6)
    central.setUint32(42, at, true)
    parts.push(local.buffer, title, blob)
    index.push(central.buffer, title)
    at += 30 + title.length + blob.size
  }
  const size = index.reduce((s, b) => s + b.byteLength, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, at, true)
  return new Blob([...parts, ...index, end.buffer], { type: 'application/zip' })
}
