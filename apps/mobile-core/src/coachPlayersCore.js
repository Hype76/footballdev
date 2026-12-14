import { normalizePersonName } from '../../../src/lib/person-name.js'
import { PLAYER_SECTIONS } from '../../../src/lib/player-participation.js'
import { CAPABILITIES, getFeatureAccess } from '../../../src/lib/paywall-access.js'

export const COACH_PLAYER_SECTIONS = PLAYER_SECTIONS
export const COACH_PLAYER_CONTACT_TYPES = Object.freeze(['parent', 'self', 'both'])

function normalize(value) {
  return String(value ?? '').trim()
}

const POSITION_ABBREVIATIONS = new Set(['GK', 'CB', 'LB', 'RB', 'LWB', 'RWB', 'SW', 'DM', 'CDM', 'CM', 'AM', 'CAM', 'LM', 'RM', 'LW', 'RW', 'CF', 'ST', 'SS'])

function normalizePosition(value) {
  const position = normalize(value)
  const abbreviation = position.toUpperCase()
  return POSITION_ABBREVIATIONS.has(abbreviation) ? abbreviation : position
}

function normalizeContacts(value, fallbackName = '', fallbackEmail = '', contactType = 'parent') {
  const source = Array.isArray(value) ? value : []
  const rows = Array.isArray(value) ? source : [{ name: fallbackName, email: fallbackEmail, type: contactType }]
  return rows
    .map((contact) => ({
      email: normalize(contact?.email ?? contact?.parentEmail).toLowerCase(),
      name: normalize(contact?.name ?? contact?.parentName),
      type: ['parent', 'self'].includes(normalize(contact?.type).toLowerCase())
        ? normalize(contact.type).toLowerCase()
        : contactType === 'self' ? 'self' : 'parent',
    }))
    .filter((contact) => contact.name || contact.email)
}

function normalizeCount(value) {
  const count = Number(value)
  return Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0
}

export function normalizeCoachParentAppInstallationStatus(row = {}) {
  const hasServerCounts = [
    'parent_contact_count',
    'parent_app_contact_count',
    'parentAppContactCount',
    'installed_contact_count',
    'parentAppInstalledContactCount',
  ].some((key) => Object.prototype.hasOwnProperty.call(row, key))
  const explicitAvailability = row.parent_app_installation_status_available ?? row.parentAppInstallationStatusAvailable
  const available = explicitAvailability === true || (explicitAvailability !== false && hasServerCounts)
  const contactCount = normalizeCount(
    row.parent_contact_count
      ?? row.parent_app_contact_count
      ?? row.parentAppContactCount,
  )
  const installedCount = Math.min(
    contactCount,
    normalizeCount(row.installed_contact_count ?? row.parentAppInstalledContactCount),
  )
  return Object.freeze({ available, contactCount, installedCount })
}

export function formatCoachParentAppInstallationStatus(status = {}) {
  if (status.available !== true) return ''
  const contactCount = normalizeCount(status.contactCount)
  const installedCount = Math.min(contactCount, normalizeCount(status.installedCount))
  if (contactCount === 0) return 'Parent app: no Parent contacts'
  return `Parent app: ${installedCount} of ${contactCount} installed`
}

