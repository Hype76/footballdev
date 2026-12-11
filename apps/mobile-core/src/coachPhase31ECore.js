import { canPlayerJoinFixture } from '../../../src/lib/player-participation.js'

export const COACH_PHASE_31E_DOMAINS = Object.freeze([
  'development',
  'resources',
  'chat',
  'messages',
  'polls',
  'invites',
])

export const COACH_PHASE_31E_COMMUNICATION_POLICY = Object.freeze({
  communications: 'disabled',
  schedules: 'disabled',
  realEmail: 0,
  realPush: 0,
  sms: 0,
  realCustomerChat: 0,
  syntheticMarker: 'FP TEST',
})

export const COACH_PHASE_31E_BACKEND_DELTAS = Object.freeze([
  Object.freeze({ category: 'A', capability: 'Development reads and private drafts', authority: 'evaluations, feedback_forms, form_fields, evaluation_drafts, RLS' }),
  Object.freeze({ category: 'A', capability: 'Development final records', authority: 'canonical evaluation payload, form snapshot, plan enforcement, RLS' }),
  Object.freeze({ category: 'A', capability: 'Resource reads, links, sharing, and signed access', authority: 'resource_library_items and Resource Library RPCs' }),
  Object.freeze({ category: 'A', capability: 'Coach Chat', authority: 'staff_chat tables, membership RLS, and Coach Chat RPCs' }),
  Object.freeze({ category: 'A', capability: 'Parent Chat Coach view', authority: 'get_parent_chat_* and send_parent_chat_message RPCs' }),
  Object.freeze({ category: 'A', capability: 'Poll management', authority: 'create_team_poll and set_team_poll_status RPCs' }),
  Object.freeze({ category: 'A', capability: 'Availability and invite reads', authority: 'Match Day, training availability, and Calendar invite read models' }),
  Object.freeze({ category: 'B', capability: 'Communication delivery proof', authority: 'test adapter must retain communications disabled and return intent only' }),
  Object.freeze({ category: 'C', capability: 'Standalone Coach Messages inbox', authority: 'current web product exposes communication history and domain-specific sends, not a separate Coach inbox model' }),
  Object.freeze({ category: 'D', capability: 'Large file upload and library governance', authority: 'web-only upload, archive, retention, and bulk library administration' }),
  Object.freeze({ category: 'D', capability: 'Development PDF and sharing administration', authority: 'server-owned report snapshot and governed web confirmation flow' }),
  Object.freeze({ category: 'E', capability: 'Generic offline mutation replay', authority: 'unnecessary and unsafe for communication, sharing, polls, invites, and finalisation' }),
])

const DEVELOPMENT_FIELD_TYPES = new Set([
  'text', 'textarea', 'number', 'numeric', 'rating', 'score', 'score_1_5', 'score_1_10',
  'select', 'option', 'radio', 'boolean', 'checkbox',
])
const INVITE_STATUSES = new Set([
  'awaiting', 'pending', 'available', 'unavailable', 'maybe', 'selected', 'not_selected',
  'responded', 'cancelled', 'closed', 'expired', 'stale',
])
const AVAILABILITY_RESPONSE_STATUSES = new Set(['available', 'unavailable', 'maybe'])

function normalize(value) {
  return String(value ?? '').trim()
}

export function getCoachAvailabilityMatches(matches = [], teamId, today = new Date().toISOString().slice(0, 10)) {
  return matches
    .filter((match) => match.teamId === teamId && ['scheduled', 'scorer_request'].includes(match.status))
    .filter((match) => !match.matchDate || String(match.matchDate).slice(0, 10) >= today)
    .sort((left, right) => String(left.matchDate || '9999').localeCompare(String(right.matchDate || '9999')))
    .slice(0, 20)
}

export function buildCoachAvailabilityTimeline({ trainingGroups = [], matches = [] } = {}) {
  return [
    ...(Array.isArray(trainingGroups) ? trainingGroups : []).map((item) => ({
      date: normalize(item?.occurrenceDate),
      id: normalize(item?.key || item?.eventId),
      item,
      kind: 'training',
      title: normalize(item?.title) || 'Training',
    })),
    ...(Array.isArray(matches) ? matches : []).map((item) => ({
      date: normalize(item?.matchDate),
      id: normalize(item?.id),
      item,
      kind: 'match',
      title: normalize(item?.opponent) || 'Opponent to be confirmed',
    })),
  ].sort((left, right) =>
    String(left.date || '9999-12-31').localeCompare(String(right.date || '9999-12-31')) ||
    left.title.localeCompare(right.title) ||
    left.kind.localeCompare(right.kind) ||
    left.id.localeCompare(right.id),
  )
}

export function getCoachChatModalTopInset({ platform = '', safeAreaTop = 0 } = {}) {
  const measuredInset = Number(safeAreaTop)
  const safeInset = Number.isFinite(measuredInset) ? Math.max(0, measuredInset) : 0
  const platformMinimum = normalize(platform).toLowerCase() === 'ios' ? 44 : 0
  return Math.max(safeInset, platformMinimum)
}

function relation(value) {
  return Array.isArray(value) ? value[0] : value
}

function normalizeOptions(value) {
  return (Array.isArray(value) ? value : [])
    .map((option, index) => {
      if (typeof option === 'string') return { id: `option-${index + 1}`, label: normalize(option), value: normalize(option) }
      const label = normalize(option?.label ?? option?.value)
      return label ? {
        id: normalize(option?.id) || `option-${index + 1}`,
        label,
        value: normalize(option?.value) || label,
      } : null
    })
    .filter(Boolean)
}

