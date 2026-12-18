import { supabaseAdmin } from './lib/_supabase.js'
import { getAuthenticatedPlanProfile, assertPlanFeature } from './lib/_plan-gate.js'
import { loadCoachCalendarAuthority } from './lib/_coach-calendar-authority.js'

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const reply = (status, result = {}) => Response.json(result, { status, headers: { 'Cache-Control': 'private, no-store' } })

async function notifyParents(args) {
  const { notifyPostponedFixture } = await import('./calendar-change-notifications.js')
  return notifyPostponedFixture(args)
}

export async function changeFixtureStatus(db, authority, input, notify = notifyParents) {
  const { clubId, teamId, profile } = authority
  if (!clubId || !teamId || teamId !== input.teamId || !(Number(profile?.role_rank) >= 20)) return reply(403)
  const { matchId, updatedAt, action } = input
  if (!uuid.test(matchId) || !['postpone', 'reinstate'].includes(action) || typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt))) return reply(400)
  if (input.reason != null && typeof input.reason !== 'string') return reply(400)
  const reason = action === 'postpone' ? (input.reason || '').replace(/\s+/g, ' ').trim() : ''
  if (reason.length > 240) return reply(400)
  const proposed = action === 'postpone' ? input.proposedDate || null : null
  if (proposed && (typeof proposed !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(proposed) ||
      !Number.isFinite(Date.parse(proposed)) || new Date(proposed).toISOString().slice(0,10) !== proposed ||
      proposed < new Date().toISOString().slice(0,10))) return reply(400)
  const scoped = query => query.eq('id', matchId).eq('team_id', teamId).eq('club_id', clubId)
    .eq('updated_at', updatedAt).is('deleted_at', null).is('previous_hidden_at', null)
    .is('concluded_at', null).eq('timer_status', 'not_started')
  const { data: row, error } = await scoped(db.from('match_days').select('status,request_scorer,fixture_type,match_date')).maybeSingle()
  if (error) return reply(503)
  const postpone = action === 'postpone'
  if (!row || !(postpone ? ['scheduled', 'scorer_request'].includes(row.status) : row.status === 'postponed')) return reply(409)
  if (proposed && proposed === row.match_date) return reply(400)
  if (row.fixture_type === 'tournament') {
    const linked = await db.from('coach_quick_matches').select('id').eq('club_id', clubId).eq('team_id', teamId)
      .eq('event_kind', 'fixture').eq('event_id', matchId).limit(1)
    if (linked.error) return reply(503)
    if (linked.data.length) return reply(409)
  }
  const status = postpone ? 'postponed' : row.request_scorer ? 'scorer_request' : 'scheduled'
  const result = await scoped(db.from('match_days').update({ status, proposed_match_date: proposed, postponement_reason: reason || null, updated_at: new Date().toISOString() }))
    .eq('status', row.status).select('id,status,updated_at').maybeSingle()
  if (result.error) return reply(503)
  if (!result.data) return reply(409)
  // Older Coach builds explicitly promise that families will not be contacted.
  if (input.notifyParents !== true) return reply(200, result.data)
  let notification = 'unconfirmed'
  try {
    const delivery = await notify({ matchId, teamId, clubId, actorId: profile.id, status, updatedAt: result.data.updated_at })
    if (!delivery.recipientCount) notification = 'none'
    else if (!delivery.emailFailed && !delivery.mobileFailed && !delivery.webFailed &&
      (delivery.inbox || delivery.emailSent || delivery.mobileSent || delivery.webSent)) notification = 'processed'
  } catch {
    // The status is saved. Never repeat the mutation or claim successful delivery.
    console.warn('Fixture status changed but parent delivery could not be confirmed.')
  }
  return reply(200, { ...result.data, notification, proposed_match_date: proposed, postponement_reason: reason })
}

export default async function handle(req) {
  if (req.method !== 'POST') return reply(405)
  const authorization = req.headers.get('authorization')
  if (!/^Bearer \S+$/i.test(authorization)) return reply(401)
  const input = await req.json().catch(() => null)
  if (!uuid.test(input?.teamId)) return reply(400)
  try {
    const user = await getAuthenticatedPlanProfile({ headers: { authorization } }, { teamId: input.teamId })
    assertPlanFeature(user, 'matchDay')
    const authority = await loadCoachCalendarAuthority(supabaseAdmin, user, 'team:' + input.teamId)
    if (authority.clubId !== user.clubId) return reply(403)
    return await changeFixtureStatus(supabaseAdmin, authority, input)
  } catch (error) {
    return reply([400,401,403,409].includes(error.statusCode) ? error.statusCode : 503)
  }
}
