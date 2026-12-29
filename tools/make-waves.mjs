// Measures the waveform of every recording and writes src/data/waves.json,
// so the site can draw a sound without downloading it first.
//
// Run it again after adding recordings (needs ffmpeg installed):
//   npm run waves
// By default it reads the MP3 previews in ..\PreviewsMP3 and in the dated batches
// in ..\RECS4ARC, subfolders included. A recording without a preview there keeps
// the waveform it had. For another folder:
//   npm run waves -- "D:\some\other\folder"

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pages } from '../src/data/pages.js'
import { recordings } from '../src/data/recordings.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const folders = process.argv[2] ? [path.resolve(process.argv[2])] : ['PreviewsMP3', 'RECS4ARC'].map((name) => path.join(root, '..', name)).filter(existsSync)
const LEVELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const BARS = 160
const rateFor = (r) => (r.frequencyCategory === 'Ultrasound' ? 24000 : 8000) // lowered ultrasound can lie above 4 kHz

const target = path.join(root, 'src', 'data', 'waves.json')
const before = JSON.parse(readFileSync(target, 'utf8'))
const previews = new Map(folders.flatMap((folder) => readdirSync(folder, { recursive: true }).filter((f) => /\.mp3$/i.test(f)).map((f) => [path.basename(f), path.join(folder, f)])))

// the originals shown on the pages of the recordings have a waveform too
const sounds = [...recordings, ...Object.values(pages).map((p) => p.original).filter((o) => o?.audioFile)]
const waves = {}
const missing = []
const keep = (r, file) => { if (before[r.id]) waves[r.id] = before[r.id]; else missing.push(file) }

for (const r of sounds) {
  const file = decodeURIComponent(r.audioFile.split('/').pop()).replace(/\.(wav|flac)$/i, '.mp3')
  const full = previews.get(file)
  if (!full) { keep(r, file); continue }

  const rate = rateFor(r)
  const out = spawnSync('ffmpeg', ['-v', 'error', '-i', full, '-ac', '1', '-ar', String(rate), '-f', 's16le', '-'], { maxBuffer: 1024 ** 3 })
  if (out.error) throw out.error
  const samples = new Int16Array(out.stdout.buffer, out.stdout.byteOffset, Math.floor(out.stdout.length / 2))
  if (samples.length === 0) { keep(r, file); continue }

  const size = samples.length / BARS
  const loud = Array.from({ length: BARS }, (_, i) => {
    let sum = 0, n = 0
    for (let k = Math.floor(i * size); k < Math.floor((i + 1) * size); k++) { sum += samples[k] ** 2; n++ }
    return Math.sqrt(sum / Math.max(n, 1))
  })
  const top = Math.max(...loud, 1)
  waves[r.id] = [
    Math.round(samples.length / rate),
    loud.map((v) => LEVELS[Math.round(Math.sqrt(v / top) * 63)]).join(''),
  ]
}

writeFileSync(target, JSON.stringify(waves, null, 0).replaceAll('],"', '],\n"') + '\n')
console.log(`${Object.keys(waves).length} of ${sounds.length} sounds have a waveform`)
if (missing.length) console.log('No preview found for:\n  ' + missing.join('\n  '))
