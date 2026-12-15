import { buildCoachCalendarEvents } from '../../../apps/mobile-core/src/coachCalendarCore.js'
import { loadCoachCalendarAuthority } from './_coach-calendar-authority.js'
import { createHash } from 'node:crypto'
import { applyQuickCommand, QUICK_BATCH_LIMIT, QUICK_CORE_VERSION } from './_quick-match-core.js'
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
  const { teamId, action, event, sessionId } = input
  check(uuid(teamId) && ['load', 'save', 'sync'].includes(action))
  const { clubId, profile } = await loadCoachCalendarAuthority(db, user, 'team:' + teamId)
  check(clubId === user.clubId && Number(profile.role_rank) >= 20, 403)
  const scoped = query => query.eq('club_id', clubId).eq('team_id', teamId)
  const table = () => db.from('coach_quick_matches')
  const sessions = (fields = '*') => scoped(table().select(fields))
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
    let query = sessions('id,revision,created_at,event_id,event_kind,occurrence_date,state')
    if (event) {
      await verifyEvent(event)
      query = query.eq('event_id',event.id).eq('event_kind',event.kind).eq('occurrence_date',event.occurrenceDate)
    }
    const [rows, players, team] = await Promise.all([read(query.order('created_at',{ ascending:false })), roster().catch(() => null),
      read(db.from('teams').select('id,club_id,name,notification_display_name').eq('id',teamId).eq('club_id',clubId).single())])
    return { sessions: rows.map(present), players: players || [], rosterUnavailable: !players, teamDisplayName: resolveTeamNotificationDisplayName(team) || 'Your team', nowMs: Date.now() }
  }

  const sync = action === 'sync'
  if (sync) check(input.coreVersion === QUICK_CORE_VERSION && input.actorId === profile.id, 403)
  const entries = sync ? input.entries : [{ command: input.command }]
  check(Array.isArray(entries) && entries.length && entries.length <= QUICK_BATCH_LIMIT)
  check(entries.every(item => uuid(item?.command?.id) && (!sync || (Number.isSafeInteger(item.atMs) && item.atMs > 0))))
  check(new Set(entries.map(item => item.command.id)).size === entries.length)
  const command = entries[0].command
  const start = command.type === 'start'
  const revision = !sync && start ? 0 : input.revision
  check(Number.isSafeInteger(revision) && (start ? revision === 0 : revision > 0))
  check(start ? (sync ? sessionId === command.id : !sessionId) : uuid(sessionId))
  const id = start ? command.id : sessionId
  const prev = await read(sessions().eq('id',id).maybeSingle())
  const receipts = prev?.sync_receipts || []
  const digest = sync && createHash('sha256').update(JSON.stringify([profile.id, id, revision, entries, event || null])).digest('hex')
  const receipt = sync && receipts.find(item => item.digest === digest)
  if (receipt) return { session: present(prev), nowMs: Date.now(), accepted: receipt.revision, warning: receipt.warning }
  if (!sync && prev?.last_command_id === command.id) return { session: present(prev), nowMs: Date.now() }
  check(start ? !prev : prev && prev.revision === revision,409)

  let link = null
  if (start && event) {
    check(command.mode === 'tournament')
    link = event
  } else if (prev?.event_id && entries.some(item => !['finish','knocked_out','full','end_shootout'].includes(item.command.type))) {
    link = { id: prev.event_id, kind: prev.event_kind, occurrenceDate: prev.occurrence_date }
  }
  const [players] = await Promise.all([
    entries.some(({command:c}) => c.scorerId || c.assistId) ? roster() : [],
    link && verifyEvent(link),
  ])
  const ids = players.map(player => player.id)
  const now = Date.now()
  const ahead = sync && Number.isSafeInteger(input.sentAtMs) && input.sentAtMs > now + 5000 ? input.sentAtMs - now : 0
  // Keep the time the action happened, including when the phone was in airplane mode.
  // The arrival time of a previous batch is not a lower bound on the next offline action.
  const previous = receipts.at(-1)
  let clock = Math.min(now, Math.max(now - 30 * 86400000,
    previous?.revision === revision ? previous.atMs : Date.parse(prev?.updated_at) || 0))
  let state = prev?.state ?? null
  let warning, startedAt, alert
  for (const entry of entries) {
    const at = sync ? Math.max(clock, Math.min(entry.atMs - ahead, now)) : now
    if (sync && Math.abs(at - entry.atMs) > 5000) warning = 'Match saved. The phone clock was adjusted, so timings are approximate.'
    clock = at
    startedAt ??= at
    const next = entry.command
    state = applyQuickCommand(state, next, at, ids)
    if (['start','next','full','goal','undo_goal','knocked_out'].includes(next.type)) {
      const cancelsLocalGoal = next.type === 'undo_goal' && entries.some(item => item.command.type === 'goal' && item.command.id === next.goalId)
      if (cancelsLocalGoal) {
        if (alert?.command.id === next.goalId) alert = null
      } else alert = { command: next, at }
    }
  }
  const accepted = revision + entries.length
  const fields = { state, updated_at: new Date(now).toISOString(), last_command_id: entries.at(-1).command.id,
    revision: accepted, ...(sync ? { sync_receipts: [...receipts.slice(-31), { digest, revision: accepted, atMs: clock, warning }] } : {}) }
  const saved = await read((start
    ? table().insert({ ...fields, id, team_id:teamId, club_id:clubId, created_by:profile.id,
      ...(sync ? { created_at: new Date(startedAt).toISOString() } : {}),
      event_id:event?.id ?? null, event_kind:event?.kind ?? null, occurrence_date:event?.occurrenceDate ?? null })
    : scoped(table().update(fields)).eq('id',sessionId).eq('revision',revision))
    .select('*').maybeSingle())
  check(saved,409)
  // A backlog produces at most one current alert. Never replay stale score changes or send for a retry.
  if (alert && (!sync || (!input.more && now - alert.at < 120000))) {
    try {
      const team = await read(db.from('teams').select('id,club_id,name,notification_display_name').eq('id',teamId).eq('club_id',clubId).single())
      warning = (await notify({ db, session:saved, team, command:alert.command }))?.warning || warning
    } catch {
      warning = 'Match saved. Parent notifications could not be confirmed.'
    }
  }
  return { session: present(saved), nowMs: Date.now(), warning, ...(sync ? { accepted } : {}) }
}
