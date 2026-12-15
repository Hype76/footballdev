export const QUICK_CORE_VERSION = 1
export const QUICK_BATCH_LIMIT = 16

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const TYPES = new Set(['start', 'half', 'resume', 'full', 'goal', 'undo_goal', 'shootout', 'kick', 'undo_kick', 'end_shootout', 'next', 'knocked_out', 'finish'])
const FIELDS = new Set(['id', 'type', 'mode', 'opponent', 'label', 'side', 'scorerId', 'assistId', 'goalId', 'scored'])

function requireValid(condition, message = 'Invalid quick match command.') {
  if (!condition) {
    const error = new Error(message)
    error.statusCode = 400
    throw error
  }
}

function validTime(value) {
  return Number.isSafeInteger(value) && value >= 0
}

function textField(value, fallback = '') {
  requireValid(value == null || typeof value === 'string')
  const text = (value ?? '').trim()
  requireValid(text.length <= 120, 'Use 120 characters or fewer.')
  return text || fallback
}

function validSide(side) {
  return side === 'us' || side === 'opposition'
}

/** Count-up time uses the recorded action time and excludes half-time and full-time breaks. */
export function quickElapsedMs(game, nowMs) {
  requireValid(game && validTime(game.elapsedMs) && validTime(nowMs), 'Invalid quick match clock.')
  requireValid(game.runningSinceMs === null || validTime(game.runningSinceMs), 'Invalid quick match clock.')
  const elapsed = game.elapsedMs + (game.runningSinceMs === null ? 0 : Math.max(0, nowMs - game.runningSinceMs))
  requireValid(validTime(elapsed), 'Invalid quick match clock.')
  return elapsed
}

function newGame(command, nowMs) {
  return {
    opponent: textField(command.opponent, 'Opposition'),
    label: textField(command.label),
    phase: 'first',
    elapsedMs: 0,
    runningSinceMs: nowMs,
    goals: [],
    kicks: [],
  }
}

function copyState(state, nowMs) {
  requireValid(state && typeof state === 'object' && ['match', 'tournament'].includes(state.mode), 'Invalid quick match state.')
  requireValid(['active', 'finished', 'knocked_out'].includes(state.status), 'Invalid quick match state.')
  requireValid(state.mode === 'tournament' || state.status !== 'knocked_out', 'Invalid quick match state.')
  requireValid(Array.isArray(state.games) && state.games.length > 0 && (state.mode === 'tournament' || state.games.length === 1), 'Invalid quick match state.')
  const games = state.games.map((game, index) => {
    requireValid(game && ['first', 'half', 'second', 'full', 'shootout'].includes(game.phase), 'Invalid quick match state.')
    quickElapsedMs(game, nowMs)
    requireValid((game.phase === 'first' || game.phase === 'second') === (game.runningSinceMs !== null), 'Invalid quick match state.')
    requireValid(typeof game.opponent === 'string' && typeof game.label === 'string', 'Invalid quick match state.')
    requireValid(Array.isArray(game.goals) && Array.isArray(game.kicks), 'Invalid quick match state.')
    requireValid(index === state.games.length - 1 || game.phase === 'full', 'Invalid quick match state.')
    const goalIds = new Set()
    const goals = game.goals.map((goal) => {
      requireValid(goal && UUID.test(goal.id) && !goalIds.has(goal.id) && validSide(goal.side) && validTime(goal.elapsedMs), 'Invalid quick match state.')
      requireValid((goal.scorerId === null || typeof goal.scorerId === 'string') && (goal.assistId === null || typeof goal.assistId === 'string'), 'Invalid quick match state.')
      requireValid(goal.side === 'us' || (goal.scorerId === null && goal.assistId === null), 'Invalid quick match state.')
      goalIds.add(goal.id)
      return { id: goal.id, side: goal.side, scorerId: goal.scorerId, assistId: goal.assistId, elapsedMs: goal.elapsedMs }
    })
    const kicks = game.kicks.map((kick) => {
      requireValid(kick && validSide(kick.side) && typeof kick.scored === 'boolean', 'Invalid quick match state.')
      return { side: kick.side, scored: kick.scored }
    })
    return { opponent: game.opponent, label: game.label, phase: game.phase, elapsedMs: game.elapsedMs, runningSinceMs: game.runningSinceMs, goals, kicks }
  })
  requireValid(state.status === 'active' || games[games.length - 1].phase === 'full', 'Invalid quick match state.')
  return { mode: state.mode, status: state.status, games }
}

