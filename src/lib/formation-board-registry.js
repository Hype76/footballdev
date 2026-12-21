export const FORMATION_BOARD_GAME_FORMATS = Object.freeze(Array.from({ length: 14 }, (_, index) => {
  const playerCount = index + 2
  const value = `${playerCount}v${playerCount}`
  return { label: value, playerCount, value }
}))

export function getFormationBoardPlayerCapacity(gameFormat) {
  return FORMATION_BOARD_GAME_FORMATS.find((format) => format.value === String(gameFormat ?? '').trim())?.playerCount ?? 0
}

export function getFormationBoardCapacityMessage(gameFormat) {
  const normalizedFormat = String(gameFormat ?? '').trim()
  const capacity = getFormationBoardPlayerCapacity(normalizedFormat)

  return capacity > 0
    ? `This ${normalizedFormat} pitch already has ${capacity} Players. Move a Player to the Bench first.`
    : 'This pitch is full. Move a Player to the Bench first.'
}