export function normalizeCoachPlayer(row, { canViewContacts = true } = {}) {
  const contactType = COACH_PLAYER_CONTACT_TYPES.includes(normalize(row.contact_type ?? row.contactType).toLowerCase())
    ? normalize(row.contact_type ?? row.contactType).toLowerCase()
    : row.is_adult || row.isAdult ? 'self' : 'parent'
  const contacts = canViewContacts
    ? normalizeContacts((row.parent_contacts ?? row.parentContacts)?.length ? (row.parent_contacts ?? row.parentContacts) : undefined, row.parent_name ?? row.parentName, row.parent_email ?? row.parentEmail, contactType)
    : []
  const parentAppInstallation = normalizeCoachParentAppInstallationStatus(row)
  return Object.freeze({
    archivedAt: normalize(row.archived_at ?? row.archivedAt),
    clubId: normalize(row.club_id ?? row.clubId),
    contactType,
    dateOfBirth: normalize(row.date_of_birth ?? row.dateOfBirth),
    createdAt: normalize(row.created_at ?? row.createdAt),
    id: normalize(row.id),
    notes: normalize(row.notes),
    parentContacts: contacts,
    parentEmail: contacts[0]?.email || '',
    parentName: contacts[0]?.name || '',
    parentAppContactCount: parentAppInstallation.contactCount,
    parentAppInstallationStatusAvailable: parentAppInstallation.available,
    parentAppInstalledContactCount: parentAppInstallation.installedCount,
    playerName: normalizePersonName(row.player_name ?? row.playerName) || 'Unnamed player',
    positions: (Array.isArray(row.positions) ? row.positions : []).map(normalizePosition).filter(Boolean),
    section: normalize(row.section) || 'Trial',
    playerTypeRules: row.playerTypeRules || null,
    shirtNumber: normalize(row.shirt_number ?? row.shirtNumber),
    status: normalize(row.status || 'active').toLowerCase() || 'active',
    team: normalize(row.team),
    teamId: normalize(row.team_id ?? row.teamId),
    updatedAt: normalize(row.updated_at ?? row.updatedAt),
  })
}

export function normalizeCoachPlayerEvaluation(row) {
  const comments = row?.comments && typeof row.comments === 'object' ? row.comments : {}
  return Object.freeze({
    averageScore: row.average_score ?? row.averageScore ?? null,
    comments: normalize(comments.overall || row.overall_comments || row.notes),
    createdAt: normalize(row.created_at ?? row.createdAt),
    date: normalize(row.date),
    fieldValues: row.form_responses && typeof row.form_responses === 'object' ? row.form_responses : {},
    formName: normalize(row.feedback_form_name ?? row.formName),
    hasFormSnapshot: Array.isArray(row.feedback_form_snapshot?.fields),
    formFields: Array.isArray(row.feedback_form_snapshot?.fields) ? row.feedback_form_snapshot.fields : [],
    id: normalize(row.id),
    playerId: normalize(row.player_id ?? row.playerId),
    scores: row.scores && typeof row.scores === 'object' ? row.scores : {},
    session: normalize(row.session),
    status: normalize(row.status),
  })
}

export function normalizeCoachPlayerField(row) {
  const supportedTypes = ['text', 'textarea', 'number', 'select', 'score_1_5', 'score_1_10', 'yes_no', 'traffic_light']
  const type = normalize(row.type).toLowerCase()
  return Object.freeze({
    id: normalize(row.id),
    isEnabled: row.is_enabled !== false && row.isEnabled !== false,
    label: normalize(row.label) || 'Field',
    options: (Array.isArray(row.options) ? row.options : []).map(normalize).filter(Boolean),
    orderIndex: Number(row.order_index ?? row.orderIndex ?? 0),
    required: row.required === true,
    type: supportedTypes.includes(type) ? type : 'text',
  })
}

export function filterCoachPlayers(players = [], { query = '', section = 'all', status = 'active' } = {}) {
  const needle = normalize(query).toLowerCase()
  const requestedStatus = normalize(status).toLowerCase()
  return players.filter((player) => {
    if (section !== 'all' && player.section !== section) return false
    if (requestedStatus !== 'all') {
      const playerStatus = normalize(player.status).toLowerCase()
      const matchesStatus = requestedStatus === 'active'
        ? ['active', 'promoted'].includes(playerStatus)
        : playerStatus === requestedStatus
      if (!matchesStatus) return false
    }
    if (!needle) return true
    return [player.playerName, player.shirtNumber, player.team, ...(player.positions || [])]
      .some((value) => normalize(value).toLowerCase().includes(needle))
  })
}

