import { notificationPermissionState } from './notificationExplainerCore'
import { registerBackgroundInvitationActions } from './backgroundInvitationActions'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Application from 'expo-application'
import * as Crypto from 'expo-crypto'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { fetchJsonWithTimeout, joinApiPath } from '../../mobile-core/src/http'
import {
  getParentPushSetupFailureCode,
  getParentNotificationStorageKeys,
  mergeParentNotificationPermission,
  normalizeParentNotificationDetail,
  normalizeParentNotificationState,
  withParentPushStepTimeout,
} from '../../mobile-core/src/parentNotificationsCore'
import { getAccessToken, supabase } from '../../mobile-core/src/supabase'

const PRODUCTION_API_ORIGIN = 'https://footballplayer.online'
const INSTALLATION_KEY_PREFIX = 'football-player.parent.push-installation-id.v2'
const CHANNEL_ID = 'parent-updates'
const PUSH_TOKEN_ATTEMPTS = 2
const PUSH_TOKEN_RETRY_DELAY_MS = 750
const PERMISSION_PROMPT_TIMEOUT_MS = 20000
const PUSH_NATIVE_STEP_TIMEOUT_MS = 12000

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

function normalize(value) {
  return String(value ?? '').trim()
}

function isProductionApi(apiBaseUrl) {
  try {
    return new URL(normalize(apiBaseUrl)).origin === PRODUCTION_API_ORIGIN
  } catch {
    return false
  }
}

function getStorageKeys(apiBaseUrl) {
  return {
    ...getParentNotificationStorageKeys(isProductionApi(apiBaseUrl) ? 'production' : 'test'),
    installationId: getEnvironmentStorageKey(INSTALLATION_KEY_PREFIX, apiBaseUrl),
  }
}

function getEnvironmentStorageKey(prefix, apiBaseUrl) {
  return `${prefix}.${isProductionApi(apiBaseUrl) ? 'production' : 'test'}`
}

export async function clearIncompatibleParentNotificationState(apiBaseUrl) {
  const incompatibleEnvironment = isProductionApi(apiBaseUrl) ? 'test' : 'production'
  const keys = getParentNotificationStorageKeys(incompatibleEnvironment)
  await Promise.all([
    SecureStore.deleteItemAsync(keys.installationId),
    AsyncStorage.removeItem(keys.detailLevel),
  ])
  return { previousEnvironment: incompatibleEnvironment, quarantined: true }
}

function getInstallationPath(apiBaseUrl) {
  return isProductionApi(apiBaseUrl)
    ? '/.netlify/functions/parent-mobile-push-installation'
    : '/api/mobile-test/parent-push-installation'
}

function createSafePushSetupError(error, stage) {
  const code = getParentPushSetupFailureCode(error, stage)
  const safeError = new Error(code.toLowerCase())
  safeError.code = code
  return safeError
}

function waitForPushRetry() {
  return new Promise((resolve) => setTimeout(resolve, PUSH_TOKEN_RETRY_DELAY_MS))
}

async function getParentExpoPushToken(easProjectId, suppliedDevicePushToken) {
  let devicePushToken = suppliedDevicePushToken

  if (!devicePushToken && Platform.OS === 'android') {
    try {
      devicePushToken = await withParentPushStepTimeout(
        () => Notifications.getDevicePushTokenAsync(),
        { stage: 'device', timeoutMs: PUSH_NATIVE_STEP_TIMEOUT_MS },
      )
    } catch (error) {
      throw createSafePushSetupError(error, 'device')
    }
  }

  let lastError

  for (let attempt = 1; attempt <= PUSH_TOKEN_ATTEMPTS; attempt += 1) {
    try {
      return await withParentPushStepTimeout(
        () => Notifications.getExpoPushTokenAsync({
          ...(devicePushToken ? { devicePushToken } : {}),
          ...(easProjectId ? { projectId: easProjectId } : {}),
        }),
        { stage: 'expo', timeoutMs: PUSH_NATIVE_STEP_TIMEOUT_MS },
      )
    } catch (error) {
      lastError = error
      const safeCode = getParentPushSetupFailureCode(error, 'expo')
      const shouldRetry = safeCode.endsWith('_NETWORK')
        && !normalize(error?.message).toLowerCase().includes('timed out')
        && attempt < PUSH_TOKEN_ATTEMPTS
      if (!shouldRetry) break
      await waitForPushRetry()
    }
  }

  throw createSafePushSetupError(lastError, 'expo')
}

