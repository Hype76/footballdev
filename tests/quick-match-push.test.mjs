import assert from 'node:assert/strict'
import test from 'node:test'
import { sendQuickMatchPush } from '../netlify/functions/lib/_quick-match-push.js'
import { resolveParentNotificationOpen } from '../apps/mobile-core/src/parentNotificationsCore.js'

const sessionId = '00000000-0000-4000-8000-000000000001'
const commandId = '00000000-0000-4000-8000-000000000002'
const eventId = '00000000-0000-4000-8000-000000000003'
function fixture() {
  const rows = {
    clubs: [{ id: 'club', status: 'active' }],
    teams: [{ id: 'team', club_id: 'club', status: 'active', archived_at: null }],
    player_team_memberships: [{ player_id: 'player', club_id: 'club', team_id: 'team', status: 'active', ended_at: null }],
    parent_player_links: [{ id: 'link', auth_user_id: 'parent', player_id: 'player', club_id: 'club', team_id: 'team', status: 'active' }],
    parent_mobile_push_installations: [{ installation_id: 'install', auth_user_id: 'parent', parent_link_id: 'link',
      expo_push_token: 'ExpoPushToken[parent]', status: 'active', enabled: true, detail_level: 'minimal' }],
    players: [], parent_communication_preferences: [], mobile_notification_preferences: [], parent_mobile_notification_events: [], users: [],
    match_days: [{ id: eventId, club_id: 'club', team_id: 'team', parent_visible: true, parent_audience: 'all_team_parents', match_date: '2026-12-14' }],
    calendar_events: [{ id: eventId, club_id: 'club', team_id: 'team', parent_visible: true, parent_audience: 'involved_players',
      starts_at: '2026-12-14T18:00:00Z', ends_at: '2026-12-14T19:00:00Z', recurrence_frequency: 'none' }],
    event_player_occurrence_exclusions: [],
    calendar_event_invites: [], match_day_availability_requests: [], match_day_player_squad_decisions: [],
  }
  let eligible = [{ parent_link_id: 'link' }]
  let parentAccess = true
  let onClaim = () => {}
  const failures = new Set()
  const calls = []
  const db = {
    from(table) {
      const filters = []
      let mutation
      let single = false
      return {
        select() { return this },
        eq(key, value) { filters.push(row => row[key] === value); return this },
        neq(key, value) { filters.push(row => row[key] !== value); return this },
        in(key, values) { filters.push(row => values.includes(row[key])); return this },
        is(key, value) { filters.push(row => (row[key] ?? null) === value); return this },
        maybeSingle() { single = true; return this },
        upsert(row, options) { mutation = { row, options }; return this },
        update(row) { mutation = { update: row }; return this },
        then(resolve, reject) {
          return Promise.resolve().then(() => {
            calls.push(table)
            if (failures.has(table)) return { data: null, error: new Error('Database failed') }
            let selected = (rows[table] || []).filter(row => filters.every(filter => filter(row)))
            if (mutation?.row) {
              assert.equal(mutation.options.onConflict, 'dedupe_key')
              assert.equal(mutation.options.ignoreDuplicates, true)
              const duplicate = rows[table].some(row => row.dedupe_key === mutation.row.dedupe_key)
              selected = duplicate ? [] : [{ ...mutation.row, id: rows[table].length + 1 }]
              rows[table].push(...selected)
              if (selected.length) onClaim()
            } else if (mutation?.update) {
              for (const row of selected) Object.assign(row, mutation.update)
            }
            return { data: single ? selected[0] || null : selected, error: null }
          }).then(resolve, reject)
        },
      }
    },
    async rpc(name, args) {
      if (name === 'can_use_plan_feature') {
        assert.deepEqual(args, { target_club_id: 'club', feature_name: 'parentPortal' })
        return { data: parentAccess, error: null }
      }
      assert.equal(name, 'event_player_eligible_recipients')
      assert.deepEqual(args, { club_id_value: 'club', team_id_value: 'team', player_ids_value: [...new Set(rows.player_team_memberships.filter(row => row.status === 'active' && !row.ended_at).map(row => row.player_id))] })
      calls.push(name)
      return { data: eligible, error: failures.has(name) ? new Error('Authority failed') : null }
    },
  }
  const args = { db, team: { id: 'team', club_id: 'club', name: 'Test FC' },
    command: { id: commandId, type: 'goal' }, session: { id: sessionId, club_id: 'club', team_id: 'team', event_id: null, event_kind: null, occurrence_date: '2026-12-14',
      state: { mode: 'match', status: 'active', games: [{ opponent: 'Visitors', phase: 'second_half',
        goals: [{ id: commandId, elapsedMs: 125000, side: 'us', scorerId: 'private-scorer', assistId: 'private-assist' }, { id: 'g2', side: 'opposition' }],
        kicks: [{ side: 'us', scored: true }] }] } } }
  return { args, rows, failures, calls, setEligible(value) { eligible = value }, setParentAccess(value) { parentAccess = value },
    onClaim(callback) { onClaim = callback } }
}

