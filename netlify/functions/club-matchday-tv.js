import { buildCoachCalendarEvents } from '../../apps/mobile-core/src/coachCalendarCore.js'
import { randomUUID } from 'node:crypto'
import { getAuthenticatedPlanProfile, getClubPlanProfile, canUsePlanEntitlement, assertPlanFeature } from './lib/_plan-gate.js'
import { supabaseAdmin, createPublicSupabaseClient } from './lib/_supabase.js'
import { BILLING_ACTION_CATEGORIES, isBillingActionAllowed } from '../../src/lib/billing-access.js'
import { isClubWorkspace } from '../../src/lib/workspace-scope.js'
import { activeTvSponsors, clubTvDate, clubTvSlugStatus, isTvSponsorPath, normalizeClubTvSlug, normalizeTvMatchDetails, normalizeTvOrderingUrl, normalizeTvPreferences, toClubTvMatch, TV_SPONSOR_BUCKET, TV_SPONSOR_EXTENSIONS, TV_SPONSOR_LIMIT, TV_SPONSOR_MAX_BYTES, tvPitchNumber, validTvSponsorSchedule, tvDateAfter, tvUpcomingPeriodWindow } from '../../src/lib/club-matchday-tv.js'
import { getClubTvWeather, normaliseWeatherPostcode } from './lib/_club-tv-weather.js'

export const CLUB_TV_MATCH_SELECT = 'id,club_id,team_id,fixture_type,opponent,match_date,kickoff_time,kickoff_time_tbc,home_away,venue_name,status,home_score,away_score,home_shootout_score,away_shootout_score,shootout_winner,timer_status,timer_elapsed_seconds,timer_started_at,phase_started_at,match_clock_mode,match_duration_minutes,concluded_at,deleted_at,teams:team_id(id,club_id,name,tv_public_announcements,tv_goal_celebrations),match_day_events(id,event_type,team_side,minute,stoppage_minute,scorer_shirt_number,event_status,match_phase,created_at)'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const reply = (statusCode, payload) => ({ statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify(payload) })
const settingsActions = new Set(['settings', 'availability', 'save', 'sponsorUpload'])
const maxSettingsRequest = 5200000
const sponsorUrlLifetime = 300

export function assertClubTvAuthority(profile, clubId) {
  if (!profile || profile.role !== 'admin' || profile.clubId !== clubId
    || !isClubWorkspace(profile) || profile.accountStatus !== 'active' || profile.clubStatus !== 'active'
    || profile.clubArchivedAt || profile.testerAccessExpired) {
    throw Object.assign(new Error('Only the active Club Admin can open their own club matchday display.'), { statusCode: 403 })
  }
}

async function readTvSettings(client, clubId) {
  const { data, error } = await client.from('club_matchday_tv_settings')
    .select('slug,preferences,revision').eq('club_id', clubId).maybeSingle()
  if (error) throw error
  return data ?? { slug: null, preferences: null, revision: 0 }
}

async function findLinkedClub(client, value) {
  const slug = normalizeClubTvSlug(value)
  if (clubTvSlugStatus(slug) !== 'valid') return ''
  const { data, error } = await client.from('club_matchday_tv_links').select('club_id').eq('slug', slug).maybeSingle()
  if (error) throw error
  return data?.club_id || ''
}

async function readTvAccess(client, clubId) {
  const { data, error } = await client.from('club_matchday_tv_settings')
    .select('access_mode:preferences->>accessMode,weather_postcode:preferences->>weatherPostcode,showMatchClock:preferences->showMatchClock,showHalfTime:preferences->showHalfTime,showYellowCards:preferences->showYellowCards,showRedCards:preferences->showRedCards,christmasTheme:preferences->christmasTheme')
    .eq('club_id', clubId).maybeSingle()
  if (error) throw error
  return data
}

