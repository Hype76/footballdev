import { resolveTeamNotificationDisplayName } from '../../../src/lib/team-notification-display.js'
import { loadCoachCalendarAuthority } from './_coach-calendar-authority.js'
import { commentText } from './_social-comments.js'
import { matchSubmission, needsSquad, publicationSquad } from './_social-recognition.js'
import { matchContext, prepareNarrative, savedArticle, commentIssue } from './_social-narrative.js'
import { clearProposal, isRewrite, reviewView, rewriteSocial } from './_social-rewrites.js'
import { ageKey, policyFor, closings, combineStory, fingerprint, generateOnce, numberWord, savedSocial, scoringPhrase, socialContributions, socialMatchPlay } from './_coach-publication.js'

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
  const story = await generateOnce(facts,key,send,submission)
  await read(db.from('coach_quick_publications').update(story).eq('session_id', session.id).eq('status', 'pending'))
}

// Group credits by player ID before applying first names. A long game should
// read as a story, not repeat a scorer and an assist for every goal.
function quickHighlights(game, display, direct, social, stats, variant) {
  const ours = game.goals.filter(goal => goal.side === 'us')
  if (ours.length === 1) {
    const [goal] = ours
    const name = display(goal.scorerId), helper = display(goal.assistId)
    const minute = Math.floor(goal.elapsedMs / 60000)
    if (name || helper) return [name || 'Goal', minute > 0 ? '(' + minute + "')" : '', helper ? 'assisted by ' + helper : ''].filter(Boolean).join(' ')
  }
  if (!ours.length) return ''
  if (stats && ours.length===2 && ours[0].scorerId && ours[0].scorerId===ours[1].scorerId &&
    display(ours[0].scorerId) && stats.goals.every((goal,i,all)=>goal.minute>0 && (!i || all[i-1].minute<goal.minute))) {
    const scorer={label:display(ours[0].scorerId)}
    const helpers=new Map()
    scorer.goals=ours.map(goal=>{
      const id=goal.assistId
      if (id!==goal.scorerId && display(id)) helpers.set(id,helpers.get(id) || {label:display(id)})
      return {event:goal,helper:helpers.get(id)}
    })
    const play=socialMatchPlay({facts:{ours:2,theirs:stats.score[1],goals:stats.goals},roster:{scorers:[scorer]},timed:true,opponent:game.opponent,variant})
    if (play) return play
  }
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

function quickFixture(session,team,facts,names,squad) {
  const game=session.state.games[0]
  return {facts,team,squad,teamLabel:resolveTeamNotificationDisplayName(team),match:{opponent:game.opponent},goals:game.goals.map((g,i)=>({
    event_type:'goal',team_side:g.side==='us'?'club':'opponent',minute:facts.goals[i].minute,
    scorer_name:names[g.scorerId],scorer_player_id:g.scorerId,
    assist_name:names[g.assistId],assist_player_id:g.assistId,
  }))}
}

export function quickPublication({ row, session, team, facts, names, squad=[] }) {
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
  const article=current && row.story.article && facts.mode==='match' && savedArticle(row.story,matchContext({
    ...quickFixture(session,team,facts,names,squad),direct:row.story.edition===3,recognition:row.story.recognition,cast:row.story.cast,
  }),name=>name.trim().split(/\s+/)[0])
  if (article) {
    const header=[us,facts.games[0].score.join(' - '),session.state.games[0].opponent].filter(Boolean).join(' ')
    const pens=facts.games[0].penalties
    const result=pens ? header+'\nPenalties '+pens.join(' - ') : header
    return {key,policy,text:row.edit_key===key && row.edit ? row.edit : result+'\n\n'+article}
  }
  const social = current && (row.status==='ready'||row.story?.writer) && savedSocial(facts,row.story,{
    opponent:facts.mode==='match'?session.state.games[0].opponent:'the opposition',
    names:Object.fromEntries(squad.map(p=>[p.id,p.player_name.trim().split(/\s+/)[0]])),
  })
  const results = session.state.games.map((game, index) => {
    const numeric = facts.games[index]
    const title = [facts.mode === 'tournament' ? 'Game ' + (index + 1) + (game.label ? ' (' + game.label + ')' : '') + ':' : '',
      us, numeric.score.join(' - '), game.opponent].filter(Boolean).join(' ')
    const highlights = quickHighlights(game,display,plan?.opening === 'direct',social,
      social && row.story?.writer && !numeric.penalties ? numeric : null,row.story?.variant)
    const details = [highlights, numeric.penalties ? 'Penalties: ' + numeric.penalties.join(' - ') : ''].filter(Boolean).join('\n')
    return [title, details].filter(Boolean).join('\n')
  })
  const wins = facts.games.filter(g => g.score[0] > g.score[1]).length
  const body = facts.mode === 'tournament' && facts.games.length > 1
    ? us + ' scored ' + facts.ours + (facts.ours === 1 ? ' goal' : ' goals') + ' across ' + facts.games.length + ' games' +
      (wins && !facts.games.some(g => g.penalties) ? ', winning ' + wins : '') + '.' : ''
  const text = social ? combineStory(social,results.join('\n\n')) :
    [facts.mode === 'tournament' ? 'Tournament report' : 'Match report', body, observation, ...results].filter(Boolean).join('\n\n')
  return { key, policy, text: row.edit_key === key && row.edit ? row.edit : text, ...(row.story?.article && {stale:true}) }
}

export async function serveQuickPublication(db, user, input, config) {
  const { teamId, sessionId, action } = input
  check(uuid(teamId) && uuid(sessionId) && (isRewrite(action) || ['inspect','generate','read','historical','edit','closing','share','pdf','png'].includes(action)))
  const { clubId, profile } = await loadCoachCalendarAuthority(db, user, 'team:' + teamId)
  check(clubId === user.clubId && Number(profile.role_rank) >= 20, 403)
  const scoped = query => query.eq('club_id', clubId).eq('team_id', teamId)
  const [team, session] = await Promise.all([
    read(db.from('teams').select('id,name,age_group,notification_display_name,tv_public_announcements').eq('id', teamId).eq('club_id', clubId).single()),
    read(scoped(db.from('coach_quick_matches').select('*')).eq('id', sessionId).maybeSingle()),
  ])
  check(team && session, 403)
  const facts = quickReportFacts(session.state)
  const getRow = () => read(scoped(db.from('coach_quick_publications').select('*')).eq('session_id',sessionId).maybeSingle())
  const row = await getRow()
  const auto = Date.parse(session.updated_at) >= Date.parse(config.since)
  if (!row && action === 'inspect') return { status: auto ? 'new' : 'historical' }
  if (!row && !['historical','generate'].includes(action) && !(action === 'read' && auto)) return { status: 'historical' }
  const scopes = ['club','team:'+teamId,'age:'+ageKey(team.age_group)]
  const rules = await read(db.from('coach_publication_rules').select('scope,setting').eq('club_id',clubId).in('scope',scopes))
  const hidden = policyFor(rules,team,false).locked || team.tv_public_announcements===false
  // A Quick Match can be more restrictive than the club's social settings.
  // Keep its existing first-name maximum even when full names are allowed.
  const publicTeam = hidden ? {...team,tv_public_announcements:false} : team
  // Every first creation uses the same writer. Older clients can request
  // the initial draft via read or historical, without submitting comments.
  const writing = !row || action==='regenerate'
  const comments = writing && ['generate','regenerate'].includes(action) ? input.comments : undefined
  const squad = !hidden && needsSquad(comments,row?.story)
    ? await publicationSquad(db,scoped,clubId) : []
  const ids = [...new Set(session.state.games.flatMap(game => game.goals.flatMap(goal => [goal.scorerId,goal.assistId])).filter(Boolean))]
  const players = ids.length && !hidden
    ? await read(db.from('players').select('id,player_name').eq('club_id',clubId).in('id',ids)) : []
  const names = Object.fromEntries(players.map(player => [player.id,player.player_name]))
  const prior=action==='regenerate' && row?.story?.key===fingerprint(facts) ? row.story : undefined
  const intake = writing ? matchSubmission(comments,{squad,
    opponent:facts.mode==='match'?session.state.games[0].opponent:undefined,previous:prior}) : undefined
  const submission=intake && !hidden && facts.mode==='match' && (!facts.games[0].penalties || facts.ours===facts.theirs)
    ? prepareNarrative(intake,comments,{...quickFixture(session,team,facts,names,squad),direct:input.testPreview===true},prior) : intake
  if (submission && config.trace) submission.trace=config.trace
  const noDetails=submission?.needsDetail ?? (comments?.trim() && !intake.details.length &&
    !intake.recognition?.opposition && !intake.recognition?.players?.length)
  const clarify=input.testPreview===true && !hidden && noDetails
  if (clarify && !row) return {status:'clarify',commentIssue,captureAllowed:true}
  if (!row) {
    await reserveQuickReport(db, session, facts, config.key, config.send, submission)
    // Re-read team, policy and squad before displaying the new draft.
    return serveQuickPublication(db,user,{teamId,sessionId,action:'inspect'},config)
  }
  check(row, 409)
  if (row.status === 'pending' && Date.now() - Date.parse(row.started_at) < 60000) return { status: 'pending' }
  const makeView = value => {
    const { key, policy, text, stale } = quickPublication({ row: value, session, team:publicTeam, facts, names, squad })
    return { status: !stale && value.status === 'ready' && value.story?.key === fingerprint(facts) ? 'ready' : 'fallback',
      policy, text, version: fingerprint([key,text,value.revision]), closing: value.closing ?? 0 }
  }
  const view = reviewView(row,makeView)
  if (['read','inspect','generate','historical'].includes(action)) return view
  check(view.version === input.version, 409)
  if (clarify && action==='regenerate' && view.policy.mode!=='hidden' && !view.writing && !view.suggestion && view.remaining>0) {
    return {...view,commentIssue,captureAllowed:true}
  }
  if (['share','pdf','png'].includes(action)) return view
  const save = async (before,patch) => {
    const saved = await read(scoped(db.from('coach_quick_publications').update({...patch,revision:before.revision+1}))
      .eq('session_id',sessionId).eq('revision',before.revision).eq('status',before.status).select('*').maybeSingle())
    check(saved,409)
    return saved
  }
  if (isRewrite(action)) {
    const result = await rewriteSocial({row,view,action,render:makeView,save,facts,config,submission})
    if (action!=='regenerate') return result
    const latest = await serveQuickPublication(db,user,{teamId,sessionId,action:'inspect'},config)
    return result.unchanged ? {...latest,unchanged:true} : latest
  }
  check(!view.writing,409)
  const patch = {story:clearProposal(row.story)}
  if (action === 'closing') {
    check(view.policy.locked && [0,1,2].includes(input.closing))
    patch.closing = input.closing
  } else {
    check(!view.policy.locked && typeof input.text === 'string' && input.text.trim() && input.text.length <= 12000)
    patch.edit = input.text.trim()
    patch.edit_key = quickPublication({ row, session, team:publicTeam, facts, names, squad }).key
  }
  return reviewView(await save(row,patch),makeView)
}
