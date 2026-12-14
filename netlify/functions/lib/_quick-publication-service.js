import { resolveTeamNotificationDisplayName } from '../../../src/lib/team-notification-display.js'
import { loadCoachCalendarAuthority } from './_coach-calendar-authority.js'
import { closings, fingerprint, generateOnce } from './_coach-publication.js'

const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)
function check(valid, statusCode = 400) {
  if (!valid) throw Object.assign(new Error('Quick report unavailable.'), { statusCode })
}
async function read(query) {
  const { data, error } = await query
  check(!error, 503)
  return data
}

export function quickReportFacts(state) {
  check(['match','tournament'].includes(state?.mode) && ['finished','knocked_out'].includes(state.status), 409)
  check(Array.isArray(state.games) && state.games.length > 0 && (state.mode === 'tournament' || state.games.length === 1), 409)
  const games = state.games.map(game => {
    check(game.phase === 'full' && Array.isArray(game.goals) && Array.isArray(game.kicks), 409)
    const score = side => game.goals.filter(goal => goal.side === side).length
    const penalties = side => game.kicks.filter(kick => kick.side === side && kick.scored).length
    return { score: [score('us'), score('opposition')],
      penalties: game.kicks.length ? [penalties('us'), penalties('opposition')] : null,
      goals: game.goals.map(goal => ({ ours: goal.side === 'us',
        minute: Number.isSafeInteger(goal.elapsedMs) && goal.elapsedMs >= 0 ? Math.floor(goal.elapsedMs / 60000) : null,
        penalty: false, ownGoal: false })) }
  })
  return { ours: games.reduce((sum, game) => sum + game.score[0], 0),
    theirs: games.reduce((sum, game) => sum + game.score[1], 0), unbeaten: 0, themes: [],
    goals: games.flatMap(game => game.goals), mode: state.mode, games }
}

export async function reserveQuickReport(db, session, facts, key, send = fetch) {
  check(key, 503)
  const { error } = await db.from('coach_quick_publications').insert({ session_id: session.id, club_id: session.club_id, team_id: session.team_id })
  if (error?.code === '23505') return
  check(!error, 503)
  // Reuse generation, output validation, metering and timeout handling. Only fixed
  // instructions and numeric game facts are added to the existing AI boundary.
  const story = await generateOnce(facts, key, (url, options) => {
    const request = JSON.parse(options.body)
    request.messages[0].content += facts.mode === 'tournament'
      ? ' This is one tournament summary covering all supplied games. Scores are per game, never an overall match result. Do not claim a trophy, tournament placing or qualification. Penalties are shootout scores, not match goals.'
      : ' Penalties are shootout scores, not match goals.'
    request.messages[1].content = JSON.stringify({ games: facts.games.map(game => ({ score: game.score,
      penalties: game.penalties, goals: game.goals.map(goal => [goal.ours, goal.minute]) })) })
    return send(url, { ...options, body: JSON.stringify(request) })
  })
  await read(db.from('coach_quick_publications').update(story).eq('session_id', session.id).eq('status', 'pending'))
}