async function capture(run, result = { data: [{ status: 'ok' }] }) {
  const messages = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://exp.host/--/api/v2/push/send')
    messages.push(...JSON.parse(options.body))
    return { ok: true, json: async () => result }
  }
  try { await run(messages) } finally { globalThis.fetch = original }
}

function recurringCalendar(context, date = '2026-12-21', audience = 'involved_players') {
  context.args.session.event_id = eventId
  context.args.session.event_kind = 'calendar'
  context.args.session.occurrence_date = date
  Object.assign(context.rows.calendar_events[0], { recurrence_frequency: 'weekly', recurrence_until: '2027-01-04', parent_audience: audience })
  context.rows.calendar_event_invites.push({ calendar_event_id: eventId, club_id: 'club', team_id: 'team', player_id: 'player',
    parent_link_id: 'link', invite_status: 'active' })
}

test('saved goal reaches current Parent devices with safe copy and an existing destination', async () => {
  const { args, rows } = fixture()
  rows.parent_mobile_push_installations[0].detail_level = 'detailed'
  await capture(async messages => {
    assert.deepEqual(await sendQuickMatchPush(args), {})
    assert.equal(messages.length, 1)
    assert.equal(messages[0].body, "Test FC 1-1 Visitors. Goal: Player at 2'.")
    assert.equal(messages[0].title, 'Goal for Test FC')
    assert.equal(messages[0].data.type, 'goal')
    assert.deepEqual(resolveParentNotificationOpen(messages[0].data), { tab: 'matchday', targetId: '' })
    assert.doesNotMatch(JSON.stringify(messages), /private-scorer|private-assist|quickMatchId|matchDayId|calendarEventId/)
    assert.equal(rows.parent_mobile_notification_events[0].status, 'sent')
  })
})

test('tournament correction counts latest saved game goals, never earlier games or shootouts', async () => {
  const { args, rows } = fixture()
  rows.parent_mobile_push_installations[0].detail_level = 'detailed'
  args.command.type = 'undo_goal'
  args.session.state.mode = 'tournament'
  args.session.state.games.unshift({ goals: [{ side: 'us' }, { side: 'us' }] })
  args.session.state.games.at(-1).goals = [{ side: 'opposition' }]
  await capture(async messages => {
    await sendQuickMatchPush(args)
    assert.equal(messages[0].body, 'Test FC 0-1 Visitors')
    assert.equal(messages[0].title, 'Tournament · Score correction')
    assert.equal(messages[0].data.type, 'score_correction')
  })
})

