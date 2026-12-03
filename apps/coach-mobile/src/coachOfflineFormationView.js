export function getCoachOfflineFormationView(resources, context, { matchId = '', boardId = '' } = {}) {
  const cached = resources?.formation
  const source = cached?.boards || resources?.formations
  const presets = cached?.presets || resources?.formationPresets
  if (!Array.isArray(source) || !Array.isArray(presets)) return null
  const boards = source.filter(board => board.clubId === context.clubId && board.teamId === context.teamId && board.currentVersion)
  const board = boards.find(item => (item.linkedMatchDayId || '') === matchId && (!boardId || item.id === boardId))
  return { boards, board: board || null, presets,
    publications: (resources?.formationPublications || []).filter(item => boards.some(candidate => candidate.id === item.board_id)) }
}
