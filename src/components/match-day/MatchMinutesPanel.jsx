import { useEffect, useState } from 'react'
import { buildMatchMinutes, matchMinutesMessages } from '../../lib/matchday-player-stats-model.js'
import { readMatchLineupPlayers, readMatchStartingLineup, saveMatchStartingLineup } from '../../lib/matchday-player-stats.js'

const buttonClass = 'min-h-11 rounded-lg border border-[var(--border-color)] px-3 py-2 text-sm font-bold disabled:opacity-50'

export function MatchMinutesPanel({ match, now, canEdit }) {
  const [lineup, setLineup] = useState(null)
  const [players, setPlayers] = useState([])
  const [draft, setDraft] = useState([])
  const [isEditing, setIsEditing] = useState(false)
  const [stage, setStage] = useState('loading')
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [notice, setNotice] = useState('')
  const { id, clubId, teamId } = match

  useEffect(() => {
    let active = true
    readMatchStartingLineup({ id, clubId, teamId }).then(result => {
      if (active) {
        setLineup(result)
        setStage('ready')
      }
    }).catch(() => {
      if (active) {
        setError('The starting lineup could not be loaded.')
        setStage('failed')
      }
    })
    return () => { active = false }
  }, [id, clubId, teamId, reload])

  const { events, squadDecisions } = match
  useEffect(() => {
    if (!lineup || isEditing || stage !== 'ready') return
    let active = true
    readMatchLineupPlayers({ id, clubId, teamId, events, squadDecisions }, lineup)
      .then(result => {
        if (active) setPlayers(result)
      })
      .catch(() => {
        if (active) setNotice('Some player names could not be loaded.')
      })
    return () => { active = false }
  }, [id, clubId, teamId, events, squadDecisions, lineup, isEditing, stage])

  const result = buildMatchMinutes(match, lineup, players, now ?? undefined)
  const editable = canEdit && !['cancelled', 'postponed'].includes(match.status)
  const editorPlayers = players.filter(player => player.eligible !== false)
  const busy = stage === 'loading' || stage === 'editing-load' || stage === 'saving'

  async function edit() {
    setError('')
    setNotice('')
    setStage('editing-load')
    try {
      const options = await readMatchLineupPlayers(match, lineup, { includeTeam: true })
      setPlayers(options)
      setDraft(lineup?.player_ids || [])
      setIsEditing(true)
    } catch {
      setError('The team roster could not be loaded. Try again.')
    } finally {
      setStage('ready')
    }
  }

  async function save() {
    setError('')
    setStage('saving')
    try {
      const saved = await saveMatchStartingLineup(match, draft, lineup?.submitted_at)
      setLineup(saved)
      setIsEditing(false)
      setNotice('Starting lineup saved.')
    } catch (saveError) {
      setError(saveError?.message === 'starting_squad_lineup_changed'
        ? 'The starting lineup was changed elsewhere. Reload the latest lineup before saving.'
        : 'The starting lineup could not be saved. Check the selected players and try again.')
    } finally {
      setStage('ready')
    }
  }

  function refresh() {
    setError('')
    setNotice('')
    setIsEditing(false)
    setStage('loading')
    setReload(value => value + 1)
  }

  return (
    <section className="space-y-3" aria-labelledby="match-minutes-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id="match-minutes-heading" className="text-base font-black">Match minutes</h4>
        {editable && !isEditing && stage !== 'loading' && stage !== 'failed' ? (
          <button className={buttonClass} type="button" disabled={busy} onClick={() => void edit()}>
            {stage === 'editing-load' ? 'Loading players...' : lineup ? 'Edit starting lineup' : 'Submit starting lineup'}
          </button>
        ) : null}
      </div>
      {error ? <p role="alert" className="text-sm font-bold text-[var(--danger-text)]">{error}</p> : null}
      {notice ? <p role="status" className="text-sm">{notice}</p> : null}
      {stage === 'loading' ? <p role="status" className="text-sm">Loading match minutes...</p> : null}
      {stage === 'failed' ? <button className={buttonClass} type="button" onClick={refresh}>Retry</button> : null}
      {isEditing ? (
        <div className="space-y-3">
          <fieldset disabled={busy}>
            <legend className="text-sm font-bold">Select the players who started on the pitch</legend>
            <p className="py-1 text-sm" aria-live="polite">{draft.length} selected. Choose up to 11.</p>
            <div className="divide-y divide-[var(--border-color)]">
              {editorPlayers.map(player => (
                <label key={player.id} className="grid min-h-11 grid-cols-[1.5rem_minmax(0,1fr)] items-center justify-items-start gap-2 px-1 text-left text-sm">
                  <input
                    className="!m-0 !h-4 !w-4 !min-w-0 justify-self-start"
                    checked={draft.includes(player.id)}
                    disabled={!draft.includes(player.id) && draft.length >= 11}
                    onChange={event => {
                      const { checked } = event.target
                      setDraft(current => checked ? [...current, player.id] : current.filter(id => id !== player.id))
                    }}
                    type="checkbox"
                  />
                  <span className="min-w-0">{player.name || 'Player name unavailable'}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {editorPlayers.length === 0 ? <p className="text-sm">No players are available for this team.</p> : null}
          <div className="flex flex-wrap gap-2">
            <button className={buttonClass} type="button" disabled={busy || !draft.length || !editorPlayers.length} onClick={() => void save()}>
              {stage === 'saving' ? 'Saving...' : 'Save starting lineup'}
            </button>
            <button className={buttonClass} type="button" disabled={busy} onClick={() => { setIsEditing(false); setError('') }}>Cancel</button>
            {error ? <button className={buttonClass} type="button" disabled={busy} onClick={refresh}>Reload lineup</button> : null}
          </div>
        </div>
      ) : stage !== 'loading' && stage !== 'failed' ? (
        <>
          {result.status !== 'recorded' ? <p className="text-sm">{matchMinutesMessages[result.status]}</p> : null}
          {result.status === 'recorded' && !result.completed ? <p className="text-sm">Minutes so far</p> : null}
          {result.status === 'recorded' && result.rows.some(row => row.minutes === null) ? (
            <p className="text-sm">Check the lineup and substitutions for players with unavailable minutes.</p>
          ) : null}
          {lineup && result.rows.length ? (
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-[var(--border-color)]"><th scope="col" className="py-2">Player</th><th scope="col">Started</th><th scope="col" className="text-right">Minutes</th></tr></thead>
              <tbody className="divide-y divide-[var(--border-color)]">
                {result.rows.map(row => (
                  <tr key={row.id}><th scope="row" className="py-2 pr-2 font-medium">{row.name}</th><td>{row.starts ? 'Yes' : 'No'}</td><td className="text-right tabular-nums">{row.minutes ?? 'Unavailable'}</td></tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </>
      ) : null}
    </section>
  )
}
