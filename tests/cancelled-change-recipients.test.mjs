import test from 'node:test'
import assert from 'node:assert/strict'
import { getCurrentCancellationRecipients } from '../netlify/functions/lib/_cancelled-change-recipients.js'

function dbFor(tables, trainingIds = [], authorizedIds = null) {
  return {
    rpc: async (name, args) => ({ data: (name === 'get_authorized_notification_parent_links' ? authorizedIds ?? args.parent_link_ids_value : trainingIds).map(parent_link_id => ({ parent_link_id })), error: null }),
    from(name) {
      let rows = tables[name] || []
      const query = {
        select() { return query },
        is(key,value) { return query.eq(key,value) },
        maybeSingle() { return { data: rows[0] || null } },
        eq(key, value) { rows = rows.filter(row => row[key] === value); return query },
        neq(key, value) { rows = rows.filter(row => row[key] !== value); return query },
        in(key, values) { rows = rows.filter(row => values.includes(row[key])); return query },
        then(resolve) { return Promise.resolve({ data: rows, error: null }).then(resolve) },
      }
      return query
    },
  }
}

test('cancellation delivery rechecks visibility and exact invited contact after preparation', async () => {
  const links = ['parent-a', 'parent-b'].map(id => ({ id, player_id: 'player', team_id: 'team', club_id: 'club', status: 'active' }))
  const invite = { parent_link_id: 'parent-a', player_id: 'player', team_id: 'team', club_id: 'club', calendar_event_id: 'event', invite_status: 'active' }
  const tables = { parent_player_links: links, calendar_event_invites: [invite] }
  const options = { clubId: 'club', teamId: 'team', sourceId: 'event', sourceType: 'calendar', source: { event_type: 'general', parent_visible: true, parent_audience: 'involved_players' }, preparedIds: links.map(link => link.id) }
  assert.deepEqual(await getCurrentCancellationRecipients(dbFor(tables), options), ['parent-a'])
  assert.deepEqual(await getCurrentCancellationRecipients(dbFor(tables, [], []), options), [])
  invite.invite_status = 'cancelled'
  assert.deepEqual(await getCurrentCancellationRecipients(dbFor(tables), options), [])
  invite.invite_status = 'active'
  options.source.parent_visible = false
  assert.deepEqual(await getCurrentCancellationRecipients(dbFor(tables), options), [])
  options.source.parent_visible = true
  options.source.parent_audience = 'none'
  assert.deepEqual(await getCurrentCancellationRecipients(dbFor(tables), options), [])
  options.source.parent_audience = 'involved_players'
  links[0].status = 'revoked'
  assert.deepEqual(await getCurrentCancellationRecipients(dbFor(tables), options), [])
})

test('training snapshot is intersected with prepared and currently active parent links', async () => {
  const tables = { parent_player_links: [{ id: 'parent-a', player_id: 'player', team_id: 'team', club_id: 'club', status: 'active' }, { id: 'parent-b', player_id: 'player', team_id: 'team', club_id: 'club', status: 'active' }] }
  const options = { clubId: 'club', teamId: 'team', sourceId: 'event', sourceType: 'calendar', source: { event_type: 'training', cancelled_at: '2027-01-01T00:00:00Z', parent_visible: true, parent_audience: 'involved_players' }, preparedIds: ['parent-a'] }
  assert.deepEqual(await getCurrentCancellationRecipients(dbFor(tables, ['parent-a', 'parent-b']), options), ['parent-a'])
  assert.deepEqual(await getCurrentCancellationRecipients(dbFor(tables, []), options), [])
})

test('only current eligible families get the postponed fixture and reason', async () => {
  process.env.VITE_SUPABASE_URL ||= 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'fixture-test-key'
  const { notifyPostponedFixture } = await import('../netlify/functions/calendar-change-notifications.js')
  const source = { id:'match', club_id:'club', team_id:'team', parent_visible:true, parent_audience:'involved_players',
    status:'postponed', updated_at:'revision', deleted_at:null, postponement_reason:'Waterlogged pitch' }
  const links = ['a','b','c'].map(id => ({ id, player_id:'player', team_id:'team', club_id:'club', status:'active' }))
  const tables = { match_days:[source], parent_player_links:links, match_day_availability_requests:[
    {match_day_id:'match',club_id:'club',team_id:'team',recipient_type:'parent',parent_link_id:'a',player_id:'player',status:'sent'},
  ] }
  const args = { matchId:'match',teamId:'team',clubId:'club',updatedAt:'revision',actorId:'staff' }
  const sent=[]
  const run = () => notifyPostponedFixture(args,dbFor(tables,[],['a','b']),job=>sent.push(job))
  await run()
  assert.deepEqual(sent[0].parent_link_ids,['a'])
  assert.equal(sent[0].change_action,'postponed')
  assert.equal(sent[0].source_snapshot.postponement_reason,'Waterlogged pitch')
  source.parent_visible=false
  await run()
  source.parent_visible=true
  source.parent_audience='all_team_parents'
  await run()
  assert.deepEqual(sent[1].parent_link_ids,['a','b'])
  source.status='scheduled'
  await assert.rejects(run(),/changed/)
  assert.equal(sent.length,2)
  await notifyPostponedFixture({...args,status:'scheduled'},dbFor(tables),job=>sent.push(job))
  assert.equal(sent[2].change_action,'reinstated')
})
