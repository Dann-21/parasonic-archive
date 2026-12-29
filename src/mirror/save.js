import { stated } from '../shared/sensors'
import { VERSION, TAPS, makeTones, testTones } from './method'
import { spectrumPng } from './spectrum'
import { encode, header } from './wav'
import { ZIP_LIMIT, zip } from './zip'

const base = (name) => name.replace(/\.[^.]+$/, '')
const cell = (v) => {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export const madeOf = (job) => job.results.filter((r) => r.blob)
export const bandsOf = (job) => [...new Map(madeOf(job).map((r) => [r.kind, r.band])).values()]

// One row for every sound made, with all that is needed to make it again.
// "renamed" holds the sounds that had to take another name in the ZIP.
export function table(jobs, renamed = new Map()) {
  const rows = [['original', 'original_md5', 'date', 'time', 'recorder', 'recorder_name_in_file', 'original_sample_rate_hz', 'original_bit_depth', 'original_duration_s', 'channel_used',
    'microphone_type', 'microphone', 'parameters_given', 'microphone_highest_hz', 'file_highest_hz', 'times_clipped', 'mirror', 'useful_content', 'share_of_energy_percent', 'followed_up_to_hz',
    'made_file', 'kept_from_hz', 'kept_to_hz', 'filter', 'filter_taps', 'speed_factor', 'octaves', 'gain_db', 'made_sample_rate_hz', 'made_duration_s', 'level_in_band_dbfs', 'program']]
  jobs.forEach(({ source: s, sensor, results }) => results.forEach((r) => {
    const low = r.kind === 'infrasound'
    const h = s.holds[r.kind]
    rows.push([s.name, s.md5, s.date, s.time, stated(sensor.recorder), s.recorder, s.rate, s.bits, s.seconds.toFixed(3), s.layout ? (low ? 'all 4, added into one' : 'all 4, made file is AmbiX') : s.channel, sensor.label, stated(sensor.name), stated(sensor.parameters), sensor.high || '', s.rate / 2, s.clipped, r.kind,
      h.present ? 'yes' : 'not found', h.share === undefined ? '' : (h.share * 100).toPrecision(3), !low && h.reach ? Math.round(h.reach) : '',
      ...(r.blob
        ? [renamed.get(r) || r.name, r.band[0], r.band[1], r.filter, TAPS, low ? r.speed : 1 / r.speed, low ? r.octaves : -r.octaves, r.gain.toFixed(2), r.rate, r.seconds.toFixed(3), r.level.toFixed(1)]
        : ['none', '', '', '', '', '', '', '', '', '', '']),
      `Parasonic Mirror ${VERSION}`])
  }))
  // the mark at the start lets Excel read accents correctly
  return new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })
}

export function download(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

// The tones of the test as a WAV file, so that any other program can be tested too
export function downloadTones(kind) {
  const { rate, kept, removed } = testTones[kind]
  const data = encode(makeTones(kind), 1)
  const note = `Test tones: ${[...kept, removed].join(', ')} Hz`
  download(new Blob([header(rate, data.length, note, `Parasonic Mirror ${VERSION}`), data, new Uint8Array(data.length % 2)], { type: 'audio/wav' }), `test-tones-${kind}.wav`)
}

export const pictureOf = (job) => spectrumPng({ source: job.source, sensor: job.sensor, bands: bandsOf(job) })
export const pictureName = (job) => `${base(job.source.name)}_spectrum.png`

// A single sound is downloaded as it is. With more, every sound, a spectrum
// for each recording and the table go into one ZIP.
// More than 4 GB does not fit in one, and is downloaded file by file instead.
export async function downloadAll(jobs, zipName = 'parasonic-mirror.zip') {
  const sounds = jobs.flatMap(madeOf)
  if (sounds.length === 1) {
    download(sounds[0].blob, sounds[0].name)
    return
  }
  const files = []
  const names = new Set()
  const renamed = new Map()
  const put = (blob, name) => {
    const dot = name.lastIndexOf('.')
    let free = name
    for (let n = 2; names.has(free); n++) free = `${name.slice(0, dot)} (${n})${name.slice(dot)}`
    names.add(free)
    files.push([blob, free])
    return free
  }
  for (const job of jobs) {
    madeOf(job).forEach((r) => renamed.set(r, put(r.blob, r.name)))
    put(await pictureOf(job), pictureName(job))
  }
  put(table(jobs, renamed), 'parasonic-mirror.csv')
  if (files.reduce((s, [b]) => s + b.size, 0) < ZIP_LIMIT) {
    download(await zip(files), zipName)
    return
  }
  for (const [blob, name] of files) {
    download(blob, name)
    await new Promise((r) => setTimeout(r, 500))
  }
}
