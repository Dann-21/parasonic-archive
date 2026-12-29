import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { pages } from '../data/pages'
import { recordings } from '../data/recordings'
import { catColors, elementColors, elementsForRecording } from '../shared/archive'
import { usePlayer } from '../shared/usePlayer'
import PlayerBar from './PlayerBar'
import './MapView.css'

const cityCoords = {
  'Berlin': [52.52, 13.405],
  'Milano': [45.4642, 9.19],
  'Lecco': [45.8566, 9.3931],
  'Sanremo': [43.8185, 7.779],
  'Chamonix': [45.8909, 6.8693],
  'Leipzig': [51.3397, 12.3731],
  'Calco': [45.735, 9.400],
}

// coastal/lakeside towns get restricted bearings so jittered points don't
// land in the water — approximate, adjust if any still look wrong
const citySafeBearings = {
  Sanremo: [0, 20, -20, 340, 40, -40],
  Lecco: [80, 110, 140, -140, -110],
}

function hashString(str) {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i)
    hash |= 0
  }
  return hash
}

function coordSeedFor(recording) {
  return recording.twinId ? [recording.id, recording.twinId].sort()[0] : recording.id
}

function jitteredCoords(recording) {
  if (recording.place) return recording.place // the exact spot, when it is known
  const cityName = recording.location.split(',')[0].trim()
  const base = cityCoords[cityName]
  if (!base) return null
  const seed = coordSeedFor(recording)
  const h = Math.abs(hashString(seed))
  const bearings = citySafeBearings[cityName]
  const bearingDeg = bearings ? bearings[h % bearings.length] : h % 360
  const angle = bearingDeg * (Math.PI / 180)
  const dist = 0.02 + ((h % 100) / 100) * 0.05
  return [base[0] + Math.cos(angle) * dist, base[1] + Math.sin(angle) * dist]
}

// overlapping soft clouds, each fading to nothing before it reaches an edge
function clouds(colors) {
  const n = colors.length
  return colors.map((color, i) => {
    const x = n === 1 ? 50 : 50 + Math.cos((i / n) * Math.PI * 2 + 2.6) * 17
    const y = n === 1 ? 50 : 50 + Math.sin((i / n) * Math.PI * 2 + 2.6) * 11
    const reach = n === 1 ? 50 : 36
    return `radial-gradient(circle at ${x.toFixed(0)}% ${y.toFixed(0)}%, ${color}d9 0%, ${color}85 ${reach * 0.35}%, ${color}2b ${reach * 0.7}%, ${color}00 ${reach}%)`
  }).join(',')
}

function detailsHtml(r) {
  return `<h3>Details</h3><p><strong>Mic:</strong> ${r.micMethod}</p><p>${r.description || pages[r.page]?.text || 'No story added yet for this recording.'}</p>`
}

export default function MapView() {
  const boxRef = useRef(null)
  const mapRef = useRef(null)
  const player = usePlayer()
  const { play, pause } = player
  const [selectedId, setSelectedId] = useState(null)

  useEffect(() => {
    const box = boxRef.current
    const map = L.map(box, { worldCopyJump: true, zoomControl: false, minZoom: 3 }).setView([49, 9], 5)
    mapRef.current = map
    L.control.zoom({ position: 'topright' }).addTo(map)

    const tiles = 'https://services.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_'
    L.tileLayer(tiles + 'Base/MapServer/tile/{z}/{y}/{x}', {
      attribution: '&copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors', maxZoom: 16, className: 'tiles-base',
    }).addTo(map)
    L.tileLayer(tiles + 'Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16, className: 'tiles-names' }).addTo(map)

    function fitMarkers() {
      const zoom = map.getZoom()
      box.classList.toggle('zoomed-in', zoom >= 10)
      box.style.setProperty('--marker-scale', Math.min(1, Math.max(0.55, (zoom - 3) / 7)))
    }
    map.on('zoom', fitMarkers)
    fitMarkers()

    recordings.forEach((r) => {
      // a twin shares one place on the map with its conducted version
      if (r.frequencyCategory === 'Infrasound' && r.twinId) return
      const coords = jitteredCoords(r)
      if (!coords) return

      const twin = r.twinId && recordings.find((x) => x.id === r.twinId)
      const own = [catColors[r.frequencyCategory]]
      if (twin) own.push(catColors[twin.frequencyCategory])
      const elements = elementsForRecording(r).map((el) => elementColors[el])

      const icon = L.divIcon({
        className: 'cloud-wrap',
        html: `<div class="cloud"><i class="cloud-type" style="background:${clouds(own)}"></i><i class="cloud-elements" style="background:${clouds(elements.length ? elements : own)}"></i></div>`,
        iconSize: [74, 74],
        iconAnchor: [37, 37],
      })
      const marker = L.marker(coords, { icon, title: r.title, alt: r.title })
      marker.addTo(map)
        .bindPopup(detailsHtml(r), { className: 'details', maxWidth: 270, offset: [0, -10] })
        .on('click', () => {
          setSelectedId(r.id)
          play(r)
          map.flyTo(coords, Math.max(12, map.getZoom()), { duration: 1 })
        })
        .on('popupopen', () => marker.getElement()?.classList.add('open'))
        .on('popupclose', () => marker.getElement()?.classList.remove('open'))
    })

    return () => map.remove()
  }, [play])

  function close() {
    pause()
    setSelectedId(null)
    mapRef.current?.closePopup()
  }

  const selected = recordings.find((r) => r.id === selectedId)

  return (
    <main className={'map-page' + (selected ? ' has-player' : '')}>
      <div className="map-canvas" ref={boxRef}></div>
      {selected && (
        <PlayerBar
          recording={selected}
          player={player}
          meta={`${selected.frequencyCategory}, ${selected.location}, ${selected.date}`}
          onClose={close}
        />
      )}
    </main>
  )
}