test('all other commands return before querying or delivering', async () => {
  const { args, calls } = fixture()
  await capture(async messages => {
    for (const type of ['half', 'resume', 'shootout', 'kick', 'undo_kick', 'end_shootout', 'knocked_out', 'finish']) {
      assert.deepEqual(await sendQuickMatchPush({ ...args, command: { ...args.command, type } }), {})
    }
    assert.deepEqual(calls, [])
    assert.deepEqual(messages, [])
  })
})

test('database claim prevents sequential and concurrent duplicate delivery', async () => {
  const { args, rows } = fixture()
  await capture(async messages => {
    await Promise.all([sendQuickMatchPush(args), sendQuickMatchPush(args)])
    await sendQuickMatchPush(args)
    assert.equal(messages.length, 1)
    assert.equal(rows.parent_mobile_notification_events.length, 1)
  })
})

test('communication choice, Game Day setting, device status and detail off are honoured', async () => {
  await capture(async messages => {
    for (const kind of ['email', 'game_off', 'disabled', 'revoked', 'detail_off', 'reassigned']) {
      const { args, rows } = fixture()
      if (kind === 'email') rows.parent_communication_preferences.push({ auth_user_id: 'parent', communication_channel: 'email' })
      if (kind === 'game_off') rows.mobile_notification_preferences.push({ auth_user_id: 'parent', app: 'parent', game_day: 'off' })
      if (kind === 'disabled') rows.parent_mobile_push_installations[0].enabled = false
      if (kind === 'revoked') rows.parent_mobile_push_installations[0].status = 'revoked'
      if (kind === 'detail_off') rows.parent_mobile_push_installations[0].detail_level = 'off'
      if (kind === 'reassigned') rows.parent_mobile_push_installations[0].auth_user_id = 'someone_else'
      assert.deepEqual(await sendQuickMatchPush(args), {}, kind)
    }
    assert.equal(messages.length, 0)
  })
})

test('inactive club, team, membership, parent link and missing recipient authority suppress alerts', async () => {
  await capture(async messages => {
    for (const kind of ['club', 'team', 'membership', 'link', 'authority', 'wrong_team', 'suspended', 'entitlement']) {
      const context = fixture()
      if (kind === 'club') context.rows.clubs[0].status = 'suspended'
      if (kind === 'team') context.rows.teams[0].archived_at = '2026-12-14'
      if (kind === 'membership') context.rows.player_team_memberships[0].ended_at = '2026-12-14'
      if (kind === 'link') context.rows.parent_player_links[0].status = 'revoked'
      if (kind === 'authority') context.setEligible([])
      if (kind === 'wrong_team') context.rows.parent_player_links[0].team_id = 'other'
      if (kind === 'suspended') context.rows.users.push({ id: 'parent', role: 'parent_portal', status: 'suspended' })
      if (kind === 'entitlement') context.setParentAccess(false)
      assert.deepEqual(await sendQuickMatchPush(context.args), {}, kind)
    }
    assert.equal(messages.length, 0)
  })
})

test('linked calendar requires visible event and matching non-cancelled invitation', async () => {
  await capture(async messages => {
    const { args, rows } = fixture()
    args.session.event_id = eventId
    args.session.event_kind = 'calendar'
    await sendQuickMatchPush(args)
    assert.equal(messages.length, 0)
    rows.calendar_event_invites.push({ calendar_event_id: eventId, club_id: 'club', team_id: 'team', player_id: 'player', parent_link_id: 'link', invite_status: 'active' })
    rows.calendar_events[0].parent_visible = false
    await sendQuickMatchPush(args)
    assert.equal(messages.length, 0)
    rows.calendar_events[0].parent_visible = true
    rows.calendar_event_invites[0].invite_status = 'cancelled'
    await sendQuickMatchPush(args)
    assert.equal(messages.length, 0)
    rows.calendar_event_invites[0].invite_status = 'active'
    await sendQuickMatchPush(args)
    assert.equal(messages.length, 1)
  })
})