export function normalizeCoachDevelopmentField(field = {}, index = 0) {
  const rawType = normalize(field.type || field.field_type).toLowerCase().replaceAll('-', '_') || 'text'
  const type = DEVELOPMENT_FIELD_TYPES.has(rawType) ? rawType : 'text'
  return Object.freeze({
    id: normalize(field.id || field.key || field.field_key) || `field-${index + 1}`,
    label: normalize(field.label || field.name) || `Field ${index + 1}`,
    type,
    options: normalizeOptions(field.options),
    required: field.required === true,
    enabled: field.is_enabled !== false && field.enabled !== false,
    parentVisible: field.parent_visible === true || field.parentVisible === true || field.visibility === 'parent_shared',
    staffPrivate: field.staff_private === true || field.staffPrivate === true || field.visibility === 'staff_private',
    roleRank: Number(field.minimum_role_rank ?? field.minimumRoleRank ?? 20),
    orderIndex: Number(field.order_index ?? field.orderIndex ?? index),
    ...(field.metricKey || field.metric_key ? {
      metricKey: normalize(field.metricKey ?? field.metric_key), categoryKey: normalize(field.categoryKey ?? field.category_key),
      categoryLabel: normalize(field.categoryLabel ?? field.category_label), includeInProgressChart: field.includeInProgressChart === true || field.include_in_progress_chart === true,
    } : {}),
  })
}

export function normalizeCoachDevelopmentForm(row = {}) {
  const fields = (Array.isArray(row.fields) ? row.fields : [])
    .map(normalizeCoachDevelopmentField)
    .filter((field) => field.enabled)
    .sort((left, right) => left.orderIndex - right.orderIndex)
  return Object.freeze({
    id: normalize(row.id),
    installedFormId: normalize(row.installed_form_id ?? row.installedFormId),
    isPlatformTemplate: row.is_platform_template === true || row.isPlatformTemplate === true,
    name: normalize(row.name || row.title) || 'Development form',
    templateKey: normalize(row.template_key ?? row.templateKey),
    teamId: normalize(row.team_id ?? row.teamId),
    createdBy: normalize(row.created_by ?? row.createdBy),
    accessScope: normalize(row.access_scope ?? row.accessScope) || 'team',
    updatedAt: normalize(row.updated_at ?? row.updatedAt),
    ageGroup: normalize(row.age_group ?? row.ageGroup),
    status: normalize(row.status) || (row.archived_at ? 'archived' : 'active'),
    version: Number(row.version ?? 1),
    fields: Object.freeze(fields),
  })
}

export function resolveCoachDevelopmentForm(forms = [], requestedId = '') {
  const available = Array.isArray(forms) ? forms.filter((form) => normalize(form?.id)) : []
  const requested = normalize(requestedId)
  return available.find((form) => normalize(form.id) === requested) || available[0] || null
}

export function validateCoachDevelopmentValues(form, values = {}, roleRank = 20) {
  const errors = []
  const normalizedValues = {}
  for (const field of form?.fields || []) {
    if (Number(roleRank || 0) < field.roleRank) continue
    const rawValue = values[field.id]
    const isEmpty = rawValue === null || rawValue === undefined || rawValue === '' || (Array.isArray(rawValue) && rawValue.length === 0)
    if (field.required && isEmpty) errors.push(`${field.label} is required.`)
    if (isEmpty) {
      normalizedValues[field.id] = field.type === 'boolean' || field.type === 'checkbox' ? false : ''
      continue
    }
    if (['number', 'numeric', 'rating', 'score', 'score_1_5', 'score_1_10'].includes(field.type)) {
      const value = Number(rawValue)
      if (!Number.isFinite(value)) errors.push(`${field.label} must be a number.`)
      const max = field.type === 'score_1_5' ? 5 : field.type === 'score_1_10' ? 10 : null
      if (max && (value < 0 || value > max)) errors.push(`${field.label} must be between 0 and ${max}.`)
      normalizedValues[field.id] = value
    } else if (['select', 'option', 'radio'].includes(field.type)) {
      const selected = normalize(rawValue)
      if (field.options.length && !field.options.some((option) => option.value === selected || option.id === selected)) {
        errors.push(`${field.label} has an unsupported option.`)
      }
      normalizedValues[field.id] = selected
    } else if (field.type === 'boolean' || field.type === 'checkbox') {
      normalizedValues[field.id] = rawValue === true || rawValue === 'true'
    } else {
      normalizedValues[field.id] = normalize(rawValue)
    }
  }
  return Object.freeze({ errors: Object.freeze(errors), valid: errors.length === 0, values: Object.freeze(normalizedValues) })
}

export function splitCoachDevelopmentVisibility(form, values = {}) {
  const parentShared = {}
  const staffPrivate = {}
  for (const field of form?.fields || []) {
    if (!(field.id in values)) continue
    if (field.parentVisible && !field.staffPrivate) parentShared[field.id] = values[field.id]
    else staffPrivate[field.id] = values[field.id]
  }
  return Object.freeze({ parentShared: Object.freeze(parentShared), staffPrivate: Object.freeze(staffPrivate) })
}

export function normalizeCoachDevelopmentRecord(row = {}) {
  return Object.freeze({
    id: normalize(row.id),
    playerId: normalize(row.player_id ?? row.playerId),
    playerName: normalize(row.player_name ?? row.playerName) || 'Player',
    teamId: normalize(row.team_id ?? row.teamId),
    sessionId: normalize(row.session_id ?? row.sessionId),
    formId: normalize(row.feedback_form_id ?? row.formId),
    formName: normalize(row.feedback_form_name ?? row.formName),
    status: normalize(row.status).toLowerCase() || 'submitted',
    date: normalize(row.date),
    averageScore: row.average_score ?? row.averageScore ?? null,
    formResponses: row.form_responses && typeof row.form_responses === 'object' ? row.form_responses : {},
    comments: row.comments && typeof row.comments === 'object' ? row.comments : {},
    parentShared: row.parent_shared === true || row.parentShared === true,
    createdByName: normalize(row.created_by_name ?? row.createdByName ?? row.coach),
    createdAt: normalize(row.created_at ?? row.createdAt),
  })
}