export function quickPublication({ row, session, team, facts, names }) {
  const hidden = team.tv_public_announcements === false
  const policy = { locked: hidden, mode: hidden ? 'hidden' : 'first' }
  const us = resolveTeamNotificationDisplayName(team)
  const key = fingerprint([facts, session.state, us, policy, names])
  const closing = closings[row.closing] || closings[0]
  if (hidden) return { key, policy, text: [facts.mode === 'tournament' ? 'Tournament day' : 'Match day',
    closing].join('\n\n') }
  const display = id => names[id]?.trim().split(/\s+/)[0] || ''
  const plan = row.story?.key === fingerprint(facts) ? row.story.plan : null
  const results = session.state.games.map((game, index) => {
    const numeric = facts.games[index]
    const title = [facts.mode === 'tournament' ? 'Game ' + (index + 1) + (game.label ? ' (' + game.label + ')' : '') + ':' : '',
      us, numeric.score.join(' - '), game.opponent].filter(Boolean).join(' ')
    const goals = game.goals.filter(goal => goal.side === 'us').map(goal => {
      const scorer = display(goal.scorerId)
      const assist = display(goal.assistId)
      const minute = Number.isSafeInteger(goal.elapsedMs) ? Math.floor(goal.elapsedMs / 60000) : null
      return [scorer || 'Goal', minute !== null ? '(' + minute + "')" : '', assist ? 'assisted by ' + assist : ''].filter(Boolean).join(' ')
    })
    let a = 0, b = 0
    const lines = game.goals.map((goal,i) => {
      const ours = goal.side === 'us'
      if (ours) a++
      else b++
      const side = ours ? us : game.opponent || 'The opposition'
      const scorer = ours && display(goal.scorerId)
      const assist = ours && display(goal.assistId)
      const verb = !i ? (plan?.opening === 'direct' ? 'open the scoring' : 'break the deadlock')
        : a === b ? 'bring the sides level' : 'make it ' + a + '-' + b
      if (assist && scorer) return assist + ' set up ' + scorer + ' to ' + verb + '.'
      return (scorer || side) + ' ' + verb.replace('open ', 'opened ').replace('break ', 'broke ').replace('bring ', 'brought ').replace('make ', 'made ') + '.'
    })
    return [title, lines.length <= 5 ? lines.join(' ') : lines.slice(0,2).join(' ') + ' After ' + (lines.length - 3) + ' more goals, ' + lines.at(-1).replace(/^The opposition/, 'the opposition'), numeric.penalties ? 'Penalties: ' + numeric.penalties.join(' - ') : '',
      goals.length ? 'Goals: ' + goals.join(', ') : ''].filter(Boolean).join('\n')
  })
  const wins = facts.games.filter(g => g.score[0] > g.score[1]).length
  const body = facts.mode === 'tournament' && facts.games.length > 1
    ? us + ' scored ' + facts.ours + (facts.ours === 1 ? ' goal' : ' goals') + ' across ' + facts.games.length + ' games' +
      (wins && !facts.games.some(g => g.penalties) ? ', winning ' + wins : '') + '.' : ''
  const text = [facts.mode === 'tournament' ? 'Tournament report' : 'Match report', body, ...results].filter(Boolean).join('\n\n')
  return { key, policy, text: row.edit_key === key && row.edit ? row.edit : text }
}

export async function serveQuickPublication(db, user, input, config) {
  const { teamId, sessionId, action } = input
  check(uuid(teamId) && uuid(sessionId) && ['read','historical','edit','closing','share','pdf','png'].includes(action))
  const { clubId, profile } = await loadCoachCalendarAuthority(db, user, 'team:' + teamId)
  check(clubId === user.clubId && Number(profile.role_rank) >= 20, 403)
  const scoped = query => query.eq('club_id', clubId).eq('team_id', teamId)
  const [team, session] = await Promise.all([
    read(db.from('teams').select('id,name,notification_display_name,tv_public_announcements').eq('id', teamId).eq('club_id', clubId).single()),
    read(scoped(db.from('coach_quick_matches').select('*')).eq('id', sessionId).maybeSingle()),
  ])
  check(team && session, 403)
  const facts = quickReportFacts(session.state)
  const getRow = () => read(scoped(db.from('coach_quick_publications').select('*')).eq('session_id',sessionId).maybeSingle())
  let row = await getRow()
  const auto = Date.parse(session.updated_at) >= Date.parse(config.since)
  if (!row && action !== 'historical' && !(action === 'read' && auto)) return { status: 'historical' }
  if (!row) {
    await reserveQuickReport(db, session, facts, config.key, config.send)
    row = await getRow()
  }
  check(row, 409)
  if (row.status === 'pending' && Date.now() - Date.parse(row.started_at) < 60000) return { status: 'pending' }
  const ids = [...new Set(session.state.games.flatMap(game => game.goals.flatMap(goal => [goal.scorerId,goal.assistId])).filter(Boolean))]
  const players = ids.length && team.tv_public_announcements !== false
    ? await read(db.from('players').select('id,player_name').eq('club_id',clubId).in('id',ids)) : []
  const names = Object.fromEntries(players.map(player => [player.id,player.player_name]))
  const makeView = value => {
    const { key, policy, text } = quickPublication({ row: value, session, team, facts, names })
    return { status: value.status === 'ready' && value.story?.key === fingerprint(facts) ? 'ready' : 'fallback',
      policy, text, version: fingerprint([key,text,value.revision]), closing: value.closing ?? 0 }
  }
  const view = makeView(row)
  if (['read','historical'].includes(action)) return view
  check(view.version === input.version, 409)
  if (['share','pdf','png'].includes(action)) return view
  const patch = { revision: row.revision + 1 }
  if (action === 'closing') {
    check(view.policy.locked && [0,1,2].includes(input.closing))
    patch.closing = input.closing
  } else {
    check(!view.policy.locked && typeof input.text === 'string' && input.text.trim() && input.text.length <= 12000)
    patch.edit = input.text.trim()
    patch.edit_key = quickPublication({ row, session, team, facts, names }).key
  }
  const saved = await read(scoped(db.from('coach_quick_publications').update(patch)).eq('session_id',sessionId)
    .eq('revision',row.revision).select('*').maybeSingle())
  check(saved, 409)
  return makeView(saved)
}