test('linked fixtures honour audience and current squad or availability inclusion', async () => {
  await capture(async messages => {
    for (const source of ['availability', 'squad', 'invite']) {
      const { args, rows } = fixture()
      args.session.event_id = eventId
      args.session.event_kind = 'fixture'
      rows.match_days[0].parent_audience = 'involved_players'
      await sendQuickMatchPush(args)
      assert.equal(messages.length, 0)
      if (source === 'availability') rows.match_day_availability_requests.push({ match_day_id: eventId, club_id: 'club', player_id: 'player', status: 'available' })
      if (source === 'squad') rows.match_day_player_squad_decisions.push({ match_day_id: eventId, club_id: 'club', team_id: 'team', player_id: 'player', status: 'selected' })
      if (source === 'invite') rows.calendar_event_invites.push({ match_day_id: eventId, club_id: 'club', team_id: 'team', player_id: 'player', invite_status: 'active' })
      await sendQuickMatchPush(args)
      assert.equal(messages.length, 1)
      messages.length = 0
    }
  })
})

test('missing or cancelled linked events fail closed and never fall back to team broadcast', async () => {
  await capture(async messages => {
    for (const kind of ['missing', 'cancelled', 'private', 'wrong_club']) {
      const { args, rows } = fixture()
      args.session.event_id = eventId
      args.session.event_kind = 'fixture'
      if (kind === 'missing') rows.match_days.length = 0
      if (kind === 'cancelled') rows.match_days[0].status = 'cancelled'
      if (kind === 'private') rows.match_days[0].parent_audience = 'none'
      if (kind === 'wrong_club') rows.match_days[0].club_id = 'other'
      await sendQuickMatchPush(args)
    }
    assert.equal(messages.length, 0)
  })
})

test('claim failures produce a warning without delivering; provider failures never change score', async () => {
  const { args, failures } = fixture()
  const original = structuredClone(args.session)
  failures.add('parent_mobile_notification_events')
  await capture(async messages => {
    assert.match((await sendQuickMatchPush(args)).warning, /score was saved/)
    assert.equal(messages.length, 0)
    failures.clear()
    assert.match((await sendQuickMatchPush(args)).warning, /score was saved/)
    assert.equal(messages.length, 1)
    await sendQuickMatchPush(args)
    assert.equal(messages.length, 1)
    assert.deepEqual(args.session, original)
  }, { data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }] })
})

test('invalid tokens revoke only the matching owner installation', async () => {
  const { args, rows } = fixture()
  await capture(async () => {
    assert.ok((await sendQuickMatchPush(args)).warning)
    assert.equal(rows.parent_mobile_push_installations[0].status, 'revoked')
    assert.equal(rows.parent_mobile_push_installations[0].auth_user_id, null)
    assert.equal(rows.parent_mobile_push_installations[0].expo_push_token, null)
  }, { data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }] })
})

test('scope mismatch and malformed saved state are reported without delivery', async () => {
  await capture(async messages => {
    for (const kind of ['scope', 'id', 'state']) {
      const { args } = fixture()
      if (kind === 'scope') args.team.club_id = 'other'
      if (kind === 'id') args.command.id = 'bad'
      if (kind === 'state') args.session.state.games = []
      assert.ok((await sendQuickMatchPush(args)).warning)
    }
    assert.equal(messages.length, 0)
  })
})

test('access revocation and installation ownership changes during claiming suppress dispatch', async () => {
  await capture(async messages => {
    for (const change of ['revoke', 'owner', 'preferences']) {
      const context = fixture()
      context.onClaim(() => {
        if (change === 'revoke') context.rows.parent_player_links[0].status = 'revoked'
        if (change === 'owner') context.rows.parent_mobile_push_installations[0].auth_user_id = 'other'
        if (change === 'preferences') context.rows.mobile_notification_preferences.push({ app: 'parent', auth_user_id: 'parent', game_day: 'off' })
      })
      assert.deepEqual(await sendQuickMatchPush(context.args), {})
    }
    assert.equal(messages.length, 0)
  })
})