export function normalizeCoachResource(row = {}) {
  const team = relation(row.teams)
  const external = relation(row.resource_library_external_links)
  const links = (row.resource_library_links || row.links || []).filter((link) => !link.removed_at && !link.removedAt)
  const externalUrl = normalize(row.external_url ?? row.externalUrl ?? external?.external_url)
  const mimeType = normalize(row.mime_type ?? row.mimeType)
  const isFormationBoard = mimeType === 'application/vnd.footballplayer.formation-board+json'
    || externalUrl.includes('/resources/formation-boards')
  return Object.freeze({
    id: normalize(row.id),
    clubId: normalize(row.club_id ?? row.clubId),
    teamId: normalize(row.team_id ?? row.teamId),
    teamName: normalize(team?.name ?? row.teamName),
    title: normalize(row.title) || 'Resource',
    description: normalize(row.description),
    category: normalize(row.category) || 'general',
    type: normalize(row.resource_type ?? row.resourceType) || (externalUrl ? 'external_link' : 'file'),
    externalUrl,
    storageBucket: normalize(row.storage_bucket ?? row.storageBucket),
    storagePath: normalize(row.storage_path ?? row.storagePath),
    originalFilename: normalize(row.original_filename ?? row.originalFilename),
    mimeType,
    isFormationBoard,
    fileSizeBytes: Number(row.file_size_bytes ?? row.fileSizeBytes ?? 0),
    archivedAt: normalize(row.archived_at ?? row.archivedAt),
    expiresAt: normalize(row.expires_at ?? row.expiresAt),
    links: Object.freeze(links.map((link) => Object.freeze({
      id: normalize(link.id), linkedType: normalize(link.linked_type ?? link.linkedType), linkedId: normalize(link.linked_id ?? link.linkedId),
      calendarOccurrenceDate: normalize(link.calendar_occurrence_date ?? link.calendarOccurrenceDate),
      parentVisible: link.parent_visible === true || link.parentVisible === true, shareDescription: normalize(link.share_description ?? link.shareDescription),
    }))),
    updatedAt: normalize(row.updated_at ?? row.updatedAt),
  })
}

export function getCoachResourceErrorMessage(error) {
  const message = normalize(error?.message || error)
  if (message.includes('formation_board_resource_assignment_forbidden')) {
    return 'Published Formation Boards are already Team Resources and cannot be assigned again.'
  }
  if (/network request failed/i.test(message)) return 'This Resource could not be opened. Check the connection and try again.'
  return message || 'This Resource could not be opened.'
}

export function validateCoachResourceUrl(value) {
  const url = normalize(value)
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') return Object.freeze({ safe: false, reason: 'Only HTTPS resource links are supported.' })
    if (parsed.username || parsed.password) return Object.freeze({ safe: false, reason: 'Resource links cannot contain credentials.' })
    return Object.freeze({ safe: true, url: parsed.href })
  } catch {
    return Object.freeze({ safe: false, reason: 'Add a valid HTTPS resource link.' })
  }
}

export function normalizeCoachChatRoom(row = {}, kind = 'staff') {
  return Object.freeze({
    id: normalize(row.id),
    kind,
    type: normalize(row.type ?? row.room_type),
    title: normalize(row.title) || (kind === 'staff' ? 'Coach Chat' : 'Parent Chat'),
    clubId: normalize(row.club_id ?? row.clubId),
    clubName: normalize(row.club_name ?? row.clubName),
    teamId: normalize(row.team_id ?? row.teamId),
    teamName: normalize(row.team_name ?? row.teamName),
    playerId: normalize(row.player_id ?? row.playerId),
    playerName: normalize(row.player_name ?? row.playerName),
    matchDayId: normalize(row.match_day_id ?? row.matchDayId),
    opponent: normalize(row.opponent),
    matchDate: normalize(row.match_date ?? row.matchDate),
    kickoffTime: normalize(row.kickoff_time ?? row.kickoffTime),
    kickoffTimeTbc: row.kickoff_time_tbc === true || row.kickoffTimeTbc === true,
    childNames: Object.freeze((Array.isArray(row.child_names ?? row.childNames) ? (row.child_names ?? row.childNames) : []).map(normalize).filter(Boolean)),
    status: normalize(row.status) || 'active',
    unreadCount: Number(row.unread_count ?? row.unreadCount ?? 0),
    latestMessage: normalize(row.latest_message ?? row.latestMessage),
    latestMessageAt: normalize(row.latest_message_at ?? row.latestMessageAt ?? row.last_message_at),
    canPost: row.can_post !== false && row.canPost !== false,
    members: Object.freeze((row.staff_chat_members || row.members || []).map((member) => Object.freeze({
      userId: normalize(member.user_id ?? member.userId), archivedAt: normalize(member.archived_at ?? member.archivedAt),
    }))),
  })
}

