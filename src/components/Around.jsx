import { useRef } from 'react'
import Plate from './Plate'
import './Around.css'

const STEP = Math.PI / 12
const whole = (a) => Math.atan2(Math.sin(a), Math.cos(a))

function facing(angle) {
  const degrees = Math.round((angle * 180) / Math.PI)
  if (Math.abs(degrees) < 3) return 'Facing the front'
  if (Math.abs(degrees) > 177) return 'Facing the back'
  return `${Math.abs(degrees)}° to the ${degrees > 0 ? 'left' : 'right'}`
}

// The space seen from above, with the front of the microphone at the top.
// Dragging the point around the rings turns the listener.
export default function Around({ angle, sounding, active, color, label, onTurn, children }) {
  const boxRef = useRef(null)
  const holdRef = useRef(false)

  function point(e) {
    const box = boxRef.current.getBoundingClientRect()
    const x = e.clientX - box.left - box.width / 2
    const y = e.clientY - box.top - box.height / 2
    if (Math.hypot(x, y) > box.width * 0.08) onTurn(whole(-Math.atan2(y, x) - Math.PI / 2))
  }

  function key(e) {
    const to = { ArrowLeft: angle + STEP, ArrowRight: angle - STEP, Home: 0, End: Math.PI }[e.key]
    if (to === undefined) return
    e.preventDefault()
    onTurn(whole(to))
  }

  const slider = active && {
    role: 'slider', tabIndex: 0, 'aria-label': label, 'aria-valuemin': -180, 'aria-valuemax': 180,
    'aria-valuenow': Math.round((angle * 180) / Math.PI), 'aria-valuetext': facing(angle),
    onKeyDown: key,
    onPointerDown: (e) => { holdRef.current = true; e.currentTarget.setPointerCapture(e.pointerId); point(e) },
    onPointerMove: (e) => { if (holdRef.current) point(e) },
    onPointerUp: () => { holdRef.current = false },
    onPointerCancel: () => { holdRef.current = false },
  }

  return (
    <div className={'around' + (active ? ' active' : '')}>
      <div className="around-plate" ref={boxRef} {...slider}>
        <Plate angle={-Math.PI / 2 - angle} sounding={sounding} volume={1} color={color} />
        {children && <div className="around-inside">{children}</div>}
      </div>
      <p aria-hidden="true">{active ? facing(angle) : ''}</p>
    </div>
  )
}
