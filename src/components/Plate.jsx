import { useEffect, useRef } from 'react'
import { reducedMotion } from '../shared/archive'
import './Plate.css'

const RINGS = 22
const R = 100

// The tuning plate. Every ring touches the rim at one contact point while
// something sounds, and they settle around the centre when it is off.
export default function Plate({ angle, sounding, volume, color }) {
  const ringRefs = useRef([])
  const dotRef = useRef(null)
  const drawn = useRef({ angle, lean: sounding ? 1 : 0 })

  useEffect(() => {
    const still = reducedMotion()
    let raf = 0
    let last = 0

    function draw(now) {
      const s = drawn.current
      const ux = Math.cos(s.angle), uy = Math.sin(s.angle)
      ringRefs.current.forEach((ring, i) => {
        const k = 1 - i * 0.044
        const tremble = sounding && !still ? 0.16 * volume * (1 + Math.sin(now / 200 - i * 0.42)) / 2 : 0
        const reach = s.lean * (1 - tremble) * (1 - k) * R
        ring.setAttribute('cx', (reach * ux).toFixed(2))
        ring.setAttribute('cy', (reach * uy).toFixed(2))
      })
      dotRef.current.setAttribute('cx', (ux * R).toFixed(2))
      dotRef.current.setAttribute('cy', (uy * R).toFixed(2))
    }

    function step(now) {
      const s = drawn.current
      const goal = sounding ? 1 : 0
      const turn = Math.atan2(Math.sin(angle - s.angle), Math.cos(angle - s.angle))
      if (still) {
        s.angle = angle
        s.lean = goal
        draw(now)
        return
      }
      if (now - last >= 30) {
        last = now
        s.angle += turn * 0.22
        s.lean += (goal - s.lean) * 0.12
        draw(now)
      }
      const settled = !sounding && Math.abs(turn) < 0.002 && s.lean < 0.002
      if (!settled) raf = requestAnimationFrame(step)
    }

    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [angle, sounding, volume])

  return (
    <svg aria-hidden="true" className={'plate' + (sounding ? ' sounding' : '')} viewBox="-116 -116 232 232" style={{ color }}>
      <defs>
        <radialGradient id="plate-glow">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.34" />
          <stop offset="0.7" stopColor="currentColor" stopOpacity="0.12" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle className="plate-glow" r="113" fill="url(#plate-glow)" />
      <g className="plate-rings" fill="none" stroke="currentColor">
        {Array.from({ length: RINGS }, (_, i) => (
          <circle key={i} ref={(el) => { if (el) ringRefs.current[i] = el }} r={R * (1 - i * 0.044)} strokeWidth={i === 0 ? 2.2 : 1.4} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
      <circle ref={dotRef} className="plate-dot" r="4.6" />
    </svg>
  )
}
