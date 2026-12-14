import { Linking } from 'react-native'
import * as Crypto from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import { supabase } from '../../mobile-core/src/supabase'
import { fetchJsonWithTimeout } from '../../mobile-core/src/http'
import { getMobileRuntimeConfig } from '../../mobile-core/src/config'
import { liveBrowserProof, parentSigninRequest } from './parentSigninCore'

const pending = 'fp.parent.login.verifier.v1'
const config = getMobileRuntimeConfig('parent')
const api = 'https://footballplayer.online/.netlify/functions/parent-app-signin'

async function request(body) {
  if (!config.isProduction || !config.isUsable || config.appRole !== 'parent') throw new Error()
  const { ok, result } = await fetchJsonWithTimeout(api, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), timeoutMs: 20000,
  })
  if (!ok) throw new Error()
  return result
}

async function createProof() {
  const bytes = await Crypto.getRandomBytesAsync(32)
  const verifier = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')
  const challenge = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier)
  return { verifier, challenge }
}

export async function startBrowserSignin() {
  const { verifier, challenge } = await createProof()
  await SecureStore.setItemAsync(pending, JSON.stringify({ started: Date.now(), verifier }), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  })
  await Linking.openURL('https://parent.footballplayer.online/parent-app-signin#' + challenge)
}

export async function takeBrowserVerifier() {
  const saved = await SecureStore.getItemAsync(pending)
  await clearBrowserVerifier()
  return liveBrowserProof(saved, Date.now())
}

export function clearBrowserVerifier() {
  return SecureStore.deleteItemAsync(pending)
}

export async function requestParentCode(email) {
  await clearBrowserVerifier()
  const { verifier, challenge } = await createProof()
  const response = await request({ action: 'request', email, challenge })
  if (!response.requested) throw new Error()
  return verifier
}

// FP-PARENT-APP-SIGNIN-20261214. Only the HTTPS exchange may supply session
// credentials. The app link by itself cannot create, replace or restore a session.
export async function finishParentSignin(input, stillCurrent) {
  const body = parentSigninRequest(input)
  if (!body || !stillCurrent()) throw new Error()
  const verified = await request(body)
  if (!verified.userId || !verified.access || !verified.refresh || !stillCurrent()) throw new Error()
  const existing = await supabase.auth.getSession()
  if (!stillCurrent() || existing.data?.session?.user || existing.error) throw new Error()
  const { data, error } = await supabase.auth.setSession({ access_token: verified.access, refresh_token: verified.refresh })
  if (error || !data?.user || data.user.id !== verified.userId) {
    if (data?.session) await supabase.auth.signOut({ scope: 'local' })
    throw new Error()
  }
}
