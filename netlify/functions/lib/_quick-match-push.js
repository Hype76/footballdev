import { sendExpoPushMessages } from './_expo-push.js'
import { filterParentLinksForAppNotifications } from './_parent-communication-preferences.js'
import { resolveTeamNotificationDisplayName } from '../../../src/lib/team-notification-display.js'
import { buildParentMatchDayNotificationCopy } from './_match-day-notification-copy.js'
import { buildMatchDayNativeMessage } from './_match-day-native-message.js'
import { buildCoachCalendarEvents } from '../../../apps/mobile-core/src/coachCalendarCore.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const WARNING = 'The score was saved, but some Parent notifications could not be delivered.'
const text = value => String(value || '').trim()
async function read(query) {
  const { data, error } = await query
  if (error) throw error
  return data
}

async function visibleLinks(db, session, links) {
  if (!session.event_id) return links
  const fixture = session.event_kind === 'fixture'
  if (!fixture && session.event_kind !== 'calendar') return []
  const event = await read(db.from(fixture ? 'match_days' : 'calendar_events')
    .select(fixture ? 'id,parent_visible,parent_audience,status,deleted_at,previous_hidden_at,match_date'
      : 'id,parent_visible,parent_audience,cancelled_at,starts_at,ends_at,recurrence_frequency,recurrence_until,deleted_occurrence_dates,paused_occurrence_reasons')
    .eq('id', session.event_id).eq('club_id', session.club_id).eq('team_id', session.team_id).maybeSingle())
  if (!event?.parent_visible || event.deleted_at || event.previous_hidden_at || event.cancelled_at || event.status === 'cancelled') return []
  const date = session.occurrence_date
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return []
  if (fixture) {
    if (event.match_date !== date) return []
  } else {
    // Calendar invitations are series-wide. Validate the saved occurrence and apply
    // player removals before any audience can receive the series' score updates.
    const occurrence = buildCoachCalendarEvents({ calendarEvents: [event],
      recurrenceWindow: { windowStart: date, windowEnd: date } })
      .find(item => item.occurrenceDate === date && item.status !== 'cancelled')
    if (!occurrence) return []
    const exclusions = await read(db.from('event_player_occurrence_exclusions')
      .select('player_id,scope,effective_from_date').eq('calendar_event_id', event.id)
      .eq('club_id', session.club_id).eq('team_id', session.team_id))
    const excluded = new Set((exclusions || []).filter(row => (row.scope === 'occurrence' && row.effective_from_date === date)
      || (row.scope === 'this_and_future' && row.effective_from_date <= date)).map(row => row.player_id))
    links = links.filter(link => !excluded.has(link.player_id))
    if (!links.length) return []
  }
  if (['all_team_parents', 'all_club_parents'].includes(event.parent_audience)) return links
  if (event.parent_audience !== 'involved_players') return []
  const source = fixture ? 'match_day_id' : 'calendar_event_id'
  const invites = await read(db.from('calendar_event_invites').select('parent_link_id,player_id,invite_status')
    .eq(source, event.id).eq('club_id', session.club_id).eq('team_id', session.team_id).neq('invite_status', 'cancelled'))
  const involved = new Set()
  if (fixture) {
    const [availability, squad] = await Promise.all([
      read(db.from('match_day_availability_requests').select('player_id').eq('match_day_id', event.id)
        .eq('club_id', session.club_id).neq('status', 'expired')),
      read(db.from('match_day_player_squad_decisions').select('player_id,status,notified_at').eq('match_day_id', event.id)
        .eq('club_id', session.club_id).eq('team_id', session.team_id)),
    ])
    for (const row of availability || []) involved.add(row.player_id)
    for (const row of squad || []) if (row.status === 'selected' || row.notified_at) involved.add(row.player_id)
  }
  return links.filter(link => involved.has(link.player_id) || (invites || []).some(invite => invite.player_id === link.player_id
    && (fixture || invite.parent_link_id === link.id)))
}

