import { sensorById } from '../shared/sensors'

// The whole range from 1 Hz to 100 kHz, with what people hear marked on it,
// and how far this recording's microphone can be trusted.
const at = (hz) => `${(Math.log10(Math.min(100000, Math.max(1, hz))) / 5) * 100}%`

export default function Reach({ recording }) {
  const sensor = sensorById(recording.sensor)
  if (!sensor) return null
  // the recorder can stop earlier than the microphone, at half its sample rate
  const top = recording.rate ? Math.min(sensor.high, recording.rate / 2) : sensor.high
  const words = `${sensor.name}, up to ${top / 1000} kHz`
  return (
    <figure className="reach" role="img" aria-label={`${words}. People hear from 20 Hz to 20 kHz.`}>
      <div className="reach-line">
        <i className="reach-heard" style={{ left: at(20), right: `calc(100% - ${at(20000)})` }}></i>
        <i className="reach-mic" style={{ left: at(sensor.low), right: `calc(100% - ${at(top)})` }}></i>
        <i className="reach-top" style={{ left: at(top) }}></i>
      </div>
      <div className="reach-scale">
        <span style={{ left: at(20) }}>20 Hz</span>
        <span style={{ left: at(1000) }}>heard by people</span>
        <span style={{ left: at(20000) }}>20 kHz</span>
      </div>
      <figcaption>{words}</figcaption>
    </figure>
  )
}
