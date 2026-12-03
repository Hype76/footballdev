import { supabase } from './supabase'
import { readMobileResource } from './mobileResourceCache'
import {
  array,
  buildCoachFormationBoardCreatePayload,
  buildCoachFormationBoardSavePayload,
  normalize,
  normalizeCoachFormationBoard,
  normalizeCoachFormationPreset,
} from './coachFormationBoardPayload.js'

export {
  buildCoachFormationBoardCreatePayload,
  buildCoachFormationBoardSavePayload,
  normalizeCoachFormationBoard,
  normalizeCoachFormationPreset,
} from './coachFormationBoardPayload.js'

function assertFormationRead(user) {
  if (!user?.id || !user?.clubId || !user?.activeTeamId) throw new Error('Choose an authorised Team before opening formations.')
}

function assertFormationWrite(user) {
  assertFormationRead(user)
  if (Number(user.roleRank || 0) < 30 || user.hasActivePlanAccess !== true) throw new Error('Coach or manager plan access is required to save formations.')
}

async function rpc(name, params) {
  const { data, error } = await supabase.rpc(name, params)
  if (error) throw error
  return data
}

export async function getCoachFormationPresets(user) {
  assertFormationRead(user)
  return readMobileResource(user, 'coach:formation-presets', async () => {
    const { data, error } = await supabase.from('formation_board_presets').select('*').eq('registry_version', 1).eq('readiness_state', 'ready').order('sort_order', { ascending: true })
    if (error) throw error
    return (data || []).map(normalizeCoachFormationPreset)
  }, { maxAgeMs: 5 * 60 * 1000 })
}

export async function getCoachFormationBoards(user) {
  assertFormationRead(user)
  const data = await rpc('list_formation_boards', { include_archived: false, target_team_id: user.activeTeamId })
  return array(data).map(normalizeCoachFormationBoard).filter(Boolean)
}

async function readCoachFormationBoards(user, mode, options = {}) {
  assertFormationRead(user)
  const data = await rpc('coach_formation_board_read', {
    target_team_id: user.activeTeamId,
    read_mode: mode,
    target_board_id: options.boardId || null,
    target_match_id: options.matchId || null,
    created_since: options.createdSince || null,
  })
  return array(data).map(normalizeCoachFormationBoard).filter(Boolean)
}

export const getCoachFormationBoardSummaries = (user, matchId = '') => readCoachFormationBoards(user, 'summaries', { matchId })
export const getCoachFormationBoard = async (user, boardId) => (await readCoachFormationBoards(user, 'exact', { boardId }))[0] || null
export const getCoachFormationRecoveryCandidates = (user, matchId, createdSince) => readCoachFormationBoards(user, 'recovery', { matchId, createdSince })

export async function createCoachFormationBoard(user, match, draft, title) {
  assertFormationWrite(user)
  const data = await rpc('create_formation_board_v2', {
    ...buildCoachFormationBoardCreatePayload(match, draft, title),
    target_team_id: user.activeTeamId,
  })
  return normalizeCoachFormationBoard(data)
}

export async function saveCoachFormationBoard(user, board, draft, title) {
  assertFormationWrite(user)
  const data = await rpc('save_formation_board_editor_v2', buildCoachFormationBoardSavePayload(board, draft, title))
  return normalizeCoachFormationBoard(data)
}

export async function saveCoachMatchFormationBoard(user, match, board, draft, title, shared = false) {
  assertFormationWrite(user)
  if (!normalize(match?.id)) throw new Error('Choose a match before saving a lineup.')
  if (board?.linkedMatchDayId && board.linkedMatchDayId !== match.id) throw new Error('This lineup belongs to another match.')
  const payload = board
    ? buildCoachFormationBoardSavePayload(board, draft, title)
    : buildCoachFormationBoardCreatePayload(match, draft, title)
  delete payload.visibility_value
  return normalizeCoachFormationBoard(await rpc('save_coach_match_formation_v2', {
    ...payload,
    target_board_id: board?.id || null,
    target_match_day_id: match.id,
    expected_version_number: board?.currentVersionNumber ?? null,
    shared_value: shared === true,
    version_reason_value: 'coach_mobile_save',
  }))
}

export async function submitCoachMatchStartingSquad(user, match, board) {
  assertFormationWrite(user)
  if (!normalize(match?.id) || !normalize(board?.id) || board.linkedMatchDayId !== match.id) {
    throw new Error('Save this Formation Board to the match before submitting its starting squad.')
  }
  if (!array(board.currentVersion?.placements).length) throw new Error('Put at least one Player on the pitch before submitting the starting squad.')
  try {
    return await rpc('submit_match_day_starting_squad', { target_match_day_id: match.id, target_board_id: board.id, target_version_id: board.currentVersionId })
  } catch (error) {
    if (String(error.message || '').includes('starting_squad_version_changed')) throw new Error('Another Coach changed this lineup. Open the latest board and submit its starting squad again.')
    throw error
  }
}

export async function linkCoachFormationBoard(user, boardId, matchDayId) {
  assertFormationWrite(user)
  return normalizeCoachFormationBoard(await rpc('link_formation_board_to_match', { target_board_id: boardId, target_match_day_id: matchDayId }))
}

export async function getCoachFormationPublications(user, boardId) {
  assertFormationRead(user)
  return array(await rpc('list_formation_board_match_publications', { target_board_id: boardId }))
}

export async function getCoachFormationResourcePublications(user, boardId) {
  assertFormationRead(user)
  return array(await rpc('list_formation_board_publications', { target_board_id: boardId }))
}

export async function publishCoachFormationResource(user, board, category = 'general', resourceId = '') {
  assertFormationWrite(user)
  return rpc('publish_formation_board_version', {
    category_value: normalize(category) || 'general',
    publication_action_value: normalize(resourceId) ? 'update_resource' : 'new_resource',
    target_board_id: board.id,
    target_resource_id: normalize(resourceId) || null,
    target_version_id: board.currentVersionId,
    thumbnail_failed_value: true,
    thumbnail_path_value: null,
  })
}

export async function publishCoachFormationBoard(user, board, matchDayId) {
  assertFormationWrite(user)
  return rpc('publish_formation_board_match_plan', { target_board_id: board.id, target_match_day_id: matchDayId, target_version_id: board.currentVersionId })
}

export async function withdrawCoachFormationBoard(user, board, matchDayId) {
  assertFormationWrite(user)
  return rpc('withdraw_formation_board_match_plan', { target_board_id: board.id, target_match_day_id: matchDayId })
}

export async function deleteCoachFormationBoard(user, board) {
  assertFormationWrite(user)
  return rpc('delete_formation_board', { target_board_id: board.id, confirm_title_value: board.title })
}
