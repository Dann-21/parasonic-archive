// MD5 checksum of a file read piece by piece. Zenodo shows the same number,
// so anyone can confirm that two copies are identical.

const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21]
const K = Int32Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0)

export class Md5 {
  constructor() {
    this.s = new Int32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476])
    this.rest = new Uint8Array(0)
    this.length = 0
  }

  blocks(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const m = new Int32Array(16)
    let [a0, b0, c0, d0] = this.s
    for (let at = 0; at + 64 <= bytes.length; at += 64) {
      for (let i = 0; i < 16; i++) m[i] = v.getInt32(at + i * 4, true)
      let a = a0, b = b0, c = c0, d = d0
      for (let i = 0; i < 64; i++) {
        let f, g
        if (i < 16) { f = (b & c) | (~b & d); g = i }
        else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) & 15 }
        else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) & 15 }
        else { f = c ^ (b | ~d); g = (7 * i) & 15 }
        f = (f + a + K[i] + m[g]) | 0
        a = d
        d = c
        c = b
        const s = S[(i >> 4) * 4 + (i & 3)]
        b = (b + ((f << s) | (f >>> (32 - s)))) | 0
      }
      a0 = (a0 + a) | 0
      b0 = (b0 + b) | 0
      c0 = (c0 + c) | 0
      d0 = (d0 + d) | 0
    }
    this.s.set([a0, b0, c0, d0])
  }

  push(buffer) {
    const all = new Uint8Array(this.rest.length + buffer.byteLength)
    all.set(this.rest)
    all.set(new Uint8Array(buffer), this.rest.length)
    this.length += buffer.byteLength
    this.blocks(all)
    this.rest = all.slice(all.length - (all.length % 64))
  }

  end() {
    const size = this.rest.length < 56 ? 64 : 128
    const last = new Uint8Array(size)
    last.set(this.rest)
    last[this.rest.length] = 128
    const v = new DataView(last.buffer)
    v.setUint32(size - 8, (this.length * 8) % 2 ** 32, true)
    v.setUint32(size - 4, Math.floor(this.length / 2 ** 29), true)
    this.blocks(last)
    return [...new Uint8Array(this.s.buffer)].map((b) => b.toString(16).padStart(2, '0')).join('')
  }
}
