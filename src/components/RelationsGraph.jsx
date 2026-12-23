import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as d3 from 'd3'
import { recordings } from '../data/recordings'
import {
  allEntities, buildLinks, connectedTo, elementColors, elementsForRecording, entitiesOfElement,
  entityElements, frontierSet, matchesElement, matchesGeneric, nextPath, reducedMotion,
} from '../shared/archive'
import { usePlayer } from '../shared/usePlayer'
import PlayerBar from './PlayerBar'
import { CategoryTag, ElementTags } from './Tags'
import { CloseIcon, PlayButton } from './Icons'

const SIGNAL = '#f2c53d'
const NIGHT = '#0a1533'
const AIR = '#e4ebf3'
const RINGS = 10

// Where each element's field sits, its radius, and where its name goes.
// One arrangement for wide screens, one for upright phones.
const layouts = {
  wide: {
    Ground: { x: 250, y: 360, r: 165, lx: -60, ly: -112 },
    Water: { x: 330, y: 621, r: 125, lx: -118, ly: 142 },
    Biological: { x: 610, y: 225, r: 150, lx: 92, ly: -118 },
    Heat: { x: 660, y: 432, r: 88, lx: -62, ly: -52 },
    Metal: { x: 790, y: 615, r: 190, lx: -20, ly: 222 },
    Electricity: { x: 1190, y: 549, r: 195, lx: 46, ly: 212 },
    Wind: { x: 1110, y: 234, r: 140, lx: 132, ly: -84 },
  },
  tall: {
    Biological: { x: 310, y: 150, r: 125, lx: -6, ly: -100 },
    Ground: { x: 135, y: 345, r: 122, lx: -10, ly: -96 },
    Wind: { x: 500, y: 345, r: 112, lx: 6, ly: -96 },
    Heat: { x: 318, y: 420, r: 78, lx: -4, ly: -50 },
    Metal: { x: 370, y: 660, r: 170, lx: 60, ly: -132 },
    Water: { x: 115, y: 625, r: 105, lx: -8, ly: -84 },
    Electricity: { x: 250, y: 945, r: 165, lx: 10, ly: 150 },
  },
}

const links = buildLinks()
const connections = Object.fromEntries(allEntities.map((e) => [e, connectedTo(e).size]))
const mostConnected = [...allEntities].sort((a, b) => connections[b] - connections[a])

// objects that belong to one element only are spread evenly around its centre
function spreadOffsets(layout) {
  const offsets = {}
  Object.keys(layout).forEach((name, index) => {
    const members = allEntities.filter((e) => entityElements[e]?.length === 1 && entityElements[e][0] === name)
    members.forEach((e, i) => {
      const angle = index * 0.9 + (i / members.length) * Math.PI * 2
      const dist = members.length === 1 ? 18 : layout[name].r * (members.length > 8 ? (i % 2 ? 0.74 : 0.42) : 0.42)
      offsets[e] = { dx: Math.cos(angle) * dist, dy: Math.sin(angle) * dist }
    })
  })
  return offsets
}

function restingPlace(entity, fields, offsets) {
  const els = entityElements[entity] || []
  if (els.length === 0) return { x: 480, y: 480 }
  if (els.length === 1) {
    const off = offsets[entity]
    return { x: fields[els[0]].x + off.dx, y: fields[els[0]].y + off.dy }
  }
  if (els.length === 2) {
    const [a, b] = els.map((el) => fields[el])
    return { x: a.x * 0.65 + b.x * 0.35, y: a.y * 0.65 + b.y * 0.35 }
  }
  const total = els.reduce((s, el) => s + 1 / fields[el].r, 0)
  return {
    x: els.reduce((s, el) => s + fields[el].x / fields[el].r, 0) / total,
    y: els.reduce((s, el) => s + fields[el].y / fields[el].r, 0) / total,
  }
}

// selecting an object draws the fields it belongs to towards each other
function arrangeFields(layout, selectedPath, activeElement) {
  if (activeElement) {
    return { ...layout, [activeElement]: { ...layout[activeElement], r: layout[activeElement].r * 1.2 } }
  }
  const own = [...new Set(selectedPath.flatMap((id) => entityElements[id] || []))]
  if (own.length < 2) return layout
  const mx = own.reduce((s, el) => s + layout[el].x, 0) / own.length
  const my = own.reduce((s, el) => s + layout[el].y, 0) / own.length
  const result = { ...layout }
  own.forEach((el) => {
    const f = layout[el]
    result[el] = { ...f, x: f.x * 0.5 + mx * 0.5, y: f.y * 0.5 + my * 0.5 }
  })
  return result
}

