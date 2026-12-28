import { VERSION, TAPS } from './method'
import { spectrumPng } from './spectrum'

const base = (name) => name.replace(/\.[^.]+$/, '')
const cell = (v) => {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export const bandsOf = (job) => job.results.filter((r) => r.blob).map((r) => r.band)

// One row for every sound made, with all that is needed to make it again
export function table(jobs) {
  const rows = [['original', 'original_md5', 'date', 'time', 'recorder', 'original_sample_rate_hz', 'original_bit_depth', 'original_duration_s', 'channel_used',
    'sensor', 'sensor_lowest_hz', 'sensor_highest_hz', 'highest_trusted_hz', 'times_clipped', 'mirror', 'made_file', 'kept_from_hz', 'kept_to_hz', 'filter', 'filter_taps',
    'speed_factor', 'octaves', 'gain_db', 'made_sample_rate_hz', 'made_duration_s', 'level_in_band_dbfs', 'more_than_steady_noise', 'program']]
  jobs.forEach(({ source: s, sensor, results }) => results.forEach((r) => {
    const common = [s.name, s.md5, s.date, s.time, s.recorder, s.rate, s.bits, s.seconds.toFixed(3), s.channel, sensor.name, sensor.low, sensor.high, s.reach, s.clipped, r.kind]
    rows.push(r.blob
      ? [...common, r.name, r.band[0], r.band[1], r.filter, TAPS, r.kind === 'infrasound' ? r.speed : 1 / r.speed, r.kind === 'infrasound' ? r.octaves : -r.octaves,
        r.gain.toFixed(2), r.rate, r.seconds.toFixed(3), r.level.toFixed(1), r.present ? 'yes' : 'uncertain', `Parasonic Mirror ${VERSION}`]
      : [...common, 'none', '', '', '', '', '', '', '', '', '', '', 'not recorded', `Parasonic Mirror ${VERSION}`])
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

export const pictureOf = (job) => spectrumPng({ source: job.source, sensor: job.sensor, bands: bandsOf(job) })
export const pictureName = (job) => `${base(job.source.name)}_spectrum.png`

async function* everything(jobs) {
  for (const job of jobs) {
    for (const r of job.results) if (r.blob) yield [r.blob, r.name]
    yield [await pictureOf(job), pictureName(job)]
  }
  yield [table(jobs), 'parasonic-mirror.csv']
}

// Chrome and Edge can write straight into a folder; other browsers download one by one
export async function saveAll(jobs) {
  if (!window.showDirectoryPicker) {
    for await (const [blob, name] of everything(jobs)) {
      download(blob, name)
      await new Promise((r) => setTimeout(r, 400))
    }
    return true
  }
  let folder
  try {
    folder = await window.showDirectoryPicker({ mode: 'readwrite' })
  } catch {
    return false // closed without choosing
  }
  for await (const [blob, name] of everything(jobs)) {
    const file = await (await folder.getFileHandle(name, { create: true })).createWritable()
    await blob.stream().pipeTo(file)
  }
  return true
}
