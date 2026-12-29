// Everything the pages share: colours, how objects belong to elements,
// and the small functions that find which recordings are related.

import { recordings } from '../data/recordings'

// from the lowest frequency to the highest, then EMF, which is not sound at all
export const catColors = {
  Infrasound: '#5c8ff0',
  Conduction: '#b08a62',
  Ultrasound: '#e4ebf3',
  EMF: '#f2c53d',
}

export const elementColors = {
  Ground: '#b08a62',
  Water: '#5c8ff0',
  Wind: '#dce6f0',
  Electricity: '#f2c53d',
  Metal: '#93a0ba',
  Biological: '#a7b273',
  Heat: '#e39a55',
}

export const entityElements = {
  'Pavement': ['Ground'],
  'Ground': ['Ground'],
  'Compost': ['Ground', 'Biological'],
  'Worms': ['Ground', 'Biological'],
  'Rain': ['Water'],
  'Drain pipe': ['Water', 'Metal'],
  'Manhole': ['Ground', 'Metal'],
  'Wind': ['Wind'],
  'Leaf': ['Biological'],
  'Bird': ['Wind', 'Biological'],
  'Bush-cricket': ['Biological'],
  'Window': ['Wind'],
  'Room': ['Wind'],
  'Wall': ['Ground'],
  'Piano': ['Metal'],
  'Grass': ['Biological', 'Ground'],
  'Balcony railing': ['Metal'],
  'Bus': ['Electricity', 'Metal'],
  'Hand rails': ['Metal'],
  'Shed door': ['Metal'],
  'Sculpture': ['Metal'],
  'Seat': ['Metal'],
  'Table': ['Metal'],
  'Electrical cables': ['Electricity'],
  'Traffic': ['Metal', 'Biological', 'Heat'],
  'Traffic light': ['Electricity', 'Metal'],
  'Voices': ['Biological'],
  'Synthesiser': ['Electricity', 'Metal'],
  'Charger': ['Electricity'],
  'Computer': ['Metal', 'Electricity'],
  'Lift': ['Metal', 'Electricity'],
  'Circuit breaker': ['Electricity'],
  'Microwave': ['Metal', 'Electricity'],
  'Mobile phone': ['Metal', 'Electricity'],
  'Train': ['Metal', 'Electricity'],
  'Speakers': ['Metal', 'Electricity'],
  'Supermarket': ['Metal', 'Electricity'],
  'Washing machine': ['Metal', 'Electricity'],
  'Metro': ['Metal', 'Electricity'],
  'Metro station': ['Electricity', 'Metal'],
  'Shop': ['Metal', 'Electricity'],
  'Kitchen': ['Metal', 'Electricity'],
  'Living room': ['Biological', 'Electricity'],
  'Train station': ['Metal', 'Electricity'],
  'Cow': ['Biological', 'Ground'],
  'Electrified fence': ['Metal', 'Electricity'],
  'River': ['Water'],
  'Tree': ['Biological'],
  'Mountain': ['Ground', 'Wind'],
  'Mycelium': ['Biological', 'Ground'],
  'Ambulance': ['Metal', 'Heat', 'Biological'],
  'Trash bin': ['Metal'],
  'Boat': ['Metal', 'Water'],
  'Bridge': ['Metal'],
  'Carriage rails': ['Metal'],
  'Roof': ['Metal'],
  'Container': ['Metal'],
  'Gate': ['Metal'],
  'Crowd': ['Biological'],
  'Guardrail': ['Metal'],
  'Lamp': ['Metal', 'Electricity'],
  'Architectonic structure': ['Metal'],
  'Street sign': ['Metal'],
  'Tram': ['Metal', 'Electricity'],
  'Fireworks': ['Heat'],
  'Harbour': ['Metal', 'Water', 'Heat'],
  'Post box': ['Metal'],
  'Car': ['Metal', 'Electricity', 'Heat'],
  'Stairs': ['Metal'],
  'Waterfall': ['Water'],
  'Rocks': ['Ground'],
  'Rod': ['Metal'],
  'Chain': ['Metal'],
  'Flag pole': ['Metal'],
}

export const allEntities = [...new Set(recordings.flatMap((r) => r.entities))]

export function elementsForRecording(r) {
  const set = new Set()
  r.entities.forEach((e) => (entityElements[e] || []).forEach((el) => set.add(el)))
  return [...set]
}

export function entitiesOfElement(name) {
  return allEntities.filter((e) => (entityElements[e] || []).includes(name))
}

// the compressed version used for playing in the browser;
// the original stays reserved for downloads
export function previewUrlFor(recording) {
  const parts = recording.audioFile.split('/')
  const filename = parts.pop()
  return [...parts, 'previews', filename.replace(/\.(wav|flac)$/i, '.mp3')].join('/')
}

export function connectedTo(entity) {
  const set = new Set()
  recordings.forEach((r) => {
    if (r.entities.includes(entity)) {
      r.entities.forEach((e) => { if (e !== entity) set.add(e) })
    }
  })
  return set
}

export function frontierSet(path) {
  const set = new Set()
  path.forEach((p) => connectedTo(p).forEach((c) => set.add(c)))
  path.forEach((p) => set.delete(p))
  return set
}

// selecting an object extends the chain when it is related to it,
// steps back when it is already part of it, and starts a new one otherwise
export function nextPath(path, entity) {
  const at = path.indexOf(entity)
  if (at !== -1) return path.slice(0, at)
  return path.some((p) => connectedTo(p).has(entity)) ? [...path, entity] : [entity]
}

export function matchesGeneric(r, selectedPath, searchQuery) {
  const q = searchQuery.trim().toLowerCase()
  if (q) return r.title.toLowerCase().includes(q) || r.entities.some((e) => e.toLowerCase().includes(q))
  if (selectedPath.length === 0) return true
  if (selectedPath.length === 1) return r.entities.includes(selectedPath[0])
  return r.entities.filter((e) => selectedPath.includes(e)).length >= 2
}

export function matchesElement(r, element) {
  return r.entities.some((e) => (entityElements[e] || []).includes(element))
}

export function buildLinks() {
  const seen = new Set()
  const links = []
  recordings.forEach((r) => {
    const ents = r.entities
    for (let i = 0; i < ents.length; i++) {
      for (let j = i + 1; j < ents.length; j++) {
        const key = [ents[i], ents[j]].sort().join('|')
        if (!seen.has(key)) {
          seen.add(key)
          links.push({ source: ents[i], target: ents[j] })
        }
      }
    }
  })
  return links
}

export function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