export function getCoachChatRoomDisplay(room = {}) {
  const kind = normalize(room.kind)
  const type = normalize(room.type)
  const teamName = normalize(room.teamName) || 'Team'
  const playerName = normalize(room.playerName) || normalize(room.childNames?.[0])
  const opponent = normalize(room.opponent)
  const matchDate = normalize(room.matchDate).slice(0, 10)
  const kickoff = room.kickoffTimeTbc ? 'Time TBC' : normalize(room.kickoffTime).slice(0, 5)
  let title = normalize(room.title) || (kind === 'staff' ? 'Coach Chat' : 'Parent Chat')
  let context = teamName

  if (kind === 'parent' && ['parent_staff', 'player_staff'].includes(type) && playerName) {
    title = `${playerName} | Chat with Coaches`
    context = teamName
  } else if (kind === 'parent' && type === 'match_squad') {
    title = `${teamName} v ${opponent || 'Opponent'}`
    context = [matchDate, kickoff].filter(Boolean).join(' at ')
  } else if (kind === 'parent' && type === 'team') {
    context = `${teamName} | Parents and Team Coaches`
  } else if (kind === 'parent' && playerName) {
    title = `${playerName} | ${title}`
  }

  return Object.freeze({ context, title })
}

const COACH_CHAT_ROOM_SECTION_DEFINITIONS = Object.freeze([
  Object.freeze({ key: 'team', title: 'Team Chat' }),
  Object.freeze({ key: 'staff', title: 'Coaches' }),
  Object.freeze({ key: 'parents', title: 'Parents' }),
  Object.freeze({ key: 'players', title: 'Players' }),
  Object.freeze({ key: 'match_day', title: 'Match Day' }),
  Object.freeze({ key: 'other', title: 'Other conversations' }),
])

export function getCoachChatRoomSectionKey(room = {}) {
  const kind = normalize(room.kind)
  const type = normalize(room.type)
  if (kind === 'parent' && type === 'team') return 'team'
  if (kind === 'staff') return 'staff'
  if (kind === 'parent' && type === 'parent_staff') return 'parents'
  if (kind === 'parent' && type === 'player_staff') return 'players'
  if (kind === 'parent' && type === 'match_squad') return 'match_day'
  return 'other'
}

export function hasCoachChatRoomActivity(room = {}) {
  return Number(room.unreadCount || 0) > 0
    || Boolean(normalize(room.latestMessage))
    || Boolean(normalize(room.latestMessageAt))
}

function sortCoachChatRooms(rooms = []) {
  return [...rooms].sort((left, right) => {
    const leftUnread = Math.max(0, Number(left.unreadCount || 0))
    const rightUnread = Math.max(0, Number(right.unreadCount || 0))
    return Number(rightUnread > 0) - Number(leftUnread > 0)
      || rightUnread - leftUnread
      || normalize(right.latestMessageAt).localeCompare(normalize(left.latestMessageAt))
      || getCoachChatRoomDisplay(left).title.localeCompare(getCoachChatRoomDisplay(right).title)
  })
}

export function buildCoachChatRoomSections(rooms = []) {
  const availableRooms = Array.isArray(rooms) ? rooms : []
  return Object.freeze(COACH_CHAT_ROOM_SECTION_DEFINITIONS.map((definition) => {
    const sectionRooms = availableRooms.filter((room) => getCoachChatRoomSectionKey(room) === definition.key)
    const keepEmptyVisible = ['team', 'staff'].includes(definition.key)
    const activeRooms = sortCoachChatRooms(sectionRooms.filter((room) => keepEmptyVisible || hasCoachChatRoomActivity(room)))
    const emptyRooms = keepEmptyVisible ? [] : sortCoachChatRooms(sectionRooms.filter((room) => !hasCoachChatRoomActivity(room)))
    return Object.freeze({
      ...definition,
      activeRooms: Object.freeze(activeRooms),
      emptyRooms: Object.freeze(emptyRooms),
      total: sectionRooms.length,
    })
  }).filter((section) => section.total > 0))
}

export function normalizeCoachChatMessage(row = {}) {
  const user = relation(row.users)
  return Object.freeze({
    id: normalize(row.id), roomId: normalize(row.room_id ?? row.roomId ?? row.conversation_id),
    senderId: normalize(row.sender_id ?? row.senderId), senderName: normalize(user?.display_name ?? user?.displayName ?? user?.name ?? user?.username ?? row.sender_name ?? row.senderName) || 'Chat participant',
    senderKind: normalize(row.sender_kind ?? row.senderKind), senderRole: normalize(row.sender_role ?? row.senderRole ?? user?.role_label),
    body: normalize(row.body), deletedAt: normalize(row.deleted_at ?? row.deletedAt), createdAt: normalize(row.created_at ?? row.createdAt),
  })
}

export function sanitizeCoachChatOfflineValue(value = {}) {
  const staff = Array.isArray(value?.staff) ? value.staff : []
  return Object.freeze({
    parent: Object.freeze([]),
    staff: Object.freeze(staff.map((room) => Object.freeze({
      ...room,
      latestMessage: '',
      unreadCount: 0,
    }))),
  })
}

export function hasUsableCoachPhase31ECache(domain, savedValue, cachedValue = savedValue) {
  if (!savedValue || typeof savedValue !== 'object') return false
  if (normalize(domain) !== 'chat') return true
  return Array.isArray(cachedValue?.staff) && cachedValue.staff.length > 0
}

export function isSyntheticCoachTarget(value) {
  return normalize(value).toUpperCase().includes(COACH_PHASE_31E_COMMUNICATION_POLICY.syntheticMarker)
}

export function assertSyntheticCoachCommunicationTarget(target) {
  if (!isSyntheticCoachTarget(target?.title) && !isSyntheticCoachTarget(target?.name) && !isSyntheticCoachTarget(target?.email)) {
    throw new Error('Only synthetic FP TEST communication targets are available in this test build.')
  }
}

export function normalizeCoachMessage(row = {}) {
  const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata : {}
  return Object.freeze({
    id: normalize(row.id), playerId: normalize(row.player_id ?? row.playerId), channel: normalize(row.channel),
    action: normalize(row.action), subject: normalize(metadata.subject || row.subject) || 'Communication update',
    body: normalize(metadata.body || row.body), status: normalize(row.status || metadata.status) || 'recorded',
    recipientName: normalize(metadata.recipientName || row.recipient_name), createdAt: normalize(row.created_at ?? row.createdAt),
    readAt: normalize(row.read_at ?? row.readAt), archivedAt: normalize(row.archived_at ?? row.archivedAt),
  })
}

