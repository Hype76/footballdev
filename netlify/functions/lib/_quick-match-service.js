import { buildCoachCalendarEvents } from '../../../apps/mobile-core/src/coachCalendarCore.js'
import { loadCoachCalendarAuthority } from './_coach-calendar-authority.js'
import { applyQuickCommand } from './_quick-match-core.js'
import { resolveTeamNotificationDisplayName } from '../../../src/lib/team-notification-display.js'

const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)
function check(valid, statusCode = 400) {
  if (!valid) throw Object.assign(new Error('Quick Match unavailable.'), { statusCode })
}
async function read(query) {
  const { data, error } = await query
  check(!error, error?.code === '23505' ? 409 : 503)
  return data
}
function present(row) {
  return { id: row.id, revision: row.revision, createdAt: row.created_at, eventId: row.event_id,
    eventKind: row.event_kind, occurrenceDate: row.occurrence_date, state: row.state }
}

export async function serveQuickMatch(db, user, input, notify) {
  const { teamId, command, action, event, sessionId, revision } = input
  check(uuid(teamId) && ['load', 'save'].includes(action))
  const { clubId, profile } = await loadCoachCalendarAuthority(db, user, 'team:' + teamId)
  check(clubId === user.clubId && Number(profile.role_rank) >= 20, 403)
  const scoped = query => query.eq('club_id', clubId).eq('team_id', teamId)
  const table = () => db.from('coach_quick_matches')
  const sessions = () => scoped(table().select('*'))
  const roster = async () => {
    const links = await read(scoped(db.from('player_team_memberships').select('player_id')).eq('status','active').is('ended_at',null))
    if (!links.length) return []
    const players = await read(db.from('players').select('id,player_name').eq('club_id',clubId)
      .eq('status','active').is('archived_at',null).in('id',links.map(link => link.player_id)).order('player_name'))
    return players.map(player => ({ id: player.id, playerName: player.player_name }))
  }
  async function verifyEvent(link) {
    check(uuid(link.id) && ['fixture','calendar'].includes(link.kind) && /^\d{4}-\d{2}-\d{2}$/.test(link.occurrenceDate))
    if (link.kind === 'fixture') {
      const row = await read(scoped(db.from('match_days').select('id')).eq('id',link.id)
        .eq('fixture_type','tournament').eq('status','scheduled').eq('match_date',link.occurrenceDate).is('deleted_at',null).maybeSingle())
      check(row,403)
    } else {
      const row = await read(scoped(db.from('calendar_events').select('*')).eq('id',link.id)
        .eq('event_type','tournament').is('cancelled_at',null).maybeSingle())
      check(row && buildCoachCalendarEvents({ calendarEvents: [row], recurrenceWindow: {
        windowStart: link.occurrenceDate, windowEnd: link.occurrenceDate,
      } }).some(item => item.occurrenceDate === link.occurrenceDate && item.status !== 'cancelled'),403)
    }
  }
  if (action === 'load') {
    let query = sessions()
    if (event) {
      await verifyEvent(event)
      query = query.eq('event_id',event.id).eq('event_kind',event.kind).eq('occurrence_date',event.occurrenceDate)
    }
    const [rows, players, team] = await Promise.all([read(query.order('created_at',{ ascending:false })), roster().catch(() => []),
      read(db.from('teams').select('id,club_id,name,notification_display_name').eq('id',teamId).eq('club_id',clubId).single())])
    return { sessions: rows.map(present), players, teamDisplayName: resolveTeamNotificationDisplayName(team) || 'Your team', nowMs: Date.now() }
  }

  check(uuid(command?.id))
  const start = command.type === 'start'
  check(start ? !sessionId : uuid(sessionId) && Number.isInteger(revision))
  const prev = await read(sessions().eq('id',start ? command.id : sessionId).maybeSingle())
  if (prev?.last_command_id === command.id) return { session: present(prev), nowMs: Date.now() }
  check(start ? !prev : prev && prev.revision === revision,409)
  if (start && event) {
    check(command.mode === 'tournament')
    await verifyEvent(event)
  }
  if (prev?.event_id && !['finish','knocked_out','full','end_shootout'].includes(command.type)) {
    await verifyEvent({ id: prev.event_id, kind: prev.event_kind, occurrenceDate: prev.occurrence_date })
  }
  const ids = command.scorerId || command.assistId ? (await roster()).map(player => player.id) : []
  const now = Date.now()
  const state = applyQuickCommand(prev?.state ?? null, command, now, ids)
  const fields = { state, updated_at: new Date(now).toISOString(), last_command_id: command.id }
  const saved = await read((start
    ? table().insert({ ...fields, id:command.id, team_id:teamId, club_id:clubId, created_by:profile.id,
      event_id:event?.id ?? null, event_kind:event?.kind ?? null, occurrence_date:event?.occurrenceDate ?? null })
    : scoped(table().update({ ...fields, revision: revision + 1 })).eq('id',sessionId).eq('revision',revision))
    .select('*').maybeSingle())
  check(saved,409)
  let warning
  if (['start','next','full','goal','undo_goal','knocked_out'].includes(command.type)) {
    try {
      const team = await read(db.from('teams').select('id,club_id,name,notification_display_name').eq('id',teamId).eq('club_id',clubId).single())
      warning = (await notify({ db, session:saved, team, command }))?.warning
    } catch {
      warning = 'Match saved. Parent notifications could not be confirmed.'
    }
  }
  return { session: present(saved), nowMs: Date.now(), warning }
}