test('all eligible Parent accounts receive the update without duplicate device tokens', async () => {
  const context = fixture()
  context.rows.parent_player_links.push({ ...context.rows.parent_player_links[0], id: 'second-link', auth_user_id: 'second-parent' })
  context.rows.parent_mobile_push_installations.push({ ...context.rows.parent_mobile_push_installations[0], installation_id: 'second-install',
    auth_user_id: 'second-parent', parent_link_id: 'second-link', expo_push_token: 'ExpoPushToken[second]' })
  context.rows.parent_mobile_push_installations.push({ ...context.rows.parent_mobile_push_installations[0] })
  context.setEligible([{ parent_link_id: 'link' }, { parent_link_id: 'second-link' }])
  await capture(async messages => {
    await sendQuickMatchPush(context.args)
    assert.equal(messages.length, 2)
    assert.deepEqual(messages.map(message => message.data.parentLinkId), ['link', 'second-link'])
    assert.equal(context.rows.parent_mobile_notification_events.length, 2)
  })
})

test('larger device sets refresh recipient authority per batch rather than per device', async () => {
  const { args, rows, calls } = fixture()
  for (let index = 1; index <= 20; index += 1) rows.parent_mobile_push_installations.push({
    ...rows.parent_mobile_push_installations[0], installation_id: `install-${index}`, expo_push_token: `ExpoPushToken[parent_${index}]`,
  })
  await capture(async messages => {
    assert.deepEqual(await sendQuickMatchPush(args), {})
    assert.equal(messages.length, 21)
    assert.equal(calls.filter(name => name === 'event_player_eligible_recipients').length, 4)
  })
})

test('calendar occurrence removals override every audience only on their effective dates', async () => {
  await capture(async messages => {
    for (const audience of ['involved_players', 'all_team_parents', 'all_club_parents']) {
      for (const [scope, effective, expected] of [
        ['occurrence', '2026-12-21', 0], ['occurrence', '2026-12-14', 1], ['occurrence', '2026-12-28', 1],
        ['this_and_future', '2026-12-21', 0], ['this_and_future', '2026-12-14', 0], ['this_and_future', '2026-12-28', 1],
      ]) {
        const context = fixture()
        recurringCalendar(context, '2026-12-21', audience)
        context.rows.event_player_occurrence_exclusions.push({ calendar_event_id: eventId, club_id: 'club', team_id: 'team',
          player_id: 'player', scope, effective_from_date: effective })
        assert.deepEqual(await sendQuickMatchPush(context.args), {})
        assert.equal(messages.length, expected, `${audience} ${scope} ${effective}`)
        messages.length = 0
      }
    }
  })
})

test('series-wide invitations still require the correct Parent and a scheduled active occurrence', async () => {
  await capture(async messages => {
    for (const kind of ['missing_date', 'wrong_weekday', 'before_start', 'after_end', 'deleted', 'paused', 'cancelled', 'wrong_parent', 'wrong_player']) {
      const context = fixture()
      recurringCalendar(context)
      if (kind === 'missing_date') context.args.session.occurrence_date = null
      if (kind === 'wrong_weekday') context.args.session.occurrence_date = '2026-12-22'
      if (kind === 'before_start') context.args.session.occurrence_date = '2026-12-07'
      if (kind === 'after_end') context.args.session.occurrence_date = '2027-01-11'
      if (kind === 'deleted') context.rows.calendar_events[0].deleted_occurrence_dates = ['2026-12-21']
      if (kind === 'paused') Object.assign(context.rows.calendar_events[0], { deleted_occurrence_dates: ['2026-12-21'],
        paused_occurrence_reasons: { '2026-12-21': 'Winter break' } })
      if (kind === 'cancelled') context.rows.calendar_events[0].cancelled_at = '2026-12-20T12:00:00Z'
      if (kind === 'wrong_parent') context.rows.calendar_event_invites[0].parent_link_id = 'someone_else'
      if (kind === 'wrong_player') context.rows.calendar_event_invites[0].player_id = 'someone_else'
      assert.deepEqual(await sendQuickMatchPush(context.args), {}, kind)
      assert.equal(messages.length, 0, kind)
    }
    const context = fixture()
    recurringCalendar(context)
    assert.deepEqual(await sendQuickMatchPush(context.args), {})
    assert.equal(messages.length, 1, 'series invitation authorises later non-excluded occurrence')
  })
})