async function getInstallationId(apiBaseUrl) {
  const storageKey = getStorageKeys(apiBaseUrl).installationId
  const current = normalize(await SecureStore.getItemAsync(storageKey))
  if (current) return current

  const installationId = Crypto.randomUUID()
  await SecureStore.setItemAsync(storageKey, installationId, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  })
  return installationId
}

export async function parentInvitationInstallation() {
  return SecureStore.getItemAsync(getStorageKeys(PRODUCTION_API_ORIGIN).installationId)
}

export async function registerParentAppInstallation({ apiBaseUrl }) {
  const installationId = await getInstallationId(apiBaseUrl)
  const { error } = await supabase.rpc('register_parent_mobile_app_installation', {
    p_app_version: normalize(Application.nativeApplicationVersion).slice(0, 40),
    p_build_number: normalize(Application.nativeBuildVersion).slice(0, 40),
    p_installation_id: installationId,
    p_platform: Platform.OS,
  })
  if (error) throw error
  return { installationId, registered: true }
}

async function rotateInstallationId(apiBaseUrl) {
  const installationId = Crypto.randomUUID()
  await SecureStore.setItemAsync(getStorageKeys(apiBaseUrl).installationId, installationId, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  })
  return installationId
}

async function getLocalDetailLevel(apiBaseUrl) {
  return normalizeParentNotificationDetail(await AsyncStorage.getItem(getStorageKeys(apiBaseUrl).detailLevel))
}

async function setLocalDetailLevel(value, apiBaseUrl) {
  const detailLevel = normalizeParentNotificationDetail(value)
  await AsyncStorage.setItem(getStorageKeys(apiBaseUrl).detailLevel, detailLevel)
  return detailLevel
}

async function getPermissionState() {
  if (!Device.isDevice) {
    return {
      canAskAgain: false,
      permissionGranted: false,
      permissionStatus: 'unavailable',
    }
  }

  const permission = await withParentPushStepTimeout(
    () => Notifications.getPermissionsAsync(),
    { stage: 'permission', timeoutMs: PUSH_NATIVE_STEP_TIMEOUT_MS },
  )
  const channels = Platform.OS === 'android' ? await withParentPushStepTimeout(
    () => Promise.all([CHANNEL_ID, 'matchday'].map(id => Notifications.getNotificationChannelAsync(id))),
    { stage: 'permission', timeoutMs: PUSH_NATIVE_STEP_TIMEOUT_MS },
  ) : []
  const channel = channels.find(value => value?.importance === Notifications.AndroidImportance.NONE) || channels[0]
  return notificationPermissionState(permission, Platform.OS, channel)
}

function isPermissionGranted(permission) {
  if (Platform.OS !== 'ios') return permission?.granted === true
  return [
    Notifications.IosAuthorizationStatus.AUTHORIZED,
    Notifications.IosAuthorizationStatus.PROVISIONAL,
    Notifications.IosAuthorizationStatus.EPHEMERAL,
  ].includes(permission?.ios?.status)
}

async function request({ apiBaseUrl, body, method, path, adultLinkId, isCurrent = () => true }) {
  const accessToken = await getAccessToken()
  if (!isCurrent()) throw new Error('Notification setup is no longer current.')
  if (!accessToken) {
    throw Object.assign(new Error('Sign in before changing notifications.'), { code: 'PARENT_MOBILE_SIGN_IN_REQUIRED', status: 401 })
  }
  if (!apiBaseUrl) throw new Error('Notifications are not ready for this build.')
  if (adultLinkId) {
    const installationId = body?.installationId || new URL(`https://local.invalid${path}`).searchParams.get('installationId')
    const { data, error } = await supabase.rpc('own_adult_player_push_installation', {
      action_value: ({ GET: 'get', POST: 'register', PATCH: 'update', DELETE: 'delete' })[method],
      installation_id_value: installationId,
      expected_link_id_value: adultLinkId,
      token_value: body?.expoPushToken || null,
      platform_value: body?.platform || null,
      detail_value: body?.detailLevel || 'minimal',
      enabled_value: body?.enabled !== false,
    })
    if (error) {
      if (error.message?.includes('PARENT_MOBILE_INSTALLATION_OWNED')) error.code = 'PARENT_MOBILE_INSTALLATION_OWNED'
      throw error
    }
    if (!isCurrent()) throw new Error('Notification setup is no longer current.')
    return { installation: data }
  }

  const { ok, response, result } = await fetchJsonWithTimeout(joinApiPath(apiBaseUrl, path), {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })

  if (!ok || result.success === false) {
    const error = new Error(result.message || result.error || 'Notification settings could not be updated.')
    error.code = normalize(result.code || result.error || `PARENT_MOBILE_HTTP_${response.status}`)
    error.status = response.status
    throw error
  }

  return result
}