export function getCoachPlayerMutationPolicy({ context, player = null } = {}) {
  const canMutate = context?.paymentAccess?.canMutate === true && Number(context?.roleRank || 0) >= 20 && Boolean(context?.teamId) && getFeatureAccess({ ...context, teamId: context?.activeTeamId || context?.teamId }, CAPABILITIES.players).allowed
  const canCreateTrial = getFeatureAccess({ ...context, teamId: context?.activeTeamId || context?.teamId }, CAPABILITIES.trialPlayers).allowed
  const canViewDevelopment = getFeatureAccess({ ...context, teamId: context?.activeTeamId || context?.teamId }, CAPABILITIES.basicDevelopmentRecords).allowed
  const canViewPlayerNotes = getFeatureAccess({ ...context, teamId: context?.activeTeamId || context?.teamId }, CAPABILITIES.playerNotes).allowed
  return Object.freeze({
    canArchive: false,
    canCreate: canMutate,
    canCreateTrial,
    canViewDevelopment,
    canViewPlayerNotes,
    canEdit: canMutate && player?.status !== 'archived',
    canRemoveFromTeam: canMutate && Number(context.roleRank) >= 50
      && Boolean(player?.id && player.clubId && player.clubId === context.clubId)
      && player.teamId === context.teamId && player.status === 'active'
      && !['parent_portal', 'adult_player', 'super_admin'].includes(context.role),
    canTransferTeam: false,
    onlineRequired: true,
  })
}

export function buildCoachPlayerPayload({ context, form }) {
  const playerName = normalizePersonName(form?.playerName)
  if (!playerName) throw new Error('Add the Player name.')
  const teamId = normalize(context?.activeTeamId || context?.teamId)
  const teamName = normalize(context?.activeTeamName || context?.teamName)
  if (!context?.clubId || !teamId) throw new Error('Choose an active Team context.')
  const section = normalize(form?.section) || 'Trial'
  const contactType = COACH_PLAYER_CONTACT_TYPES.includes(normalize(form?.contactType).toLowerCase())
    ? normalize(form.contactType).toLowerCase()
    : 'parent'
  const contacts = normalizeContacts(form?.parentContacts, form?.parentName, form?.parentEmail, contactType)
  const seenEmails = new Set()
  for (const contact of contacts) {
    if (contact.email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(contact.email)) throw new Error('Enter a valid contact email address.')
    if (contact.email && seenEmails.has(contact.email)) throw new Error('Each contact must have a different email address.')
    if (contact.email) seenEmails.add(contact.email)
  }
  const primaryContact = contacts[0] || { email: '', name: '' }
  return Object.freeze({
    club_id: context.clubId,
    contact_type: contactType,
    ...(['self', 'both'].includes(contactType) && form?.dateOfBirth !== undefined ? { date_of_birth: form.dateOfBirth || null } : {}),
    notes: normalize(form?.notes),
    parent_contacts: contacts,
    parent_email: primaryContact.email,
    parent_name: primaryContact.name,
    player_name: playerName,
    positions: (Array.isArray(form?.positions) ? form.positions : normalize(form?.positions).split(','))
      .map(normalizePosition)
      .filter(Boolean),
    section,
    shirt_number: normalize(form?.shirtNumber),
    team: teamName,
    team_id: teamId,
  })
}

export function coachPlayerFormFromPlayer(player = null, { canCreateTrial = true } = {}) {
  return {
    contactType: player?.contactType || 'parent',
    dateOfBirth: normalize(player?.dateOfBirth),
    notes: normalize(player?.notes),
    parentContacts: player?.parentContacts?.length ? player.parentContacts : [{ email: '', name: '', type: 'parent' }],
    playerName: normalize(player?.playerName),
    positions: (player?.positions || []).join(', '),
    section: player?.section || (canCreateTrial ? 'Trial' : 'Squad'),
    shirtNumber: normalize(player?.shirtNumber),
  }
}

export function getCoachPlayerSensitiveFieldPolicy(context) {
  const operationalStaff = Number(context?.roleRank || 0) >= 20 && Boolean(context?.activeTeamId || context?.teamId)
  return Object.freeze({
    canViewContactDetails: operationalStaff,
    canViewPrivateNotes: operationalStaff,
    wrongTeamFailsClosed: true,
  })
}