export function normalizeCoachPoll(row = {}, currentUserId = '') {
  const team = relation(row.teams)
  const options = normalizeOptions(row.options)
  const votes = Array.isArray(row.poll_votes) ? row.poll_votes : Array.isArray(row.votes) ? row.votes : []
  const anonymous = row.anonymous === true || row.is_anonymous === true || row.hide_votes === true
  return Object.freeze({
    id: normalize(row.id), clubId: normalize(row.club_id ?? row.clubId), teamId: normalize(row.team_id ?? row.teamId), teamName: normalize(team?.name ?? row.teamName),
    title: normalize(row.title) || 'Poll', description: normalize(row.description), audience: normalize(row.audience) === 'staff' ? 'staff' : 'parents',
    pollType: ['text', 'time', 'awards'].includes(normalize(row.poll_type ?? row.pollType)) ? normalize(row.poll_type ?? row.pollType) : 'text',
    options: Object.freeze(options), status: normalize(row.status) === 'closed' ? 'closed' : 'open', closesAt: normalize(row.closes_at ?? row.closesAt),
    allowMultiple: row.allow_multiple === true || row.allowMultiple === true, maxChoices: row.max_choices ?? row.maxChoices ?? null,
    allowVoteChanges: row.allow_vote_changes !== false && row.allowVoteChanges !== false, anonymous,
    notifyResultsOnClose: row.notify_results_on_close === true || row.notifyResultsOnClose === true,
    resultsNotifiedAt: normalize(row.results_notified_at ?? row.resultsNotifiedAt),
    votes: Object.freeze(votes.map((vote) => Object.freeze({
      optionId: normalize(vote.option_id ?? vote.optionId), voterName: anonymous ? '' : normalize(vote.voter_name ?? vote.voterName),
      voterEmail: anonymous ? '' : normalize(vote.voter_email ?? vote.voterEmail),
    }))),
    currentOptionIds: Object.freeze(votes.filter((vote) => normalize(vote.auth_user_id ?? vote.authUserId) === normalize(currentUserId)).map((vote) => normalize(vote.option_id ?? vote.optionId)).filter(Boolean)),
    createdAt: normalize(row.created_at ?? row.createdAt),
  })
}

export function summarizeCoachPoll(poll) {
  const counts = Object.fromEntries((poll?.options || []).map((option) => [option.id, 0]))
  for (const vote of poll?.votes || []) if (vote.optionId in counts) counts[vote.optionId] += 1
  return Object.freeze((poll?.options || [])
    .map((option, index) => ({ ...option, count: counts[option.id] || 0, sourceIndex: index }))
    .sort((left, right) => right.count - left.count || left.sourceIndex - right.sourceIndex)
    .map((option, index) => {
      const rankedOption = { ...option, rank: index + 1 }
      delete rankedOption.sourceIndex
      return Object.freeze(rankedOption)
    }))
}

export function buildCoachPollClosesAt(dateValue, timeValue) {
  const dateMatch = normalize(dateValue).match(/^(\d{2})-(\d{2})-(\d{4})$/)
  const timeMatch = normalize(timeValue).match(/^(\d{2}):(\d{2})$/)
  if (!dateMatch && !timeMatch) return ''
  if (!dateMatch || !timeMatch) return null
  const date = new Date(
    Number(dateMatch[3]),
    Number(dateMatch[2]) - 1,
    Number(dateMatch[1]),
    Number(timeMatch[1]),
    Number(timeMatch[2]),
    0,
    0,
  )
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString()
}

export function canRespondToCoachInviteOnBehalf(user, invite) {
  return Boolean(user?.id && user.clubId && user.activeTeamId && Number(user.roleRank || 0) >= 20
    && invite?.clubId === user.clubId && invite.teamId === user.activeTeamId
    && ['match', 'training'].includes(invite.kind) && !invite.cancelled && !invite.stale
    && !isCoachInviteParticipationRemoved(invite))
}

export function getCoachInviteAvailabilityTargets(user, invites, status, stale = false) {
  if (!['available', 'unavailable'].includes(status)) return []
  return invites.filter(invite => canRespondToCoachInviteOnBehalf(user, invite)
    && !invite.attendancePending && (!stale || invite.attendancePreparation) && invite.status !== status)
}

// Identify the same response before optional offline preparation completes.
export function getCoachInviteAttendanceChoice(invite) {
  if (invite?.coachUserId && invite.id) return { route: 'coach_self_training', target: { attendanceId: invite.id } }
  if (!invite?.eventId || !invite.playerId) return null
  const target = { eventId: invite.eventId, playerId: invite.playerId }
  if (invite.kind === 'match') return { route: 'coach_player_match', target }
  return invite.kind === 'training' && invite.occurrenceDate
    ? { route: 'coach_player_training', target: { ...target, occurrenceDate: invite.occurrenceDate, ...(invite.requestId ? { requestId: invite.requestId } : {}) } } : null
}

export function projectCoachInviteReceipt(invite, receipt) {
  if (!receipt || invite.attendancePending || invite.cancelled || invite.stale || isCoachInviteParticipationRemoved(invite)) return invite
  const displayedAt = Date.parse(invite.attendanceResponseAt || invite.lastRespondedAt || invite.respondedAt)
  if (displayedAt >= Date.parse(receipt.respondedAt)) return invite
  return { ...invite, status: receipt.status, responseState: receipt.status,
    respondedAt: receipt.respondedAt, lastRespondedAt: receipt.respondedAt, attendanceResponseAt: receipt.respondedAt, attendanceSaved: true,
    attendancePreparation: undefined }
}

