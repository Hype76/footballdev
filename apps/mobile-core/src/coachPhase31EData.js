import * as Crypto from 'expo-crypto'
import { prepareAttendanceChoices } from './attendanceCommandData'
import { sameDevelopmentSave } from './developmentOfflineCore'
import { canBuildCoachDevelopmentTemplate, validateCoachDevelopmentTemplate } from './coachDevelopmentTemplateCore.js'
import { wakeChatMobileNotificationProcessor } from '../../../src/lib/chat-notification-wake'
import { CAPABILITIES, getPlanLimit } from '../../../src/lib/paywall-access.js'
import { getMobileRuntimeConfig } from './config'
import {
  assertCoachCapability,
  assertCoachOperationalMutation,
  assertCoachOperationalRead,
  getCoachEntryIdentity,
  recordCoachOperationalAudit,
} from './coachOperationalData'
import { fetchJsonWithTimeout, joinApiPath } from './http'
import { getAccessToken, supabase } from './supabase'
import { subscribeToMobileChatRoom } from './chatRealtime'
import { getCoachMatchDayList } from './coachMatchDayData'
import { normalizeCoachMatchAvailability, readAllPages, readCoachMatchAvailability } from './coachAvailabilityData.js'
import { getCoachPlayerList } from './coachPlayersData'
import {
  assertSyntheticCoachCommunicationTarget,
  normalizeCoachChatMessage,
  normalizeCoachChatRoom,
  normalizeCoachDevelopmentField,
  normalizeCoachDevelopmentForm,
  normalizeCoachDevelopmentRecord,
  normalizeCoachInvite,
  getCoachInviteRemovalScope,
  normalizeCoachMessage,
  normalizeCoachPoll,
  normalizeCoachResource,
  splitCoachDevelopmentVisibility,
  validateCoachDevelopmentValues,
  validateCoachResourceUrl,
} from './coachPhase31ECore'

const config = getMobileRuntimeConfig('coach')

function normalize(value) {
  return String(value ?? '').trim()
}

function requestId(prefix) {
  void prefix
  return Crypto.randomUUID()
}

function assertCanonicalMutation(user, options = {}) {
  assertCoachOperationalMutation(user, options)
  if (!config.isUsable || !['test', 'production'].includes(config.supabaseEnvironment)) {
    throw new Error('Coach mutation environment is not approved.')
  }
}

function assertSyntheticTargetInTest(target) {
  if (!config.isProduction) assertSyntheticCoachCommunicationTarget(target)
}

function assertTeamEntity(user, entity, label) {
  if (entity?.teamId && entity.teamId !== user?.activeTeamId) {
    throw new Error(`${label} is not available in the active Team context.`)
  }
}

function assertParentChatTeam(user, room) {
  if (room?.kind === 'parent' && (!room.teamId || room.teamId !== user?.activeTeamId)) {
    throw new Error('Parent Chat is not assigned to the active Team context.')
  }
}

function getStarterSelectionId(templateKey, version) {
  const key = normalize(templateKey)
  const parsedVersion = Number(version || 0)
  return key && Number.isInteger(parsedVersion) && parsedVersion > 0
    ? `platform-starter:${key}:${parsedVersion}`
    : ''
}

async function rpc(name, parameters, signal) {
  const query = supabase.rpc(name, parameters)
  const { data, error } = await (signal ? query.abortSignal(signal) : query)
  if (error) throw error
  return data
}

function isTransientChatError(error) {
  const signal = normalize(`${error?.code || ''} ${error?.message || error}`).toLowerCase()
  return signal.includes('network')
    || signal.includes('failed to fetch')
    || signal.includes('timed out')
    || signal.includes('timeout')
}

async function sendChatWithSafeRetry(name, parameters) {
  let lastError
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await rpc(name, parameters)
    } catch (error) {
      lastError = error
      if (!isTransientChatError(error) || attempt === 1) break
    }
  }
  throw lastError
}

export async function getCoachDevelopmentSummary(user) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  const { data, error } = await supabase.from('evaluation_drafts')
    .select('id,player_id,draft_data,status,last_saved_at')
    .eq('club_id', user.clubId).eq('team_id', user.activeTeamId)
    .eq('created_by_user_id', user.id).eq('status', 'draft').eq('report_type', 'development_record')
  if (error) throw error
  return { drafts: (data || []).map(draft => ({
    id: draft.id, playerId: normalize(draft.player_id),
    formId: normalize(draft.draft_data?.selectedFeedbackFormId || draft.draft_data?.draftContext?.formId),
    values: draft.draft_data?.responseValues || {}, notes: draft.draft_data?.notes || '',
    status: draft.status, savedAt: draft.last_saved_at,
  })) }
}

export async function getCoachDevelopmentWorkspace(user, { onWorkspaceReady, includeHistory = true } = {}) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  // History is useful, but must not prevent opening or saving an assessment.
  const history = includeHistory ? Promise.resolve(supabase.from('evaluations').select('*').eq('club_id', user.clubId).eq('team_id', user.activeTeamId).order('date', { ascending: false }).order('created_at', { ascending: false }).limit(250))
    .catch(error => ({ error })) : Promise.resolve({ data: [] })
  const [playersResult, formsResult, legacyFieldsResult, draftsResult, starterFormsResult, starterPreferencesResult, teamResult] = await Promise.all([
    supabase.from('players').select('id,player_name,section,status,team,team_id').eq('club_id', user.clubId).eq('team_id', user.activeTeamId).neq('status', 'archived').order('player_name'),
    supabase.from('feedback_forms').select('*').eq('club_id', user.clubId).eq('team_id', user.activeTeamId).is('archived_at', null).order('name'),
    supabase.from('form_fields').select('*').eq('club_id', user.clubId).or(`team_id.eq.${user.activeTeamId},team_id.is.null`).eq('is_enabled', true).order('order_index'),
    supabase.from('evaluation_drafts').select('*').eq('club_id', user.clubId).eq('team_id', user.activeTeamId).eq('created_by_user_id', user.id).eq('status', 'draft').eq('report_type', 'development_record').order('last_saved_at', { ascending: false }).limit(25),
    supabase.from('feedback_form_starter_templates').select('*').eq('is_current', true).order('age_min').order('name'),
    supabase.from('feedback_form_starter_preferences').select('template_key,hidden').eq('club_id', user.clubId).eq('team_id', user.activeTeamId),
    supabase.from('teams').select('age_group').eq('club_id', user.clubId).eq('id', user.activeTeamId).maybeSingle(),
  ])
  const hardError = playersResult.error || draftsResult.error
  if (hardError) throw hardError
  const legacyFields = legacyFieldsResult.error ? [] : (legacyFieldsResult.data || []).map(normalizeCoachDevelopmentField)
  const teamForms = formsResult.error ? [] : (formsResult.data || [])
  const hiddenStarterKeys = new Set((starterPreferencesResult.error ? [] : starterPreferencesResult.data || [])
    .filter((preference) => preference.hidden === true)
    .map((preference) => normalize(preference.template_key)))
  const installedStarterForms = new Map(teamForms
    .filter((form) => normalize(form.starter_template_key))
    .map((form) => [normalize(form.starter_template_key), form]))
  const teamAgeGroup = teamResult.error ? '' : normalize(teamResult.data?.age_group)
  const starterForms = (starterFormsResult.error ? [] : starterFormsResult.data || [])
    .filter((form) => !hiddenStarterKeys.has(normalize(form.template_key)))
    .map((form) => {
      const installed = installedStarterForms.get(normalize(form.template_key))
      return normalizeCoachDevelopmentForm({
        ...form,
        age_group: form.age_band || teamAgeGroup,
        id: getStarterSelectionId(form.template_key, form.version),
        installed_form_id: installed?.id || '',
        is_platform_template: true,
        team_id: user.activeTeamId,
      })
    })
  const customForms = teamForms
    .filter((form) => !normalize(form.starter_template_key))
    .map((form) => normalizeCoachDevelopmentForm({ ...form, fields: form.fields || legacyFields }))
  const forms = [...starterForms, ...customForms]
  if (forms.length === 0 && legacyFields.length > 0) {
    forms.push(normalizeCoachDevelopmentForm({ id: 'canonical-default', name: 'Development record', team_id: user.activeTeamId, fields: legacyFields }))
  }
  const workspace = Object.freeze({
    players: Object.freeze((playersResult.data || []).map((player) => Object.freeze({
      id: player.id, playerName: normalize(player.player_name), section: normalize(player.section), status: normalize(player.status), team: normalize(player.team), teamId: normalize(player.team_id),
    }))),
    records: Object.freeze([]),
    historyLoading: includeHistory,
    historyError: '',
    forms: Object.freeze(forms),
    drafts: Object.freeze(draftsResult.error ? [] : (draftsResult.data || []).map((draft) => Object.freeze({
      id: draft.id, playerId: normalize(draft.player_id), formId: normalize(draft.draft_data?.selectedFeedbackFormId || draft.draft_data?.draftContext?.formId),
      values: draft.draft_data?.responseValues || {}, notes: draft.draft_data?.notes || '', clientSaveVersion: Number(draft.client_save_version || draft.draft_data?.draftMeta?.clientSaveVersion || 0),
      lastSavedAt: draft.last_saved_at || '', status: draft.status,
    }))),
  })
  onWorkspaceReady?.(workspace)
  const evaluationsResult = await history
  return Object.freeze({ ...workspace,
    records: Object.freeze((evaluationsResult.data || []).map(normalizeCoachDevelopmentRecord)),
    historyLoading: false,
    historyError: evaluationsResult.error ? 'Recent records could not be refreshed. Your assessment drafts are still available.' : '',
  })
}

