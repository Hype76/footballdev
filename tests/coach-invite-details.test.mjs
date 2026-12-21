import assert from 'node:assert/strict'
import test from 'node:test'

process.env.VITE_SUPABASE_URL = 'https://fixture.supabase.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture'
const { deliverInviteReply } = await import('../netlify/functions/send-coach-mobile-push.js')

async function reply(kind, answer, overrides = {}) {
  const scope = { club_id: 'club', team_id: 'team' }
  const job = { ...scope, kind, answer, response_id: 'response', installation_id: 'device', auth_user_id: 'coach' }
  const row = { ...scope, id: 'response', player_id: 'player', status: answer }
  const tables = {
    coach_mobile_push_installations: { ...job, user_profile_id: 'coach', status: 'active', enabled: true, detail_level: 'minimal' },
    mobile_notification_preferences: { app: 'coach', auth_user_id: 'coach', invite_replies: true },
    users: { id: 'coach', club_id: 'club', role: 'coach', role_rank: 30, status: 'active' },
    user_club_memberships: { auth_user_id: 'coach', club_id: 'club', role: 'coach', role_rank: 30 },
    clubs: { id: 'club' },
    teams: { id: 'team', club_id: 'club' },
    team_staff: { id: 'staff', team_id: 'team', user_id: 'coach', role_rank: 30 },
    match_day_player_availability: { ...row, match_day_id: 'match', selected_by_request_id: 'request' },
    training_availability_responses: { ...row, calendar_event_id: 'training', response_source: 'parent' },
    calendar_events: { ...scope, id: 'training', event_type: 'training', title: 'Training', starts_at: '2026-12-24T10:00:00Z' },
    match_days: { ...scope, id: 'match', opponent: 'Rovers' },
    players: { ...scope, id: 'player', player_name: 'Alex Test', status: 'active', archived_at: null },
    ...overrides,
  }
  const sent = [], saved = []
  const client = { from(table) {
    let data = [tables[table]].filter(Boolean)
    return {
      select() { return this },
      eq(key, value) { data = data.filter(item => item[key] === value); return this },
      is(key, value) { return this.eq(key, value) },
      neq(key, value) { data = data.filter(item => item[key] !== value); return this },
      maybeSingle() { return { data: data[0] } },
      then(resolve) { resolve({ data }) },
      insert(items) { saved.push(...items); return {} },
    }
  } }
  await deliverInviteReply(job, client, messages => { sent.push(...messages); return { sent: 1 } })
  return { sent, saved }
}

test('Coach push and inbox both identify the player and event for opted-in replies', async () => {
  for (const [kind, answer, title, body] of [
    ['training', 'available', 'Training attendance confirmed', 'Alex Test will be attending Thursday training.'],
    ['match', 'unavailable', 'Match invite declined', 'Alex Test will not be attending Match v Rovers.'],
  ]) {
    const { sent, saved } = await reply(kind, answer)
    for (const items of [sent, saved]) {
      assert.equal(items.length, 1)
      assert.equal(items[0].title, title)
      assert.equal(items[0].body, body)
      assert.equal(items[0].data.targetId, kind)
    }
  }
})

test('skip replies after opt-out, staff removal or player transfer', async () => {
  for (const overrides of [{ mobile_notification_preferences: null }, { team_staff: null },
    { players: { id: 'player', club_id: 'club', team_id: 'other', status: 'active', archived_at: null } }]) {
    assert.deepEqual(await reply('match', 'available', overrides), { sent: [], saved: [] })
  }
})