async function handleTvSettings(client, profile, body) {
  const club = { id: profile.clubId }
  const slug = normalizeClubTvSlug(body.slug)
  const status = clubTvSlugStatus(slug)
  if (body.action === 'settings') {
    return reply(200, { club, settings: await readTvSettings(client, club.id) })
  }
  if (body.action === 'sponsorUpload') {
    const mimeType = body.mimeType
    if (!Object.hasOwn(TV_SPONSOR_EXTENSIONS, mimeType) || !Number.isInteger(body.bytes) || body.bytes < 1 || body.bytes > TV_SPONSOR_MAX_BYTES) {
      return reply(400, { message: 'Choose a PNG, JPG or WebP image up to 5 MB.' })
    }
    const path = `${club.id}/${randomUUID()}.${TV_SPONSOR_EXTENSIONS[mimeType]}`
    const { data, error } = await client.storage.from(TV_SPONSOR_BUCKET).createSignedUploadUrl(path)
    if (error || !data?.token) throw error || new Error('Sponsor upload could not be opened')
    return reply(200, { club, upload: { path, token: data.token } })
  }
  if (body.action === 'availability') {
    if (status !== 'valid') return reply(200, { club, availability: status })
    const { data, error } = await client.from('club_matchday_tv_links').select('club_id').eq('slug', slug).maybeSingle()
    if (error) throw error
    return reply(200, { club, availability: data && data.club_id !== club.id ? 'taken' : 'available' })
  }
  if (body.slug != null && (typeof body.slug !== 'string' || status !== 'valid')) {
    return reply(400, { availability: status, message: status === 'reserved' ? 'This link ending is reserved.' : 'Use at least four letters. Numbers and single hyphens are also allowed.' })
  }
  if (!body.preferences || typeof body.preferences !== 'object' || Array.isArray(body.preferences)
    || !Number.isInteger(body.revision) || body.revision < 0 || body.revision >= 2147483647) {
    return reply(400, { message: 'Invalid display settings.' })
  }
  const orderingUrl = body.preferences.pitchsideOrderingUrl
  if (orderingUrl != null && !(typeof orderingUrl === 'string' && (!orderingUrl.trim() || normalizeTvOrderingUrl(orderingUrl)))) {
    return reply(400, { message: 'Enter a valid HTTPS kitchen ordering link.' })
  }
  if (Array.isArray(body.preferences.sponsorAds) && body.preferences.sponsorAds.length > TV_SPONSOR_LIMIT) {
    return reply(400, { message: `Add up to ${TV_SPONSOR_LIMIT} adverts.` })
  }
  const preferences = normalizeTvPreferences(body.preferences)
  const sponsorPaths = new Set(preferences.sponsorAds.map(ad => ad.imagePath).filter(Boolean))
  for (const path of sponsorPaths) {
    if (!path.startsWith(`${club.id}/`)) return reply(400, { message: 'Choose artwork uploaded for this club.' })
    const { data, error } = await client.storage.from(TV_SPONSOR_BUCKET).info(path)
    if (error || !Number.isInteger(data?.size) || data.size < 1 || data.size > TV_SPONSOR_MAX_BYTES
      || !Object.hasOwn(TV_SPONSOR_EXTENSIONS, data.contentType) || !path.endsWith(`.${TV_SPONSOR_EXTENSIONS[data.contentType]}`)) {
      return reply(400, { message: 'This sponsor image could not be verified. Upload the original file again.' })
    }
  }
  if (!preferences.sponsorAds.every(validTvSponsorSchedule)) {
    return reply(400, { message: 'Each advert end date must be on or after its start date.' })
  }
  if (preferences.weatherPostcode) {
    try { normaliseWeatherPostcode(preferences.weatherPostcode) }
    catch { return reply(400, { message: 'Enter a Great Britain ground postcode.' }) }
  }
  const { data: revision, error } = await client.rpc('save_club_matchday_tv_settings', {
    p_club_id: club.id, p_slug: slug || null, p_preferences: preferences, p_revision: body.revision,
  })
  if (error?.code === '23505') return reply(409, { availability: 'taken', message: 'This link ending is already taken.' })
  if (error?.code === 'PT409') return reply(409, { message: 'Someone saved display settings since you opened this page. Reload before saving again.' })
  if (error) throw error
  return reply(200, { club, settings: { preferences, revision } })
}

