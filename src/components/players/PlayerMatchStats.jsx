import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { readPlayerMatchStats } from '../../lib/matchday-player-stats.js'

const dateFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

export function PlayerMatchStats({ clubId, teamId, playerId }) {
  const [results, setResults] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!clubId || !teamId || !playerId) return
    let active = true
    readPlayerMatchStats({ clubId, teamId, playerId }).then(next => {
      if (active) setResults(next)
    }).catch(() => {
      if (active) setFailed(true)
    })
    return () => { active = false }
  }, [clubId, teamId, playerId, attempt])

  if (!playerId || !teamId) return <p className="text-sm">Match stats are available for players linked to a team.</p>
  if (failed) return (
    <div className="space-y-2">
      <p role="alert">Match stats could not be loaded.</p>
      <button className="min-h-11 rounded-lg border border-[var(--border-color)] px-3 text-sm font-bold" type="button" onClick={() => { setFailed(false); setAttempt(value => value + 1) }}>Retry</button>
    </div>
  )
  if (!results) return <p role="status" className="text-sm">Loading match stats...</p>

  const { seasonLabel, rows } = results
  const appearances = rows.filter(row => row.appeared)
  const recordedAppearances = appearances.filter(row => row.seconds !== null)
  const total = key => rows.reduce((sum, row) => sum + row[key], 0)
  const minutes = recordedAppearances.length ? Math.round(total('seconds') / 60) : 'Unavailable'
  const totals = [
    ['Recorded appearances', appearances.length],
    ['Recorded minutes', minutes],
    ['Goals', total('goals')],
    ['Assists', total('assists')],
    ['Yellow cards', total('yellowCards')],
    ['Red cards', total('redCards')],
  ]
  return (
    <section aria-label="Player match stats" className="space-y-3 rounded-lg border border-[var(--border-color)] bg-[var(--panel-bg)] p-4">
      <h2 className="text-base font-black">{seasonLabel}</h2>
      {rows.length ? (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {totals.map(([label, value]) => <div key={label}><dt className="text-sm">{label}</dt><dd className="text-base font-bold tabular-nums">{value}</dd></div>)}
          </dl>
          {recordedAppearances.length < appearances.length ? <p className="text-sm">Minutes are available for {recordedAppearances.length} of {appearances.length} recorded appearances.</p> : null}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Completed fixtures this season</caption>
              <thead><tr className="border-b border-[var(--border-color)]">
                {['Fixture', 'Date', 'Played', 'Minutes', 'Goals', 'Assists', 'Yellow', 'Red'].map(label => <th key={label} scope="col" className="px-2 py-2 first:pl-0">{label}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-[var(--border-color)]">
                {rows.map(row => (
                  <tr key={row.id}>
                    <th scope="row" className="py-2 pr-2"><Link className="underline" to={`/match-day?fixture=${encodeURIComponent(row.id)}&section=minutes`}>{row.opponent || 'Opponent'}</Link></th>
                    <td className="whitespace-nowrap px-2">{dateFormatter.format(new Date(row.date))}</td>
                    <td className="whitespace-nowrap px-2">{row.starts ? 'Started' : row.appeared ? 'Yes' : row.seconds === 0 ? 'No' : 'Unconfirmed'}</td>
                    <td className="px-2 tabular-nums">{row.seconds === null ? 'Unavailable' : Math.round(row.seconds / 60)}</td>
                    <td className="px-2 tabular-nums">{row.goals}</td>
                    <td className="px-2 tabular-nums">{row.assists}</td>
                    <td className="px-2 tabular-nums">{row.yellowCards}</td>
                    <td className="px-2 tabular-nums">{row.redCards}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : <p className="text-sm">No completed match records for this player this season.</p>}
    </section>
  )
}
