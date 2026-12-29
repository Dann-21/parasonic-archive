// Cuts very long WAV files into pieces of a few minutes, without changing a sample.
//   npm run split -- "C:\path\to\the\folder"
// Only files over 380 MB are cut, into pieces below 350 MB: 10 minutes each for four
// channels at 48 kHz, 5 minutes at 96 kHz. The pieces go into a new folder called
// "split", next to the originals, which stay as they are.
// The name of each piece says where in the original it begins.

import { closeSync, mkdirSync, openSync, readSync, readdirSync, statSync, writeSync } from 'node:fs'
import path from 'node:path'

const folder = process.argv[2] && path.resolve(process.argv[2])
if (!folder) {
  console.log('Write the folder after the command:  npm run split -- "C:\\path\\to\\the\\folder"')
  process.exit(1)
}
const PIECE = 350e6
const LONG = 380e6
const target = path.join(folder, 'split')
let cut = 0

for (const name of readdirSync(folder).filter((f) => /\.wav$/i.test(f) && statSync(path.join(folder, f)).size > LONG)) {
  const file = openSync(path.join(folder, name), 'r')
  const size = statSync(path.join(folder, name)).size
  const read = (at, n) => { const b = Buffer.alloc(n); readSync(file, b, 0, n, at); return b }
  let at = 12, frame = 0, rate = 0
  for (;;) {
    const head = read(at, 8)
    const id = head.toString('latin1', 0, 4)
    if (id === 'data') break
    if (id === 'fmt ') { const f = read(at + 8, 16); rate = f.readUInt32LE(4); frame = f.readUInt16LE(12) }
    const step = 8 + head.readUInt32LE(4)
    at += step + (step % 2)
    if (at + 8 > size) throw new Error(`${name} has no sound in it`)
  }
  const start = at + 8
  const stated = read(at, 8).readUInt32LE(4)
  const end = Math.min(size, start + (stated > 0 && stated < 0xffffffff ? stated : size - start))
  const minutes = Math.max(1, Math.floor(PIECE / (60 * rate * frame)))
  const piece = minutes * 60 * rate * frame
  mkdirSync(target, { recursive: true })
  for (let from = start, i = 0; from < end; from += piece, i++) {
    const bytes = Math.floor(Math.min(piece, end - from) / frame) * frame
    if (bytes === 0) break
    const header = read(0, start)
    header.write('RIFF', 0, 'latin1')
    header.writeUInt32LE(start - 8 + bytes, 4)
    header.writeUInt32LE(bytes, start - 4)
    const title = `${name.replace(/\.wav$/i, '')}_from-${String(i * minutes).padStart(2, '0')}min.WAV`
    const out = openSync(path.join(target, title), 'wx') // never writes over a file that is there
    writeSync(out, header)
    for (let done = 0; done < bytes;) {
      const b = read(from + done, Math.min(2 ** 24, bytes - done))
      writeSync(out, b)
      done += b.length
    }
    closeSync(out)
    cut += 1
    console.log(`${title}  ${Math.round(bytes / rate / frame)} seconds`)
  }
  closeSync(file)
}
console.log(cut ? `Done: ${cut} pieces in ${target}` : 'No WAV file over 380 MB in that folder')
