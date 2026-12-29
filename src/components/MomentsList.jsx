import { Link } from 'react-router-dom'
import { memo, useCallback, useMemo, useState } from 'react'
import { pages } from '../data/pages'
import { recordings } from '../data/recordings'
import { catColors, elementsForRecording, frontierSet, matchesGeneric, nextPath } from '../shared/archive'
import { usePlayer } from '../shared/usePlayer'
import Waveform from './Waveform'
import { PlayButton } from './Icons'
import { CategoryTag, ElementTags } from './Tags'
import Reach from './Reach'
import Download from './Download'

const byId = new Map(recordings.map((r) => [r.id, r]))

const Moment = memo(function Moment({ recording: r, faded, flash, playing, loading, opened, progress, chips, onToggle, onSeek, onEntity, onTwin }) {
  return (
    <article
      id={'rec-' + r.id}
      className={'rec' + (faded ? ' faded' : '') + (flash ? ' flash' : '')}
      style={{ '--cat': catColors[r.frequencyCategory] }}
    >
      <PlayButton playing={playing} loading={loading} label={r.title} onClick={() => onToggle(r)} />
      <div className="rec-body">
        <h2 className="rec-title">{r.title}</h2>
        <div className="rec-meta"><CategoryTag category={r.frequencyCategory} /> {r.micMethod}, {r.location}, {r.date}</div>
        {r.sensor && <Reach recording={r} />}
        <div className={'mist' + (opened ? ' lifted' : '')}>
          {opened && <Waveform recording={r} progress={progress} onSeek={onSeek} />}
        </div>
        <div className="rec-foot">
          <ElementTags elements={elementsForRecording(r)} />
          <div className="rec-tags">
            {r.entities.map((e, i) => (
              <button key={e} type="button" className={'entity-chip ' + (chips ? chips[i] : '')} onClick={() => onEntity(e)}>{e}</button>
            ))}
          </div>
          <Download sound={r} label="Download WAV" />
          {r.page && <Link className="twin-link" to={`/recording/${r.page}`}>{pages[r.page]?.space || pages[r.page]?.original?.space ? 'Listen from inside, with the original' : 'Open its page, with the original and the mirror'}</Link>}
          {r.twinId && (
            <button type="button" className="twin-link" onClick={() => onTwin(r.twinId)}>
              Go to the {byId.get(r.twinId)?.frequencyCategory.toLowerCase()} twin
            </button>
          )}
        </div>
      </div>
    </article>
  )
}, (a, b) => Object.keys(b).every((key) => (key === 'chips' ? String(a.chips) === String(b.chips) : a[key] === b[key])))

export default function MomentsList({ selectedPath, setSelectedPath, searchQuery, setSearchQuery }) {
  const { trackId, playing, loading, progress, toggle, seek } = usePlayer()
  const [opened, setOpened] = useState(() => new Set())
  const [flashId, setFlashId] = useState(null)

  // the mist lifts from a recording the first time it is played
  const handleToggle = useCallback((r) => {
    setOpened((prev) => (prev.has(r.id) ? prev : new Set(prev).add(r.id)))
    toggle(r)
  }, [toggle])

  const handleEntity = useCallback((entity) => {
    setSearchQuery('')
    setSelectedPath((path) => nextPath(path, entity))
    window.scrollTo({ top: 0 })
  }, [setSearchQuery, setSelectedPath])

  const goToTwin = useCallback((id) => {
    document.getElementById('rec-' + id)?.scrollIntoView({ block: 'center' })
    setFlashId(id)
    setTimeout(() => setFlashId(null), 1200)
  }, [])

  const filtering = selectedPath.length > 0 || searchQuery.trim() !== ''
  const sorted = useMemo(() => {
    if (!filtering) return recordings
    const fits = (r) => matchesGeneric(r, selectedPath, searchQuery)
    return [...recordings.filter(fits), ...recordings.filter((r) => !fits(r))]
  }, [filtering, selectedPath, searchQuery])

  const frontier = useMemo(() => frontierSet(selectedPath), [selectedPath])
  function chipState(entity) {
    const q = searchQuery.trim().toLowerCase()
    if (q) return entity.toLowerCase().includes(q) ? 'connected' : 'faded'
    if (selectedPath.includes(entity)) return 'selected'
    return frontier.has(entity) ? 'connected' : 'faded'
  }

  return (
    <div className="list">
      {sorted.map((r) => {
        const current = trackId === r.id
        return (
          <Moment
            key={r.id}
            recording={r}
            faded={filtering && !matchesGeneric(r, selectedPath, searchQuery)}
            flash={flashId === r.id}
            playing={current && playing}
            loading={current && loading}
            opened={opened.has(r.id)}
            progress={current ? progress : 0}
            chips={filtering ? r.entities.map(chipState) : null}
            onToggle={handleToggle}
            onSeek={seek}
            onEntity={handleEntity}
            onTwin={goToTwin}
          />
        )
      })}
    </div>
  )
}