export function getCoachInvitePendingLabel(invite) {
  if (!invite?.attendancePending) return ''
  if (['conflict', 'rejected'].includes(invite.attendancePendingStatus)) return 'Review'
  if (invite.attendancePendingStatus === 'retryable') return 'Sync needed'
  return invite.attendancePendingStatus === 'pending' ? 'Queued' : 'Saving'
}

export function isCoachInviteParticipationRemoved(invite) {
  return invite?.kind === 'match' && (invite.allParticipationRemoved ?? invite.participationRemoved) === true
}

export function normalizeCoachInvite(row = {}, kind = 'calendar') {
  const deliveryQueue = Array.isArray(row.scheduled_email_queue)
    ? row.scheduled_email_queue[0]
    : row.scheduled_email_queue
  const rawStatus = normalize(row.status).toLowerCase().replaceAll(' ', '_')
  const responseStatus = normalize(row.response ?? row.response_state ?? row.availability_status).toLowerCase().replaceAll(' ', '_')
  const sentAt = normalize(row.sent_at ?? row.email_sent_at ?? row.invited_at ?? row.sentAt ?? deliveryQueue?.provider_accepted_at)
  const deliveryState = normalize(row.delivery_state ?? row.deliveryState ?? deliveryQueue?.delivery_state).toLowerCase().replaceAll(' ', '_')
  const respondedAt = normalize(row.responded_at ?? row.respondedAt)
  const responseSource = normalize(row.response_source ?? row.responseSource).toLowerCase()
  const lastError = normalize(row.last_error ?? row.lastError)
  const cancelled = Boolean(row.cancelled_at ?? row.cancelledAt) || (kind !== 'training' && rawStatus === 'cancelled')
  const deleted = Boolean(row.deleted_at ?? row.deletedAt)
  const resolvedStatus = AVAILABILITY_RESPONSE_STATUSES.has(responseStatus)
    ? responseStatus
    : kind === 'training' && ['cancelled', 'failed', 'queued', 'sending', 'sent'].includes(rawStatus)
      ? 'awaiting'
      : rawStatus === 'responded'
        ? 'awaiting'
        : INVITE_STATUSES.has(rawStatus)
          ? rawStatus
          : INVITE_STATUSES.has(responseStatus)
            ? responseStatus
            : 'awaiting'
  const status = deleted ? 'stale' : cancelled ? 'cancelled' : resolvedStatus
  const eventId = kind === 'match'
    ? normalize(row.match_day_id ?? row.eventId ?? row.calendar_event_id)
    : normalize(row.calendar_event_id ?? row.eventId ?? row.session_id)
  const deliveryStatus = deliveryState === 'delivered'
    ? 'delivered'
    : sentAt || ['provider_accepted', 'sent', 'responded'].includes(deliveryState || rawStatus)
      ? 'sent'
    : lastError && ['cancelled', 'failed'].includes(rawStatus)
      ? 'delivery_issue'
      : ['cancelled', 'expired'].includes(rawStatus)
        ? 'not_sent'
        : 'queued'
  const recurrenceFrequency = normalize(row.recurrence_frequency ?? row.recurrenceFrequency).toLowerCase() || 'none'
  return Object.freeze({
    id: normalize(row.id), kind, eventId, clubId: normalize(row.club_id ?? row.clubId),
    ...(kind === 'training' ? { requestId: normalize(row.request_id ?? row.requestId) } : {}),
    occurrenceDate: normalize(row.occurrence_date ?? row.occurrenceDate),
    eventAt: normalize(row.occurrence_starts_at ?? row.event_at ?? row.eventAt),
    eventDate: normalize(row.match_date ?? row.event_date ?? row.eventDate ?? row.occurrence_date ?? row.occurrenceDate),
    expiresAt: normalize(row.response_deadline_at ?? row.expires_at ?? row.expiresAt),
    teamId: normalize(row.team_id ?? row.teamId), playerId: normalize(row.player_id ?? row.playerId), playerName: normalize(row.player_name ?? row.playerName) || 'Player',
    title: normalize(row.title ?? row.event_title ?? row.session_title ?? row.opponent) || 'Invitation', status,
    response: normalize(row.response ?? row.response_state ?? row.availability_status), sentAt, respondedAt,
    ...(row.attendance_response_at || row.attendanceResponseAt ? { attendanceResponseAt: normalize(row.attendance_response_at ?? row.attendanceResponseAt) } : {}),
    transportCanOfferLift: Boolean(row.transport_can_offer_lift ?? row.transportCanOfferLift),
    transportNeedsLift: Boolean(row.transport_needs_lift ?? row.transportNeedsLift),
    transportSeatsOffered: Number(row.transport_seats_offered ?? row.transportSeatsOffered ?? 0) || 0,
    deliveryState, deliveryStatus, lastError, note: normalize(row.note), respondedByName: normalize(row.responded_by_name ?? row.respondedByName), responseSource,
    recurrenceFrequency, recurring: recurrenceFrequency !== 'none',
    participationRemoved: Boolean(row.token_revoked_at) && normalize(row.token_revoked_reason) === 'event_participation_removed',
    stale: deleted || status === 'stale', cancelled,
  })
}

export function getCoachInviteRemovalScope(invite = {}) {
  const recurringTraining = invite.kind === 'training' && invite.recurring === true
  return Object.freeze({
    occurrenceDate: recurringTraining ? normalize(invite.occurrenceDate) : null,
    scope: recurringTraining ? 'occurrence' : 'event',
    sourceType: invite.kind === 'match' ? 'match-day' : 'calendar',
  })
}

