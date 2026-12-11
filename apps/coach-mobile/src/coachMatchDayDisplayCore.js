import { matchDayEventCommandConfirmed, projectMatchDayOutbox } from '../../mobile-core/src/matchDayOutboxCore.js'

// An empty journal is a cached server snapshot, not a pending local change.
// Use the newer detail so a confirmed conclusion survives a cache write failure.
export function selectCoachMatchDayDisplayMatch(serverMatch, projectedMatch, pendingCount = 0, pendingAction, pendingCommands) {
  if (!projectedMatch || serverMatch && projectedMatch.id !== serverMatch.id) return serverMatch
  if (!serverMatch) return projectedMatch
  const serverUpdatedAt = Date.parse(serverMatch.updatedAt)
  const projectedUpdatedAt = Date.parse(projectedMatch.updatedAt)
  // A queued kick-off must not hide a newer clock, score or final state from a
  // scorer on another device. The original command stays available for review.
  if (pendingCount > 0) {
    const pendingKickoff = pendingAction?.kind === 'timer' && pendingAction.payload?.action === 'start'
    const serverStarted = !['scheduled', 'scorer_request'].includes(serverMatch.status)
    if (pendingKickoff && serverStarted && serverUpdatedAt > projectedUpdatedAt) return serverMatch
    if (serverUpdatedAt >= projectedUpdatedAt && matchDayEventCommandConfirmed(serverMatch, pendingAction)
      && pendingCommands?.every(command => command.kind === 'event' || command.kind === 'score')) {
      if (serverMatch.concludedAt) return serverMatch
      return projectMatchDayOutbox({ baseMatch: serverMatch, pending: pendingCommands })
    }
    return projectedMatch
  }
  return Number.isFinite(projectedUpdatedAt) && projectedUpdatedAt > serverUpdatedAt ? projectedMatch : serverMatch
}