export async function saveCoachDevelopmentTemplate(user, draft) {
  assertCanonicalMutation(user, { minimumRank: 50, requiresTeam: true })
  assertCoachCapability(user, CAPABILITIES.customDevelopmentFields)
  if (!canBuildCoachDevelopmentTemplate(user)) throw new Error('Template management is not available in this Coach context.')
  const validated = validateCoachDevelopmentTemplate(draft)
  const payload = { ...validated, club_id: user.clubId, team_id: user.activeTeamId, access_scope: 'creator',
    created_by: user.id, ...getCoachEntryIdentity(user), updated_by: user.id, ...getCoachEntryIdentity(user, 'updated') }
  let result
  try { result = await supabase.from('feedback_forms').insert(payload).select('*').single() }
  catch (error) { result = { error } }
  let saved = result.data
  const denied = ['42501', 'PGRST301', 'PGRST302'].includes(result.error?.code) || [401, 403].includes(result.status || result.error?.status)
  const uncertain = !denied && /network|failed to fetch|timed out|timeout/i.test(normalize(result.error?.message || result.error))
  if (result.error?.code === '23505' || uncertain) {
    const existing = await supabase.from('feedback_forms').select('*').eq('id', validated.id).eq('club_id', user.clubId).eq('team_id', user.activeTeamId).eq('created_by', user.id).maybeSingle()
    if (existing.error || !existing.data) {
      if (uncertain) throw result.error
      throw new Error('This template changed. Reopen it before saving.')
    }
    if (JSON.stringify(validateCoachDevelopmentTemplate(existing.data)) !== JSON.stringify(validated)) throw new Error('This template changed. Reopen it before saving.')
    saved = existing.data
  } else if (result.error) throw result.error
  if (!saved) throw new Error('The saved template could not be confirmed.')
  const template = normalizeCoachDevelopmentForm(saved)
  try { await recordCoachOperationalAudit({ user, action: 'feedback_form_created', entityType: 'feedback_form', entityId: saved.id, metadata: { formName: saved.name, fieldCount: saved.fields.length, accessScope: saved.access_scope } }) }
  catch (error) {
    const failure = new Error(error?.message || 'Activity confirmation could not be completed.', { cause: error })
    failure.savedTemplate = { ...template, auditPending: true }
    throw failure
  }
  return template
}

export async function setCoachDevelopmentTemplateAccess(user, template, accessScope) {
  assertCanonicalMutation(user, { minimumRank: 50, requiresTeam: true })
  assertCoachCapability(user, CAPABILITIES.customDevelopmentFields)
  if (!canBuildCoachDevelopmentTemplate(user) || template?.createdBy !== user.id || template?.teamId !== user.activeTeamId || !['creator', 'team'].includes(accessScope)) throw new Error('Only the template creator can change who may use it.')
  const { data, error } = await supabase.from('feedback_forms').update({ access_scope: accessScope, updated_at: new Date().toISOString(), updated_by: user.id, ...getCoachEntryIdentity(user, 'updated') })
    .eq('id', template.id).eq('club_id', user.clubId).eq('team_id', user.activeTeamId).eq('created_by', user.id).eq('updated_at', template.updatedAt).select('*').maybeSingle()
  if (error) throw error
  if (!data) throw new Error('This template changed. Reopen it before changing access.')
  await recordCoachOperationalAudit({ user, action: 'feedback_form_access_changed', entityType: 'feedback_form', entityId: data.id, metadata: { accessScope } })
  return normalizeCoachDevelopmentForm(data)
}

export async function saveCoachDevelopmentDraft(user, { draftId = '', form, player, values = {}, notes = '', clientSaveVersion = 0, offlineDraft = false } = {}) {
  assertCanonicalMutation(user, { requiresTeam: true })
  assertCoachCapability(user, CAPABILITIES.assessments)
  assertTeamEntity(user, player, 'Player')
  if (!form?.id || !player?.id) throw new Error('Choose a Player and Development form before saving a draft.')
  const validation = validateCoachDevelopmentValues(form, values, user.roleRank)
  const nextVersion = Math.max(Number(clientSaveVersion || 0) + 1, 1)
  const now = new Date().toISOString()
  const contextKey = ['development_record', user.activeTeamId, player.id, form.id].join(':')
  const row = {
    club_id: user.clubId,
    team_id: user.activeTeamId,
    player_id: player.id,
    created_by_user_id: user.id,
    report_type: 'development_record',
    context_key: contextKey,
    draft_data: {
      draftContext: { clubId: user.clubId, createdByUserId: user.id, formId: form.id, formType: 'development_record', playerId: player.id, playerName: player.playerName, teamId: user.activeTeamId, teamName: user.activeTeamName },
      responseValues: validation.values,
      notes,
      selectedFeedbackFormId: form.id,
      visibility: splitCoachDevelopmentVisibility(form, validation.values),
      draftMeta: { clientSaveVersion: nextVersion, clientSavedAt: now },
    },
    status: 'draft',
    client_save_version: nextVersion,
    last_saved_at: now,
    updated_at: now,
  }
  // A stable device-generated ID and exact version comparison allow an
  // interrupted save to be retried without duplicating or overwriting work.
  const readExisting = () => supabase.from('evaluation_drafts').select('*').eq('id', draftId)
    .eq('club_id', user.clubId).eq('team_id', user.activeTeamId).eq('created_by_user_id', user.id).maybeSingle()
  const matchesAttempt = existing => sameDevelopmentSave(existing, { playerId: player.id, formId: form.id,
    values: validation.values, notes, version: nextVersion })
  const resultFor = data => Object.freeze({ id: data.id, clientSaveVersion: Number(data.client_save_version || nextVersion), lastSavedAt: data.last_saved_at, values: data.draft_data?.responseValues || {} })
  let existing = null
  if (offlineDraft) {
    if (!draftId) throw new Error('A saved draft identifier is required.')
    const result = await readExisting()
    if (result.error) throw result.error
    existing = result.data
    if (matchesAttempt(existing)) return resultFor(existing)
    if (existing && (existing.status !== 'draft' || Number(existing.client_save_version) !== Number(clientSaveVersion))) {
      throw new Error('This draft changed on another device. Your saved work is kept on this phone for review.')
    }
    if (!existing && clientSaveVersion > 0) throw new Error('This draft is no longer available. Your saved work is kept on this phone.')
  }
  let query
  if (offlineDraft && !existing) {
    query = supabase.from('evaluation_drafts').insert({ ...row, id: draftId, created_at: now })
  } else if (offlineDraft) {
    query = supabase.from('evaluation_drafts').update(row).eq('id', draftId).eq('created_by_user_id', user.id)
      .eq('status', 'draft').eq('client_save_version', clientSaveVersion)
  } else
  if (draftId) {
    query = supabase.from('evaluation_drafts').update(row).eq('id', draftId).eq('created_by_user_id', user.id).eq('status', 'draft').lt('client_save_version', nextVersion)
  } else {
    query = supabase.from('evaluation_drafts').insert({ ...row, created_at: now })
  }
  const { data, error } = await query.select('*').single()
  if (error) {
    if (offlineDraft && error.code === '23505') {
      const retry = await readExisting()
      if (!retry.error && matchesAttempt(retry.data)) return resultFor(retry.data)
      throw new Error('A draft for this Player and form already exists. Your saved work is kept on this phone for review.')
    }
    throw error
  }
  return resultFor(data)
}

