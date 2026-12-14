import { createHash } from 'node:crypto'

// Raw notes and fixture strings never enter the model request.
const themes = [
  [/\bslow start\b/i, 'It took a little time for the team to settle into their rhythm.'],
  [/\b(strong start|started brightly)\b/i, 'The team made a bright start.'],
  [/\b(great|good|excellent|brilliant) teamwork\b/i, 'The players worked particularly well together.'],
  [/\b(great|good|excellent|brilliant) pass(ing|es)\b/i, 'Some excellent passing stood out.'],
  [/\b(great|excellent|brilliant|fantastic) saves?\b/i, 'There was some excellent goalkeeping on display.'],
  [/\b(strong|excellent|fantastic|great) second half\b/i, 'The team really impressed after the break.'],
  [/\b(strong finish|finished strongly)\b/i, 'The team finished strongly.'],
  [/\b(scrappy|intense) (finish|last|final)\b/i, 'The closing stages were particularly competitive.'],
]
export const closings = [
  'Thank you to everyone who came along to support the team.',
  'Plenty to take back to training as we prepare for the next fixture.',
  'A big thank you to the players, coaches and families for their commitment.',
]
export function ageKey(value) {
  const label = String(value || '').toLowerCase().trim()
  const number = label.match(/^(?:under|u)[ -]*0?(\d{1,2})(?:['’]?s)?\b/)
  return number ? 'u' + number[1] : label.replace(/\s+/g, ' ') || 'unassigned'
}
export function policyFor(rules, team, hidden) {
  const settings = new Map(rules.map(r => [r.scope, r.setting]))
  const club = settings.get('club') || 'first'
  const age = settings.get('age:' + ageKey(team.age_group)) === 'hidden'
  const teamHidden = settings.get('team:' + team.id) === 'hidden'
  const locked = club === 'hidden' || age || teamHidden
  return { club, age, teamHidden, locked, mode: locked || hidden ? 'hidden' : club }
}
function scores(m) {
  return m.home_away === 'away' ? [m.away_score, m.home_score] : [m.home_score, m.away_score]
}
export function factsFor(match, goals, notes, previous) {
  const [ours, theirs] = scores(match)
  if (![ours, theirs].every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error('Missing score')
  let unbeaten = 0
  for (const game of [match, ...previous]) {
    const [a,b] = scores(game)
    if (game.shootout_winner || !Number.isInteger(a) || !Number.isInteger(b) || a < b) break
    unbeaten++
  }
  const timeline = goals.filter(g => g.event_status !== 'voided' && g.event_type === 'goal')
  const complete = timeline.length === ours + theirs && timeline.filter(g => g.team_side === 'club').length === ours
    && timeline.filter(g => g.team_side === 'opponent').length === theirs
  return {
    ours, theirs, unbeaten: unbeaten > 1 ? unbeaten : 0,
    themes: themes.flatMap(([pattern], i) => pattern.test(notes) ? [i] : []),
    goals: complete ? timeline.map(g => ({
      ours: g.team_side === 'club', minute: Number.isSafeInteger(g.minute) ? g.minute : null,
      penalty: g.is_penalty_goal === true, ownGoal: g.is_own_goal === true,
    })) : [],
  }
}
export function fingerprint(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}
export function modelRequest(facts) {
  // Rebuild the boundary even if a caller later supplies additional fields.
  const safe = {
    score: [facts.ours, facts.theirs].map(Number), unbeaten: Number(facts.unbeaten),
    observations: facts.themes.map(i => themes[Number(i)]?.[1]),
    goals: facts.goals.map(g => [Boolean(g.ours), Number.isInteger(g.minute) ? g.minute : null, Boolean(g.penalty), Boolean(g.ownGoal)]),
  }
  return {
    model: 'gpt-4o-mini', store: false, max_tokens: 420, response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: 'Edit a British grassroots match report. Return JSON only with lead (scorers or result), opening (direct or dramatic), closing (integer 0, 1 or 2) and observationOrder (indexes of provided observations in narrative order). Choose a player-led introduction for close wins and dramatic openings for quick replies. Goals contain side, minute, penalty and own goal flags. All event sentences are filled from official records. Do not invent facts.' },
      { role: 'user', content: JSON.stringify(safe) },
    ],
  }
}
export function metering(usage) {
  const input = usage?.prompt_tokens
  const output = usage?.completion_tokens
  const cached = usage?.prompt_tokens_details?.cached_tokens ?? 0
  if (![input, output, cached].every(n => Number.isSafeInteger(n) && n >= 0) || cached > input) return {}
  return { input_tokens: input, output_tokens: output, cached_tokens: cached,
    estimated_usd: ((input - cached) * 0.15 + cached * 0.075 + output * 0.60) / 1e6 }
}
export async function generateOnce(facts, key, send = fetch) {
  const request = modelRequest(facts)
  const result = { status: 'fallback', model: request.model }
  try {
    const response = await send('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(request), signal: AbortSignal.timeout(18000), redirect: 'error',
    })
    const payload = await response.json()
    Object.assign(result, metering(payload.usage))
    if (!response.ok || payload.choices[0].finish_reason !== 'stop') return result
    const { body, closing, lead, opening, observationOrder } = JSON.parse(payload.choices[0].message.content)
    if (['scorers','result'].includes(lead) && ['direct','dramatic'].includes(opening)) {
      const order = Array.isArray(observationOrder) ? observationOrder.filter(i => Number.isInteger(i) && i >= 0 && i < facts.themes.length) : []
      return { ...result, status: 'ready', story: { plan: { lead, opening, order }, key: fingerprint(facts) },
        closing: [0,1,2].includes(closing) ? closing : 0 }
    }
    if (typeof body !== 'string' || !body.trim() || body.length > 1600 || /[\u2014\p{Extended_Pictographic}]/u.test(body)) return result
    return { ...result, status: 'ready', story: { body: body.trim(), key: fingerprint(facts) },
      closing: [0,1,2].includes(closing) ? closing : 0 }
  } catch {
    // An ambiguous provider timeout must never initiate another paid call.
    return result
  }
}
export function awardNames(poll) {
  if (poll?.status !== 'closed' || !Array.isArray(poll.options)) return []
  const counts = new Map()
  for (const vote of poll.poll_votes || []) counts.set(vote.option_id, (counts.get(vote.option_id) || 0) + 1)
  const top = Math.max(0, ...counts.values())
  return top ? poll.options.filter(option => option.playerId && counts.get(option.id) === top)
    .map(option => String(option.label || '').replace(/\s+#\S+$/, '').trim()).filter(Boolean) : []
}
const list = items => new Intl.ListFormat('en-GB').format(items)
const stamp = day => /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'full', timeZone: 'UTC',
}).format(new Date(day + 'T12:00:00Z')).replace(',', '') : ''
function ordinal(n) {
  return n + ([11,12,13].includes(n % 100) ? 'th' : ({1:'st',2:'nd',3:'rd'}[n % 10] || 'th'))
}
const minutes = n => (['zero','one','two','three','four','five','six','seven','eight','nine','ten'][n] || n) + (n === 1 ? ' minute' : ' minutes')
const capital = s => s.charAt(0).toUpperCase() + s.slice(1)

function matchStory({ facts, match, goals, team, club, previous, display, observations, awards, plan }) {
  const away = match.home_away === 'away'
  const us = club?.name || team.name
  const them = match.opponent || 'the opposition'
  const score = (a,b) => (away ? [b,a] : [a,b]).join('-')
  const { ours, theirs } = facts
  const fixture = [away ? them : us, score(ours,theirs), away ? us : them].join(' ')
  const header = [fixture, [team.name !== us ? team.name : '', stamp(match.match_date)].filter(Boolean).join(' | ')].filter(Boolean).join('\n')
  const win = ours > theirs
  const result = ours + '-' + theirs
  const venue = match.venue_name ? ' at ' + match.venue_name : ''
  const place = away ? ' away to ' : venue ? ' against ' : ' at home to '
  const events = facts.goals.length ? goals.filter(g => g.event_type === 'goal' && g.event_status !== 'voided') : []
  const half = Math.floor(match.match_duration_minutes / 2)
  const timed = events.length > 0 && events.every((g,i) => Number.isInteger(g.minute) && g.minute > 0 &&
    (!i || g.minute > events[i-1].minute) && (!g.match_phase || (g.match_phase === 'first_half' && (!half || g.minute <= half))
      || (g.match_phase === 'second_half' && (!half || g.minute > half))))
  const halves = timed && events.every(g => ['first_half','second_half'].includes(g.match_phase)) &&
    events.every((g,i) => !i || g.match_phase !== 'first_half' || events[i-1].match_phase !== 'second_half')
  const name = (g,field) => g.team_side === 'club' && !g.is_own_goal && g[field]?.trim() ? display(g[field]) : ''
  const scorers = events.filter(g => name(g,'scorer_name'))
  const credits = scorers.map(g => name(g,'scorer_name') + (timed ? ' (' + g.minute + '’)' : ''))
  const assists = events.map(g => name(g,'assist_name')).filter(Boolean)
  const allScorers = credits.length === ours && ours > 0 && ours <= 4
  const players = [...new Set(scorers.map(g => name(g,'scorer_name')))]
  const stars = list(players)
  const lead = win && allScorers && plan?.lead !== 'result'
    ? stars + (scorers.length === 1 ? ' scored the only goal as ' : players.length === 1 ? ' was on target as ' : ' were on target as ') + us + ' won ' + result + place + them
    : us + (win ? ' won ' + result : ours === theirs ? ' drew ' + result : ' lost ' + result) + place + them
  const paragraphs = [header, lead + venue + '.']
  let a = 0, b = 0
  const first = [], second = []
  if (timed && events.length <= 8) {
    for (const [i,g] of events.entries()) {
      const own = g.team_side === 'club'
      if (own) a++
      else b++
      const side = own ? us : them
      const scorer = name(g,'scorer_name')
      const assist = name(g,'assist_name')
      const equal = a === b
      const leads = (own ? a-b : b-a) === 1
      const winner = leads && i === events.length - 1
      const verb = !i ? (plan?.opening === 'direct' ? 'open the scoring' : 'break the deadlock')
        : equal ? 'equalise' : winner ? 'score the winner' : leads ? 'take the lead' : 'make it ' + score(a,b)
      const past = { 'open the scoring':'opened the scoring', 'break the deadlock':'broke the deadlock',
        'equalise':'equalised', 'score the winner':'scored the winner', 'take the lead':'took the lead' }[verb] || verb.replace('make','made')
      const after = halves && half && g.match_phase === 'second_half' && events[i-1]?.match_phase !== 'second_half' && g.minute-half <= 10
      const gap = g.minute - events[i-1]?.minute
      const later = gap > 0 && gap <= 5 && g.match_phase === events[i-1].match_phase
      const when = after ? capital(minutes(g.minute-half)) + ' after the restart, ' : later ? 'Just ' + minutes(gap) + ' later, ' : ''
      const action = g.is_own_goal ? 'an own goal made it ' + score(a,b) + ' for ' + side
        : scorer && assist && !g.is_penalty_goal ? assist + ' set up ' + scorer + ' to ' + verb
        : (scorer || side) + ' ' + past + (g.is_penalty_goal ? ' from the penalty spot' : '')
      const line = (when ? when + action : capital(action) + ' in the ' + ordinal(g.minute) + ' minute') + '.'
      const group = halves && g.match_phase === 'second_half' ? second : first
      group.push(line)
      if (halves && group === first && events[i+1]?.match_phase === 'second_half') {
        first.push(a === b ? 'It stayed ' + score(a,b) + ' until half-time.' : 'At half-time it was ' + score(a,b) + '.')
      }
    }
    if (halves && !first.length) first.push('Neither side scored before the break.')
  }
  paragraphs.push(first.join(' '), second.join(' '), observations)
  const last = previous[0]
  const [lastUs,lastThem] = last ? scores(last) : []
  if (win && last?.opponent && !last.shootout_winner && Number.isInteger(lastUs) && Number.isInteger(lastThem) && lastUs > lastThem && last.match_date !== previous[1]?.match_date) {
    const week = Date.parse(match.match_date) - Date.parse(last.match_date) === 7 * 86400000
    paragraphs.push('That makes it back-to-back wins for ' + us + ' following ' + (week ? 'last week’s ' : 'the ') + lastUs + '-' + lastThem + ' victory over ' + last.opponent + '.')
  } else if (facts.unbeaten) paragraphs.push(us + ' are now unbeaten in ' + facts.unbeaten + ' matches this season.')
  const summary = [credits.length ? (credits.length < ours ? 'Recorded goalscorers' : credits.length === 1 ? 'Goalscorer' : 'Goalscorers') + ': ' + credits.join(', ') : '',
    assists.length ? (assists.length === 1 ? 'Assist' : 'Assists') + ': ' + list(assists) : '',
    awards.length ? 'Player of the Match: ' + list(awards.map(display)) : '']
  paragraphs.push(summary.filter(Boolean).join('\n'), win ? 'Well done, ' + us + '!' : 'Thank you to everyone who came along to support the team.')
  return paragraphs.filter(Boolean).join('\n\n')
}

export function publication({ row, facts, team, match, goals, policy, awards = [], previous = [], club }) {
  const hidden = policy.mode === 'hidden'
  const closing = closings[row.closing] || closings[0]
  const sorted = row.story?.key === fingerprint(facts) ? row.story.plan?.order || [] : []
  const observations = [...new Set([...sorted, ...facts.themes.keys()])].map(i => themes[facts.themes[i]][1]).join(' ')
  const key = fingerprint([facts, policy.mode, team.name, match.opponent, goals, awards])
  const current = row.story?.key === fingerprint(facts)
  // Never redact a generated paragraph by guessing which words might be names.
  if (hidden) return { text: ['Match day', observations, closing].filter(Boolean).join('\n\n'), key }
  const display = name => policy.mode === 'full' ? name.trim() : name.trim().split(/\s+/)[0]
  const text = matchStory({ facts, match, goals, team, club, previous, display, observations, awards, plan: current ? row.story.plan : null })
  return { key, text: row.edit_key === key && row.edit ? row.edit : text }
}