export function createClubMatchdayTvHandler({ authenticate = getAuthenticatedPlanProfile, assertFeature = assertPlanFeature, client = supabaseAdmin, weather = getClubTvWeather, passwordClient = createPublicSupabaseClient, logger = console, now = () => new Date() } = {}) {
  return async (event) => {
    let action
    try {
      const displayPath = event.queryStringParameters?.displayPath
      // Netlify can deliver a HEAD request to the function as GET.
      if (displayPath !== undefined && (event.httpMethod === 'HEAD' || event.httpMethod === 'GET')) {
        const clubId = await findLinkedClub(client, displayPath)
        return { ...reply(clubId ? 204 : 404), body: '' }
      }
      if (event.httpMethod !== 'POST') return reply(405, { message: 'Method not allowed.' })
      if (typeof event.body !== 'string' || event.body.length > maxSettingsRequest) return reply(400, { message: 'Invalid display request.' })
      let body
      try { body = JSON.parse(event.body) } catch { return reply(400, { message: 'Invalid display request.' }) }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, { message: 'Invalid display request.' })
      action = body.action
      const requestedClubId = String(body?.clubId ?? '').trim(), date = body?.date, period = body.period === undefined ? 'day' : body.period
      const requestedAt = !action ? now() : null
      let window = requestedAt ? tvUpcomingPeriodWindow(date, period, clubTvDate(requestedAt)) : null
      const linkedRead = action === 'view' || (body.slug !== undefined && (!action || action === 'weather' || action === 'sponsorArtwork'))
      if (body.action !== 'save' && event.body.length > 2048) return reply(400, { message: 'Invalid display request.' })
      if ((!linkedRead && !uuid.test(requestedClubId))
        || (!body.action && !window)
        || (body.action && !['view', 'weather', 'unlock', 'sponsorArtwork'].includes(body.action) && !settingsActions.has(body.action))) return reply(400, { message: 'Choose a valid club and match date.' })
      const clubId = linkedRead ? await findLinkedClub(client, body.slug) : requestedClubId
      if (linkedRead && (!clubId || (requestedClubId && requestedClubId !== clubId))) return reply(403, { message: 'This display link is unavailable.' })
      const linkAccess = linkedRead ? await readTvAccess(client, clubId) : null
      if (linkedRead && !linkAccess) return reply(403, { message: 'This display link is unavailable.' })
      const isPublic = linkAccess?.access_mode === 'public'
      let profile
      if (isPublic) {
        const plan = await getClubPlanProfile(clubId, { client })
        if (plan.clubId !== clubId || plan.clubStatus !== 'active' || plan.clubArchivedAt || plan.testerAccessExpired
          || !isClubWorkspace(plan) || !canUsePlanEntitlement(plan, 'clubAdministration')) {
          return reply(403, { message: 'This display link is unavailable.' })
        }
        // Evaluate the club's existing billing eligibility without a signed-in viewer.
        if (!isBillingActionAllowed({ ...plan, role: 'system' }, BILLING_ACTION_CATEGORIES.staffMutation, { trustedSystemContext: true })) {
          return reply(403, { message: 'This display link is unavailable.' })
        }
      } else {
        profile = await authenticate(event, { clubId })
        assertClubTvAuthority(profile, clubId)
        // This is club-wide read access, independent of team-scoped scoring rights.
        await assertFeature(profile, 'clubAdministration')
      }
      if (settingsActions.has(body.action)) return await handleTvSettings(client, profile, body)
      if (action === 'sponsorArtwork') {
        const path = body.imagePath
        if (!isTvSponsorPath(path) || !path.startsWith(`${clubId}/`)) return reply(404, { message: 'Sponsor artwork is unavailable.' })
        const { preferences } = await readTvSettings(client, clubId)
        const saved = normalizeTvPreferences(preferences)
        if (isPublic && saved.accessMode !== 'public') return reply(401, { message: 'Sign in to open the club matchday display.' })
        const ads = isPublic ? activeTvSponsors(saved.sponsorAds) : saved.sponsorAds
        if (!ads.some(ad => ad.imagePath === path)) return reply(404, { message: 'Sponsor artwork is unavailable.' })
        const { data, error } = await client.storage.from(TV_SPONSOR_BUCKET).createSignedUrl(path, sponsorUrlLifetime)
        if (error || !data?.signedUrl) throw error || new Error('Sponsor artwork could not be opened')
        return reply(200, { club: { id: clubId }, imageUrl: data.signedUrl })
      }
      if (action === 'view') {
        const settings = await readTvSettings(client, clubId)
        if (!isPublic) return reply(200, { club: { id: clubId }, settings })
        if (settings.preferences?.accessMode !== 'public') return reply(401, { message: 'Sign in to open the club matchday display.' })
        const { weatherPostcode, ...preferences } = normalizeTvPreferences(settings.preferences)
        preferences.sponsorAds = activeTvSponsors(preferences.sponsorAds)
        if (!preferences.showPitchsideOrdering) preferences.pitchsideOrderingUrl = ''
        return reply(200, { club: { id: clubId }, settings: { preferences }, weatherConfigured: Boolean(weatherPostcode) })
      }
      if (body.action === 'unlock') {
        if (typeof body.password !== 'string' || !body.password || body.password.length > 1024) return reply(400, { message: 'Enter your Club Admin password.' })
        const verifier = passwordClient(event)
        try {
          const { data, error } = await verifier.auth.signInWithPassword({ email: profile.authEmail, password: body.password })
          body.password = ''
          if (error || data?.user?.id !== profile.authUserId || !data?.session) return reply(401, { message: 'Password not accepted. The display stays locked.' })
          return reply(200, { club: { id: profile.clubId }, unlocked: true })
        } finally {
          body.password = ''
          // Revoke only this temporary verification session, never the TV session.
          await verifier.auth.signOut({ scope: 'local' }).catch(() => {})
        }
      }
      if (body.action === 'weather') {
        let postcode
        try { postcode = normaliseWeatherPostcode(linkedRead ? linkAccess.weather_postcode : body.postcode) } catch { return reply(400, { message: 'Enter a Great Britain ground postcode.' }) }
        return reply(200, { club: { id: clubId }, weather: await weather(postcode) })
      }
      const [{ data: club, error: clubError }, displayAccess] = await Promise.all([
        client.from('clubs').select('id,name,logo_url,theme_accent').eq('id', clubId).single(),
        linkedRead ? linkAccess : readTvAccess(client, clubId),
      ])
      if (clubError || !club || club.id !== clubId) throw new Error('Club details unavailable')
      const matchDetails = normalizeTvMatchDetails(displayAccess)
      async function readMatches(startDate, endDate) {
        const matches = []
        const fixtures = new Map()
        // Stable pagination avoids the default Data API row cap dropping fixtures silently.
        for (let offset = 0; offset < 5000; offset += 250) {
          let query = client.from('match_days').select(CLUB_TV_MATCH_SELECT).eq('club_id', clubId)
          query = startDate === endDate ? query.eq('match_date', startDate) : query.gte('match_date', startDate).lte('match_date', endDate)
          const { data, error } = await query.is('deleted_at', null).order('match_date', { ascending: true })
            .order('kickoff_time', { ascending: true, nullsFirst: false }).order('id', { ascending: true }).range(offset, offset + 249)
          if (error) throw error
          for (const row of data ?? []) {
            const match = toClubTvMatch(row, clubId, matchDetails)
            if (match && row.fixture_type === 'tournament' && row.status === 'scheduled') fixtures.set(row.id, row)
            if (match) matches.push(isPublic ? { ...match, venue: tvPitchNumber(match.venue) } : match)
          }
          if ((data ?? []).length < 250) return addTournamentGames(client, clubId, startDate, endDate, matches, fixtures, matchDetails)
        }
        throw new Error('Display match limit exceeded')
      }
      let matches = await readMatches(window.startDate, window.endDate)
      const nextDate = tvDateAfter(window.endDate, 1), endDate = tvDateAfter(window.endDate, 7)
      if (period === 'day' && !matches.length && nextDate && endDate) {
        matches = await readMatches(nextDate, endDate)
        window = { kind: 'week', startDate: nextDate, endDate }
      }
      return reply(200, { club: { id: club.id, name: club.name, logoUrl: club.logo_url || '', accent: club.theme_accent || 'green' }, date, window, matches, matchDetails, christmasTheme: displayAccess?.christmasTheme === true, refreshedAt: requestedAt.toISOString(), serverNow: now().toISOString() })
    } catch (error) {
      const status = [401, 403].includes(error?.statusCode) ? error.statusCode : 503
      logger.error('Club matchday TV request failed', { statusCode: status, code: error?.code || 'unavailable' })
      const message = status === 403 ? 'Access is restricted to your own active Club Admin workspace.'
        : status === 401 ? 'Sign in to open the club matchday display.'
          : settingsActions.has(action) ? 'Display settings are temporarily unavailable. Please try again.'
            : 'Scores could not be refreshed. Please try again.'
      return reply(status, { message })
    }
  }
}

