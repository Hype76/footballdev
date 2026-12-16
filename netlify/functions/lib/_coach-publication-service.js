import { matchSubmission, needsSquad, publicationSquad } from './_social-recognition.js'
import { prepareNarrative, commentIssue } from './_social-narrative.js'
import { clearProposal, isRewrite, reviewView, rewriteSocial } from './_social-rewrites.js'
import { getCurrentFootballSeasonDateRange } from '../../../src/lib/football-season.js'
import { loadCoachCalendarAuthority } from './_coach-calendar-authority.js'
import { ageKey, awardNames, factsFor, fingerprint, generateOnce, policyFor, publication } from './_coach-publication.js'

function requireValue(ok, statusCode = 400) {
  if (!ok) throw Object.assign(new Error('Publication unavailable'), { statusCode })
}
async function read(query) {
  const { data, error } = await query
  if (error) throw error
  return data
}

export async function reserveReport(db, match, facts, key, send, submission) {
  requireValue(key, 503)
  const seed = { match_id: match.id, club_id: match.club_id, team_id: match.team_id }
  const { error } = await db.from('coach_publications').insert(seed)
  if (error?.code === '23505') return
  if (error) throw error
  const story = await generateOnce(facts, key, send, submission)
  await read(db.from('coach_publications').update(story).eq('match_id', match.id).eq('status', 'pending'))
}