export async function initializeParentNotifications({ adultPlayer = false } = {}) {
  if (!adultPlayer) {
    await registerBackgroundInvitationActions()
    await Notifications.setNotificationCategoryAsync('parent-response', [
      { buttonTitle: 'Accept', identifier: 'parent_accept', options: { opensAppToForeground: false } },
      { buttonTitle: 'Decline', identifier: 'parent_decline', options: { isDestructive: true, opensAppToForeground: false } },
    ])
  }
  if (Platform.OS === 'android') {
    // Parent updates and the existing native default channel both carry Parent alerts.
    for (const id of [CHANNEL_ID, 'matchday']) await Notifications.setNotificationChannelAsync(id, {
      description: 'Parent messages, polls, and Matchday updates.',
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: '#d7ff2f',
      name: 'Parent updates',
      sound: 'default',
      vibrationPattern: [0, 250, 250, 250],
    })
  }
}

export function addParentPushTokenListener(listener) {
  return Notifications.addPushTokenListener((devicePushToken) => {
    listener(devicePushToken)
  })
}

export async function loadParentNotificationState({ apiBaseUrl, adultLinkId }) {
  await initializeParentNotifications({ adultPlayer: Boolean(adultLinkId) })
  const [detailLevel, installationId, permission] = await Promise.all([
    getLocalDetailLevel(apiBaseUrl),
    getInstallationId(apiBaseUrl),
    getPermissionState(),
  ])
  const result = await request({
    apiBaseUrl,
    method: 'GET',
    adultLinkId,
    path: `${getInstallationPath(apiBaseUrl)}?installationId=${encodeURIComponent(installationId)}`,
  })
  const serverState = result.installation || { detailLevel, enabled: false, registered: false }

  return mergeParentNotificationPermission(serverState, permission, detailLevel)
}

export async function enableParentNotifications({ apiBaseUrl, detailLevel: requestedDetailLevel, devicePushToken, easProjectId, parentLinkId, adultLinkId, isCurrent = () => true, requestPermission = true }) {
  if (!Device.isDevice) {
    throw createSafePushSetupError({ message: 'device unavailable' }, 'device')
  }

  const assertCurrent = () => { if (!isCurrent()) throw new Error('Notification setup is no longer current.') }
  await initializeParentNotifications({ adultPlayer: Boolean(adultLinkId) })
  assertCurrent()
  let detailLevel
  try {
    detailLevel = requestedDetailLevel === undefined
      ? await getLocalDetailLevel(apiBaseUrl)
      : await setLocalDetailLevel(requestedDetailLevel, apiBaseUrl)
  } catch (error) {
    throw createSafePushSetupError(error, 'local')
  }

  let permission
  try {
    const currentPermission = await withParentPushStepTimeout(
      () => Notifications.getPermissionsAsync(),
      { stage: 'permission', timeoutMs: PUSH_NATIVE_STEP_TIMEOUT_MS },
    )
    assertCurrent()
    permission = isPermissionGranted(currentPermission) || currentPermission.canAskAgain === false || !requestPermission
      ? currentPermission
      : await withParentPushStepTimeout(
          () => Notifications.requestPermissionsAsync({
            ios: {
              allowAlert: true,
              allowBadge: true,
              allowSound: true,
            },
          }),
          { stage: 'permission', timeoutMs: PERMISSION_PROMPT_TIMEOUT_MS },
        )
  } catch (error) {
    throw createSafePushSetupError(error, 'permission')
  }
  const permissionGranted = isPermissionGranted(permission)

  assertCurrent()
  if (!permissionGranted) {
    return normalizeParentNotificationState({
      canAskAgain: permission.canAskAgain !== false,
      detailLevel,
      enabled: false,
      message: 'Notification permission is off. The app remains fully usable.',
      permissionGranted: false,
      permissionStatus: normalize(permission.status).toLowerCase() || 'denied',
      registered: false,
    })
  }

  const tokenResult = await getParentExpoPushToken(easProjectId, devicePushToken)
  const expoPushToken = normalize(tokenResult.data)
  if (!expoPushToken) {
    throw createSafePushSetupError({ message: 'token unavailable' }, 'expo')
  }

  let installationId
  try {
    installationId = await getInstallationId(apiBaseUrl)
  } catch (error) {
    throw createSafePushSetupError(error, 'local')
  }

  const register = (targetInstallationId) => {
    assertCurrent()
    return request({
      apiBaseUrl,
      method: 'POST',
      adultLinkId,
      isCurrent,
      path: getInstallationPath(apiBaseUrl),
      body: {
        appVersion: Application.nativeApplicationVersion || '',
        buildNumber: Application.nativeBuildVersion || '',
        detailLevel,
        expoPushToken,
        supportsTeamInvitations: !adultLinkId,
        installationId: targetInstallationId,
        parentLinkId,
        platform: Platform.OS,
      },
    })
  }

  let result
  try {
    result = await register(installationId)
  } catch (error) {
    if (normalize(error?.code).toUpperCase() === 'PARENT_MOBILE_INSTALLATION_OWNED') {
      try {
        installationId = await rotateInstallationId(apiBaseUrl)
        result = await register(installationId)
      } catch (retryError) {
        throw createSafePushSetupError(retryError, 'api')
      }
    } else {
      throw createSafePushSetupError(error, 'api')
    }
  }

  return normalizeParentNotificationState({
    ...(result.installation || {}),
    canAskAgain: permission.canAskAgain !== false,
    ...await getPermissionState(),
  })
}