// Quick Match stores one session per tournament. Project each game through the
// same public rules as a fixture. Never expose session state or player IDs.
function tournamentGame(session, game, index, date, fixture, details) {
  const away = fixture?.home_away === 'away'
  const home = away ? 'opposition' : 'us'
  const goals = game.goals
  const scored = game.kicks.filter(kick => kick.scored)
  const homePens = scored.filter(kick => kick.side === home).length
  const awayPens = scored.length - homePens
  const running = ['first', 'second'].includes(game.phase)
  const finished = game.phase === 'full'
  const first = index === 0
  const start = new Date(session.created_at)
  const kickoff = first && !fixture && clubTvDate(start) === date
    ? start.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' })
    : first ? fixture?.kickoff_time : ''
  return toClubTvMatch({
    id: 'tournament:' + session.id + ':' + index, club_id: session.club_id, teams: session.teams,
    match_date: date, kickoff_time: kickoff, kickoff_time_tbc: first && fixture?.kickoff_time_tbc,
    home_away: fixture?.home_away || 'neutral', venue_name: tvPitchNumber(fixture?.venue_name),
    opponent: game.opponent || 'Opposition',
    status: running ? 'live' : finished ? 'full_time' : game.phase === 'half' ? 'half_time' : 'penalties',
    timer_status: running ? 'running' : finished ? 'full_time' : game.phase === 'half' ? 'half_time' : 'paused',
    timer_elapsed_seconds: Math.floor(game.elapsedMs / 1000),
    timer_started_at: running ? new Date(game.runningSinceMs).toISOString() : '',
    home_score: goals.filter(goal => goal.side === home).length,
    away_score: goals.filter(goal => goal.side !== home).length,
    home_shootout_score: homePens, away_shootout_score: awayPens,
    shootout_winner: finished && homePens !== awayPens ? (homePens > awayPens ? 'home' : 'away') : '',
    match_day_events: goals.map(goal => ({
      id: goal.id, event_type: 'goal', team_side: goal.side === 'us' ? 'club' : 'opponent',
      minute: Math.floor(goal.elapsedMs / 60000) + 1,
    })),
  }, session.club_id, details)
}