test('an exclusion added during notification claiming prevents dispatch', async () => {
  const context = fixture()
  recurringCalendar(context)
  context.onClaim(() => context.rows.event_player_occurrence_exclusions.push({ calendar_event_id: eventId, club_id: 'club', team_id: 'team',
    player_id: 'player', scope: 'occurrence', effective_from_date: '2026-12-21' }))
  await capture(async messages => {
    assert.deepEqual(await sendQuickMatchPush(context.args), {})
    assert.equal(messages.length, 0)
  })
})

test('minimal and detailed content follow the current installation choice, with minimal inbox history', async () => {
  await capture(async messages => {
    for (const type of ['goal', 'undo_goal']) {
      for (const level of ['minimal', 'detailed', 'changed_to_minimal']) {
        const context = fixture()
        context.args.command.type = type
        context.rows.parent_mobile_push_installations[0].detail_level = level === 'minimal' ? 'minimal' : 'detailed'
        if (level === 'changed_to_minimal') context.onClaim(() => { context.rows.parent_mobile_push_installations[0].detail_level = 'minimal' })
        await sendQuickMatchPush(context.args)
        const minimal = 'Test FC 1-1 Visitors'
        const detailed = type === 'goal' ? "Test FC 1-1 Visitors. Goal: Player at 2'." : minimal
        assert.equal(messages[0].body, level === 'detailed' ? detailed : minimal)
        assert.equal(context.rows.parent_mobile_notification_events[0].body, minimal)
        assert.doesNotMatch(JSON.stringify(messages), /private-scorer|private-assist/)
        messages.length = 0
      }
    }
  })
})


test('kickoff and full time reach both modes once per game, including the next tournament game', async () => {
  await capture(async messages => {
    for (const mode of ['match', 'tournament']) {
      const context = fixture()
      context.args.session.state.mode = mode
      context.args.session.state.games[0].goals = []
      for (const type of ['start', 'full']) {
        context.args.command = { id: commandId, type }
        assert.deepEqual(await sendQuickMatchPush(context.args), {})
        assert.deepEqual(await sendQuickMatchPush({ ...context.args, command: { id: eventId, type } }), {})
      }
      assert.deepEqual(messages.map(message => message.data.type), ['match_started', 'full_time'])
      assert.equal(messages[0].title, mode === 'tournament' ? 'Tournament started' : 'Match started')
      assert.equal(messages[1].title, mode === 'tournament' ? 'Tournament · Full time' : 'Full time')
      assert.ok(messages.every(message => message.body === 'Test FC 0-0 Visitors'))
      if (mode === 'tournament') {
        context.args.session.state.games.push({ opponent: 'Next club', phase: 'first', goals: [], kicks: [] })
        context.args.command = { id: eventId, type: 'next' }
        await sendQuickMatchPush(context.args)
        assert.equal(messages[2].data.type, 'match_started')
        assert.equal(messages[2].title, 'Tournament · Match 2 started')
        assert.equal(messages[2].body, 'Test FC 0-0 Next club')
      }
      for (const type of ['finish', 'knocked_out', 'end_shootout']) await sendQuickMatchPush({ ...context.args, command: { id: eventId, type } })
      assert.equal(messages.length, mode === 'tournament' ? 3 : 2)
      messages.length = 0
    }
  })
})