export async function updateParentNotificationPreference({ apiBaseUrl, detailLevel, enabled, adultLinkId }) {
  const normalizedDetail = await setLocalDetailLevel(detailLevel, apiBaseUrl)
  const installationId = await getInstallationId(apiBaseUrl)
  const permission = await getPermissionState()
  let serverState = { detailLevel: normalizedDetail, enabled: false, registered: false }

  try {
    const result = await request({
      apiBaseUrl,
      method: 'PATCH',
      adultLinkId,
      path: getInstallationPath(apiBaseUrl),
      body: {
        detailLevel: normalizedDetail,
        enabled: Boolean(enabled),
        installationId,
      },
    })
    serverState = result.installation || serverState
  } catch (error) {
    throw createSafePushSetupError(error, 'api')
  }

  return mergeParentNotificationPermission(serverState, permission, normalizedDetail)
}

export async function unbindParentNotifications({ accessToken, apiBaseUrl }) {
  const installationId = await getInstallationId(apiBaseUrl)
  let serverUnbound = false

  if (accessToken && apiBaseUrl) {
    try {
      const { ok, result } = await fetchJsonWithTimeout(joinApiPath(apiBaseUrl, getInstallationPath(apiBaseUrl)), {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ installationId }),
      })
      serverUnbound = Boolean(ok && result.success !== false)
    } catch {
      serverUnbound = false
    }
  }

  if (accessToken) {
    const { error } = await supabase.rpc('own_adult_player_push_installation', {
      action_value: 'delete', installation_id_value: installationId,
    })
    if (error) console.warn('Player push revocation failed.', error.code || 'unknown')
  }
  await Notifications.unregisterForNotificationsAsync()
  await Notifications.setBadgeCountAsync(0).catch(() => {})

  return { serverUnbound, success: true }
}

export async function sendParentSetupConfirmation({ apiBaseUrl, isCurrent }) {
  if (!isProductionApi(apiBaseUrl)) return false
  const installationId = await getInstallationId(apiBaseUrl)
  const result = await request({
    apiBaseUrl, method: 'POST', isCurrent, path: getInstallationPath(apiBaseUrl),
    body: { action: 'setup-check', installationId },
  })
  return result.queued === true
}

export async function sendParentTestNotification({ apiBaseUrl, intentType }) {
  if (isProductionApi(apiBaseUrl)) throw new Error('Test notifications are unavailable in production builds.')
  const installationId = await getInstallationId(apiBaseUrl)
  return request({
    apiBaseUrl,
    method: 'POST',
    path: '/api/mobile-test/parent-push-test',
    body: { installationId, intentType },
  })
}
