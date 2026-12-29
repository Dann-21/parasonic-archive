// The microphones, geophones and hydrophones behind the recordings, with the
// lowest and highest frequency each can be trusted to pick up, in Hz.
// "basis" says where the number comes from, because makers rarely measure
// above 20 kHz. "match" is how the Mirror page recognises a typed name.
// To add one, copy a line and change it.

export const sensors = [
  { id: 'so104', kind: 'microphone', match: /so[\s.-]*104/i, name: 'Sonorous Objects SO.104 (Primo EM258)', low: 20, high: 70000, basis: 'stated by the maker, whose published measurements stop at 20 kHz' },
  { id: 'so4', kind: 'microphone', match: /so[\s.-]*4\b/i, name: 'Sonorous Objects SO.4 (Primo EM258)', low: 20, high: 70000, basis: 'stated by the maker, whose published measurements stop at 20 kHz' },
  { id: 'em258', kind: 'microphone', match: /em[\s-]*258/i, name: 'Hand-built, Primo EM258 capsule', low: 20, high: 40000, basis: 'found usable into the 40 kHz range in an independent test (Zach Poff, 2018)' },
  { id: 'geofon20', kind: 'geophone', match: /geof[oó]n/i, name: 'LOM Geofón, sensor since March 2025', low: 20, high: 1000, basis: 'stated by the maker; below 20 Hz it loses 12 dB per octave' },
  { id: 'geofon14', kind: 'geophone', name: 'LOM Geofón, earlier sensor', low: 14, high: 1000, basis: 'stated by the maker; below 14 Hz it loses 12 dB per octave' },
]

export const recognise = (name) => sensors.find((s) => s.match?.test(name))
export const sensorById = (id) => sensors.find((s) => s.id === id)

// What the person stated about the equipment, and "unspecified" for the rest.
// Nothing is filled in for them, not even a recorder named inside the file.
export const stated = (value) => value || 'unspecified'
export const equipment = (e) => [
  e.name ? `${e.label}: ${e.name}` : `${e.label}, model unspecified`,
  `recorder: ${stated(e.recorder)}`,
  `parameters: ${stated(e.parameters)}`,
].join('; ')