export async function discardCoachDevelopmentDraft(user, { draftId, playerId, formId, isCurrent = () => true }) {
  assertCanonicalMutation(user, { requiresTeam: true })
  assertCoachCapability(user, CAPABILITIES.assessments)
  if (!draftId || !playerId || !formId || !isCurrent()) throw new Error('Choose the saved assessment to cancel.')
  const read = () => supabase.from('evaluation_drafts').select('id,status,client_save_version,draft_data')
    .eq('id', draftId).eq('club_id', user.clubId).eq('team_id', user.activeTeamId)
    .eq('player_id', playerId).eq('created_by_user_id', user.id).maybeSingle()
  const existing = await read()
  if (existing.error) throw existing.error
  if (!existing.data || existing.data.status === 'discarded') return
  if (!isCurrent()) throw new Error('The selected account or team changed.')
  if (existing.data.status !== 'draft' || existing.data.draft_data?.selectedFeedbackFormId !== formId) throw new Error('This assessment has already finished or changed. Refresh Development before cancelling.')
  const now = new Date().toISOString()
  const result = await supabase.from('evaluation_drafts').update({ status: 'discarded', discarded_at: now, updated_at: now })
    .eq('id', draftId).eq('club_id', user.clubId).eq('team_id', user.activeTeamId).eq('created_by_user_id', user.id)
    .eq('status', 'draft').eq('client_save_version', existing.data.client_save_version).select('id').maybeSingle()
  if (result.error) throw result.error
  if (!result.data) {
    const retry = await read()
    if (retry.error || retry.data?.status !== 'discarded') throw new Error('This assessment changed. Cancellation is saved on this phone and will retry when connected.')
  }
}

export async function finalizeCoachDevelopmentRecord(user, { draftId = '', clientSaveVersion = 0, form, player, sessionId = '', values = {}, notes = '', shareWithParent = false, isCurrent = () => true } = {}) {
  const assertCurrent = () => {
    if (!isCurrent()) throw new Error('The selected account or team changed. Your saved record is kept on this phone.')
  }
  assertCurrent()
  assertCanonicalMutation(user, { requiresTeam: true })
  assertCoachCapability(user, CAPABILITIES.assessments)
  assertTeamEntity(user, player, 'Player')
  if (!form?.id || !player?.id) throw new Error('Choose a Player and Development form before finalising.')
  if (!draftId || !Number.isInteger(clientSaveVersion) || clientSaveVersion < 1) throw new Error('Sync the private draft before finalising.')
  const validation = validateCoachDevelopmentValues(form, values, user.roleRank)
  if (!validation.valid) throw new Error(validation.errors[0])
  let parentShareRequest = null
  let selectedParentLinkIds = []
  if (shareWithParent) {
    const accessToken = await getAccessToken()
    assertCurrent()
    if (!accessToken) throw new Error('Sign in again before sharing this Development record.')
    const endpoint = joinApiPath(config.apiBaseUrl, '.netlify/functions/send-parent-email')
    parentShareRequest = async (body) => {
      assertCurrent()
      const { ok, response, result } = await fetchJsonWithTimeout(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      assertCurrent()
      if (!ok || result?.success === false) {
        throw Object.assign(new Error(normalize(result?.message) || 'The Development record could not be shared with Parents.'), { status: response.status })
      }
      return result
    }
    const recipients = await parentShareRequest({ action: 'resolve_development_recipients', clubId: user.clubId, teamId: user.activeTeamId, playerId: player.id })
    selectedParentLinkIds = (recipients.recipients || []).map((recipient) => normalize(recipient.linkId)).filter(Boolean)
    if (selectedParentLinkIds.length === 0) throw new Error('No authorised Parent link is available for this Player.')
  }
  const { data: existingFinal, error: existingFinalError } = await supabase.from('evaluations')
    .select('id').eq('id', draftId).eq('club_id', user.clubId).eq('team_id', user.activeTeamId).eq('coach_id', user.id).maybeSingle()
  assertCurrent()
  if (existingFinalError) throw existingFinalError
  const monthStart = new Date()
  monthStart.setUTCDate(1)
  monthStart.setUTCHours(0, 0, 0, 0)
  const { count: monthlyCount, error: countError } = existingFinal ? {} : await supabase
    .from('evaluations')
    .select('id', { count: 'exact', head: true })
    .eq('club_id', user.clubId)
    .gte('created_at', monthStart.toISOString())
  assertCurrent()
  if (countError) throw countError
  const monthlyLimit = getPlanLimit(user, 'monthlyEvaluations')
  if (!existingFinal && monthlyLimit !== null && Number(monthlyCount || 0) >= monthlyLimit) {
    throw new Error('The monthly Development record limit has been reached for this plan.')
  }
  const scoreValues = form.fields
    .filter((field) => ['rating', 'score', 'score_1_5', 'score_1_10'].includes(field.type))
    .map((field) => Number(validation.values[field.id]))
    .filter(Number.isFinite)
  const scores = Object.fromEntries(form.fields
    .filter((field) => ['rating', 'score', 'score_1_5', 'score_1_10'].includes(field.type))
    .map((field) => [field.label, Number(validation.values[field.id])])
    .filter(([, value]) => Number.isFinite(value)))
  const now = new Date().toISOString()
  const evaluation = {
    club_id: user.clubId,
    team_id: user.activeTeamId,
    player_id: player.id,
    player_name: player.playerName,
    section: player.section,
    team: player.team || user.activeTeamName,
    session: sessionId ? 'Linked Session' : 'Development record',
    assessment_session_id: sessionId || null,
    date: now.slice(0, 10),
    status: 'Submitted',
    coach: normalize(user.displayName || user.name || user.email),
    coach_id: user.id,
    average_score: scoreValues.length ? Number((scoreValues.reduce((sum, value) => sum + value, 0) / scoreValues.length).toFixed(1)) : null,
    scores,
    comments: { overall: normalize(notes), strengths: '', improvements: '', selectedStrengths: [] },
    form_responses: validation.values,
    feedback_form_id: form.installedFormId || (form.isPlatformTemplate || form.id === 'canonical-default' ? null : form.id),
    feedback_form_name: form.name,
    feedback_form_version: form.version,
    feedback_form_snapshot: { id: form.id, name: form.name, version: form.version, fields: form.fields },
    ...getCoachEntryIdentity(user),
    updated_by: user.id,
    ...getCoachEntryIdentity(user, 'updated'),
  }
  assertCurrent()
  const data = await rpc('finalise_coach_mobile_assessment', {
    draft_id_value: draftId, expected_save_version_value: clientSaveVersion, evaluation_value: evaluation,
  })
  assertCurrent()
  let sharedRecipientCount = 0
  if (shareWithParent) {
    const report = await parentShareRequest({
      action: 'finalize_development_parent_report',
      clubId: user.clubId,
      teamId: user.activeTeamId,
      playerId: player.id,
      evaluationId: data.id,
      selectedParentLinkIds,
      includeAttendance: false,
      includeProgression: true,
      notifyParents: true,
    })
    sharedRecipientCount = Number(report.eligibleRecipients?.length || selectedParentLinkIds.length)
  }
  assertCurrent()
  await recordCoachOperationalAudit({ user, action: 'development_record_finalised', entityType: 'evaluation', entityId: data.id, metadata: { teamId: user.activeTeamId, playerId: player.id, formId: form.id, parentShared: shareWithParent, sharedRecipientCount, communicationDelivery: shareWithParent ? 'in_app' : 'disabled' } })
  assertCurrent()
  return Object.freeze({ ...normalizeCoachDevelopmentRecord(data), sharedRecipientCount })
}

export async function getCoachResources(user) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  const { data, error } = await supabase
    .from('resource_library_items')
    .select('*,teams:team_id(id,name),resource_library_links(*),resource_library_external_links(external_url)')
    .eq('club_id', user.clubId)
    .eq('team_id', user.activeTeamId)
    .is('archived_at', null)
    .order('updated_at', { ascending: false })
  if (error) throw error
  return (data || [])
    .map(normalizeCoachResource)
    .filter((item) => item.teamId === user.activeTeamId)
    .filter((item) => !item.expiresAt || new Date(item.expiresAt).getTime() > Date.now())
}