async function parentLinks(db, session) {
  const [club, team, memberships, parentAccess] = await Promise.all([
    read(db.from('clubs').select('id,status').eq('id', session.club_id).maybeSingle()),
    read(db.from('teams').select('id,status,archived_at').eq('id', session.team_id).eq('club_id', session.club_id).maybeSingle()),
    read(db.from('player_team_memberships').select('player_id').eq('club_id', session.club_id)
      .eq('team_id', session.team_id).eq('status', 'active').is('ended_at', null)),
    read(db.rpc('can_use_plan_feature', { target_club_id: session.club_id, feature_name: 'parentPortal' })),
  ])
  if (!parentAccess || !club || (club.status || 'active') !== 'active' || !team || (team.status || 'active') !== 'active' || team.archived_at) return []
  const playerIds = [...new Set((memberships || []).map(row => row.player_id))]
  if (!playerIds.length) return []
  // Existing service-only resolver checks current membership, player/contact authority,
  // confirmed Auth identity and bans. Never send the returned personal fields to Expo.
  const recipients = await read(db.rpc('event_player_eligible_recipients', {
    club_id_value: session.club_id, team_id_value: session.team_id, player_ids_value: playerIds,
  }))
  const ids = [...new Set((recipients || []).map(row => row.parent_link_id).filter(Boolean))]
  if (!ids.length) return []
  const links = await read(db.from('parent_player_links').select('id,auth_user_id,player_id,team_id,club_id')
    .in('id', ids).eq('club_id', session.club_id).eq('team_id', session.team_id).eq('status', 'active'))
  const owners = [...new Set((links || []).map(link => link.auth_user_id).filter(Boolean))]
  if (!owners.length) return []
  const profiles = await read(db.from('users').select('id,role,club_id,status').in('id', owners))
  const suspended = new Set((profiles || []).filter(profile => profile.status === 'suspended'
    && (profile.role === 'parent_portal' || profile.club_id === session.club_id)).map(profile => profile.id))
  const current = await visibleLinks(db, session, (links || []).filter(link => link.auth_user_id
    && !suspended.has(link.auth_user_id) && playerIds.includes(link.player_id)))
  return filterParentLinksForAppNotifications(db, current)
}

