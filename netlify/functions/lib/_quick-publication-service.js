import { resolveTeamNotificationDisplayName } from '../../../src/lib/team-notification-display.js'
import { loadCoachCalendarAuthority } from './_coach-calendar-authority.js'
import { commentText, socialSubmission } from './_social-comments.js'
import { closings, fingerprint, generateOnce, numberWord, savedSocial, scoringPhrase, socialContributions } from './_coach-publication.js'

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

export async function reserveQuickReport(db, session, facts, key, send = fetch, submission) {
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
    const { coachComments, words, matchPhrases } = JSON.parse(request.messages[1].content)
    request.messages[1].content = JSON.stringify({ coachComments, words, matchPhrases, games: facts.games.map(game => ({ score: game.score,
      penalties: game.penalties, goals: game.goals.map(goal => [goal.ours, goal.minute]) })) })
    return send(url, { ...options, body: JSON.stringify(request) })
  }, submission)
  await read(db.from('coach_quick_publications').update(story).eq('session_id', session.id).eq('status', 'pending'))
}

// Group credits by player ID before applying first names. A long game should
// read as a story, not repeat a scorer and an assist for every goal.
function quickHighlights(game, display, direct, social) {
  const ours = game.goals.filter(goal => goal.side === 'us')
  if (ours.length === 1) {
    const [goal] = ours
    const name = display(goal.scorerId), helper = display(goal.assistId)
    const minute = Math.floor(goal.elapsedMs / 60000)
    if (name || helper) return [name || 'Goal', minute > 0 ? '(' + minute + "')" : '', helper ? 'assisted by ' + helper : ''].filter(Boolean).join(' ')
  }
  if (!ours.length) return ''
  const people = new Map()
  for (const goal of ours) for (const [id, field] of [[goal.scorerId,'goals'],[goal.assistId,'assists']]) {
    if (!display(id)) continue
    if (!people.has(id)) people.set(id,{name:display(id),goals:0,assists:0})
    people.get(id)[field]++
  }
  const joinNames = list => list.length > 1 ? list.slice(0,-1).join(', ') + ' and ' + list.at(-1) : list[0]
  const credits = [...people.values()].sort((a,b) => b.goals-a.goals || b.assists-a.assists)
  const lines = []
  const allGoals = credits.find(player => player.goals === ours.length)
  const allAssists = credits.find(player => player.assists === ours.length)
  if (allGoals && allAssists && ours.length > 1) {
    lines.push(allGoals.name + ' scored all ' + numberWord(ours.length) + ', with ' + allAssists.name + ' setting up every one.')
    credits.length = 0
  }
  if (social && credits.length) {
    lines.push(socialContributions(credits, ours.length))
    credits.length = 0
  }
  const groups = new Map()
  for (const {name,goals,assists} of credits) {
    const finish = goals ? scoringPhrase(goals) : ''
    const setup = assists ? (assists === 1 ? 'provided an assist' : 'set up ' + numberWord(assists) + ' goals') : ''
    const phrase = [finish,setup].filter(Boolean).join(' and ')
    if (!groups.has(phrase)) groups.set(phrase,[])
    groups.get(phrase).push(name)
  }
  for (const [phrase, names] of groups) lines.push(joinNames(names) + (names.length > 1 ? ' each ' : ' ') + phrase + '.')
  const first = game.goals.findIndex(goal => goal.side === 'us')
  const balance = ours.length * 2 - game.goals.length
  if (first > 0 && balance >= 0 && !/behind|comeback|trailed|fought back|turned the game around/i.test(social)) {
    lines.unshift('We came from ' + first + '-0 down to ' + (balance ? 'win.' : 'earn a draw.'))
  }
  if (!social && !lines.length && game.goals.length === ours.length) lines.push(direct ? 'We kept a clean sheet.' : 'A clean sheet to go with the goals.')
  return lines.join(' ')
}

export function quickPublication({ row, session, team, facts, names }) {
  const hidden = team.tv_public_announcements === false
  const policy = { locked: hidden, mode: hidden ? 'hidden' : 'first' }
  const us = resolveTeamNotificationDisplayName(team)
  const key = fingerprint([facts, session.state, us, policy, names])
  const closing = closings[row.closing] || closings[0]
  const observation = commentText(row.story)
  if (hidden) return { key, policy, text: [facts.mode === 'tournament' ? 'Tournament day' : 'Match day',
    observation, closing].filter(Boolean).join('\n\n') }
  const display = id => names[id]?.trim().split(/\s+/)[0] || ''
  const current = row.story?.key === fingerprint(facts)
  const plan = current ? row.story.plan : null
  const social = current && row.status === 'ready' && savedSocial(facts, row.story)
  const results = session.state.games.map((game, index) => {
    const numeric = facts.games[index]
    const title = [facts.mode === 'tournament' ? 'Game ' + (index + 1) + (game.label ? ' (' + game.label + ')' : '') + ':' : '',
      us, numeric.score.join(' - '), game.opponent].filter(Boolean).join(' ')
    const highlights = quickHighlights(game,display,plan?.opening === 'direct',social)
    const details = [highlights, numeric.penalties ? 'Penalties: ' + numeric.penalties.join(' - ') : ''].filter(Boolean).join('\n')
    return [title, details].filter(Boolean).join('\n')
  })
  const wins = facts.games.filter(g => g.score[0] > g.score[1]).length
  const body = facts.mode === 'tournament' && facts.games.length > 1
    ? us + ' scored ' + facts.ours + (facts.ours === 1 ? ' goal' : ' goals') + ' across ' + facts.games.length + ' games' +
      (wins && !facts.games.some(g => g.penalties) ? ', winning ' + wins : '') + '.' : ''
  const text = (social ? [social, ...results] :
    [facts.mode === 'tournament' ? 'Tournament report' : 'Match report', body, observation, ...results]).filter(Boolean).join('\n\n')
  return { key, policy, text: row.edit_key === key && row.edit ? row.edit : text }
}

export async function serveQuickPublication(db, user, input, config) {
  const { teamId, sessionId, action } = input
  check(uuid(teamId) && uuid(sessionId) && ['inspect','generate','read','historical','edit','closing','share','pdf','png'].includes(action))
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
  if (!row && action === 'inspect') return { status: auto ? 'new' : 'historical' }
  if (!row && !['historical','generate'].includes(action) && !(action === 'read' && auto)) return { status: 'historical' }
  if (!row) {
    const submission = action === 'generate' ? socialSubmission(input.comments) : undefined
    await reserveQuickReport(db, session, facts, config.key, config.send, submission)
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
  if (['read','inspect','generate','historical'].includes(action)) return view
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