export function getCoachInviteStatusLabel(status, kind = '') {
  const normalized = normalize(status).toLowerCase().replaceAll(' ', '_')
  const training = normalize(kind).toLowerCase() === 'training'
  if (normalized === 'available') return training ? 'Attending' : 'Available'
  if (normalized === 'unavailable') return training ? 'Not attending' : 'Not available'
  if (normalized === 'maybe') return 'Maybe'
  if (['awaiting', 'pending', 'responded'].includes(normalized)) return 'Awaiting response'
  if (normalized === 'selected') return 'Selected'
  if (normalized === 'not_selected') return 'Not selected'
  if (normalized === 'cancelled') return 'Cancelled'
  if (normalized === 'stale') return 'No longer active'
  if (normalized === 'closed') return 'Closed'
  if (normalized === 'expired') return 'Expired'
  return 'Awaiting response'
}

export function getCoachInviteDeliveryLabel(deliveryStatus) {
  const normalized = normalize(deliveryStatus).toLowerCase().replaceAll(' ', '_')
  if (normalized === 'delivered') return 'Delivered'
  if (normalized === 'sent') return 'Sent'
  if (normalized === 'delivery_issue') return 'Delivery issue'
  if (normalized === 'not_sent') return 'Invitation not sent'
  return 'Queued'
}

export function getCoachInviteDeliveryProgress(invite = {}) {
  const deliveryState = normalize(invite.deliveryState ?? invite.deliveryStatus).toLowerCase().replaceAll(' ', '_')
  const sent = Boolean(normalize(invite.sentAt)) || ['sent', 'provider_accepted', 'delivered'].includes(deliveryState)
  const delivered = deliveryState === 'delivered'
  const responseSource = normalize(invite.responseSource).toLowerCase()
  const seen = Boolean(normalize(invite.respondedAt)) && responseSource !== 'staff_on_behalf'

  return Object.freeze({ delivered, seen, sent })
}

export function summarizeCoachInvites(rows = []) {
  const summary = {
    attending: 0,
    maybe: 0,
    awaitingResponse: 0,
    notAttending: 0,
    invitationNotSent: 0,
    deliveryIssue: 0,
    selected: 0,
    notSelected: 0,
    stale: 0,
    cancelled: 0,
  }
  for (const row of Array.isArray(rows) ? rows : []) {
    const status = normalize(row?.status).toLowerCase()
    const deliveryStatus = normalize(row?.deliveryStatus).toLowerCase()
    if (isCoachInviteParticipationRemoved(row)) summary.removed = (summary.removed || 0) + 1
    else if (status === 'available') summary.attending += 1
    else if (status === 'unavailable') summary.notAttending += 1
    else if (status === 'maybe') summary.maybe += 1
    else if (status === 'not_selected') summary.notSelected += 1
    else if (status === 'selected') summary.selected += 1
    else if (status === 'stale') summary.stale += 1
    else if (status === 'cancelled') summary.cancelled += 1
    else if (deliveryStatus === 'delivery_issue') summary.deliveryIssue += 1
    else if (deliveryStatus === 'not_sent') summary.invitationNotSent += 1
    else summary.awaitingResponse += 1
  }
  return Object.freeze({
    ...summary,
    available: summary.attending,
    unavailable: summary.notAttending,
    awaiting: summary.awaitingResponse,
  })
}

function getCoachInviteStatusPriority(status) {
  const normalizedStatus = normalize(status).toLowerCase()
  if (['available', 'unavailable', 'maybe', 'selected', 'not_selected', 'responded'].includes(normalizedStatus)) return 3
  if (['awaiting', 'pending'].includes(normalizedStatus)) return 2
  return 1
}

function getCoachInviteSortTime(invite = {}) {
  const parsed = Date.parse(normalize(invite.respondedAt || invite.sentAt))
  return Number.isNaN(parsed) ? 0 : parsed
}

function getCoachInviteDeliveryPriority(deliveryStatus) {
  const normalized = normalize(deliveryStatus).toLowerCase()
  if (normalized === 'delivered') return 5
  if (normalized === 'sent') return 4
  if (normalized === 'queued') return 3
  if (normalized === 'not_sent') return 2
  if (normalized === 'delivery_issue') return 1
  return 0
}

export function collapseCoachInvitesByPlayer(rows = []) {
  const invitesByPlayer = new Map()
  for (const invite of Array.isArray(rows) ? rows : []) {
    const eventId = normalize(invite?.eventId)
    const playerId = normalize(invite?.playerId)
    const key = eventId && playerId ? `${eventId}:${playerId}` : normalize(invite?.id)
    if (!key) continue
    const current = invitesByPlayer.get(key)
    if (!current) {
      invitesByPlayer.set(key, Object.freeze({ ...invite, allParticipationRemoved: isCoachInviteParticipationRemoved(invite) }))
      continue
    }
    const priorityDifference = getCoachInviteStatusPriority(invite?.status) - getCoachInviteStatusPriority(current?.status)
    const deliveryPriorityDifference = getCoachInviteDeliveryPriority(invite?.deliveryStatus) - getCoachInviteDeliveryPriority(current?.deliveryStatus)
    const participationRemoved = current.participationRemoved === true || invite.participationRemoved === true
    const allParticipationRemoved = isCoachInviteParticipationRemoved(current) && isCoachInviteParticipationRemoved(invite)
    if (
      priorityDifference > 0
      || (priorityDifference === 0 && deliveryPriorityDifference > 0)
      || (priorityDifference === 0 && deliveryPriorityDifference === 0 && getCoachInviteSortTime(invite) > getCoachInviteSortTime(current))
    ) {
      invitesByPlayer.set(key, Object.freeze({ ...invite, participationRemoved, allParticipationRemoved }))
    } else {
      invitesByPlayer.set(key, Object.freeze({ ...current, participationRemoved, allParticipationRemoved }))
    }
  }
  return Object.freeze([...invitesByPlayer.values()])
}