async function addTournamentGames(client, clubId, start, end, matches, fixtures, details) {
  // Linked games follow the occurrence date. For standalone sessions allow
  // for BST at midnight and check the exact London day after fetching.
  const dates = 'and(occurrence_date.gte.' + start + ',occurrence_date.lte.' + end + '),' +
    'and(occurrence_date.is.null,created_at.gte.' + tvDateAfter(start, -1) + ',created_at.lt.' + tvDateAfter(end, 1) + ')'
  const replaced = new Set()
  const games = []
  for (let offset = 0; offset < 5000; offset += 100) {
    const { data, error } = await client.from('coach_quick_matches')
      .select('id,club_id,team_id,event_kind,event_id,occurrence_date,created_at,games:state->games,teams:team_id(id,club_id,name,tv_public_announcements,tv_goal_celebrations)')
      .eq('club_id', clubId).eq('state->>mode', 'tournament').or(dates)
      .order('created_at').order('id').range(offset, offset + 99)
    if (error) throw error
    const calendarIds = data.filter(row => row.event_kind === 'calendar').map(row => row.event_id)
    const calendar = new Map()
    if (calendarIds.length) {
      const events = await client.from('calendar_events')
        .select('id,club_id,team_id,event_type,starts_at,ends_at,recurrence_frequency,recurrence_until,deleted_occurrence_dates,paused_occurrence_reasons')
        .eq('club_id', clubId).eq('event_type', 'tournament').is('cancelled_at', null).in('id', calendarIds)
      if (events.error) throw events.error
      for (const event of events.data) calendar.set(event.id, event)
    }
    for (const row of data) {
      const team = Array.isArray(row.teams) ? row.teams[0] : row.teams
      if (row.club_id !== clubId || team?.club_id !== clubId || team.id !== row.team_id || !Array.isArray(row.games) || !row.games.length) continue
      const date = row.occurrence_date || clubTvDate(new Date(row.created_at))
      if (date < start || date > end) continue
      const fixture = row.event_kind === 'fixture' ? fixtures.get(row.event_id) : null
      if (row.event_kind === 'fixture') {
        if (!fixture || fixture.team_id !== row.team_id || fixture.match_date !== date) continue
        replaced.add(fixture.id)
      } else if (row.event_kind === 'calendar') {
        const event = calendar.get(row.event_id)
        if (!event || event.club_id !== clubId || event.team_id !== row.team_id ||
          !buildCoachCalendarEvents({ calendarEvents: [event], recurrenceWindow: { windowStart: date, windowEnd: date } })
            .some(item => item.occurrenceDate === date && item.status !== 'cancelled')) continue
      } else if (row.event_kind || row.event_id || row.occurrence_date) continue
      row.games.forEach((game, index) => {
        const match = tournamentGame(row, game, index, date, fixture, details)
        if (match) games.push(match)
      })
    }
    if (data.length < 100) {
      if (!games.length) return matches
      return matches.filter(match => !replaced.has(match.id)).concat(games)
        .sort((a, b) => a.matchDate.localeCompare(b.matchDate) || (a.kickoff || '99').localeCompare(b.kickoff || '99'))
    }
  }
  throw new Error('Tournament display limit reached')
}

export const handler = createClubMatchdayTvHandler()
