import { useEffect, useRef, useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { tutorials } from '../../lib/tutorial-catalogue.js'
import { tutorialRoles, tutorialsFor } from '../../lib/tutorials.js'
import { GuidePlayer } from './GuidePlayer.jsx'
import { tutorialCut } from './device.js'
import { formatTime } from './guide-time.js'
import { tutorialMedia } from './tutorial-media.js'

const folderBase = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/$/, '') + '/storage/v1/object/public/fp-tutorials/'
const filters = { all: 'All', ...tutorialRoles }
const legacyFilters = { '#coach': 'coach', '#clubs': 'club', '#parents': 'parent' }

function normalise(value) {
  return value.toLowerCase().replace(/[-'’]/g, '')
}

function matches(item, query, cut) {
  const content = tutorialMedia[item.id]
  const keywords = normalise([item.title, ...item.roles, content.tags, content.topic, ...content[cut].steps.map(step => step[1])].join(' '))
  return normalise(query).split(/\s+/).every(term => /^(how|to|do|i|a|an|the|and|as|my|or|it)$/.test(term) || keywords.includes(term))
}

export function TutorialLibrary({ role, includeBeta = false, help }) {
  const [cut] = useState(tutorialCut)
  const [selected, setSelected] = useState(() => new URLSearchParams(window.location.search).get('guide'))
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(() => legacyFilters[window.location.hash] || 'all')
  const search = useRef(null)
  const panel = useRef(null)
  const list = useRef(null)
  const available = role ? tutorialsFor(role, includeBeta) : tutorials
  const entries = available.filter(item => (role || filter === 'all' || item.roles.includes(filter)) && matches(item, query, cut))
  const current = available.find(item => item.id === selected)
    || available.find(item => item.roles.includes(filter)) || available[0]
  const content = tutorialMedia[current.id]
  const film = content[cut]
  const base = folderBase + film.folder + '/'

  useEffect(() => {
    const nav = list.current
    const selected = nav.querySelector('[aria-current="true"]')
    if (selected && nav.scrollHeight > nav.clientHeight) {
      const row = selected.parentElement
      if (row.offsetTop < nav.scrollTop || row.offsetTop + row.offsetHeight > nav.scrollTop + nav.clientHeight) {
        nav.scrollTop = Math.max(0, row.offsetTop - nav.clientHeight / 3)
      }
    }
  }, [current.id])

  function chooseFilm(id) {
    setSelected(id)
    const url = new URL(window.location.href)
    url.searchParams.set('guide', id)
    if (legacyFilters[url.hash]) url.hash = ''
    window.history.replaceState(window.history.state, '', url)
  }

  function select(id) {
    chooseFilm(id)
    panel.current.focus({ preventScroll: true })
    if (panel.current.getBoundingClientRect().top < 0) panel.current.scrollIntoView({ block: 'start' })
  }

  return <div className="fp-guides">
    <div className="fp-guide-inner tutorial-grid">
      <section className="fp-viewer" aria-label="Video player">
        <header className="fp-player-heading" ref={panel} tabIndex={-1}>
          <div className="fp-heading-row">
            <span className="fp-kicker">{content.topic} / {tutorialRoles[role || current.roles[0]]}{current.beta && ' / Coach app beta'}</span>
            {available.length > 1 && <button className="fp-browse" type="button" onClick={() => {
              search.current.focus({ preventScroll: true })
              search.current.closest('nav').scrollIntoView({ block: 'start' })
            }}>Browse videos <span aria-hidden="true">↓</span></button>}
          </div>
          <h1>{current.title}</h1>
        </header>
        <GuidePlayer key={current.id} title={current.title} cut={cut} details={film}
          media={{ video: base + 'guide.mp4', poster: base + 'cover.jpg', captions: base + 'captions.vtt' }} />
      </section>
      <nav aria-label="Browse tutorials" className="fp-library">
        <div className="fp-heading-row">
          <h2>{role ? tutorialRoles[role] + ' tutorials' : 'How To'}</h2>
          <span role="status">{entries.length} {entries.length === 1 ? 'video' : 'videos'}</span>
          {help}
        </div>
        {available.length > 1 && <input
          ref={search} aria-label="Search tutorials" placeholder="Search tutorials" type="search" value={query}
          onChange={event => { setQuery(event.target.value); list.current.scrollTop = 0 }}
        />}
        {!role && <div className="fp-filters" role="group" aria-label="Filter by role">
          {Object.entries(filters).map(([key, name]) => <button type="button" key={key}
            aria-pressed={filter === key} onClick={() => {
              setFilter(key)
              list.current.scrollTop = 0
              if (key !== 'all' && !current.roles.includes(key)) {
                const next = available.find(item => item.roles.includes(key) && matches(item, query, cut))
                if (next) chooseFilm(next.id)
              }
            }}>{name}</button>)}
        </div>}
        <ol ref={list} className="fp-list">
          {entries.map(item => <li key={item.id}>
            <button type="button" onClick={() => select(item.id)} aria-current={current.id === item.id ? 'true' : undefined}>
              <span aria-hidden="true" className="fp-list-index">{item.id}</span>
              <span>{item.title}{item.beta && <small>Beta</small>}</span>
              <span className="fp-clock">{formatTime(tutorialMedia[item.id][cut].seconds)}</span>
            </button>
          </li>)}
        </ol>
        {!entries.length && <p className="fp-empty">No matching videos. <button type="button"
          onClick={() => { setQuery(''); setFilter('all'); search.current.focus() }}>Clear search</button></p>}
      </nav>
    </div>
  </div>
}

// App links open the same player with a fixed catalogue for the active view.
// These are public tutorials. No session, account ID or team is sent by the app.
export function AppTutorialPage() {
  const { audience } = useParams()
  const role = audience === 'coach-beta' ? 'coach' : audience
  if (!Object.hasOwn(tutorialRoles, role)) return <Navigate to="/how-to/" replace />
  return <main className="fp-guides fp-app-guides">
    <div className="fp-guide-inner fp-guide-brand">
      <img alt="" src="/marketing-v70/assets/fp-logo.webp" width="40" height="40" />
      Football Player
      <span className="fp-kicker">How To</span>
    </div>
    <TutorialLibrary key={audience} role={role} includeBeta={audience === 'coach-beta'} />
  </main>
}