export function getCoachPlayersWithoutAvailabilityRequest(players = [], invites = [], eventId = '', fixtureType = '') {
  const normalizedEventId = normalize(eventId)
  const requestedPlayerIds = new Set(
    collapseCoachInvitesByPlayer(invites)
      .filter((invite) => normalize(invite?.eventId) === normalizedEventId && !invite?.cancelled && !invite?.stale)
      .map((invite) => normalize(invite?.playerId))
      .filter(Boolean),
  )
  return Object.freeze((Array.isArray(players) ? players : []).filter((player) => (!fixtureType || canPlayerJoinFixture(player, fixtureType)) && !requestedPlayerIds.has(normalize(player?.id))))
}

export function toggleCoachInvitePlayerSelection(selectedPlayerIds = [], playerId = '') {
  const normalizedPlayerId = normalize(playerId)
  const selected = [...new Set((Array.isArray(selectedPlayerIds) ? selectedPlayerIds : []).map(normalize).filter(Boolean))]
  if (!normalizedPlayerId) return Object.freeze(selected)
  return Object.freeze(selected.includes(normalizedPlayerId)
    ? selected.filter((id) => id !== normalizedPlayerId)
    : [...selected, normalizedPlayerId])
}

export function getSelectedCoachInvites(invites = [], selectedPlayerIds = []) {
  const selected = new Set((Array.isArray(selectedPlayerIds) ? selectedPlayerIds : []).map(normalize).filter(Boolean))
  return Object.freeze(collapseCoachInvitesByPlayer(invites).filter((invite) => selected.has(normalize(invite?.playerId))))
}

export function canResendSelectedCoachInvites(invites = []) {
  const selected = Array.isArray(invites) ? invites : []
  // A withdrawal enables read-only preview. The server revalidates every recipient.
  return selected.length > 0 && selected.every((invite) =>
    (['awaiting', 'pending'].includes(normalize(invite?.status).toLowerCase())
      || (invite?.kind === 'match' && invite?.participationRemoved === true)) && !invite?.stale && !invite?.cancelled)
}

export function canFollowUpSelectedCoachInvites(invites = []) {
  return Array.isArray(invites) && invites.length > 0 && invites.every(invite =>
    ['match', 'training'].includes(invite.kind) && ['maybe', 'awaiting', 'pending'].includes(normalize(invite.status).toLowerCase()) && !invite.stale && !invite.cancelled && !isCoachInviteParticipationRemoved(invite))
}

export function isCoachMatchAvailabilityRequestCreationApplied(data, matchDayId, playerIds = []) {
  const expectedMatch = normalize(matchDayId)
  const expectedPlayers = new Set((playerIds || []).map(normalize).filter(Boolean))
  if (!expectedMatch || expectedPlayers.size === 0) return false
  for (const invite of data?.match || []) {
    if (normalize(invite.eventId) !== expectedMatch || invite.stale || invite.cancelled) continue
    expectedPlayers.delete(normalize(invite.playerId))
  }
  return expectedPlayers.size === 0
}

export function getCoachPhase31EOfflinePolicy(domain) {
  const key = normalize(domain)
  if (!COACH_PHASE_31E_DOMAINS.includes(key)) return Object.freeze({ cache: false, mutations: 'blocked' })
  return Object.freeze({
    cache: true,
    sensitiveFields: key === 'chat' || key === 'messages' ? 'minimal' : 'scoped',
    mutations: 'online_required',
    replay: 'disabled',
  })
}

export function getCoachPhase31EAccess({ domain, entity = null, mutation = false, stale = false, user } = {}) {
  const key = normalize(domain)
  const role = normalize(user?.role).toLowerCase()
  const roleRank = Number(user?.roleRank || 0)
  if (!COACH_PHASE_31E_DOMAINS.includes(key)) return Object.freeze({ allowed: false, reason: 'Unsupported Coach domain.' })
  if (!user?.id || !user?.clubId || roleRank < 20 || ['parent_portal', 'adult_player', 'super_admin'].includes(role)) {
    return Object.freeze({ allowed: false, reason: 'Active operational Coach membership is required.' })
  }
  if (['development', 'resources', 'chat', 'messages', 'polls', 'invites'].includes(key) && !user?.activeTeamId) {
    return Object.freeze({ allowed: false, reason: 'Choose an active Team context.' })
  }
  if (entity?.teamId && entity.teamId !== user.activeTeamId) return Object.freeze({ allowed: false, reason: 'Wrong Team context.' })
  if (user?.contextStatus && user.contextStatus !== 'active') return Object.freeze({ allowed: false, reason: 'Coach membership is inactive.' })
  if (user?.teamArchivedAt || user?.clubArchivedAt) return Object.freeze({ allowed: false, reason: 'Archived context is read-only.' })
  if (entity?.archivedAt || entity?.deletedAt || entity?.stale) return Object.freeze({ allowed: false, reason: 'This item is archived or unavailable.' })
  if (!mutation) return Object.freeze({ allowed: true, reason: '' })
  if (stale) return Object.freeze({ allowed: false, reason: 'Reconnect before making changes.' })
  if (user?.hasActivePlanAccess !== true) return Object.freeze({ allowed: false, reason: 'Operational changes are blocked while payment is required.' })
  if (['resources', 'polls', 'invites'].includes(key) && roleRank < 50) return Object.freeze({ allowed: false, reason: 'Manager authority is required.' })
  if (key === 'polls' && entity?.status === 'closed') return Object.freeze({ allowed: false, reason: 'Closed Polls are read-only.' })
  return Object.freeze({ allowed: true, reason: '' })
}
