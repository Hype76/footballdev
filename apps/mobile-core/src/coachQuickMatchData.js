import * as Crypto from 'expo-crypto'
import { getMobileRuntimeConfig } from './config'
import { getAccessToken, supabase } from './supabase'
import { createQuickMatchJournal, quickDeviceClock } from './quickMatchJournal'
import { fetchJsonWithTimeout, joinApiPath, withMobileAsyncTimeout } from './http'

async function request(user, body) {
  if (!user.activeTeamId || user.isOfflineProfile) throw new Error('Waiting for a connection.')
  const generation = user.getCoachAuthorityGeneration?.()
  const session = await withMobileAsyncTimeout(async () => {
    await user.waitForCoachAuthority?.()
    return (await supabase.auth.getSession()).data?.session
  })
  if (!session?.access_token || session.user?.id !== user.id || generation !== user.getCoachAuthorityGeneration?.()) {
    throw new Error('Reconnect and confirm your account.')
  }
  const token = session.access_token
  const url = joinApiPath(getMobileRuntimeConfig('coach').apiBaseUrl, '.netlify/functions/quick-match')
  const { ok, response, result } = await fetchJsonWithTimeout(url, {
    method: 'POST', timeoutMs: 25000,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ teamId: user.activeTeamId, ...body }),
  })
  if (!ok || !result?.nowMs) {
    throw Object.assign(new Error('Quick Match could not sync.'), { status: response?.status })
  }
  return result
}

export function createCoachQuickMatch(user, storage) {
  return createQuickMatchJournal({ storage, now: quickDeviceClock(), actorId: user.id, online: () => !user.isOfflineProfile,
    uuid: () => Crypto.randomUUID(), load: event => request(user, { event, action: 'load' }),
    send: body => request(user, body) })
}

export async function requestQuickPublication(match, action, fields) {
  const token = await getAccessToken()
  if (!token) throw new Error('Sign in to view the report.')
  const url = joinApiPath(getMobileRuntimeConfig('coach').apiBaseUrl, '.netlify/functions/quick-publication')
  const { ok, result, response } = await fetchJsonWithTimeout(url, {
    method: 'POST', timeoutMs: 30000,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...fields, sessionId: match.id, teamId: match.teamId, action }),
  })
  if (!ok || (!result?.status && !result?.base64)) {
    throw new Error(response?.status === 409 ? 'Report changed. Refresh the preview.' : 'Report unavailable. Reconnect and refresh.')
  }
  return result
}
