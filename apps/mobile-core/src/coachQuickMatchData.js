import * as Crypto from 'expo-crypto'
import { getMobileRuntimeConfig } from './config'
import { getAccessToken } from './supabase'
import { fetchJsonWithTimeout, joinApiPath } from './http'

async function request(user, body) {
  const token = await getAccessToken()
  if (!token || !user.activeTeamId || user.isOfflineProfile) throw new Error('Sign in and select a team to use Quick Match.')
  const url = joinApiPath(getMobileRuntimeConfig('coach').apiBaseUrl, '.netlify/functions/quick-match')
  const { ok, response, result } = await fetchJsonWithTimeout(url, {
    method: 'POST', timeoutMs: 25000,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ teamId: user.activeTeamId, ...body }),
  })
  if (!ok || !result?.nowMs) {
    if (response?.status === 409) throw new Error('Match changed or already started. Refresh Quick Match before continuing.')
    if (response?.status === 403) throw new Error('This team or calendar event is unavailable.')
    throw new Error('Could not confirm the score. Refresh before trying again.')
  }
  return result
}

export const loadQuickMatches = (user, event) => request(user, { event, action: 'load' })

export const sendQuickCommand = (user, session, command, event) => request(user, {
  event, action: 'save', sessionId: session?.id, revision: session?.revision,
  command: { ...command, id: Crypto.randomUUID() },
})