function slug(entity) {
  return entity.replace(/\s+/g, '-')
}

function fillFor(entity) {
  const els = entityElements[entity] || []
  if (els.length === 0) return '#a9bbd8'
  return els.length === 1 ? elementColors[els[0]] : `url(#mix-${slug(entity)})`
}

function Graph({ shape, selectedPath, activeElement, searchQuery, sounding, onEntity, onElement }) {
  const boxRef = useRef(null)
  const graphRef = useRef(null)
  const liveRef = useRef({ selectedPath: [], activeElement: null, sounding: false })
  const handlersRef = useRef({})
  const layout = layouts[shape]

  useEffect(() => { handlersRef.current = { onEntity, onElement } })
  useEffect(() => { liveRef.current = { selectedPath, activeElement, sounding } }, [selectedPath, activeElement, sounding])

  // build once per arrangement
  useEffect(() => {
    const box = boxRef.current
    const tall = shape === 'tall'
    const low = !tall && box.clientHeight < 520 // a phone held sideways
    const still = reducedMotion()
    const offsets = spreadOffsets(layout)
    const state = { fields: layout, width: box.clientWidth || 960, height: box.clientHeight || 700 }

    const nodes = allEntities.map((id) => {
      const p = restingPlace(id, layout, offsets)
      return { id, x: p.x + (Math.random() - 0.5) * 20, y: p.y + (Math.random() - 0.5) * 20 }
    })
    const byId = new Map(nodes.map((n) => [n.id, n]))
    const linkData = links.map((l) => ({ ...l }))

    const svg = d3.select(box).append('svg').attr('width', '100%').attr('height', '100%')
    const defs = svg.append('defs')
    const g = svg.append('g')

    Object.entries(elementColors).forEach(([name, color]) => {
      const glow = defs.append('radialGradient').attr('id', `glow-${name}`)
      ;[[0, 0.42], [0.55, 0.16], [1, 0]].forEach(([offset, opacity]) => {
        glow.append('stop').attr('offset', offset).attr('stop-color', color).attr('stop-opacity', opacity)
      })
    })
    allEntities.forEach((e) => {
      const els = entityElements[e] || []
      if (els.length < 2) return
      const mix = defs.append('linearGradient').attr('id', `mix-${slug(e)}`)
      els.forEach((el, i) => {
        mix.append('stop').attr('offset', `${((i + 0.35) / els.length) * 100}%`).attr('stop-color', elementColors[el])
        mix.append('stop').attr('offset', `${((i + 0.65) / els.length) * 100}%`).attr('stop-color', elementColors[el])
      })
    })

    // fields: a soft cloud with rings that lean towards whatever is selected
    const fieldLayer = g.append('g')
    const fields = Object.fromEntries(Object.entries(layout).map(([name, f]) => {
      const group = fieldLayer.append('g').attr('transform', `translate(${f.x},${f.y}) scale(${f.r / 100})`)
      group.append('circle').attr('r', 135).attr('fill', `url(#glow-${name})`)
      const rings = d3.range(RINGS).map((i) => group.append('circle')
        .attr('r', 100 * (1 - i * 0.095))
        .attr('fill', 'none').attr('stroke', elementColors[name]).attr('stroke-width', 1.2)
        .attr('stroke-opacity', 0.35 + i * 0.05)
        .attr('vector-effect', 'non-scaling-stroke').node())
      return [name, { group, rings, lean: [0, 0], drawn: [9, 9], own: false }]
    }))

    const linkSel = g.append('g').selectAll('line').data(linkData).join('line')
      .attr('vector-effect', 'non-scaling-stroke')

    const nameSel = g.append('g').selectAll('text').data(Object.keys(layout)).join('text')
      .attr('class', 'field-name').attr('text-anchor', 'middle')
      .attr('tabindex', 0).attr('role', 'button')
      .attr('fill', (name) => elementColors[name])
      .attr('font-size', tall ? 46 : 42)
      .attr('x', (name) => layout[name].x + layout[name].lx)
      .attr('y', (name) => layout[name].y + layout[name].ly)
      .text((name) => name)
      .on('click', (event, name) => handlersRef.current.onElement(name))
      .on('keydown', (event, name) => { if (event.key === 'Enter') handlersRef.current.onElement(name) })

    const nodeSel = g.append('g').selectAll('g').data(nodes).join('g')
      .attr('class', 'node').attr('tabindex', 0).attr('role', 'button')
      .attr('aria-label', (d) => d.id)
      .on('click', (event, d) => handlersRef.current.onEntity(d.id))
      .on('keydown', (event, d) => { if (event.key === 'Enter') handlersRef.current.onEntity(d.id) })
    nodeSel.append('title').text((d) => d.id)
    nodeSel.append('circle').attr('r', tall ? 24 : 15).attr('fill', 'transparent')
    const dotSel = nodeSel.append('circle').attr('class', 'dot')
    const labelSel = nodeSel.append('text').attr('class', 'node-name')
      .attr('x', tall ? 17 : 13).attr('y', tall ? 8 : 5)
      .attr('font-size', tall ? 27 : low ? 20 : 15)
      .text((d) => d.id)

    // ---- movement
    const simulation = d3.forceSimulation(nodes)
      .force('link', d3.forceLink(linkData).id((d) => d.id).distance(55).strength(0.01))
      .force('charge', d3.forceManyBody().strength(-110).distanceMax(320))
      .force('collide', d3.forceCollide(tall ? 25 : 27))
      .force('anchor', (alpha) => {
        nodes.forEach((n) => {
          const p = restingPlace(n.id, state.fields, offsets)
          n.vx += (p.x - n.x) * 0.22 * alpha
          n.vy += (p.y - n.y) * 0.22 * alpha
        })
      })
      .force('focus', (alpha) => {
        const path = liveRef.current.selectedPath
        if (path.length === 0) return
        const tx = d3.mean(path, (id) => byId.get(id).x)
        const ty = d3.mean(path, (id) => byId.get(id).y)
        frontierSet(path).forEach((id) => {
          const n = byId.get(id)
          n.vx += (tx - n.x) * 0.05 * alpha
          n.vy += (ty - n.y) * 0.05 * alpha
        })
      })
      .velocityDecay(0.55)
      .alphaTarget(still ? 0 : 0.015)
    if (!still) {
      simulation.force('drift', () => {
        nodes.forEach((n) => {
          if (n.fx != null) return
          n.vx += (Math.random() - 0.5) * 0.15
          n.vy += (Math.random() - 0.5) * 0.15
        })
      })
    }

    function leanFields(time) {
      const { selectedPath: path, activeElement: active, sounding: loud } = liveRef.current
      let target = null
      if (path.length > 0) target = { x: d3.mean(path, (id) => byId.get(id).x), y: d3.mean(path, (id) => byId.get(id).y) }
      else if (active) target = state.fields[active]
      Object.entries(fields).forEach(([name, field]) => {
        const f = state.fields[name]
        let gx = 0, gy = 0
        if (target && name !== active) {
          const dx = target.x - f.x, dy = target.y - f.y
          const d = Math.hypot(dx, dy) || 1
          const reach = Math.min(1, d / f.r)
          gx = (dx / d) * reach
          gy = (dy / d) * reach
        }
        const ease = still ? 1 : 0.09
        field.lean[0] += (gx - field.lean[0]) * ease
        field.lean[1] += (gy - field.lean[1]) * ease
        const trembling = loud && field.own && !still
        if (!trembling && Math.abs(field.lean[0] - field.drawn[0]) + Math.abs(field.lean[1] - field.drawn[1]) < 0.002) return
        field.drawn = trembling ? [9, 9] : [...field.lean]
        field.rings.forEach((ring, i) => {
          const shake = trembling ? 1 - 0.09 * (1 + Math.sin(time * 5 - i * 0.6)) : 1
          const k = i * 9.5 * shake
          ring.setAttribute('cx', (field.lean[0] * k).toFixed(2))
          ring.setAttribute('cy', (field.lean[1] * k).toFixed(2))
        })
      })
    }

    let frame = 0
    simulation.on('tick', () => {
      frame += 1
      if (tall && frame % 2) return // every other frame is plenty on a phone
      linkSel
        .attr('x1', (d) => d.source.x).attr('y1', (d) => d.source.y)
        .attr('x2', (d) => d.target.x).attr('y2', (d) => d.target.y)
      nodeSel.attr('transform', (d) => `translate(${d.x.toFixed(1)},${d.y.toFixed(1)})`)
      leanFields(performance.now() / 1000)
    })

    nodeSel.call(d3.drag()
      .clickDistance(6)
      .on('start', (event, d) => {
        if (!event.active) simulation.alphaTarget(0.2).restart()
        d.fx = d.x; d.fy = d.y
      })
      .on('drag', (event, d) => { d.fx = event.x; d.fy = event.y })
      .on('end', (event) => { if (!event.active) simulation.alphaTarget(still ? 0 : 0.015) }))

    // ---- camera
    const xs = Object.values(layout)
    const world = {
      x0: d3.min(xs, (f) => f.x - f.r), x1: d3.max(xs, (f) => f.x + f.r),
      y0: d3.min(xs, (f) => f.y - f.r), y1: d3.max(xs, (f) => f.y + f.r),
    }
    let fitScale = 1
    const zoom = d3.zoom()
      .extent(() => [[0, 0], [state.width, state.height]])
      .scaleExtent([0.2, 6])
      .translateExtent([[world.x0 - 700, world.y0 - 700], [world.x1 + 700, world.y1 + 700]])
      .filter((event) => event.type !== 'wheel' && !event.ctrlKey && !event.button)
      .on('zoom', (event) => {
        g.attr('transform', event.transform)
        box.classList.toggle('close-up', event.transform.k > fitScale * 1.35)
      })
    svg.call(zoom).on('dblclick.zoom', null)
    svg.on('wheel', (event) => {
      event.preventDefault()
      const k = d3.zoomTransform(svg.node()).k
      if (event.ctrlKey || event.metaKey) zoom.scaleBy(svg, Math.pow(2, -event.deltaY * 0.01))
      else zoom.translateBy(svg, (-event.deltaX * 1.4) / k, (-event.deltaY * 1.4) / k)
    }, { passive: false })

    function frameArea(area, { max, animate, bottom }) {
      const top = tall ? 122 : low ? 64 : 150
      const h = Math.max(200, state.height - top - bottom)
      const fit = Math.min(state.width / (area.x1 - area.x0), h / (area.y1 - area.y0), max)
      const scale = low ? Math.max(fit, state.width / 1240) : fit // readable first, drag to see the rest
      const t = d3.zoomIdentity.translate(state.width / 2, top + h / 2).scale(scale)
        .translate(-(area.x0 + area.x1) / 2, -(area.y0 + area.y1) / 2)
      if (animate && !still) svg.transition().duration(750).call(zoom.transform, t)
      else svg.call(zoom.transform, t)
      return scale
    }

    function frameSelection(animate = true) {
      const { selectedPath: path, activeElement: active } = liveRef.current
      const own = active ? [active] : [...new Set(path.flatMap((id) => entityElements[id] || []))]
      if (own.length === 0) {
        const margin = tall ? 14 : 40
        fitScale = frameArea(
          { x0: world.x0 - margin, x1: world.x1 + margin, y0: world.y0, y1: world.y1 + margin },
          { max: 1.6, animate, bottom: tall ? 14 : 24 })
        return
      }
      // the chosen fields, and every object related to the selection
      const pad = tall ? 24 : 40
      const reach = tall ? 130 : 110 // room for the names, which sit to the right
      const others = [...frontierSet(path)].map((id) => restingPlace(id, state.fields, offsets))
      frameArea({
        x0: Math.min(d3.min(own, (el) => state.fields[el].x - state.fields[el].r), d3.min(others, (p) => p.x) ?? Infinity) - pad,
        x1: Math.max(d3.max(own, (el) => state.fields[el].x + state.fields[el].r), (d3.max(others, (p) => p.x) ?? -Infinity) + reach) + pad,
        y0: Math.min(d3.min(own, (el) => state.fields[el].y - state.fields[el].r), d3.min(others, (p) => p.y) ?? Infinity) - pad,
        y1: Math.max(d3.max(own, (el) => state.fields[el].y + state.fields[el].r), d3.max(others, (p) => p.y) ?? -Infinity) + pad,
      }, { max: 1.7, animate, bottom: tall ? 90 : 108 })
    }
    frameSelection(false)

    const watcher = new ResizeObserver(() => {
      if (box.clientWidth === state.width && box.clientHeight === state.height) return
      state.width = box.clientWidth
      state.height = box.clientHeight
      frameSelection(false)
    })
    watcher.observe(box)

    graphRef.current = { state, simulation, fields, linkSel, nameSel, nodeSel, dotSel, labelSel, frameSelection, tall, low, still }
    return () => {
      watcher.disconnect()
      simulation.stop()
      svg.interrupt()
      svg.remove()
      graphRef.current = null
    }
  }, [shape, layout])

  // move the fields and the camera when the selection changes
  useEffect(() => {
    const graph = graphRef.current
    if (!graph) return
    const next = arrangeFields(layout, selectedPath, activeElement)
    graph.state.fields = next
    const duration = graph.still ? 0 : 600
    Object.entries(next).forEach(([name, f]) => {
      graph.fields[name].group.transition('move').duration(duration).attr('transform', `translate(${f.x},${f.y}) scale(${f.r / 100})`)
    })
    graph.nameSel.transition('move').duration(duration)
      .attr('x', (name) => next[name].x + next[name].lx)
      .attr('y', (name) => next[name].y + next[name].ly)
    graph.simulation.alpha(0.6).restart()
    graph.frameSelection()
  }, [layout, selectedPath, activeElement])

  // light the selection up and let everything else recede
  useEffect(() => {
    const graph = graphRef.current
    if (!graph) return
    const { fields, linkSel, nameSel, nodeSel, dotSel, labelSel, tall, low } = graph
    const q = searchQuery.trim().toLowerCase()
    const frontier = frontierSet(selectedPath)
    const group = activeElement ? new Set(entitiesOfElement(activeElement)) : null
    const quiet = !q && !group && selectedPath.length === 0

    const role = (id) => {
      if (q) return id.toLowerCase().includes(q) ? 'near' : 'far'
      if (group) return group.has(id) ? 'near' : 'far'
      if (quiet) return 'rest'
      if (selectedPath.includes(id)) return 'chosen'
      return frontier.has(id) ? 'near' : 'far'
    }
    const size = tall ? 1.6 : 1
    nodeSel.attr('class', (d) => 'node ' + role(d.id) + (role(d.id) === 'rest' && (tall || low) && mostConnected.indexOf(d.id) > 8 ? ' minor' : ''))
      .attr('aria-pressed', (d) => role(d.id) === 'chosen')
    nodeSel.filter((d) => role(d.id) !== 'far').raise()
    dotSel
      .attr('r', (d) => ({ chosen: 8, near: 5.5, rest: 5, far: 4 })[role(d.id)] * size)
      .attr('fill', (d) => ({ chosen: SIGNAL, near: NIGHT })[role(d.id)] || fillFor(d.id))
      .attr('stroke', (d) => (role(d.id) === 'near' ? AIR : 'none'))
      .attr('stroke-width', 2 * size)
    labelSel.attr('fill', (d) => (role(d.id) === 'chosen' ? SIGNAL : AIR))

    const lit = (l) => {
      const a = l.source.id ?? l.source, b = l.target.id ?? l.target
      if (group) return group.has(a) && group.has(b)
      return (selectedPath.includes(a) && (frontier.has(b) || selectedPath.includes(b))) || (selectedPath.includes(b) && frontier.has(a))
    }
    linkSel
      .attr('stroke', (l) => (lit(l) ? (group ? AIR : SIGNAL) : '#8fa5cf'))
      .attr('stroke-width', (l) => (lit(l) ? 1.6 : 1))
      .attr('stroke-opacity', (l) => (lit(l) ? (group ? 0.5 : 1) : quiet ? 0.2 : 0.07))

    const own = new Set(activeElement ? [activeElement] : selectedPath.flatMap((id) => entityElements[id] || []))
    const touched = new Set((activeElement ? [...frontierSet([...group])] : [...frontier]).flatMap((id) => entityElements[id] || []))
    const brightness = (name) => {
      if (own.size === 0) return name === 'Heat' ? 0.7 : 0.8
      if (own.has(name)) return 1
      return touched.has(name) ? 0.45 : 0.14
    }
    Object.entries(fields).forEach(([name, field]) => {
      field.own = own.has(name)
      field.group.attr('opacity', brightness(name))
    })
    nameSel.attr('opacity', (name) => (own.size === 0 ? 1 : own.has(name) ? 1 : touched.has(name) ? 0.8 : 0.45))
  }, [shape, selectedPath, activeElement, searchQuery])

  return <div className="graph" ref={boxRef}></div>
}

