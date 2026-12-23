export function PlayIcon({ playing }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
      <path fill="currentColor" d={playing ? 'M3 1H7V17H3ZM11 1H15V17H11Z' : 'M4 1L17 9L4 17Z'} />
    </svg>
  )
}

export function CloseIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
      <path d="M1 1L13 13M13 1L1 13" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

export function PlayButton({ playing, loading, label, onClick }) {
  return (
    <button
      type="button"
      className={'play-btn' + (playing ? ' on' : '') + (loading ? ' loading' : '')}
      aria-label={(playing ? 'Pause ' : 'Play ') + label}
      onClick={onClick}
    >
      <PlayIcon playing={playing} />
    </button>
  )
}