export async function servePublication(db, user, input, config) {
  const { teamId, matchId, action } = input
  requireValue(typeof teamId === 'string' && typeof matchId === 'string' && /^[a-f0-9-]{36}$/i.test(matchId))
  requireValue(isRewrite(action) || ['inspect','generate','read','historical','rule','privacy','edit','closing','share','pdf','png'].includes(action))
  const { clubId, profile } = await loadCoachCalendarAuthority(db, user, 'team:' + teamId)
  const admin = profile.role === 'admin' && Number(profile.role_rank) >= 90
  const scoped = query => query.eq('club_id', clubId).eq('team_id', teamId)
  const [team, match, club] = await Promise.all([
    read(db.from('teams').select('id,name,age_group').eq('id', teamId).eq('club_id', clubId).single()),
    read(scoped(db.from('match_days').select('id,team_id,club_id,match_date,fixture_type,match_duration_minutes,extra_time_half_minutes,home_away,home_score,away_score,opponent,concluded_at,concluded_by,normal_time_home_score,normal_time_away_score,extra_time_home_score,extra_time_away_score,home_shootout_score,away_shootout_score,shootout_winner,motm_poll_id'))
      .eq('id', matchId).is('deleted_at', null).eq('status', 'full_time').single()),
    read(db.from('clubs').select('name').eq('id',clubId).single()),
  ])
  requireValue(match?.concluded_at && team, 409)
  const age = ageKey(team.age_group)
  const scopes = { team: 'team:' + teamId, age: 'age:' + age, club: 'club' }
  if (action === 'rule') {
    requireValue(admin && Object.hasOwn(scopes, input.scope), 403)
    requireValue((input.scope === 'club' ? ['first','full','hidden'] : ['inherit','hidden']).includes(input.setting))
    await read(db.from('coach_publication_rules').upsert({ club_id: clubId, scope: scopes[input.scope], setting: input.setting }))
  }
  const getRow = () => read(scoped(db.from('coach_publications').select('*')).eq('match_id', matchId).maybeSingle())
  let row = await getRow()
  const auto = profile.id === match.concluded_by && Date.parse(match.concluded_at) >= Date.parse(config.since)
  if (!row && action === 'inspect') return { status: auto ? 'new' : 'historical' }
  if (!row && !['historical','generate'].includes(action) && !(action === 'read' && auto)) return { status: 'historical' }
  // Every first creation uses the same writer. Older clients can request
  // the initial draft via read or historical, without submitting comments.
  const writing = !row || action==='regenerate'
  const comments = writing && ['generate','regenerate'].includes(action) ? input.comments : undefined
  const { startDate } = getCurrentFootballSeasonDateRange(new Date(match.match_date + 'T12:00:00Z'))
  const [events, report, previous, poll, squad] = await Promise.all([
    read(scoped(db.from('match_day_events').select('event_type,event_status,minute,stoppage_minute,team_side,scorer_name,assist_name,is_own_goal,is_penalty_goal,match_phase,scorer_player_id,assist_player_id,notes'))
      .eq('match_day_id', matchId).neq('event_status','voided').is('voided_at',null)
      .order('minute').order('stoppage_minute',{nullsFirst:true}).order('id')),
    read(scoped(db.from('match_day_final_reports').select('staff_notes')).eq('match_day_id', matchId).maybeSingle()),
    read(scoped(db.from('match_days').select('match_date,fixture_type,opponent,home_away,home_score,away_score,shootout_winner'))
      .eq('status','full_time').is('deleted_at',null).not('concluded_at','is',null)
      .gte('match_date',startDate).lte('match_date',match.match_date).neq('id',matchId).order('match_date',{ ascending:false })),
    match.motm_poll_id ? read(scoped(db.from('polls').select('status,audience,options,poll_votes(option_id)'))
      .eq('id',match.motm_poll_id).eq('status','closed').eq('poll_type','awards').maybeSingle()) : null,
    needsSquad(comments,row?.story) ? publicationSquad(db,scoped,clubId,matchId) : [],
  ])
  const goals=events.filter(event=>event.event_type==='goal')
  const changes=events.filter(event=>event.event_type==='substitution' || event.event_type==='water_break')
  const awards = awardNames(poll)
  // Keep the existing model and saved-edit fingerprint based on earlier dates.
  const facts = factsFor(match, goals, report?.staff_notes || '', previous.filter(game => game.match_date < match.match_date))
  const prior=action==='regenerate' && row?.story?.key===fingerprint(facts) ? row.story : undefined
  const beta=writing && input.testPreview===true
  const before=beta ? await read(db.from('coach_publication_rules').select('scope,setting').eq('club_id',clubId)) : []
  const direct=beta && policyFor(before,team,row?.hidden).mode!=='hidden'
  const intake=writing ? matchSubmission(comments,{squad,opponent:match.opponent,staffNotes:report?.staff_notes,previous:prior}) : undefined
  const submission=intake && prepareNarrative(intake,comments,{
    direct,changes,facts,match,goals,squad,team,club,previous,awards,parents:poll?.audience==='parents',staffNotes:report?.staff_notes,
  },prior)
  if (submission && config.trace) submission.trace=config.trace
  const clarify=input.testPreview===true && submission?.needsDetail
  if (clarify && !row && direct) return {status:'clarify',commentIssue,captureAllowed:true}
  if (!row) {
    await reserveReport(db, match, facts, config.key, config.send, submission)
    row = await getRow()
  }
  requireValue(row, 409)
  if (row.status === 'pending' && Date.now() - Date.parse(row.started_at) < 60000) return { status: 'pending' }
  const rules = await read(db.from('coach_publication_rules').select('scope,setting').eq('club_id',clubId).in('scope',Object.values(scopes)))
  const makeView = value => {
    const policy = policyFor(rules, team, value.hidden)
    const { key, text, stale } = publication({ row: value, facts, team, match, goals, changes, policy, awards, previous, club, squad, staffNotes: report?.staff_notes, parents: poll?.audience === 'parents' })
    const version = fingerprint([key, text, value.revision, policy])
    return { status: !stale && value.status === 'ready' && value.story?.key === fingerprint(facts) ? 'ready' : 'fallback',
      policy, hidden: value.hidden, text, version, admin, age, closing: value.closing ?? 0 }
  }
  const view = reviewView(row,makeView)
  if (['read','inspect','generate','rule','historical'].includes(action)) return view
  requireValue(input.version === view.version, 409)
  if (clarify && action==='regenerate' && view.policy.mode!=='hidden' && !view.writing && !view.suggestion && view.remaining>0) {
    return {...view,commentIssue,captureAllowed:true}
  }
  if (['share','pdf','png'].includes(action)) return view
  const save = async (before,patch) => {
    const updated = await read(scoped(db.from('coach_publications').update({...patch,revision:before.revision+1}))
      .eq('match_id',matchId).eq('revision',before.revision).eq('status',before.status).select().maybeSingle())
    requireValue(updated,409)
    return updated
  }
  if (isRewrite(action)) {
    const result = await rewriteSocial({row,view,action,render:makeView,save,facts,config,submission})
    if (action!=='regenerate') return result
    // Recheck permissions and current facts after the external request.
    const latest = await servePublication(db,user,{teamId,matchId,action:'inspect'},config)
    return result.unchanged ? {...latest,unchanged:true} : latest
  }
  requireValue(!view.writing,409)
  const patch = {story:clearProposal(row.story)}
  if (action === 'privacy') {
    requireValue(typeof input.hidden === 'boolean' && !view.policy.locked)
    Object.assign(patch, { hidden: input.hidden, edit: null, edit_key: null })
  } else if (action === 'closing') {
    requireValue(view.policy.mode === 'hidden' && [0,1,2].includes(input.closing))
    patch.closing = input.closing
  } else {
    requireValue(view.policy.mode !== 'hidden' && typeof input.text === 'string' && input.text.trim() && input.text.length <= 2400)
    patch.edit = input.text.trim()
    patch.edit_key = publication({ row, facts, team, match, goals, policy: view.policy, awards }).key
  }
  return reviewView(await save(row,patch),makeView)
}
