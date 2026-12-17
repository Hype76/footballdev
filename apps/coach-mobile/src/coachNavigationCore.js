import { isMatchdayPlan, isMobileRouteAllowed } from '../../mobile-core/src/matchdayPolicyCore.js'

const PRIMARY_ROUTES = Object.freeze([
  Object.freeze({ key: 'home', label: 'Home' }),
  Object.freeze({ key: 'calendar', label: 'Calendar' }),
  Object.freeze({ key: 'players', label: 'Players' }),
  Object.freeze({ key: 'matchday', label: 'Match Day' }),
  Object.freeze({ key: 'more', label: 'More' }),
])

const MORE_ROUTES = Object.freeze([
  Object.freeze({ key: 'whats-new', label: 'What’s New' }),
  Object.freeze({ key: 'quick-match', label: 'Quick Match', description: 'Start a match or tournament', minimumRank: 20, requiresTeam: true }),
  Object.freeze({ key: 'notifications', label: 'Notifications', description: 'Player responses and updates', minimumRank: 20 }),
  Object.freeze({ key: 'formation', label: 'Formation Boards', description: 'Create and manage team plans', minimumRank: 20, requiresTeam: true }),
  Object.freeze({ key: 'sessions', label: 'Sessions', minimumRank: 20, requiresTeam: true }),
  Object.freeze({ key: 'development', label: 'Development', minimumRank: 20, requiresTeam: true }),
  Object.freeze({ key: 'resources', label: 'Resources', minimumRank: 20 }),
  Object.freeze({ key: 'chat', label: 'Chat', minimumRank: 20 }),
  Object.freeze({ key: 'polls', label: 'Polls', minimumRank: 20 }),
  Object.freeze({ key: 'invites', label: 'Invites and availability', minimumRank: 20, requiresTeam: true }),
  Object.freeze({ key: 'team', label: 'Team', minimumRank: 50, requiresTeam: true }),
  Object.freeze({ key: 'club', label: 'Club', clubAdminOnly: true }),
  Object.freeze({ key: 'payment', label: 'Plan access', matchdayOrPayerOnly: true }),
  Object.freeze({ key: 'club-promotion', label: 'Give a club 50% off', minimumRank: 20 }),
  Object.freeze({ key: 'settings', label: 'Settings', minimumRank: 20 }),
  Object.freeze({ key: 'feedback', label: 'Feedback & Suggestions', minimumRank: 20 }),
  Object.freeze({ key: 'bug', label: 'Report a Bug', minimumRank: 20 }),
  Object.freeze({ key: 'partners', label: 'Partners and Special Offers', minimumRank: 20 }),
])

const QUICK_ROUTES = Object.freeze([
  Object.freeze({ key: 'formation', label: 'Formation Board', minimumRank: 20, requiresTeam: true }),
])

const ROUTE_ALIASES = Object.freeze({
  feedback: 'feedback',
  bug: 'bug',
  assess: 'development',
  assessment: 'development',
  assessments: 'development',
  calendar: 'calendar',
  chat: 'chat',
  club: 'club',
  development: 'development',
  fixtures: 'matchday',
  formation: 'formation',
  formationboard: 'formation',
  home: 'home',
  invites: 'invites',
  availability: 'invites',
  whatsnew: 'whats-new',
  quickmatch: 'quick-match',
  match: 'matchday',
  matchday: 'matchday',
  messages: 'chat',
  more: 'more',
  notifications: 'notifications',
  alerts: 'notifications',
  payment: 'payment',
  players: 'players',
  polls: 'polls',
  partners: 'partners',
  clubpromotion: 'club-promotion',
  resources: 'resources',
  sessions: 'sessions',
  settings: 'settings',
  team: 'team',
})

function normalize(value) {
  return String(value ?? '').trim().toLowerCase().replaceAll('_', '').replaceAll('-', '')
}

