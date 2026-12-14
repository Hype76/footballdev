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
      { role: 'system', content: 'Write a short British grassroots football social post in the first person plural. Return JSON with body (one or two short paragraphs) and closing (integer 0 for supporters, 1 for training, 2 for families). Only use supplied facts. No names, invented details, hashtags or emoji. No em dashes. Goals are [for us, minute, penalty, own goal]. Score is [ours, theirs]. Zero unbeaten means omit. Do not infer winning a tied game. Use the observations naturally. The headline and scorer credits are added separately.' },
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
    const { body, closing } = JSON.parse(payload.choices[0].message.content)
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
export function publication({ row, facts, team, match, goals, policy, awards = [] }) {
  const hidden = policy.mode === 'hidden'
  const closing = closings[row.closing] || closings[0]
  const observations = facts.themes.map(i => themes[i][1]).join(' ')
  const key = fingerprint([facts, policy.mode, team.name, match.opponent, goals, awards])
  const current = row.story?.key === fingerprint(facts)
  const teams = match.home_away === 'away' ? [match.opponent, team.name] : [team.name, match.opponent]
  const headline = hidden ? 'Match day' : [teams[0], match.home_score + ' - ' + match.away_score, teams[1]].join(' ')
  // Never redact a generated paragraph by guessing which words might be names.
  if (hidden) return { text: [headline, observations, closing].filter(Boolean).join('\n\n'), key }
  const display = name => policy.mode === 'full' ? name.trim() : name.trim().split(/\s+/)[0]
  const credits = facts.goals.length ? goals.filter(g => g.team_side === 'club' && !g.is_own_goal && g.scorer_name)
    .map(g => [display(g.scorer_name), Number.isInteger(g.minute) ? '(' + g.minute + "')" : '',
      g.assist_name ? 'assisted by ' + display(g.assist_name) : ''].filter(Boolean).join(' ')) : []
  const fallback = [observations, facts.unbeaten ? 'Unbeaten in our last ' + facts.unbeaten + ' matches this season.' : ''].filter(Boolean).join(' ')
  const half = goals.filter(g => g.match_phase === 'first_half')
  const forUs = half.filter(g => g.team_side === 'club').length
  const halfScores = [forUs, half.length - forUs]
  if (match.home_away === 'away') halfScores.reverse()
  const halfTime = facts.goals.length && goals.every(g => g.match_phase) ? 'Half-time: ' + halfScores.join(' - ') : ''
  const text = [headline, current ? row.story.body : fallback, credits.length ? 'Goals: ' + credits.join(', ') : '',
    halfTime, awards.length ? 'Player of the Match: ' + awards.map(display).join(' and ') : '', closing].filter(Boolean).join('\n\n')
  return { key, text: row.edit_key === key && row.edit ? row.edit : text }
}
