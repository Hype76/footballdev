import { createHash } from 'node:crypto'
import { commentIntake, commentPlan, commentText } from './_social-comments.js'
import { checkedPost, socialFormat, socialInstructions, socialLanguage } from './_social-draft.js'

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
  'A day on the pitch together.',
  'Plenty to take back to training as we prepare for the next fixture.',
  'On to the next game.',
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
function reportLanguage(facts, details) {
  const observations = facts.themes.map(i => themes[Number(i)]?.[1]).filter(Boolean)
  const coachComments = commentIntake(details)
  return { observations, ...(coachComments.length && { coachComments }),
    ...socialLanguage(facts, [...observations, ...coachComments]) }
}

export function savedSocial(facts, story) {
  if (!story?.social || !Array.isArray(story.topics)) return ''
  return checkedPost(story.social, reportLanguage(facts, story.topics.map(id => ({id}))))
}

export function modelRequest(facts, details = []) {
  // Rebuild the boundary even if a caller later supplies additional fields.
  const safe = {
    score: [facts.ours, facts.theirs].map(Number), unbeaten: Number(facts.unbeaten),
    ...reportLanguage(facts, details),
    goals: facts.goals.map(g => [Boolean(g.ours), Number.isInteger(g.minute) ? g.minute : null, Boolean(g.penalty), Boolean(g.ownGoal)]),
  }
  return {
    model: 'gpt-6.1-terra', store: false, reasoning_effort: 'none',
    max_completion_tokens: 720, response_format: socialFormat(safe),
    messages: [
      { role: 'system', content: socialInstructions },
      { role: 'user', content: JSON.stringify(safe) },
    ],
  }
}
export function metering(usage) {
  const input = usage?.prompt_tokens
  const output = usage?.completion_tokens
  const cached = usage?.prompt_tokens_details?.cached_tokens ?? 0
  const written = usage?.prompt_tokens_details?.cache_write_tokens ?? 0
  if (![input, output, cached, written].every(n => Number.isSafeInteger(n) && n >= 0) || cached + written > input) return {}
  // Standard Terra rates per million tokens, with the default 30-minute cache.
  const uncached = input - cached - written
  return { input_tokens: input, output_tokens: output, cached_tokens: cached,
    estimated_usd: (uncached + cached * 0.05 + written * 1.25 + output * 5) / 1e6 }
}
export async function generateOnce(facts, key, send = fetch, { details = [], copied } = {}) {
  const request = modelRequest(facts, details)
  const story = { key: fingerprint(facts) }
  if (details.length) story.comments = commentPlan(details)
  const result = { status: 'fallback', model: request.model, ...(details.length && { story }) }
  try {
    const response = await send('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(request), signal: AbortSignal.timeout(18000), redirect: 'error',
    })
    const payload = await response.json()
    Object.assign(result, metering(payload.usage))
    const choice = payload.choices?.[0]
    if (!response.ok || choice?.finish_reason !== 'stop' || choice.message.refusal) return result
    const { post, closing } = JSON.parse(choice.message.content)
    const social = checkedPost(post, reportLanguage(facts, details))
    if (!social || copied?.(social)) return result
    return { ...result, status: 'ready', story: { ...story, social, topics: details.map(d => d.id) },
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
export const numberWord = n => ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'][n] || String(n)
const minutes = n => numberWord(n) + (n === 1 ? ' minute' : ' minutes')
const capital = s => s.charAt(0).toUpperCase() + s.slice(1)

// Resolve credited players before applying the club's display policy. A typed first
// name can only join a longer entry if the match identifies one possible player.
function performers(events, display) {
  const entries = []
  const player = (event, role) => {
    const name = event[role + '_name']?.trim().replace(/\s+/g, ' ')
    if (!name || event.is_own_goal || event.team_side !== 'club') return
    const item = { name, id: event[role + '_player_id'], key: name.toLowerCase() }
    entries.push(item)
    return item
  }
  const plays = events.map(event => ({ event, scorer: player(event,'scorer'), helper: player(event,'assist') }))
  const people = new Map()
  for (const item of entries) {
    const same = entries.filter(other => other.key === item.key || (!item.key.includes(' ') && other.key.startsWith(item.key + ' ')))
    const ids = new Set(same.map(other => other.id).filter(Boolean))
    const full = new Set(same.filter(other => other.key.includes(' ')).map(other => other.key))
    const ambiguous = ids.size > 1 || full.size > 1
    const key = item.id || (ambiguous ? item : [...ids][0] || [...full][0] || item.key)
    if (!people.has(key)) people.set(key, { label: display(item.name), goals: [], assists: [] })
    item.person = people.get(key)
  }
  for (const play of plays) {
    play.scorer = play.scorer?.person
    play.helper = play.helper?.person
    play.scorer?.goals.push(play)
    play.helper?.assists.push(play)
  }
  const players = [...people.values()]
  return { plays, scorers: players.filter(p => p.goals.length).sort((a,b) => b.goals.length - a.goals.length),
    helpers: players.filter(p => p.assists.length).sort((a,b) => b.assists.length - a.assists.length) }
}

export const scoringPhrase = n => n === 1 ? 'scored' : n === 2 ? 'scored twice' : n === 3 ? 'scored a hat-trick' : 'scored ' + numberWord(n) + ' goals'

// A shared minute can establish a tally by that minute, never the order of the goals.
function scorerHighlight(star, clock, added) {
  const { label, goals } = star
  const third = goals[2]?.event
  const sixth = goals[5]?.event
  let line = label + ' ' + scoringPhrase(goals.length) + '.'
  if (clock && third && !added(third) && [3,6].includes(goals.length)) {
    const unique = goals.filter(p => p.event.minute === third.minute).length === 1
    const milestone = sixth ? 'first hat-trick' : 'hat-trick'
    line = unique && third.is_penalty_goal
      ? 'A ' + ordinal(third.minute) + '-minute penalty sealed ' + label + '’s ' + milestone + '.'
      : label + ' completed ' + (sixth ? 'the first of two hat-tricks' : 'a hat-trick') + ' in the ' + ordinal(third.minute) + ' minute.'
    if (sixth) line += !added(sixth) && sixth.minute > third.minute
      ? ' The second? In the bag by the ' + ordinal(sixth.minute) + '.'
      : ' That became a double hat-trick by full-time.'
  } else if (goals.length === 6) line = label + ' scored a double hat-trick.'
  const pairs = new Map()
  for (const { helper, event } of goals) {
    if (helper && helper !== star && !event.is_penalty_goal) pairs.set(helper, (pairs.get(helper) || 0) + 1)
  }
  const best = Math.max(0, ...pairs.values())
  if (best >= 2) {
    const names = [...pairs].filter(([,n]) => n === best).map(([p]) => p.label)
    line += ' ' + list(names) + (names.length > 1 ? ' each' : '') + ' set up ' +
      (best === goals.length ? best === 2 ? 'both goals' : 'all ' + numberWord(best) : numberWord(best) + ' of the ' + numberWord(goals.length)) + '.'
  } else if (pairs.size && pairs.size === goals.length && goals.length <= 3) {
    line += ' ' + list([...pairs.keys()].map(p => p.label)) + ' provided an assist each.'
  }
  return line
}

// Lead with partnerships and milestones. A loose clock still supports player
// totals, but only a reliable phase and clock can support a spell of play.
function highlights({plays, scorers, helpers, clock, phases, half, added, ours, theirs, away, shortClub, record, header, observations, award, form}) {
  const [star] = scorers
  const headline = record ? capital(numberWord(record.total)) + ' wins from ' + numberWord(record.total) + ' in league and cup!' : ''
  const lines = [headline, header]
  const other = new Set(scorers)
  const enough = star?.goals.length >= 2
  const first = plays.filter(p => p.event.match_phase === 'first_half')
  if (enough) {
    other.delete(star)
    const before = first.filter(p => p.event.team_side === 'club')
    const provided = before.filter(p => p.helper === star && p.scorer !== star && !p.event.is_penalty_goal)
    if (phases && before.length >= 3 && provided.length === 1 && provided[0].scorer?.goals.length === 1 &&
        before.every(p => p.scorer === star || p === provided[0])) {
      lines.push(star.label + ' had a hand in all ' + numberWord(before.length) +
        (before.length === first.length ? ' goals before the break' : ' of ' + shortClub + '’s first-half goals') +
        ', scoring ' + numberWord(before.length - 1) + ' and setting up ' + provided[0].scorer.label + ' for the other.')
      other.delete(provided[0].scorer)
    }
    lines.push(scorerHighlight(star, clock, added))
  }
  const finishing = []
  for (const player of other) {
    if (player.goals.length < 2) continue
    const [one,two] = player.goals
    const pair = phases && player.goals.length === 2 && player.goals.every(p => p.event.match_phase === 'second_half' && !added(p.event))
    const gap = two.event.minute - one.event.minute
    const support = player.goals.filter(p => p.helper && !p.event.is_penalty_goal).map(p => p.helper.label)
    if (pair && half && two.event.minute - half <= 10) {
      other.delete(player)
      const both = new Set(support).size === 2 ? ' ' + list(support) + ' supplied the assists.' : ''
      const spell = one.event.minute === half + 1 && gap > 0
        ? ' scored a minute after the restart and again ' + minutes(gap) + ' later.'
        : ' struck twice in the first ' + minutes(two.event.minute - half) + ' after the break.'
      lines.push(player.label + spell + both)
    } else if (pair && plays.at(-2) === one && plays.at(-1) === two && plays.at(-3)?.event.minute < one.event.minute && gap > 0) {
      other.delete(player)
      const previous = plays.at(-3)
      const link = !two.event.is_penalty_goal && two.helper && previous.scorer === two.helper && other.has(two.helper) &&
        two.helper.goals.length === 1 && !previous.event.is_penalty_goal && previous.helper
      if (link) {
        finishing.push(previous.helper.label + ' set up ' + two.helper.label + ', who turned provider for the final goal as ' +
          player.label + ' struck twice' + (gap <= 10 ? ' in ' + minutes(gap) : '') + '.')
        other.delete(two.helper)
      } else finishing.push(player.label + ' rounded off the scoring with two goals' + (gap <= 10 ? ' in ' + minutes(gap) : '') + '.')
    }
  }
  for (const count of new Set([...other].map(p => p.goals.length))) {
    const names = [...other].filter(p => p.goals.length === count).map(p => p.label)
    const phrase = count === 1 ? (names.length === 1 ? 'was' : 'were') + (enough ? ' also' : '') + ' on the scoresheet'
      : (names.length > 1 ? 'each ' : '') + scoringPhrase(count)
    finishing.push(list(names) + ' ' + phrase + '.')
  }
  lines.push(finishing.join(' '))
  const creator = helpers[0]
  if (creator?.assists.length >= 2 && (!enough || star.goals.filter(p => p.helper === creator).length < 2)) {
    lines.push(creator.label + ' finished with ' + numberWord(creator.assists.length) + ' assists.')
  }
  const cleanSheet = theirs === 0 ? 'a clean sheet' + (away ? ' to take home' : '') : ''
  const closing = record ? list([numberWord(record.league) + (record.league === 1 ? ' win' : ' wins') + ' in the league', numberWord(record.cup) + ' in the cup', cleanSheet].filter(Boolean))
    : cleanSheet ? capital(numberWord(ours)) + ' goals and ' + cleanSheet : ''
  lines.push(observations, closing && capital(closing) + '.', !record && form, award)
  return lines.filter(Boolean).join('\n\n')
}

function performanceStory({plays, scorers, helpers, shortClub, shortOpponent, ours, theirs, half, halves, timed, added, header, observations, award, form}) {
  const first = plays.filter(p => p.event.match_phase === 'first_half')
  const before = first.filter(p => p.event.team_side === 'club').length
  const against = first.length - before
  const [star, runner] = scorers
  const lines = []
  const goals = scoringPhrase
  if (star?.goals.length >= 2) {
    const double = runner?.goals.length >= 2 ? ' and ' + runner.label + ' ' + goals(runner.goals.length) : ''
    lines.push(star.label + ' ' + goals(star.goals.length) + double + ' as ' + shortClub + ' beat ' + shortOpponent + ' ' + ours + '-' + theirs + '.')
  } else {
    lines.push(shortClub + ' beat ' + shortOpponent + ' ' + ours + '-' + theirs + (scorers.length > 1 ? ' with goals from ' + list(scorers.map(p=>p.label)) : '') + '.')
  }
  const included = new Set(star?.goals.length >= 2 ? scorers.filter(p=>p.goals.length >= 2).slice(0,2) : scorers)
  const opening = plays[0]
  const back = first.at(-1)
  const exchange = halves && first.length >= 2 && opening?.helper && opening.scorer &&
    opening.helper === back.scorer && opening.scorer === back.helper &&
    !opening.event.is_penalty_goal && !back.event.is_penalty_goal && opening.helper !== opening.scorer
  const interval = before + '-' + against
  if (exchange) {
    included.add(opening.scorer)
    included.add(back.scorer)
    const mark = added(back.event) ? ' in first-half stoppage time' : ' in the ' + ordinal(back.event.minute) + ' minute'
    const middle = first.length === 3 && against === 0 && first[1].scorer && first[1].helper ? first[1] : null
    const link = middle ? ' ' + middle.scorer.label + ' doubled the lead from ' + middle.helper.label + '’s assist before ' : ' '
    if (middle) included.add(middle.scorer)
    lines.push(opening.helper.label + ' set up ' + opening.scorer.label + ' for the opener in the ' + ordinal(opening.event.minute) +
      ' minute.' + link + opening.scorer.label + ' returned the favour' + mark + ', setting up ' + back.scorer.label + ' to make it ' + interval + ' at half-time.')
  } else if (halves && before > against) {
    lines.push(shortClub + ' led ' + interval + ' at half-time' + (ours > before ? ' and added ' + numberWord(ours-before) + ' more after the break.' : '.'))
  } else if (halves && before < against) {
    lines.push('Trailing ' + against + '-' + before + ' at half-time, ' + shortClub + ' scored ' + numberWord(ours-before) + ' after the break to turn the game around.')
  } else if (halves) {
    lines.push('The teams went in level at ' + interval + ' before ' + shortClub + ' scored ' + numberWord(ours-before) + ' in the second half.')
  }
  const combination = helpers.find(p => star?.goals.length === 3 && star.goals[0].event.match_phase === 'first_half' && p.assists.length === 2 &&
    star.goals.slice(1).every(play => play.helper === p && play.event.match_phase === 'second_half') && p !== star)
  const attack = []
  if (halves && combination) {
    const last = star.goals[2].event
    const gap = last.minute - star.goals[1].event.minute
    const spell = !added(last) && gap > 0 && gap <= 10 ? ' in ' + minutes(gap) : ''
    const mark = !added(last) && half && last.minute > half ? ' in the ' + ordinal(last.minute) + ' minute' : ''
    attack.push(combination.label + ' provided both assists as ' + star.label + ' struck twice' + spell + ' to complete the hat-trick' + mark + '.')
  }
  const finishes = plays.filter(p=>p.scorer)
  const lastTwo = finishes.slice(-2)
  const finisher = lastTwo[0]?.scorer
  if (halves && finisher?.goals.length === 2 && lastTwo.every(p=>p.scorer === finisher && p.event.match_phase === 'second_half')) {
    const prior = finishes.at(-3)
    const preceding = finishes.at(-4)
    let prefix = ''
    if (prior?.event.match_phase === 'second_half' && prior.scorer.goals.length === 1 && !included.has(prior.scorer)) {
      const adjacent = combination && preceding === star.goals[2] && plays[plays.indexOf(prior)-1] === preceding &&
        prior.event.minute - preceding.event.minute === 1 && !added(prior.event) && !added(preceding.event)
      prefix = (adjacent ? 'A minute later, ' : '') + prior.scorer.label + ' added another before '
      included.add(prior.scorer)
    }
    const [one,two] = lastTwo.map(p=>p.helper)
    const support = one && two && one !== two ? ', with ' + one.label + ' and ' + two.label + ' providing the assists' : ''
    attack.push(prefix + finisher.label + ' scored ' + shortClub + '’s last two goals' + support + '.')
    included.add(finisher)
  }
  const remaining = scorers.filter(p=>!included.has(p))
  const singles = remaining.filter(p=>p.goals.length===1).map(p=>p.label)
  if (singles.length) attack.push(list(singles) + (singles.length === 1 ? ' was' : ' were') + ' also on the scoresheet.')
  for (const p of remaining.filter(p=>p.goals.length>1)) attack.push(p.label + ' ' + goals(p.goals.length) + '.')
  const creators = helpers.filter(p=>p.assists.length>=2)
  if (creators.length && !(creators.length === 1 && combination) && creators.every(p=>p.assists.length===creators[0].assists.length)) {
    attack.push(list(creators.map(p=>p.label)) + ' finished with ' + numberWord(creators[0].assists.length) + ' assists' + (creators.length>1 ? ' each.' : '.'))
  }
  lines.push(attack.join(' '))
  const late = plays.at(-1).event
  if (timed && late.team_side === 'opponent' && !late.is_own_goal && !late.is_penalty_goal) {
    const freeKick = /^\s*(?:direct\s+)?free[ -]?kick[.!]?\s*$/i.test(late.notes || '')
    const mark = added(late) ? ' in stoppage time' : ' in the ' + ordinal(late.minute) + ' minute'
    lines.push(shortOpponent + (theirs === 1 ? ' scored their only goal' : ' scored the final goal') + (freeKick ? ' from a free kick' : '') + mark + '.' +
      (freeKick && halves && half && late.minute > half * 1.5 ? ' We can take that into training and work on defending late set pieces.' : ''))
  }
  return [header,...lines,observations,award,form].filter(Boolean).join('\n\n')
}

// Each entry is one player, identified before applying the club's name policy.
// Group identical contributions and combine shorter credits into a sentence.
export function socialContributions(people, total, partner) {
  const groups = new Map()
  for (const person of people) {
    const { goals, assists } = person
    if (!goals && !assists) continue
    const key = person.paired ? 'pair' : goals + '/' + assists
    if (!groups.has(key)) groups.set(key, {goals,assists,names:[],paired:person.paired})
    groups.get(key).names.push(person.name)
  }
  const lines = []
  let joinNext = false
  const sorted = [...groups.values()].sort((a,b) => b.goals - a.goals || b.assists - a.assists)
  for (const {goals,assists,names,paired} of sorted) {
    const many = names.length > 1
    const who = list(names)
    let words = scoringPhrase(goals)
    if (goals && assists) {
      if (goals === 1 && assists === 1) words = 'scored one and set up another'
      else if (goals > 3 && assists === 1) words = 'hit ' + numberWord(goals) + ' and set up another'
      else words = 'contributed ' + numberWord(goals) + (goals === 1 ? ' goal' : ' goals') +
        ' and ' + (assists === 1 ? 'an assist' : numberWord(assists) + ' assists')
    } else if (!goals) {
      words = assists === total && total > 1 ? 'set up all ' + numberWord(total)
        : assists === 1 ? 'provided an assist' : 'supplied ' + numberWord(assists) + ' assists'
    } else if (goals > 3) words = 'hit ' + numberWord(goals)
    if (paired) {
      const count = partner.assists.length
      const extent = count === goals ? (count === 2 ? 'both goals' : 'all ' + numberWord(count)) :
        numberWord(count) + ' of the ' + numberWord(goals)
      lines.push(who + ' ' + words + '. ' + partner.label + ' set up ' + extent + '.')
      joinNext = false
    } else if (joinNext && goals) {
      const link = !assists && goals === 1 ? ', with ' + who + ' also on target' :
        ', while ' + who + (many ? ' each ' : ' ') + words
      lines[lines.length-1] = lines.at(-1).slice(0,-1) + link + '.'
      joinNext = false
    } else {
      lines.push(who + (many ? ' each ' : ' ') + words + '.')
      joinNext = goals > 0
    }
  }
  return lines.map((line, i) => (i ? (i % 2 ? ' ' : '\n\n') : '') + line).join('')
}

function socialCredits({ scorers, helpers }, timed, total) {
  const [star] = scorers
  const solo = scorers.length === 1 && star.goals.length === 1
  if (solo && star.goals[0].helper && star.goals[0].helper !== star && !star.goals[0].event.is_penalty_goal) {
    const { helper, event } = star.goals[0]
    return helper.label + ' set up ' + star.label + (timed ? ' in the ' + ordinal(event.minute) + ' minute.' : '.')
  }
  if (solo && !helpers.some(p => p !== star && p.assists.some(a => !a.event.is_penalty_goal))) {
    const event = star.goals[0].event
    return star.label + (event.is_penalty_goal ? ' scored from the spot' : ' scored') +
      (timed ? ' in the ' + ordinal(event.minute) + ' minute.' : '.')
  }
  const leadingPair = star && helpers.find(p => p !== star && !p.goals.length &&
    p.assists.length > 1 && p.assists.every(play => play.scorer === star && !play.event.is_penalty_goal))
  const people = []
  for (const person of new Set([...scorers, ...helpers])) {
    if (person === leadingPair) continue
    const assists = person.assists.filter(play => !play.event.is_penalty_goal && play.scorer !== person).length
    people.push({name:person.label,goals:person.goals.length,assists,paired:person === star && Boolean(leadingPair)})
  }
  return socialContributions(people, total, leadingPair)
}

function matchStory({ facts, match, goals, team, club, previous, display, observations, awards, plan, parents, social }) {
  const away = match.home_away === 'away'
  const us = club?.name || team.name
  const them = match.opponent || 'the opposition'
  const score = (a,b) => (away ? [b,a] : [a,b]).join('-')
  const { ours, theirs } = facts
  const fixture = [away ? them : us, score(ours,theirs), away ? us : them].join(' ')
  const competition = ({cup:'Cup', league:'League', friendly:'Friendly', tournament:'Tournament'})[match.fixture_type]
  const header = [fixture, [team.name !== us ? team.name : '', stamp(match.match_date), competition].filter(Boolean).join(' | ')].filter(Boolean).join('\n')
  const win = ours > theirs
  const result = Math.max(ours,theirs) + '-' + Math.min(ours,theirs)
  const place = away ? ' away to ' : ' at home to '
  const events = facts.goals.length ? goals.filter(g => g.event_type === 'goal' && g.event_status !== 'voided') : []
  const half = Math.floor(match.match_duration_minutes / 2)
  const added = g => Number.isSafeInteger(g.stoppage_minute) && g.stoppage_minute > 0 ? g.stoppage_minute : 0
  const time = g => g.minute + (added(g) ? '+' + added(g) : '')
  const clock = events.length > 0 && events.every((g,i) => Number.isInteger(g.minute) && g.minute > 0 &&
    (!i || g.minute > events[i-1].minute || (g.minute === events[i-1].minute && added(g) >= added(events[i-1]))) && (!g.match_phase || (g.match_phase === 'first_half' && (!half || g.minute <= half))
      || (g.match_phase === 'second_half' && (!half || g.minute > half))))
  const timed = clock && events.every((g,i) => !i || time(g) !== time(events[i-1]))
  const phases = clock && events.every(g => ['first_half','second_half'].includes(g.match_phase)) &&
    events.every((g,i) => !i || g.match_phase !== 'first_half' || events[i-1].match_phase !== 'second_half')
  const halves = timed && phases
  const name = (g,field) => g.team_side === 'club' && !g.is_own_goal && g[field]?.trim() ? display(g[field]) : ''
  const roster = performers(events, display)
  const credited = roster.plays.filter(p => p.scorer).length
  const competitive = g => ['league','cup'].includes(g.fixture_type)
  const won = g => {
    const [a,b] = scores(g)
    return !g.shootout_winner && Number.isInteger(a) && Number.isInteger(b) && a > b
  }
  const league = previous.filter(g => g.fixture_type === 'league')
  const cup = previous.filter(g => g.fixture_type === 'cup')
  const prior = previous.filter(competitive)
  const firstLoss = competitive(match) && ours < theirs && prior.length && prior.every(won) && previous.every(g => g.fixture_type || won(g))
  const shortClub = us.replace(/\s+(?:fc|afc)$/i, '') || us
  const shortOpponent = them.replace(/\s+(?:fc|afc)(?:\s+academy)?$/i, '') || them
  const award = awards.length ? (parents ? 'Parents’ ' : '') + 'Player of the Match' + (awards.length > 1 ? ' (joint winners)' : '') + ': ' + list(awards.map(display)) : ''
  const record = win && competitive(match) && league.length && cup.length && prior.every(won) ? {
    total: prior.length+1, league: league.length + Number(match.fixture_type==='league'), cup: cup.length + Number(match.fixture_type==='cup'),
  } : null
  const perfect = record ? shortClub + ' have now won all ' + numberWord(record.total) + ' league and cup games this season, ' +
    numberWord(record.league) + ' in the league and ' + numberWord(record.cup) + ' in the cup.' : ''
  if (social) {
    const form = record ? capital(numberWord(record.total)) + ' wins from ' + numberWord(record.total) + ' in league and cup!' : ''
    const credits = socialCredits(roster, timed && !events.some(added), ours)
    const post = [form, header, social, credits, award].filter(Boolean).join('\n\n')
    if (post.length <= 2000) return post
    // Never slice through a child's name or a sentence.
    return [header, social, award].filter(Boolean).join('\n\n')
  }
  const bigWin = ours >= 4 && ours-theirs >= 3
  const solo = roster.scorers.length === 1 && credited === ours && ours >= 2
  if (win && credited && (bigWin || (solo && theirs === 0 && (!timed || ours >= 3 || roster.helpers[0]?.assists.length === ours)))) {
    const form = perfect || (facts.unbeaten ? shortClub + ' are now unbeaten in ' + facts.unbeaten + ' matches this season.' : '')
    const details = {...roster, shortClub, shortOpponent, ours, theirs, half, halves, timed, added, header, observations, award, form}
    const feature = !timed || solo || credited !== ours || roster.scorers[0].goals.length >= 4 || events.some(g => g.is_own_goal || g.is_penalty_goal)
      ? highlights({...details, clock, phases, record, away})
      : performanceStory(details)
    if (feature.length <= 2400) return feature
  }
  const onlyGoal = ours === 1 && theirs === 0 && credited === 1
  const lead = firstLoss ? us + ' suffered their first competitive defeat of the season, losing ' + result + place + them
    : us + (win ? ' won ' + result : ours === theirs ? ' drew ' + result : ' lost ' + result) + place + them
  const cupRun = match.fixture_type === 'cup' && ours < theirs && cup.length >= 2 && cup.every(won)
    ? 'After ' + numberWord(cup.length) + ' straight cup wins, ' : ''
  const paragraphs = onlyGoal
    ? ['A clean sheet ' + (away ? 'on the road' : 'at home') + ' for ' + shortClub + '!', header]
    : [header, cupRun + lead + '.']
  let a = 0, b = 0
  const first = [], second = []
  const tallies = new Map()
  if (timed && (!onlyGoal || phases)) {
    for (let i=0; i<events.length; i++) {
      const g = events[i]
      const own = g.team_side === 'club'
      if (own) a++
      else b++
      const side = own ? us : shortOpponent
      const group = halves && g.match_phase === 'second_half' ? second : first
      const next = events[i+1]
      const run = !own && !g.is_own_goal && !g.is_penalty_goal && !added(g) && next &&
        next.team_side === g.team_side && next.match_phase === g.match_phase && !next.is_own_goal &&
        !next.is_penalty_goal && !added(next) && (!i || next.minute - g.minute <= 5) && b > a
      if (run) {
        b++
        i++
        const margin = b + '-' + a
        const hosts = away ? 'the hosts' : 'the visitors'
        const sentence = i === 1 ? side + ' went ' + margin + ' up with goals in the ' + ordinal(g.minute) + ' and ' + ordinal(next.minute) + ' minutes.'
          : 'Two goals in ' + minutes(next.minute-g.minute) + (halves && half && g.match_phase === 'second_half' && next.minute-half <= 10 ? ' just after the restart' : '') + ' put ' + hosts + ' ' + margin + ' ahead.'
        group.push(sentence)
        if (halves && group === first && events[i+1]?.match_phase === 'second_half') group.push('It was ' + score(a,b) + ' at the break.')
        continue
      }
      const scorer = name(g,'scorer_name')
      const assist = name(g,'assist_name')
      const count = scorer ? (tallies.get(g.scorer_name) || 0) + 1 : 0
      if (scorer) tallies.set(g.scorer_name,count)
      const equal = a === b
      const leads = (own ? a-b : b-a) === 1
      const winner = leads && i === events.length - 1
      const verb = onlyGoal ? 'score the only goal of the game' : !i ? (plan?.opening === 'direct' ? 'open the scoring' : 'break the deadlock')
        : equal ? 'equalise' : winner ? 'score the winner' : leads ? 'take the lead' : 'make it ' + score(a,b)
      const past = { 'score the only goal of the game':'scored the only goal of the game', 'open the scoring':'opened the scoring', 'break the deadlock':'broke the deadlock',
        'equalise':'equalised', 'score the winner':'scored the winner', 'take the lead':'took the lead' }[verb] || verb.replace('make','made')
      const after = halves && half && g.match_phase === 'second_half' && events[i-1]?.match_phase !== 'second_half' && g.minute-half <= 10
      const gap = i ? g.minute + added(g) - events[i-1].minute - added(events[i-1]) : 0
      const later = gap > 0 && gap <= 5 && g.match_phase === events[i-1].match_phase
      const when = added(g) ? 'In the ' + ordinal(added(g)) + ' minute of stoppage time, ' : after ? capital(minutes(g.minute-half)) + ' after the restart, ' : later ? 'Just ' + minutes(gap) + ' later, ' : ''
      const action = g.is_own_goal ? 'an own goal made it ' + score(a,b) + ' for ' + side
        : scorer && assist && !g.is_penalty_goal ? assist + ' set up ' + scorer + ' to ' + verb
        : (scorer || side) + ' ' + past + (g.is_penalty_goal ? ' from the penalty spot' : '')
      let line = (when ? when + action : capital(action) + ' in the ' + ordinal(g.minute) + ' minute') + '.'
      if (!g.is_own_goal && !g.is_penalty_goal) {
        if (own && scorer && a < b) {
          const finish = count === 2 ? 'score a second' : count === 3 ? 'complete a hat-trick' : 'pull one back'
          const mark = when ? '' : ' in the ' + ordinal(g.minute) + ' minute'
          const breakNext = halves && group === first && next?.match_phase === 'second_half'
          if (assist && count === 2) line = when + assist + ' set up ' + scorer + ' for a second goal' + mark + ' to make it ' + score(a,b) + '.'
          else if (assist) line = when + assist + ' set up ' + scorer + ' to ' + finish + mark + (breakNext ? '' : ' and make it ' + score(a,b)) + '.'
          else line = when + scorer + (count === 3 ? ' completed a hat-trick to make it ' : ' made it ') + score(a,b) + mark + '.'
        } else if (!own && b-a > 1 && i && events[i-1].team_side === 'club' && later && !added(g)) {
          line = when + side + ' restored a ' + numberWord(b-a) + '-goal lead at ' + score(a,b) + '.'
        }
      }
      const atBreak = halves && group === first && next?.match_phase === 'second_half'
      if (atBreak && own && a < b && scorer && assist && !g.is_penalty_goal) {
        group.push(line.slice(0,-1) + ', leaving ' + shortClub + ' ' + b + '-' + a + ' down at the break.')
        continue
      }
      if (!own && added(g) && !next && group.length && events[i-1].team_side === 'club' && b-a > 1 && !g.is_own_goal && !g.is_penalty_goal) {
        group[group.length-1] = group.at(-1).slice(0,-1) + ', but ' + side + ' had the final say with a goal ' + minutes(added(g)) + ' into stoppage time.'
        continue
      }
      group.push(line)
      if (atBreak) {
        first.push(a === b ? 'It stayed ' + score(a,b) + ' until half-time.' : (a < b ? us : shortOpponent) + ' trailed ' + Math.max(a,b) + '-' + Math.min(a,b) + ' at the break.')
      }
    }
    if (halves && !first.length) first.push('Neither side scored before the break.')
  }
  if (!timed && roster.scorers[0]?.goals.length > 1) {
    first.push(scorerHighlight(roster.scorers[0], clock, added))
  }
  if (onlyGoal && !halves && events[0].is_penalty_goal) first.push('The winner came from the penalty spot.')
  paragraphs.push(first.join(' '), second.join(' '), observations)
  const last = previous[0]
  const [lastUs,lastThem] = last ? scores(last) : []
  if (perfect) paragraphs.push(perfect)
  else if (match.fixture_type === 'cup' && league.length >= 2 && league.every(won)) {
    paragraphs.push(shortClub + ' still have a perfect league record, with ' + numberWord(league.length) + ' wins from ' + numberWord(league.length) + ' games.')
  } else if (win && last?.opponent && !last.shootout_winner && Number.isInteger(lastUs) && Number.isInteger(lastThem) && lastUs > lastThem && last.match_date !== previous[1]?.match_date) {
    const week = Date.parse(match.match_date) - Date.parse(last.match_date) === 7 * 86400000
    paragraphs.push('That makes it back-to-back wins for ' + us + ' following ' + (week ? 'last week’s ' : 'the ') + lastUs + '-' + lastThem + ' victory over ' + last.opponent + '.')
  } else if (facts.unbeaten) paragraphs.push(us + ' are now unbeaten in ' + facts.unbeaten + ' matches this season.')
  const partnership = !timed && solo && roster.helpers.length === 1 && roster.helpers[0].assists.length === ours &&
    roster.helpers[0] !== roster.scorers[0] && !events.some(g => g.is_penalty_goal)
  if (partnership || (halves && credited === ours && !events.some(g => g.is_penalty_goal && g.assist_name))) {
    return [...paragraphs, award].filter(Boolean).join('\n\n')
  }
  const total = n => n > 1 ? ' (' + n + ')' : ''
  const credits = roster.scorers.map(p => p.label + (timed && p.goals.length <= 3
    ? ' (' + p.goals.map(play => time(play.event) + '’').join(', ') + ')' : total(p.goals.length)))
  const assists = roster.helpers.map(p => p.label + total(p.assists.length))
  const summary = [credits.length ? (credited < ours ? 'Recorded goalscorers' : credited === 1 ? 'Goalscorer' : 'Goalscorers') + ': ' + credits.join(', ') : '',
    assists.length ? (assists.length === 1 && roster.helpers[0].assists.length === 1 ? 'Assist' : 'Assists') + ': ' + list(assists) : '',
    award]
  paragraphs.push(summary.filter(Boolean).join('\n'))
  return paragraphs.filter(Boolean).join('\n\n')
}

export function publication({ row, facts, team, match, goals, policy, awards = [], previous = [], club, parents = false }) {
  const hidden = policy.mode === 'hidden'
  const closing = closings[row.closing] || closings[0]
  const sorted = row.story?.key === fingerprint(facts) ? row.story.plan?.order || [] : []
  const observations = commentText(row.story) || [...new Set([...sorted, ...facts.themes.keys()])].map(i => themes[facts.themes[i]][1]).join(' ')
  // Preserve the original edit fingerprint when enriching the local timeline.
  const originalGoals = goals.map(g => {
    const event = { ...g }
    delete event.stoppage_minute
    delete event.notes
    delete event.scorer_player_id
    delete event.assist_player_id
    return event
  })
  const key = fingerprint([facts, policy.mode, team.name, match.opponent, originalGoals, awards])
  const current = row.story?.key === fingerprint(facts)
  // Never redact a generated paragraph by guessing which words might be names.
  if (hidden) return { text: ['Match day', observations, closing].filter(Boolean).join('\n\n'), key }
  const display = name => policy.mode === 'full' ? name.trim() : name.trim().split(/\s+/)[0]
  // A date alone cannot establish which of two fixtures was played first.
  const sameDay = match.match_date && previous.some(game => game.match_date === match.match_date)
  const text = matchStory({ facts: sameDay ? {...facts,unbeaten:0} : facts, previous: sameDay ? [] : previous,
    match, goals, team, club, display, observations, awards, parents, plan: current ? row.story.plan : null,
    social: current && row.status === 'ready' && savedSocial(facts, row.story) })
  return { key, text: row.edit_key === key && row.edit ? row.edit : text }
}