// Call only after the command and resulting session state have been saved atomically.
// A unique inbox key claims each installation before dispatch, including concurrent calls.
// Failed claims are retained: replaying an accepted command cannot duplicate an alert.
export async function sendQuickMatchPush({ db, session, command, team }) {
  const tournament = session?.state?.mode === 'tournament'
  const knockedOut = tournament && session.state.status === 'knocked_out' && command?.type === 'knocked_out'
  if (!knockedOut && !['start', 'next', 'full', 'goal', 'undo_goal'].includes(command?.type)) return {}
  if (!db || !UUID.test(command.id || '') || !UUID.test(session?.id || '') || team?.id !== session.team_id
    || team?.club_id !== session.club_id || !['match', 'tournament'].includes(session.state?.mode)) return { warning: WARNING }
  const game = session.state.games?.at(-1)
  if (!game || !Array.isArray(game.goals)) return { warning: WARNING }
  try {
    const links = await parentLinks(db, session)
    if (!links.length) return {}
    const devices = await read(db.from('parent_mobile_push_installations')
      .select('installation_id,auth_user_id,parent_link_id,expo_push_token,detail_level')
      .in('auth_user_id', [...new Set(links.map(link => link.auth_user_id))])
      .eq('status', 'active').eq('enabled', true).neq('detail_level', 'off'))
    const goals = game.goals.filter(goal => goal.side === 'us').length
    const conceded = game.goals.filter(goal => goal.side === 'opposition').length
    const teamName = resolveTeamNotificationDisplayName(team) || 'Your team'
    const opponent = text(game.opponent) || 'Opposition'
    const goal = command.type === 'goal' ? game.goals.find(item => item.id === command.id) : null
    const type = ({ start: 'match_started', next: 'match_started', full: 'full_time', undo_goal: 'score_correction', knocked_out: 'tournament_knocked_out' })[command.type] || 'goal'
    const gameNumber = session.state.games.length
    const action = type === 'goal' ? `Goal for ${goal?.side === 'opposition' ? opponent : teamName}`
      : type === 'match_started' ? (tournament ? `Match ${gameNumber} started` : 'Match started')
        : type === 'full_time' ? 'Full time' : knockedOut ? 'Knocked out' : 'Score correction'
    const title = tournament && command.type === 'start' ? 'Tournament started'
      : tournament ? 'Tournament · ' + action : action
    const shootout = side => game.kicks.filter(kick => kick.side === side && kick.scored).length
    const penalties = knockedOut && game.kicks?.length ? ` · Penalties ${shootout('us')}-${shootout('opposition')}` : ''
    const minimalBody = `${teamName} ${goals}-${conceded} ${opponent}${penalties}`
    let event = goal ? { id: goal.id, team_side: goal.side === 'opposition' ? 'opponent' : 'club',
      ...(Number.isFinite(goal.elapsedMs) ? { minute: Math.floor(goal.elapsedMs / 60000) } : {}) } : null
    // Resolve names from the current squad, never from caller-supplied text or stale session snapshots.
    const personIds = goal?.side === 'us' ? [goal.scorerId, goal.assistId].filter(Boolean) : []
    if (personIds.length && (devices || []).some(device => device.detail_level === 'detailed')) {
      const memberships = await read(db.from('player_team_memberships').select('player_id')
        .eq('club_id', session.club_id).eq('team_id', session.team_id).eq('status', 'active').is('ended_at', null).in('player_id', personIds))
      const ids = (memberships || []).map(row => row.player_id)
      const players = ids.length ? await read(db.from('players').select('id,player_name,shirt_number')
        .eq('club_id', session.club_id).eq('status', 'active').is('archived_at', null).in('id', ids)) : []
      const scorer = players.find(player => player.id === goal.scorerId)
      const assist = players.find(player => player.id === goal.assistId)
      event = { ...event, scorer_name: scorer?.player_name || '', scorer_shirt_number: scorer?.shirt_number || '',
        assist_name: assist?.player_name || '', assist_shirt_number: assist?.shirt_number || '' }
    }
    const copy = goal && buildParentMatchDayNotificationCopy({ match: { id: session.id, teamName, opponent,
      home_score: goals, away_score: conceded, notification_team_name: teamName }, type, event })
    const detail = copy ? copy.detailedBody.replace(/ \d+ - \d+\.$/, '') : ''
    const body = detail ? `${minimalBody}. ${detail}` : minimalBody
    // Lifecycle claims identify the game, so ending the session or shootout cannot repeat full time.
    const alertKey = ['match_started', 'full_time', 'tournament_knocked_out'].includes(type) ? `game:${session.state.games.length}:${type}` : command.id
    let warning = false
    const seen = new Set()
    const uniqueDevices = (devices || []).filter(device => {
      if (!device.expo_push_token || seen.has(device.expo_push_token)) return false
      seen.add(device.expo_push_token)
      return true
    })
    // Bound provider concurrency and refresh recipient authority once per small batch.
    for (let offset = 0; offset < uniqueDevices.length; offset += 10) {
      const claims = await Promise.all(uniqueDevices.slice(offset, offset + 10).map(async device => {
        try {
          const ownedLinks = links.filter(link => link.auth_user_id === device.auth_user_id)
          const link = ownedLinks.find(link => link.id === device.parent_link_id) || ownedLinks[0]
          if (!link) return null
          // Quick scores are separate from live fixture state. Open the supported tab
          // without advertising a detail screen containing a different score.
          const data = { app: 'parent', route: 'matchday', type, parentLinkId: link.id }
          const claimed = await read(db.from('parent_mobile_notification_events').upsert({
            installation_id: device.installation_id, auth_user_id: device.auth_user_id,
            parent_link_id: link.id, club_id: session.club_id, team_id: session.team_id,
            intent_type: 'matchday_update', title, body: minimalBody, data, status: 'failed',
            dedupe_key: `quick_match:${session.id}:${alertKey}:${device.installation_id}`,
          }, { onConflict: 'dedupe_key', ignoreDuplicates: true }).select('id'))
          return claimed?.length ? { device, link, data, id: claimed[0].id } : null
        } catch { warning = true; return null }
      }))
      const pending = claims.filter(Boolean)
      if (!pending.length) continue
      const [current, currentDevices] = await Promise.all([
        parentLinks(db, session),
        read(db.from('parent_mobile_push_installations').select('installation_id,auth_user_id,expo_push_token,detail_level')
          .in('installation_id', pending.map(item => item.device.installation_id))
          .eq('status', 'active').eq('enabled', true).neq('detail_level', 'off')),
      ])
      await Promise.all(pending.map(async ({ device, link, data, id }) => {
        try {
          if (!current.some(item => item.id === link.id && item.auth_user_id === device.auth_user_id)) return
          const currentDevice = (currentDevices || []).find(item => item.installation_id === device.installation_id
            && item.auth_user_id === device.auth_user_id && item.expo_push_token === device.expo_push_token)
          if (!currentDevice) return
          const result = await sendExpoPushMessages([buildMatchDayNativeMessage({ device: { ...currentDevice, parent_link_id: link.id },
            notificationCopy: { tag: `quick-match-${session.id}-${alertKey}` },
            nativePayload: { title, detailedBody: body, minimalBody, data } })],
            { client: db, expectedAuthUserId: device.auth_user_id })
          if (result.failed) warning = true
          if (result.sent) await read(db.from('parent_mobile_notification_events')
            .update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', id))
          if (result.invalidTokens?.length) await read(db.from('parent_mobile_push_installations').update({
            auth_user_id: null, parent_link_id: null, club_id: null, team_id: null, expo_push_token: null,
            enabled: false, status: 'revoked', updated_at: new Date().toISOString(),
          }).eq('auth_user_id', device.auth_user_id).in('expo_push_token', result.invalidTokens))
        } catch { warning = true }
      }))
    }
    return warning ? { warning: WARNING } : {}
  } catch { return { warning: WARNING } }
}