export async function createCoachExternalResource(user, { title = '', description = '', category = 'general', externalUrl = '' } = {}) {
  assertCanonicalMutation(user, { minimumRank: 50, requiresTeam: true })
  const safeUrl = validateCoachResourceUrl(externalUrl)
  if (!normalize(title)) throw new Error('Add a resource title.')
  if (!safeUrl.safe) throw new Error(safeUrl.reason)
  const data = await rpc('create_external_resource_library_item', {
    target_club_id: user.clubId, target_team_id: user.activeTeamId, title_value: normalize(title), description_value: normalize(description), category_value: normalize(category) || 'general', external_url_value: safeUrl.url,
  })
  return normalizeCoachResource(Array.isArray(data) ? data[0] : data)
}

export async function setCoachResourceSharing(user, resource, targets = [], shareDescription = '') {
  assertCanonicalMutation(user, { minimumRank: 50, requiresTeam: true })
  assertTeamEntity(user, resource, 'Resource')
  const safeTargets = (targets || []).filter((target) => target?.linkedId && ['player', 'team'].includes(target.linkedType) && (!target.teamId || target.teamId === user.activeTeamId))
  if (!resource?.id || safeTargets.length === 0) throw new Error('Choose an in-scope Resource and sharing target.')
  const data = await rpc('assign_resource_library_item_with_parent_notifications', {
    target_resource_id: resource.id,
    target_club_id: user.clubId,
    target_team_id: user.activeTeamId,
    targets_value: safeTargets.map((target) => ({ linkedType: target.linkedType, linkedId: target.linkedId, parentVisible: target.linkedType === 'player' && target.parentVisible === true })),
    share_description_value: normalize(shareDescription).slice(0, 500),
  })
  return data || []
}

export async function removeCoachResourceSharing(user, resource, linkId) {
  assertCanonicalMutation(user, { minimumRank: 50, requiresTeam: true })
  assertTeamEntity(user, resource, 'Resource')
  await rpc('remove_resource_library_link', { target_link_id: linkId, target_club_id: user.clubId, target_team_id: user.activeTeamId })
}

export async function getCoachResourceAccessUrl(user, resource) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  assertTeamEntity(user, resource, 'Resource')
  if (resource.type === 'external_link') {
    const safe = validateCoachResourceUrl(resource.externalUrl)
    if (!safe.safe) throw new Error(safe.reason)
    return safe.url
  }
  if (!resource.storageBucket || !resource.storagePath) throw new Error('This Resource file is unavailable.')
  const { data, error } = await supabase.storage.from(resource.storageBucket).createSignedUrl(resource.storagePath, 60)
  if (error || !data?.signedUrl) throw error || new Error('This Resource file is unavailable.')
  return data.signedUrl
}

function canOpenStaffRoom(user, room) {
  const membership = room.members.find((member) => member.userId === user.id && !member.archivedAt)
  if (!membership) return false
  return canOpenStaffRoomInContext(user, room)
}

function canOpenStaffRoomInContext(user, room) {
  if (room.type === 'team_staff' || room.type === 'player_staff') return room.teamId === user.activeTeamId
  if (room.type === 'club_staff') return normalize(user.role).toLowerCase() === 'admin' && normalize(user.workspaceScope).toLowerCase() === 'club'
  return ['direct', 'group'].includes(room.type)
}

async function assertStaffRoomActiveContext(user, room) {
  if (!room?.id || !canOpenStaffRoom(user, room)) {
    throw new Error('Coach Chat is not available for this membership.')
  }
  const allowed = await rpc('staff_chat_conversation_in_active_context', {
    active_team_id_value: user.activeTeamId || null,
    target_conversation_id: room.id,
  })
  if (!allowed) throw new Error('Coach Chat is not available in the active Team context.')
}

async function getCoachStaffChatRooms(user) {
  const rows = await rpc('get_staff_chat_unread_summary', { active_team_id_value: user.activeTeamId })
  const ids = (rows || []).map((row) => normalize(row.id)).filter(Boolean)
  if (!ids.length) return []
  const result = await supabase.from('staff_chat_conversations').select('*,staff_chat_members(*)')
    .eq('club_id', user.clubId).in('id', ids).order('last_message_at', { ascending: false, nullsFirst: false })
  if (result.error) throw result.error
  const unreadById = new Map((rows || []).map((row) => [normalize(row.id), Number(row.unread_count || 0)]))
  return (result.data || []).map((row) => normalizeCoachChatRoom({ ...row, unread_count: unreadById.get(normalize(row.id)) || 0 }, 'staff'))
    .filter((room) => canOpenStaffRoom(user, room))
}

export async function getCoachParentChatRooms(user, status, roomId = null) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  const rows = await rpc('get_coach_parent_chat_rooms', {
    active_team_id_value: user.activeTeamId, room_status_value: status, target_room_id_value: roomId,
  })
  return (rows || []).map(row => normalizeCoachChatRoom(row, 'parent'))
    .filter(room => room.teamId === user.activeTeamId && room.status === status && (!roomId || room.id === roomId))
}

export async function getCoachParentChatUnread(user, { signal } = {}) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  const rows = await rpc('get_coach_parent_chat_unread', { active_team_id_value: user.activeTeamId }, signal)
  return (rows || []).filter(row => normalize(row.team_id) === user.activeTeamId)
    .map(row => Object.freeze({ id: normalize(row.id), kind: 'parent', teamId: normalize(row.team_id), unreadCount: Number(row.unread_count || 0) }))
}

export async function getCoachChatRooms(user, { onStaffRoomsReady } = {}) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  const staffRequest = getCoachStaffChatRooms(user).then(staff => {
    onStaffRoomsReady?.(staff)
    return staff
  })
  const [staff, parent] = await Promise.all([staffRequest, getCoachParentChatRooms(user, 'active')])
  return Object.freeze({ staff: Object.freeze(staff), parent: Object.freeze(parent) })
}

export async function getCoachHomeChatSummary(user, { signal } = {}) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  const loadStaffSummary = async () => {
    const staffRows = await rpc('get_staff_chat_unread_summary', { active_team_id_value: user.activeTeamId }, signal)
    const ids = (staffRows || []).map(row => normalize(row.id)).filter(Boolean)
    if (!ids.length) return []
    // The current room metadata retains the full screen's tighter Club/Team filter.
    if (signal?.aborted) throw new Error('The Chat summary request was cancelled.')
    const query = supabase.from('staff_chat_conversations').select('id,type,team_id')
      .eq('club_id', user.clubId).in('id', ids)
    const metadata = await (signal ? query.abortSignal(signal) : query)
    if (metadata.error) throw metadata.error
    const unread = new Map((staffRows || []).map(row => [normalize(row.id), Number(row.unread_count || 0)]))
    return (metadata.data || []).map(row => ({
      id: normalize(row.id), kind: 'staff', type: normalize(row.type),
      teamId: normalize(row.team_id), unreadCount: unread.get(normalize(row.id)) || 0,
    })).filter(room => unread.has(room.id) && canOpenStaffRoomInContext(user, room)).map(Object.freeze)
  }
  const [staff, parent] = await Promise.all([loadStaffSummary(), getCoachParentChatUnread(user, { signal })])
  return Object.freeze({ staff: Object.freeze(staff), parent: Object.freeze(parent) })
}

