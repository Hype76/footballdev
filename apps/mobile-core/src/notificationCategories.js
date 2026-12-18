export const DEFAULT_NOTIFICATION_CATEGORIES = Object.freeze({
  gameDay: 'scores_cards', invites: true, invite_replies: false, chats: true, resources: true, development: true,
})

export const GAME_DAY_CHOICES = Object.freeze([
  { key: 'off', label: 'Off', iconKey: 'notification.status-off', copy: 'No Game Day push alerts.' },
  { key: 'scores_cards', label: 'Score and cards only', iconKey: 'match.score', copy: 'Goals, score corrections, yellow and red cards, game started, first half ended, second half started, penalty shootouts and game finished.' },
  { key: 'full', label: 'Full Game Day notifications', iconKey: 'panel.live', copy: 'Every match update, including substitutions, kick-off, breaks and full-time.' },
])

export function normalizeNotificationCategories(value = {}) {
  return {
    gameDay: ['off', 'scores_cards', 'full'].includes(value?.gameDay) ? value.gameDay : 'scores_cards',
    invites: value?.invites !== false,
    invite_replies: value?.invite_replies === true,
    chats: value?.chats !== false,
    resources: value?.resources !== false,
    development: value?.development !== false,
  }
}

export function notificationCategory(data = {}) {
  const type = String(data.type || data.intentType || '').toLowerCase()
  const route = String(data.route || '').toLowerCase()
  if (data.app === 'coach' && type === 'availability_response') return 'invite_replies'
  if (type === 'feedback_reply') return 'chats'
  if (type === 'development_report' || route === 'development') return 'development'
  if (route === 'invites' || /availability|assignment|scorer_|calendar|training|session|squad/.test(type) || ['calendar', 'sessions'].includes(route)) return 'invites'
  if (['chat', 'messages', 'polls'].includes(route) || /chat|message|poll|communication/.test(type)) return 'chats'
  if (route === 'resources' || /resource/.test(type)) return 'resources'
  if (['matchday', 'fans'].includes(route) || /matchday|match_day/.test(type)) return 'gameDay'
  return null
}

export function allowsMobileNotification(preferences, data = {}) {
  const settings = normalizeNotificationCategories(preferences)
  const category = notificationCategory(data)
  if (data.app === 'coach' && category === 'resources') return false
  if (!category) return true
  if (category !== 'gameDay') return settings[category]
  if (settings.gameDay === 'off') return false
  if (settings.gameDay === 'full') return true
  if (data.app === 'parent' && data.route === 'matchday' && data.type === 'tournament_knocked_out') return true
  // Existing match senders use live for kick-off; copy builders call it match_started.
  return ['goal', 'score_correction', 'yellow_card', 'red_card', 'live', 'match_started', 'half_time', 'second_half', 'penalties', 'start_penalties', 'shootout_kick', 'full_time'].includes(String(data.type || '').toLowerCase())
}
