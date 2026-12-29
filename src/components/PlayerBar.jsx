import { Link } from 'react-router-dom'
import Download from './Download'
import Waveform from './Waveform'
import { CloseIcon, PlayButton } from './Icons'

// The bar at the bottom of Relations and Map.
export default function PlayerBar({ recording, player, meta, children, onClose }) {
  const current = player.trackId === recording.id
  const progress = current ? player.progress : 0
  return (
    <div className="player-bar">
      <div className="player-line" style={{ transform: `scaleX(${progress})` }}></div>
      <PlayButton
        playing={current && player.playing}
        loading={current && player.loading}
        label={recording.title}
        onClick={() => player.toggle(recording)}
      />
      <div className="player-info">
        <div className="player-title">{recording.page ? <Link to={`/recording/${recording.page}`}>{recording.title}</Link> : recording.title}</div>
        <div className="player-meta">{meta}</div>
      </div>
      <Waveform key={recording.id} recording={recording} progress={progress} onSeek={player.seek} />
      {children}
      <Download key={'save-' + recording.id} sound={recording} icon />
      <button type="button" className="icon-btn" aria-label="Close player" onClick={onClose}><CloseIcon /></button>
    </div>
  )
}