export async function getCoachChatMessages(user, room) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  assertTeamEntity(user, room, 'Chat')
  assertParentChatTeam(user, room)
  if (!room?.id) return []
  if (room.kind === 'parent') {
    const data = await rpc('get_parent_chat_messages', {
      active_team_id_value: user.activeTeamId,
      target_room_id: room.id,
    })
    const senderIds = [...new Set((data || []).map((row) => normalize(row.sender_id ?? row.senderId)).filter(Boolean))]
    let currentNames = []
    if (senderIds.length > 0) {
      const result = await supabase.from('users').select('id, display_name, name, username').in('id', senderIds)
      if (!result.error) currentNames = result.data || []
    }
    const nameBySenderId = new Map(currentNames.map((profile) => [normalize(profile.id), profile]))
    return (data || []).map((row) => normalizeCoachChatMessage({
      ...row,
      users: nameBySenderId.get(normalize(row.sender_id ?? row.senderId)) || null,
    }))
  }
  await assertStaffRoomActiveContext(user, room)
  const { data, error } = await supabase.from('staff_chat_messages').select('*,users:sender_id(id,display_name,name,username,role_label)').eq('conversation_id', room.id).eq('club_id', user.clubId).order('created_at')
  if (error) throw error
  return (data || []).map(normalizeCoachChatMessage)
}

export function subscribeToCoachChatRoom(user, room, options = {}) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  assertTeamEntity(user, room, 'Chat')
  assertParentChatTeam(user, room)
  return subscribeToMobileChatRoom({
    kind: room.kind === 'staff' ? 'staff' : 'parent',
    onChange: options.onChange,
    onStatusChange: options.onStatusChange,
    roomId: room.id,
  })
}

export async function sendCoachChatMessage(user, room, body) {
  assertCanonicalMutation(user, { requiresTeam: true })
  assertTeamEntity(user, room, 'Chat')
  assertParentChatTeam(user, room)
  assertSyntheticTargetInTest(room)
  const message = normalize(body)
  if (!message || message.length > 2000) throw new Error('Add a Chat message of 2000 characters or fewer.')
  const chatRequestId = requestId('coach-chat')
  if (room.kind === 'parent') {
    await sendChatWithSafeRetry('send_parent_chat_message', {
      active_team_id_value: user.activeTeamId,
      target_room_id: room.id,
      body_value: message,
      request_id_value: chatRequestId,
    })
  } else {
    await assertStaffRoomActiveContext(user, room)
    await sendChatWithSafeRetry('send_staff_chat_message', {
      active_team_id_value: user.activeTeamId,
      conversation_id_value: room.id,
      body_value: message,
      request_id_value: chatRequestId,
    })
  }
  void getAccessToken()
    .then((accessToken) => wakeChatMobileNotificationProcessor({
      accessToken,
      baseUrl: config.apiBaseUrl,
    }))
    .catch(() => {})
  return getCoachChatMessages(user, room)
}

export async function markCoachChatRead(user, room) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  assertTeamEntity(user, room, 'Chat')
  assertParentChatTeam(user, room)
  if (room.kind === 'parent') return rpc('mark_parent_chat_room_read', {
    active_team_id_value: user.activeTeamId,
    target_room_id: room.id,
  })
  await assertStaffRoomActiveContext(user, room)
  return rpc('mark_staff_chat_conversation_read', {
    active_team_id_value: user.activeTeamId,
    conversation_id_value: room.id,
  })
}

export async function getCoachMessages(user) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  const { data, error } = await supabase
    .from('communication_logs')
    .select('*,players!inner(team_id)')
    .eq('club_id', user.clubId)
    .eq('players.team_id', user.activeTeamId)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) throw error
  return (data || []).map(normalizeCoachMessage)
}

export async function getCoachPolls(user) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  const { data, error } = await supabase.from('polls').select('*,teams:team_id(name),poll_votes(*)').eq('club_id', user.clubId).or(`team_id.is.null,team_id.eq.${user.activeTeamId}`).order('created_at', { ascending: false })
  if (error) throw error
  return (data || []).map((poll) => normalizeCoachPoll(poll, user.id))
}

export async function getCoachHomePollSummary(user) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  const now = new Date().toISOString()
  const openExpiry = `or(closes_at.is.null,closes_at.gt.${now})`
  const rows = await readAllPages(() => supabase.from('polls').select('id,status,closes_at')
    .eq('club_id', user.clubId).eq('status', 'open')
    .or(`and(team_id.is.null,${openExpiry}),and(team_id.eq.${user.activeTeamId},${openExpiry})`))
  return Object.freeze(rows.map(row => Object.freeze({ id: normalize(row.id), status: normalize(row.status), closesAt: normalize(row.closes_at) })))
}

export async function createCoachPoll(user, poll) {
  assertCanonicalMutation(user, { minimumRank: 50, requiresTeam: true })
  assertSyntheticTargetInTest({ title: poll?.title })
  const options = (poll?.options || []).map((option, index) => ({ id: normalize(option.id) || `option-${index + 1}`, label: normalize(option.label || option), value: normalize(option.value), playerId: normalize(option.playerId) })).filter((option) => option.label)
  if (!normalize(poll?.title) || options.length < 2) throw new Error(`Add ${config.isProduction ? 'a title' : 'an FP TEST title'} and at least two Poll options.`)
  const data = await rpc('create_team_poll', {
    p_active_team_id: user.activeTeamId, p_team_id: user.activeTeamId, p_title: normalize(poll.title), p_description: normalize(poll.description), p_audience: poll.audience === 'staff' ? 'staff' : 'parents', p_poll_type: ['time', 'awards'].includes(poll.pollType) ? poll.pollType : 'text',
    p_options: options, p_closes_at: normalize(poll.closesAt) || null, p_allow_multiple: poll.allowMultiple === true, p_max_choices: poll.allowMultiple ? Number(poll.maxChoices || 0) || null : null,
    p_allow_own_child_votes: poll.allowOwnChildVotes !== false, p_allow_vote_changes: poll.allowVoteChanges !== false, p_hide_votes: poll.anonymous === true, p_allow_comments: poll.allowComments === true, p_request_id: requestId('coach-poll'),
  })
  if (poll.audience !== 'staff' && poll.notifyResultsOnClose === true) {
    const configured = await rpc('configure_poll_result_delivery', {
      p_notify_results: true,
      p_poll_id: data.id,
    })
    return normalizeCoachPoll(configured)
  }
  return normalizeCoachPoll(data)
}

export async function setCoachPollStatus(user, poll, status) {
  assertCanonicalMutation(user, { minimumRank: 50, requiresTeam: true })
  assertTeamEntity(user, poll, 'Poll')
  if (!poll?.id) throw new Error('Choose a Poll.')
  const data = await rpc('set_team_poll_status', { p_poll_id: poll.id, p_status: status === 'closed' ? 'closed' : 'open' })
  return normalizeCoachPoll(data)
}

export async function deleteCoachPoll(user, poll) {
  assertCanonicalMutation(user, { minimumRank: 50, requiresTeam: true })
  assertTeamEntity(user, poll, 'Poll')
  if (!poll?.id || poll.status !== 'closed') throw new Error('Archive this Poll before deleting it.')
  await rpc('delete_team_poll', { p_poll_id: poll.id })
  return true
}

export async function submitCoachPollVote(user, poll, optionId) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  assertTeamEntity(user, poll, 'Poll')
  if (!poll?.id || poll.audience !== 'staff' || poll.status !== 'open') throw new Error('Choose an open Coach Poll.')
  const normalizedOptionId = normalize(optionId)
  if (!poll.options.some((option) => option.id === normalizedOptionId)) throw new Error('Choose a Poll option.')
  await rpc('submit_staff_poll_vote', { p_option_id: normalizedOptionId, p_poll_id: poll.id })
  return true
}

