import { supabase } from '../../mobile-core/src/supabase'
import { withMobileAsyncTimeout } from '../../mobile-core/src/http'
import { assertCoachCapability, assertCoachOperationalMutation } from '../../mobile-core/src/coachOperationalData'
import { validateCoachDevelopmentValues } from '../../mobile-core/src/coachPhase31ECore'
import { CAPABILITIES } from '../../../src/lib/paywall-access.js'

async function request(user, operation, args = {}) {
  assertCoachOperationalMutation(user, { requiresTeam: true })
  assertCoachCapability(user, CAPABILITIES.assessments)
  if (user.isOfflineProfile) throw new Error('Connect to use team assessments.')
  const { data, error } = await withMobileAsyncTimeout(() => supabase.rpc('coach_team_assessment_' + operation, {
    p_club_id: user.clubId, p_team_id: user.activeTeamId, ...args,
  }))
  if (error?.code === '40001' || error?.message === 'team_assessment_version_conflict') {
    throw Object.assign(new Error('Another coach changed this assessment. Reload the latest version before saving.'), { code: 'STALE_CONFLICT' })
  }
  if (error?.code === '42501') throw new Error('Check your team and template access. This assessment may no longer be shared.')
  if (error || !data) throw new Error('The team assessment could not be confirmed. Check your connection and try again.')
  return data
}

function checkEntry(entry, expected) {
  if (!entry?.id || !entry.playerId || !entry.formId || !entry.ownerId || !Number.isSafeInteger(entry.version) || entry.version < 0
    || (expected && (entry.id !== expected.id || entry.playerId !== expected.playerId || entry.formId !== expected.formId || entry.ownerId !== expected.ownerId))) {
    throw new Error('The assessment details changed. Refresh team assessments.')
  }
  return entry
}

export async function listTeamAssessments(user) {
  const rows = await request(user, 'list')
  if (!Array.isArray(rows)) throw new Error('Refresh team assessments to try again.')
  return rows.map(row => checkEntry(row))
}

export async function openTeamAssessment(user, entry) {
  return checkEntry(await request(user, 'open', { p_draft_id: entry.id }), entry)
}

export async function setTeamAssessmentAccess(user, entry, shared) {
  if (entry.ownerId !== user.id) throw new Error('Only the creator can change access.')
  return checkEntry(await request(user, 'access', {
    p_draft_id: entry.id, p_version: entry.version, p_shared: shared,
  }), entry)
}

export async function saveTeamAssessment(user, entry, version, values, notes, form) {
  if (entry.formId !== form.id) throw new Error('Reopen the matching assessment template.')
  const checked = validateCoachDevelopmentValues({ ...form, fields: form.fields.map(field => ({ ...field, required: false })) }, values, user.roleRank)
  if (Object.keys(values).some(key => !Object.hasOwn(checked.values, key))) throw new Error('The fields have changed. Reopen this assessment.')
  if (!checked.valid) throw new Error(checked.errors[0])
  return checkEntry(await request(user, 'save', {
    p_draft_id: entry.id, p_version: version, p_values: checked.values, p_notes: notes,
  }), entry)
}

export async function listTeamAssessmentHistory(user, entry) {
  const rows = await request(user, 'history', { p_draft_id: entry.id })
  if (!Array.isArray(rows) || rows.some(row => !Number.isSafeInteger(row.version) || !Array.isArray(row.allowedFieldIds) || !row.values || typeof row.values !== 'object')) {
    throw new Error('Assessment history could not be read. Try again.')
  }
  return rows
}