test('goal titles identify scoring side and reuse the saved notification team name', async () => {
  await capture(async messages => {
    for (const side of ['us', 'opposition']) {
      const context = fixture()
      context.args.team.notification_display_name = '  Falcons U15  '
      context.args.session.state.games[0].goals[0].side = side
      context.rows.parent_mobile_push_installations[0].detail_level = 'detailed'
      await sendQuickMatchPush(context.args)
      assert.equal(messages[0].title, `Goal for ${side === 'us' ? 'Falcons U15' : 'Visitors'}`)
      assert.match(messages[0].body, side === 'us' ? /Falcons U15 1-1 Visitors/ : /Falcons U15 0-2 Visitors/)
      assert.match(messages[0].body, /at 2'/)
      assert.doesNotMatch(JSON.stringify(messages), /private-scorer|private-assist/)
      messages.length = 0
    }
  })
})

test('only detailed previews resolve scorer and assist from the current authorised squad', async () => {
  await capture(async messages => {
    for (const level of ['minimal', 'detailed', 'changed_to_minimal']) {
      const context = fixture()
      const goal = context.args.session.state.games[0].goals[0]
      goal.scorerId = 'player'
      goal.assistId = 'assist'
      context.rows.player_team_memberships.push({ ...context.rows.player_team_memberships[0], player_id: 'assist' })
      context.setEligible([{ parent_link_id: 'link' }])
      context.rows.players = [{ id: 'player', club_id: 'club', player_name: 'Alex', shirt_number: '9', status: 'active', archived_at: null },
        { id: 'assist', club_id: 'club', player_name: 'Sam', shirt_number: '7', status: 'active', archived_at: null }]
      context.rows.parent_mobile_push_installations[0].detail_level = level === 'minimal' ? 'minimal' : 'detailed'
      if (level === 'changed_to_minimal') context.onClaim(() => { context.rows.parent_mobile_push_installations[0].detail_level = 'minimal' })
      await sendQuickMatchPush(context.args)
      if (level === 'detailed') assert.match(messages[0].body, /Goal: Alex #9 at 2'\. Assist: Sam #7\./)
      else assert.doesNotMatch(messages[0].body, /Alex|Sam|#9|#7|2'/)
      assert.doesNotMatch(JSON.stringify(context.rows.parent_mobile_notification_events), /Alex|Sam|#9|#7/)
      messages.length = 0
    }
  })
})

test('tournament goal and elimination carry the saved score on short previews and in history', async () => {
  const { args, rows } = fixture()
  const game = args.session.state.games[0]
  args.session.state.mode = 'tournament'
  game.goals.reverse()
  game.goals[0].side = 'us'
  game.goals[1].side = 'opposition'
  await capture(async messages => {
    await sendQuickMatchPush(args)
    assert.equal(messages[0].title, 'Tournament · Goal for Visitors')
    assert.equal(messages[0].body, 'Test FC 1-1 Visitors')
    args.command.type = 'knocked_out'
    await sendQuickMatchPush(args)
    assert.equal(messages.length, 1)
    game.phase = 'full'
    args.session.state.status = 'knocked_out'
    game.kicks = [{side:'us',scored:false},{side:'opposition',scored:true}]
    await sendQuickMatchPush(args)
    await sendQuickMatchPush({...args,command:{id:eventId,type:'knocked_out'}})
    assert.equal(messages.length, 2)
    assert.equal(messages[1].title, 'Tournament · Knocked out')
    assert.equal(messages[1].body, 'Test FC 1-1 Visitors · Penalties 0-1')
    assert.equal(messages[1].data.type, 'tournament_knocked_out')
    assert.deepEqual(resolveParentNotificationOpen(messages[1].data), {tab:'matchday',targetId:''})
    assert.deepEqual(rows.parent_mobile_notification_events.map(row=>row.body), messages.map(message=>message.body))
    assert.doesNotMatch(JSON.stringify(messages), /private-scorer|private-assist/)
  })
})