export async function getCoachMatchInvites(user, fixture, { onReady } = {}) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  assertTeamEntity(user, fixture, 'Match')
  const { matchResult, matchAvailabilityResult } = await readCoachMatchAvailability(supabase, user, [fixture])
  const rows = normalizeCoachMatchAvailability({ matchResult, matchAvailabilityResult })
  // Publish only after both paginated reads finish. Offline command preparation is optional enrichment.
  onReady?.(rows)
  const preparations = await prepareAttendanceChoices(rows.map(row => row.stale || row.cancelled ? null : {
    route: 'coach_player_match', target: { eventId: row.eventId, playerId: row.playerId },
  }))
  return Object.freeze(rows.map((row, index) => Object.freeze({ ...row, attendancePreparation: preparations[index] })))
}

async function getCoachAvailabilityHomeSummary(user, signal) {
  const now = new Date()
  const today = now.toISOString().slice(0, 10)
  const through = new Date(now.getTime() + 7 * 86400000)
  const throughDate = through.toISOString().slice(0, 10)
  const loadMatchAvailability = async () => {
    const query = supabase.from('match_days')
      .select('id,club_id,team_id,opponent,match_date,status,deleted_at')
      .eq('club_id', user.clubId).eq('team_id', user.activeTeamId)
      .in('status', ['scheduled', 'scorer_request'])
      .gte('match_date', today).lt('match_date', throughDate)
      .is('deleted_at', null).order('match_date', { ascending: true }).limit(30)
    const matchesResult = await (signal ? query.abortSignal(signal) : query)
    if (matchesResult.error) throw matchesResult.error
    const matches = matchesResult.data || []
    const matchIds = matches.map((match) => match.id).filter(Boolean)
    if (!matchIds.length) return []
    const [matchRequests, matchResponses] = await Promise.all([
      readAllPages(() => supabase.from('match_day_availability_requests')
        .select('id,club_id,team_id,match_day_id,player_id,player_name,status,sent_at,responded_at,expires_at,token_revoked_at,token_revoked_reason')
        .eq('club_id', user.clubId).eq('team_id', user.activeTeamId).in('match_day_id', matchIds), { signal }),
      readAllPages(() => supabase.from('match_day_player_availability')
        .select('match_day_id,player_id,status,selected_at,updated_at')
        .eq('club_id', user.clubId).eq('team_id', user.activeTeamId).in('match_day_id', matchIds), { signal }),
    ])
    const matchById = new Map(matches.map((match) => [normalize(match.id), match]))
    const matchResponseByPlayer = new Map(matchResponses.map((row) => [`${normalize(row.match_day_id)}:${normalize(row.player_id)}`, row]))
    return matchRequests.map((row) => {
      const fixture = matchById.get(normalize(row.match_day_id))
      const response = matchResponseByPlayer.get(`${normalize(row.match_day_id)}:${normalize(row.player_id)}`)
      return normalizeCoachInvite({ ...row, availability_status: response?.status, match_date: fixture?.match_date, title: fixture?.opponent, cancelled_at: fixture?.status === 'cancelled' ? new Date(0).toISOString() : '', deleted_at: fixture?.deleted_at }, 'match')
    })
  }
  const loadTrainingAvailability = async () => {
    const trainingRows = await readAllPages(() => supabase.from('training_availability_request_players')
      .select('id,request_id,club_id,team_id,calendar_event_id,player_id,player_name,status,email_sent_at,response_deadline_at,token_revoked_at,token_revoked_reason,training_availability_requests!inner(occurrence_date,occurrence_starts_at,status)')
      .eq('club_id', user.clubId).eq('team_id', user.activeTeamId)
      .gte('training_availability_requests.occurrence_starts_at', now.toISOString())
      .lt('training_availability_requests.occurrence_starts_at', through.toISOString()), { signal })
    const trainingRequestIds = [...new Set(trainingRows.map((row) => normalize(row.request_id)).filter(Boolean))]
    const trainingResponsesRows = trainingRequestIds.length ? await readAllPages(() => supabase.from('training_availability_responses')
      .select('id,request_id,player_id,status,responded_at')
      .eq('club_id', user.clubId).eq('team_id', user.activeTeamId).in('request_id', trainingRequestIds), { signal })
      : []
    const trainingResponses = new Map(trainingResponsesRows.map((response) => [`${normalize(response.request_id)}:${normalize(response.player_id)}`, response]))
    return trainingRows.map((row) => {
      const request = Array.isArray(row.training_availability_requests) ? row.training_availability_requests[0] : row.training_availability_requests
      const response = trainingResponses.get(`${normalize(row.request_id)}:${normalize(row.player_id)}`)
      return normalizeCoachInvite({ ...row, ...response, occurrence_date: request?.occurrence_date, occurrence_starts_at: request?.occurrence_starts_at, cancelled_at: request?.status === 'cancelled' ? new Date(0).toISOString() : '' }, 'training')
    })
  }
  const [match, training] = await Promise.all([loadMatchAvailability(), loadTrainingAvailability()])
  return Object.freeze({ all: Object.freeze([...match, ...training]) })
}

