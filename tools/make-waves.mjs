// Measures the waveform of every recording and writes src/data/waves.json,
// so the site can draw a sound without downloading it first.
//
// Run it again after adding recordings (needs ffmpeg installed):
//   npm run waves
// By default it reads the MP3 previews in ..\PreviewsMP3. For another folder:
//   npm run waves -- "D:\some\other\folder"

import { spawnSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { recordings } from '../src/data/recordings.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const folder = path.resolve(process.argv[2] || path.join(root, '..', 'PreviewsMP3'))
const LEVELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const BARS = 160
const RATE = 8000

const waves = {}
const missing = []

for (const r of recordings) {
  const file = decodeURIComponent(r.audioFile.split('/').pop()).replace(/\.wav$/i, '.mp3')
  const full = path.join(folder, file)
  if (!existsSync(full)) { missing.push(file); continue }

  const out = spawnSync('ffmpeg', ['-v', 'error', '-i', full, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'], { maxBuffer: 1024 ** 3 })
  if (out.error) throw out.error
  const samples = new Int16Array(out.stdout.buffer, out.stdout.byteOffset, Math.floor(out.stdout.length / 2))
  if (samples.length === 0) { missing.push(file); continue }

  const size = samples.length / BARS
  const loud = Array.from({ length: BARS }, (_, i) => {
    let sum = 0, n = 0
    for (let k = Math.floor(i * size); k < Math.floor((i + 1) * size); k++) { sum += samples[k] ** 2; n++ }
    return Math.sqrt(sum / Math.max(n, 1))
  })
  const top = Math.max(...loud, 1)
  waves[r.id] = [
    Math.round(samples.length / RATE),
    loud.map((v) => LEVELS[Math.round(Math.sqrt(v / top) * 63)]).join(''),
  ]
}

writeFileSync(path.join(root, 'src', 'data', 'waves.json'), JSON.stringify(waves, null, 0).replaceAll('],"', '],\n"') + '\n')
console.log(`${Object.keys(waves).length} of ${recordings.length} recordings measured`)
if (missing.length) console.log('No preview found for:\n  ' + missing.join('\n  '))