function stopClock(game, nowMs, phase) {
  game.elapsedMs = quickElapsedMs(game, nowMs)
  game.runningSinceMs = null
  game.phase = phase
}

/** Shared device and server transition. Persistence owns authorization, idempotency and concurrency. */
export function applyQuickCommand(stateOrNull, command, nowMs, playerIdsArray = []) {
  requireValid(validTime(nowMs), 'Invalid server time.')
  requireValid(command && typeof command === 'object' && !Array.isArray(command))
  requireValid(typeof command.id === 'string' && UUID.test(command.id), 'A valid command ID is required.')
  requireValid(TYPES.has(command.type) && Object.keys(command).every((key) => FIELDS.has(key)))
  requireValid(Array.isArray(playerIdsArray) && playerIdsArray.every((id) => typeof id === 'string'), 'Invalid squad.')
  if (command.type === 'start') {
    requireValid(stateOrNull === null, 'This session has already started.')
    const mode = command.mode ?? 'match'
    requireValid(mode === 'match' || mode === 'tournament', 'Choose Match or Tournament.')
    return { mode, status: 'active', games: [newGame(command, nowMs)] }
  }

  const state = copyState(stateOrNull, nowMs)
  requireValid(state.status === 'active', 'This session has ended.')
  const game = state.games[state.games.length - 1]
  switch (command.type) {
    case 'half':
      requireValid(game.phase === 'first', 'Half time is available during the first half.')
      stopClock(game, nowMs, 'half')
      break
    case 'resume':
      requireValid(game.phase === 'half', 'Resume from half time first.')
      game.phase = 'second'
      game.runningSinceMs = nowMs
      break
    case 'full':
      requireValid(['first', 'half', 'second'].includes(game.phase), 'The match is already at full time.')
      stopClock(game, nowMs, 'full')
      break
    case 'goal': {
      requireValid(['first', 'second'].includes(game.phase), 'Goals can be recorded while the match is running.')
      requireValid(validSide(command.side), 'Choose a scoring side.')
      const scorerId = command.scorerId ?? null
      const assistId = command.assistId ?? null
      requireValid(command.side === 'us' || (scorerId === null && assistId === null), 'Opposition goals cannot have squad players.')
      requireValid([scorerId, assistId].every((id) => id === null || (typeof id === 'string' && playerIdsArray.includes(id))), 'Choose a player from this squad.')
      requireValid(scorerId === null || assistId === null || scorerId !== assistId, 'Scorer and assist must be different players.')
      requireValid(!game.goals.some((goal) => goal.id === command.id), 'This goal has already been recorded.')
      game.goals.push({ id: command.id, side: command.side, scorerId, assistId, elapsedMs: quickElapsedMs(game, nowMs) })
      break
    }
    case 'undo_goal': {
      requireValid(typeof command.goalId === 'string' && UUID.test(command.goalId), 'Choose a goal to undo.')
      const index = game.goals.findIndex((goal) => goal.id === command.goalId)
      requireValid(index !== -1, 'That goal is not in the current match.')
      game.goals.splice(index, 1)
      break
    }
    case 'shootout':
      requireValid(game.phase === 'full', 'Set full time before starting penalties.')
      game.phase = 'shootout'
      break
    case 'kick':
      requireValid(game.phase === 'shootout', 'Start penalties before recording a kick.')
      requireValid(validSide(command.side) && typeof command.scored === 'boolean', 'Choose a side and scored or missed.')
      game.kicks.push({ side: command.side, scored: command.scored })
      break
    case 'undo_kick':
      requireValid(game.phase === 'shootout' && game.kicks.length > 0, 'There is no penalty kick to undo.')
      game.kicks.pop()
      break
    case 'end_shootout':
      requireValid(game.phase === 'shootout', 'Penalties are not running.')
      game.phase = 'full'
      break
    case 'next':
      requireValid(state.mode === 'tournament', 'Next Match is only available in a tournament.')
      requireValid(game.phase === 'full', 'Complete the current match first.')
      state.games.push(newGame(command, nowMs))
      break
    case 'knocked_out':
      requireValid(state.mode === 'tournament', 'Knocked Out is only available in a tournament.')
      requireValid(game.phase === 'full', 'Complete the current match first.')
      state.status = 'knocked_out'
      break
    case 'finish':
      requireValid(game.phase === 'full', 'Complete the current match first.')
      state.status = 'finished'
      break
    default:
      requireValid(false)
  }
  return state
}