export async function getCoachInvitesAndAvailability(user, { summaryOnly = false, onMatchReady, onAvailabilityReady, signal } = {}) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  if (summaryOnly) return getCoachAvailabilityHomeSummary(user, signal)
  const matchReads = getCoachMatchDayList(user).then(async (matches) => {
    const result = await readCoachMatchAvailability(supabase, user, matches)
    const match = normalizeCoachMatchAvailability(result)
    // Match totals must not wait for Training, player enrichment or offline preparation.
    onMatchReady?.({ matches: Object.freeze(matches), match })
    return { matches, match, ...result }
  })
  // Player enrichment and offline command preparation do not determine the
  // availability counts. Start enrichment together, without holding up display.
  const playersRead = getCoachPlayerList(user).then(value => ({ value }), error => ({ error }))
  const [calendarResult, trainingResult, trainingResponseResult, trainingCoachResult, matchData] = await Promise.all([
    supabase.from('calendar_event_invites').select('*,calendar_events:calendar_event_id(title,team_id,cancelled_at,recurrence_frequency)').eq('club_id', user.clubId).eq('team_id', user.activeTeamId).order('created_at', { ascending: false }).limit(250),
    supabase.from('training_availability_request_players').select('*,training_availability_requests:request_id(*),scheduled_email_queue:email_queue_id(delivery_state,provider_accepted_at,provider_delivered_at,status)').eq('club_id', user.clubId).eq('team_id', user.activeTeamId).order('created_at', { ascending: false }).limit(250),
    supabase.from('training_availability_responses').select('request_id,player_id,status,note,responded_at,responded_by_name,response_source').eq('club_id', user.clubId).eq('team_id', user.activeTeamId).order('responded_at', { ascending: false }).limit(250),
    supabase.from('training_coach_attendance').select('id,request_id,club_id,team_id,calendar_event_id,occurrence_date,occurrence_starts_at,coach_user_id,coach_name,status,responded_at,notification_status,notification_sent_at,notification_error,training_availability_requests:request_id(status),calendar_events:calendar_event_id(cancelled_at)').eq('club_id', user.clubId).eq('team_id', user.activeTeamId).order('occurrence_starts_at', { ascending: true }).limit(250),
    matchReads,
  ])
  const { matchResult, matchAvailabilityResult, matches, match } = matchData
  const hardError = calendarResult.error || trainingResult.error || trainingResponseResult.error || trainingCoachResult.error || matchResult.error || matchAvailabilityResult.error
  if (hardError) throw hardError
  const trainingRows = trainingResult.data || []
  const trainingEventIds = [...new Set(trainingRows.map((row) => {
    const request = Array.isArray(row.training_availability_requests) ? row.training_availability_requests[0] : row.training_availability_requests
    return normalize(request?.calendar_event_id)
  }).filter(Boolean))]
  const trainingEventResult = trainingEventIds.length
    ? await supabase.from('calendar_events').select('id,title,team_id,cancelled_at,recurrence_frequency').eq('club_id', user.clubId).eq('team_id', user.activeTeamId).in('id', trainingEventIds)
    : { data: [], error: null }
  if (trainingEventResult.error) throw trainingEventResult.error
  const trainingEvents = new Map((trainingEventResult.data || []).map((event) => [normalize(event.id), event]))
  const trainingResponses = new Map((trainingResponseResult.data || []).map((response) => [
    `${normalize(response.request_id)}:${normalize(response.player_id)}`,
    response,
  ]))
  const calendar = (calendarResult.data || []).map((row) => normalizeCoachInvite({ ...row, title: row.calendar_events?.title, cancelled_at: row.calendar_events?.cancelled_at, recurrence_frequency: row.calendar_events?.recurrence_frequency }, 'calendar'))
  const training = trainingRows.map((row) => {
    const request = Array.isArray(row.training_availability_requests) ? row.training_availability_requests[0] : row.training_availability_requests
    const event = trainingEvents.get(normalize(request?.calendar_event_id))
    const response = trainingResponses.get(`${normalize(row.request_id)}:${normalize(row.player_id)}`)
    return normalizeCoachInvite({ ...row, ...response, calendar_event_id: request?.calendar_event_id, occurrence_date: request?.occurrence_date, occurrence_starts_at: request?.occurrence_starts_at, title: event?.title, cancelled_at: event?.cancelled_at, recurrence_frequency: event?.recurrence_frequency }, 'training')
  })
  const trainingCoaches = (trainingCoachResult.data || []).map((row) => Object.freeze({
    id: normalize(row.id),
    requestId: normalize(row.request_id),
    clubId: normalize(row.club_id),
    teamId: normalize(row.team_id),
    eventId: normalize(row.calendar_event_id),
    occurrenceDate: normalize(row.occurrence_date),
    occurrenceStartsAt: normalize(row.occurrence_starts_at),
    coachUserId: normalize(row.coach_user_id),
    coachName: normalize(row.coach_name) || 'Coach',
    status: normalize(row.status) || 'pending',
    respondedAt: normalize(row.responded_at),
    notificationStatus: normalize(row.notification_status) || 'pending',
    notificationSentAt: normalize(row.notification_sent_at),
    notificationError: normalize(row.notification_error),
    cancelled: row.training_availability_requests?.status === 'cancelled' || Boolean(row.calendar_events?.cancelled_at),
  }))
  const rows = [...match, ...training, ...trainingCoaches]
  onAvailabilityReady?.({ calendar: Object.freeze(calendar), training: Object.freeze(training),
    trainingCoaches: Object.freeze(trainingCoaches), match, matches: Object.freeze(matches) })
  const preparations = await prepareAttendanceChoices(rows.map(row => row.coachUserId
    ? row.coachUserId === user.id && !row.cancelled && Date.parse(row.occurrenceStartsAt) > Date.now() ? { route: 'coach_self_training', target: { attendanceId: row.id } } : null
    : row.stale || row.cancelled ? null : { route: row.kind === 'match' ? 'coach_player_match' : 'coach_player_training',
        target: { eventId: row.eventId, playerId: row.playerId, ...(row.kind === 'training' ? { occurrenceDate: row.occurrenceDate } : {}) } }))
  const prepared = rows.map((row, index) => Object.freeze({ ...row, attendancePreparation: preparations[index] }))
  const preparedMatch = prepared.slice(0, match.length)
  const preparedTraining = prepared.slice(match.length, match.length + training.length)
  const preparedCoaches = prepared.slice(match.length + training.length)
  const playerResult = await playersRead
  if (playerResult.error) throw playerResult.error
  const players = playerResult.value
  return Object.freeze({ calendar: Object.freeze(calendar), training: Object.freeze(preparedTraining), trainingCoaches: Object.freeze(preparedCoaches), match: Object.freeze(preparedMatch), matches: Object.freeze(matches), players: Object.freeze(players), all: Object.freeze([...preparedMatch, ...preparedTraining, ...calendar]) })
}

export async function setCoachInviteAvailabilityOnBehalf(user, invite, availabilityStatus) {
  assertCanonicalMutation(user, { minimumRank: 20, requiresTeam: true })
  assertTeamEntity(user, invite, 'Invitation')
  if (invite?.stale || invite?.cancelled) throw new Error('This Invitation target is stale or cancelled.')
  if (!['match', 'training'].includes(invite?.kind)) throw new Error('Choose a Match Day or Training availability invitation.')
  const normalizedStatus = normalize(availabilityStatus).toLowerCase()
  if (!['available', 'unavailable'].includes(normalizedStatus)) throw new Error('Choose Available or Unavailable.')
  if (!normalize(invite?.eventId) || !normalize(invite?.playerId)) throw new Error('Choose an active event and Player.')
  if (invite.kind === 'training' && !/^\d{4}-\d{2}-\d{2}$/.test(normalize(invite?.occurrenceDate))) {
    throw new Error('Choose the Training session date before recording availability.')
  }

  const result = await rpc(
    normalizedStatus === 'available'
      ? 'accept_event_player_availability_on_behalf'
      : 'mark_event_player_unavailable_on_behalf',
    {
      event_id_value: invite.eventId,
      event_type_value: invite.kind,
      occurrence_date_value: invite.kind === 'training' ? invite.occurrenceDate : null,
      player_id_value: invite.playerId,
    },
  )
  return Object.freeze({
    changed: result?.changed === true,
    eventId: normalize(result?.eventId),
    eventType: normalize(result?.eventType),
    playerId: normalize(result?.playerId),
    previousStatus: normalize(result?.previousStatus),
    respondedAt: normalize(result?.respondedAt),
    responseStatus: normalize(result?.responseStatus) || normalizedStatus,
    source: normalize(result?.source) || 'staff_on_behalf',
  })
}

export async function submitOwnTrainingCoachAttendance(user, attendance, status) {
  assertCoachOperationalRead(user, { requiresTeam: true })
  assertTeamEntity(user, attendance, 'Training invitation')
  if (!attendance?.id || attendance.coachUserId !== user?.id) throw new Error('Choose your own Training invitation.')
  const normalizedStatus = normalize(status).toLowerCase()
  if (!['available', 'unavailable'].includes(normalizedStatus)) throw new Error('Choose Attending or Not attending.')
  const result = await rpc('submit_own_training_coach_attendance', {
    attendance_id_value: attendance.id,
    status_value: normalizedStatus,
  })
  return Object.freeze({
    attendanceId: normalize(result?.attendanceId) || attendance.id,
    changed: result?.changed === true,
    previousStatus: normalize(result?.previousStatus),
    respondedAt: normalize(result?.respondedAt),
    status: normalize(result?.status) || normalizedStatus,
  })
}

