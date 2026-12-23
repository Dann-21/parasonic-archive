import { useState } from 'react'
import RelationsGraph from './RelationsGraph'
import MomentsList from './MomentsList'
import './ListView.css'

export default function ListView() {
  const [selectedPath, setSelectedPath] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [subView, setSubView] = useState('relations')

  // each section starts fresh, whatever was selected in the other
  function switchTab(tab) {
    setSubView(tab)
    setSelectedPath([])
    setSearchQuery('')
  }

  function handleSearchChange(value) {
    setSearchQuery(value)
    if (value.trim() !== '') setSelectedPath([])
  }

  const shared = { selectedPath, setSelectedPath, searchQuery, setSearchQuery }

  return (
    <main className="parasonic">
      <div className="subnav">
        <button type="button" className={'subnav-tab' + (subView === 'relations' ? ' active' : '')} onClick={() => switchTab('relations')}>Relations</button>
        <button type="button" className={'subnav-tab' + (subView === 'moments' ? ' active' : '')} onClick={() => switchTab('moments')}>Moments</button>
        <input
          className="search-input"
          type="search"
          placeholder="Search"
          aria-label="Search objects or recordings"
          value={searchQuery}
          onChange={(e) => handleSearchChange(e.target.value)}
        />
      </div>
      {subView === 'relations' ? <RelationsGraph {...shared} /> : <MomentsList {...shared} />}
    </main>
  )
}