function routeIsAllowed(route, context, planConfig) {
  if (!context) return false
  const roleRank = Number(context.roleRank || 0)
  if (route.minimumRank && roleRank < route.minimumRank) return false
  if (route.requiresTeam && !context.teamId) return false
  if (route.key === 'quick-match') return isMobileRouteAllowed(context, 'matchday', planConfig)
  if (route.clubAdminOnly && context.role !== 'admin') return false
  const payerAuthority = context.paymentAccess?.payerAuthority
    || (context.role === 'admin' && context.workspaceScope === 'club'
      ? 'club'
      : context.role === 'head_manager' && roleRank >= 70 && context.workspaceScope === 'team'
        ? 'team'
        : 'none')
  if (route.matchdayOrPayerOnly && !['club', 'team'].includes(payerAuthority) && !isMatchdayPlan(context)) return false
  if (!isMobileRouteAllowed(context, route.key, planConfig)) return false
  return true
}

export function getCoachNavigationModel(context, planConfig) {
  if (!context) return Object.freeze({ more: [], primary: [] })
  const primary = PRIMARY_ROUTES.filter((route) => {
    if (['players', 'matchday'].includes(route.key)) return Boolean(context.teamId) && isMobileRouteAllowed(context, route.key, planConfig)
    return isMobileRouteAllowed(context, route.key, planConfig)
  })
  const more = MORE_ROUTES.filter((route) => routeIsAllowed(route, context, planConfig))
  return Object.freeze({ more: Object.freeze(more), primary: Object.freeze(primary) })
}

export function resolveCoachRoute(route, context, planConfig) {
  const normalizedRoute = ROUTE_ALIASES[normalize(route)] || ''
  if (!normalizedRoute) return ''
  const navigation = getCoachNavigationModel(context, planConfig)
  if (navigation.primary.some((item) => item.key === normalizedRoute)) return normalizedRoute
  if (navigation.more.some((item) => item.key === normalizedRoute)) return normalizedRoute
  if (QUICK_ROUTES.some((item) => item.key === normalizedRoute && routeIsAllowed(item, context, planConfig))) return normalizedRoute
  return ''
}

export function getCoachRouteContainer(route) {
  if (route === 'formation') return 'formation'
  return MORE_ROUTES.some((item) => item.key === route) ? 'more' : route
}

export function getCoachRouteState(route) {
  const activeRoute = getCoachRouteContainer(route)
  return Object.freeze({
    activeRoute,
    moreRoute: activeRoute === 'more' && route !== 'more' ? route : '',
  })
}

export function getCoachBackTarget({ activeRoute, moreRoute = '' } = {}) {
  if (moreRoute === 'club-promotion') return Object.freeze({ activeRoute: 'more', moreRoute: 'partners' })
  if (moreRoute) return Object.freeze({ activeRoute: 'more', moreRoute: '' })
  if (activeRoute && activeRoute !== 'home') return Object.freeze({ activeRoute: 'home', moreRoute: '' })
  return null
}

export function getCoachBackPressAction({ activeRoute, moreRoute = '', lastBackAt = 0, now = Date.now(), windowMs = 2000 } = {}) {
  const target = getCoachBackTarget({ activeRoute, moreRoute })
  if (target) return Object.freeze({ type: 'navigate', target, nextLastBackAt: 0 })
  const elapsed = now - lastBackAt
  if (lastBackAt && elapsed >= 0 && elapsed < windowMs) return Object.freeze({ type: 'exit', nextLastBackAt: 0 })
  return Object.freeze({ type: 'prompt', message: 'Press Back again to exit', nextLastBackAt: now })
}

export function getCoachPrimaryRoutes() {
  return PRIMARY_ROUTES
}

export function getCoachMoreRoutes() {
  return MORE_ROUTES
}

export function getCoachBottomNavigationPadding(bottomInset, platform) {
  const measuredInset = Math.max(0, Number(bottomInset) || 0)
  const systemInset = measuredInset || (platform === 'android' ? 48 : 0)
  return 8 + systemInset
}