function useShape() {
  const query = '(max-aspect-ratio: 9/10)'
  const [tall, setTall] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const update = () => setTall(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return tall ? 'tall' : 'wide'
}

export default function RelationsGraph({ selectedPath, setSelectedPath, searchQuery, setSearchQuery }) {
  const shape = useShape()
  const player = usePlayer()
  const { play, pause } = player
  const [activeElement, setActiveElement] = useState(null)
  const [listOpen, setListOpen] = useState(false)

  const matched = useMemo(() => {
    if (activeElement) return recordings.filter((r) => matchesElement(r, activeElement))
    if (selectedPath.length > 0) return recordings.filter((r) => matchesGeneric(r, selectedPath, ''))
    return []
  }, [selectedPath, activeElement])

  // an object plays its first recording at once; an element is for browsing, so it stays silent
  useEffect(() => {
    if (activeElement || matched.length === 0) pause()
    else play(matched[0])
  }, [matched, activeElement, play, pause])

  const chooseEntity = useCallback((entity) => {
    setSearchQuery('')
    setActiveElement(null)
    setSelectedPath((path) => nextPath(path, entity))
  }, [setSearchQuery, setSelectedPath])

  const chooseElement = useCallback((name) => {
    setSearchQuery('')
    setSelectedPath([])
    setActiveElement((now) => (now === name ? null : name))
  }, [setSearchQuery, setSelectedPath])

  function clear() {
    setSelectedPath([])
    setActiveElement(null)
    setListOpen(false)
  }

  const shown = matched.find((r) => r.id === player.trackId) || matched[0]
  const position = matched.indexOf(shown) + 1

  return (
    <div className="relations">
      <Graph
        shape={shape}
        selectedPath={selectedPath}
        activeElement={activeElement}
        searchQuery={searchQuery}
        sounding={player.playing && !player.loading}
        onEntity={chooseEntity}
        onElement={chooseElement}
      />
      {listOpen && matched.length > 0 && (
        <section className="rec-panel" aria-label="Matching recordings">
          <div className="rec-panel-head">
            <h2>{activeElement || selectedPath.join(', ')}</h2>
            <button type="button" className="icon-btn" aria-label="Close list" onClick={() => setListOpen(false)}><CloseIcon /></button>
          </div>
          {matched.map((r) => {
            const current = player.trackId === r.id
            return (
              <div key={r.id} className={'panel-rec' + (current ? ' current' : '')}>
                <PlayButton playing={current && player.playing} loading={current && player.loading} label={r.title} onClick={() => player.toggle(r)} />
                <div>
                  <div className="panel-title">{r.title}</div>
                  <div className="panel-meta"><CategoryTag category={r.frequencyCategory} /> {r.location}, {r.date}</div>
                  <ElementTags elements={elementsForRecording(r)} />
                </div>
              </div>
            )
          })}
        </section>
      )}
      {shown && (
        <PlayerBar recording={shown} player={player} meta={`${shown.frequencyCategory}, ${shown.location}`} onClose={clear}>
          <button type="button" className="count-btn" aria-expanded={listOpen} onClick={() => setListOpen((open) => !open)}>
            {matched.length === 1 ? '1 recording' : `${position} of ${matched.length} recordings`}
          </button>
        </PlayerBar>
      )}
      {!shown && selectedPath.length > 0 && (
        <div className="player-bar empty">
          <span>No recordings share all of these together yet.</span>
          <button type="button" className="icon-btn" aria-label="Clear selection" onClick={clear}><CloseIcon /></button>
        </div>
      )}
    </div>
  )
}