export async function createCoachMatchAvailabilityRequests(user, match, playerIds = []) {
  assertCanonicalMutation(user, { minimumRank: 20, requiresTeam: true })
  assertTeamEntity(user, match, 'Match Day')
  const selectedPlayerIds = [...new Set((playerIds || []).map(normalize).filter(Boolean))]
  if (!normalize(match?.id) || match?.teamId !== user?.activeTeamId || !['scheduled', 'scorer_request'].includes(normalize(match?.status))) throw new Error('Choose an open Match Day fixture in the active Team.')
  if (selectedPlayerIds.length === 0) throw new Error('Select at least one Player.')
  if (!config.isProduction) assertSyntheticCoachCommunicationTarget({ title: `${match?.opponent || ''} ${match?.teamName || ''}` })
  const accessToken = await getAccessToken()
  if (!accessToken) throw new Error('Sign in again before creating Match availability requests.')
  const { ok, response, result } = await fetchJsonWithTimeout(joinApiPath(config.apiBaseUrl, '.netlify/functions/send-match-day-availability-requests'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ matchDayId: match.id, playerIds: selectedPlayerIds }),
  })
  if (!ok || result?.success === false) {
    throw Object.assign(new Error(normalize(result?.message) || 'Match availability requests could not be created.'), { status: response.status })
  }
  return Object.freeze({
    complete: result?.complete !== false,
    createdPlayerCount: Number(result?.createdPlayerCount ?? 0),
    duplicateCount: Number(result?.duplicateCount ?? result?.duplicateQueueCount ?? 0),
    existingPlayerCount: Number(result?.existingPlayerCount ?? 0),
    failedCount: Number(result?.failedCount ?? 0),
    missingContactCount: Number(result?.missingContactCount ?? 0),
    queuedCount: Number(result?.queuedCount ?? result?.sentCount ?? 0),
    requestCount: Number(result?.requestCount ?? 0),
    resolvedPlayerCount: Number(result?.resolvedPlayerCount ?? 0),
    selectedPlayerCount: Number(result?.selectedPlayerCount ?? selectedPlayerIds.length),
    success: true,
    unresolvedPlayerIds: Array.isArray(result?.unresolvedPlayerIds) ? result.unresolvedPlayerIds.map(normalize).filter(Boolean) : [],
  })
}

export function createCoachFollowUpKey() { return requestId('coach-follow-up') }

export async function previewCoachInviteResend(user, invite, options = {}) {
  assertCanonicalMutation(user, { minimumRank: 50, requiresTeam: true })
  assertTeamEntity(user, invite, 'Invitation')
  if (invite?.stale || invite?.cancelled) throw new Error('This Invitation target is stale or cancelled.')
  if (!normalize(options.idempotencyKey)) throw new Error('A resend retry key is required.')
  if (!config.isProduction) return Object.freeze({ recipientCount: 0, recipients: [], renewalRequired: false, expectedRenewalRequests: [], communicationDelivery: 'disabled' })
  const accessToken = await getAccessToken()
  if (!accessToken) throw new Error('Sign in again before previewing an Invitation.')
  const { ok, response, result } = await fetchJsonWithTimeout(joinApiPath(config.apiBaseUrl, '.netlify/functions/send-event-player-invitation'), {
    method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'resend', eventId: invite.eventId, playerId: invite.playerId,
      idempotencyKey: options.idempotencyKey, preview: true, occurrenceDate: invite.occurrenceDate || '',
      sourceType: invite.kind === 'match' ? 'match-day' : 'calendar' }),
  })
  if (!ok || result?.success === false) throw Object.assign(new Error(normalize(result?.message) || 'The Invitation could not be previewed.'), { status: response.status })
  return Object.freeze(result)
}

export async function recordCoachInviteIntent(user, invite, action, options = {}) {
  assertCanonicalMutation(user, { minimumRank: action === 'follow_up' ? 20 : 50, requiresTeam: true })
  assertTeamEntity(user, invite, 'Invitation')
  if (!['create', 'resend', 'follow_up', 'cancel', 'close'].includes(action)) throw new Error('Choose a supported Invitation action.')
  if (invite?.stale || invite?.cancelled) throw new Error('This Invitation target is stale or cancelled.')
  const followUpMessage = normalize(options.message)
  if (action === 'follow_up' && (!followUpMessage || followUpMessage.length > 500)) throw new Error('Enter a follow-up message of 1 to 500 characters.')

  if (config.isProduction) {
    if (!['resend', 'follow_up'].includes(action)) throw new Error('Use the authoritative web workflow to close or cancel an Invitation.')
    const accessToken = await getAccessToken()
    if (!accessToken) throw new Error('Sign in again before resending an Invitation.')
    const sourceType = invite.kind === 'match' ? 'match-day' : 'calendar'
    const { ok, response, result } = await fetchJsonWithTimeout(joinApiPath(config.apiBaseUrl, '.netlify/functions/send-event-player-invitation'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'resend',
        eventId: invite.eventId,
        idempotencyKey: options.idempotencyKey || requestId('coach-invite-resend'),
        ...(action === 'follow_up' ? { followUpMessage } : {}),
        ...(action === 'resend' ? { renewalOnly: options.renewalRequired === true, expectedRenewalRequests: options.expectedRenewalRequests } : {}),
        occurrenceDate: invite.occurrenceDate || '',
        playerId: invite.playerId,
        preview: false,
        sourceType,
      }),
    })
    if (!ok || result?.success === false) {
      throw Object.assign(new Error(normalize(result?.message) || 'The Invitation could not be resent.'), { status: response.status })
    }
    return Object.freeze({
      action,
      communicationDelivery: 'canonical_production_queue',
      duplicate: result?.duplicate === true,
      recorded: true,
      recipientCount: Number(result?.recipientCount ?? result?.queuedCount ?? 0),
      requestId: normalize(result?.requestId),
    })
  }

  await recordCoachOperationalAudit({ user, action: `invite_${action}_intent`, entityType: `${invite.kind}_invite`, entityId: invite.id || invite.eventId, metadata: { teamId: user.activeTeamId, communicationDelivery: 'disabled', schedules: 'disabled', syntheticOnly: true } })
  return Object.freeze({ action, communicationDelivery: 'disabled', recorded: true, requestId: requestId('coach-invite-intent') })
}

function getCoachInviteRemovalRequest(invite) {
  const { occurrenceDate, scope, sourceType } = getCoachInviteRemovalScope(invite)
  if (!normalize(invite?.eventId) || !normalize(invite?.playerId)) throw new Error('Choose an active event and Player before removing participation.')
  if (scope === 'occurrence' && !/^\d{4}-\d{2}-\d{2}$/.test(occurrenceDate)) throw new Error('Choose the Training session date before removing participation.')
  return Object.freeze({ occurrenceDate, scope, sourceType })
}

function normalizeCoachInviteRemovalResult(result = {}) {
  return Object.freeze({
    ...result,
    affectedOccurrenceCount: Number(result?.affectedOccurrenceCount || 0),
    alreadyRemoved: result?.alreadyRemoved === true,
    communicationSent: result?.communicationSent === true,
    communicationWillBeSent: result?.communicationWillBeSent === true,
    historyPreserved: result?.historyPreserved === true,
    playerRecordPreserved: result?.playerRecordPreserved === true,
    requiresInProgressConfirmation: result?.requiresInProgressConfirmation === true,
    revokedTokenCount: Number(result?.revokedTokenCount || 0),
    suppressedInvitationCount: Number(result?.suppressedInvitationCount || 0),
    teamMembershipUnchanged: result?.teamMembershipUnchanged === true,
  })
}

export async function previewCoachInviteRemoval(user, invite) {
  assertCanonicalMutation(user, { minimumRank: 20, requiresTeam: true })
  assertTeamEntity(user, invite, 'Invitation')
  if (invite?.stale || invite?.cancelled) throw new Error('This Invitation target is stale or cancelled.')
  const request = getCoachInviteRemovalRequest(invite)
  const result = await rpc('preview_event_player_removal', {
    event_id_value: invite.eventId,
    occurrence_date_value: request.occurrenceDate,
    player_id_value: invite.playerId,
    scope_value: request.scope,
    source_type_value: request.sourceType,
  })
  return normalizeCoachInviteRemovalResult(result)
}

export async function removeCoachInviteFromEvent(user, invite, { confirmInProgress = false, requestToken = '' } = {}) {
  assertCanonicalMutation(user, { minimumRank: 20, requiresTeam: true })
  assertTeamEntity(user, invite, 'Invitation')
  if (invite?.stale || invite?.cancelled) throw new Error('This Invitation target is stale or cancelled.')
  const request = getCoachInviteRemovalRequest(invite)
  const result = await rpc('remove_player_from_event', {
    confirm_in_progress_value: confirmInProgress === true,
    event_id_value: invite.eventId,
    occurrence_date_value: request.occurrenceDate,
    player_id_value: invite.playerId,
    request_token_value: normalize(requestToken) || requestId('coach-invite-removal'),
    scope_value: request.scope,
    source_type_value: request.sourceType,
  })
  return normalizeCoachInviteRemovalResult(result)
}
