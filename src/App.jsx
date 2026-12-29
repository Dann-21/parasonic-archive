import { lazy, Suspense } from 'react'
import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router-dom'
import ListView from './components/ListView'

// the other pages are fetched only when they are opened
const MapView = lazy(() => import('./components/MapView'))
const MusicView = lazy(() => import('./components/MusicView'))
const MirrorView = lazy(() => import('./components/MirrorView'))
const RecordingView = lazy(() => import('./components/RecordingView'))
const AboutView = lazy(() => import('./components/AboutView'))

export default function App() {
  return (
    <BrowserRouter>
      <header className="site-head">
        <Link to="/" className="wordmark">Parasonic</Link>
        <nav>
          <NavLink to="/">List</NavLink>
          <NavLink to="/map">Map</NavLink>
          <NavLink to="/music">Music</NavLink>
          <NavLink to="/mirror">Mirror</NavLink>
          <NavLink to="/about">About</NavLink>
        </nav>
      </header>
      <Suspense fallback={<p className="page-wait">Loading</p>}>
        <Routes>
          <Route path="/" element={<ListView />} />
          <Route path="/map" element={<MapView />} />
          <Route path="/music" element={<MusicView />} />
          <Route path="/mirror" element={<MirrorView />} />
          <Route path="/recording/:number" element={<RecordingView />} />
          <Route path="/about" element={<AboutView />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
