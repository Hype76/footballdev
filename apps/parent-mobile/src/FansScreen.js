import { MobileSwitch as Switch } from '../../mobile-core/src/MobileSwitch.js'
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, AppState, Image, Linking, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, useWindowDimensions, useColorScheme, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Crypto from 'expo-crypto'
import * as Notifications from 'expo-notifications'
import * as SecureStore from 'expo-secure-store'
import Constants from 'expo-constants'
import { parentThemePreference } from './displayThemePreference'
import { DeviceThemeChoices } from '../../mobile-core/src/DeviceThemeChoices'
import { resolveDeviceThemeMode } from '../../mobile-core/src/deviceThemeCore'
import { fanBrandingLink, fanBrandTheme } from '../../../src/lib/fan-branding'
import QRCode from 'qrcode/lib/core/qrcode'
import { supabase, getAccessToken } from '../../mobile-core/src/supabase'
import { getMobileRuntimeConfig } from '../../mobile-core/src/config'
import { useMobileAuth } from '../../mobile-core/src/auth'
import { useLiveActivityStartSubscriptions } from '../../mobile-core/src/useLiveActivityStartSubscriptions'
import { canViewFanNotifications, fanNotificationTarget, FAN_ACCESS, fanAccessSummary, fanInviteUrl, getFanAccessForPlan, isFanAccessAllowedForPlan, normalizeFanPermissions, restrictFanPermissionsForPlan, validateFanInvite } from '../../../src/lib/fans'
import { useFans } from '../../../src/lib/use-fans'
import { fetchFansJson } from '../../../src/lib/fans-fetch'
import ParentIcon from './ParentIcon'
import { DEFAULT_PARENT_MOBILE_THEME } from '../../mobile-core/src/parentThemeCore'
const FansTheme = createContext(DEFAULT_PARENT_MOBILE_THEME.tokens)
const polishedAppearance = { polished: true }
const viewerMoreKeys = ['partners', 'settings', 'feedback', 'bug']
import { FanContent } from './FanContent'
import { FanPlayerCard } from './FanPlayerCard'
import { UserFeedbackScreen } from '../../mobile-core/src/UserFeedbackScreen'
import { PartnersScreen } from './PartnersScreen'
import { MoreScreen } from './ParentPortalScreens'
import { familyTutorialRole } from '../../../src/lib/tutorials'
import { disableFanDeviceNotifications } from './fanDeviceNotifications'
import { useFanDeviceNotifications } from './useFanDeviceNotifications'
import { formatParentProductDateTime } from '../../mobile-core/src/parentDateTimeCore'
import { mixThemeColor, themeForeground } from '../../mobile-core/src/themeContrast'
import { loadMatchdayPlanConfig } from '../../mobile-core/src/matchdayPlanData'
import { MobileActivityProvider, useMobileActivity } from '../../mobile-core/src/MobileActivityContext'
import { MobileHeaderActivity, MobileLoadingStatus } from '../../mobile-core/src/MobileHeaderActivity'
import { MobileFailureNotice } from '../../mobile-core/src/MobileFailureNotice'
import { isTransientConnectionMessage } from '../../mobile-core/src/useConfirmedConnectionIssue'
import { readSavedPlayerMatches, savePlayerMatches } from './offline'
import { loadMobileClubKits } from '../../mobile-core/src/mobileKitCache'

function FanSwitch({ value, disabled = false, accessibilityLabel, onValueChange, inline = false }) {
  const tokens = useContext(FansTheme)
  const track = value ? tokens.accentText : tokens.borderStrong
  return <View style={{ alignItems: 'center', gap: inline ? 8 : 4, flexDirection: inline ? 'row' : 'column' }}>
    <Switch accessibilityLabel={accessibilityLabel} accessibilityHint={disabled && !inline ? 'Enable Development records first' : undefined} disabled={disabled} value={value} onValueChange={onValueChange}
      trackColor={{ false: tokens.borderStrong, true: tokens.accentText }} ios_backgroundColor={tokens.borderStrong} thumbColor={themeForeground(track)}
      {...(Platform.OS === 'web' ? { activeThumbColor: themeForeground(track) } : {})} />
    <Text style={{ color: tokens.textPrimary, fontSize: 13, fontWeight: '700' }}>{disabled && !inline ? 'Unavailable' : value ? 'On' : 'Off'}</Text>
  </View>
}

async function rpc(name, args = {}) { const { data, error } = await supabase.rpc(name, args); if (error) throw error; return data }
async function request(body, isCurrent = () => true) {
  const token = await getAccessToken()
  if (!isCurrent()) throw new Error('The notification account changed. Please try again.')
  const origin = getMobileRuntimeConfig('parent').apiBaseUrl.replace(/\/$/, '')
  return fetchFansJson(`${origin}/.netlify/functions/fans`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) })
}
function Action({ icon, label, onPress, disabled, primary = false, compact = false }) {
  const tokens = useContext(FansTheme)
  const styles = useMemo(() => createStyles(tokens), [tokens])
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={[styles.action, primary && styles.primaryAction, compact && styles.compactAction, disabled && { opacity: 0.5 }]}>{icon ? <ParentIcon iconKey={icon} color={primary ? tokens.accentForeground : tokens.accentText} size={compact ? 22 : 25} /> : null}<Text style={[styles.actionLabel, primary && styles.primaryActionLabel, compact && { fontSize: 14 }]}>{label}</Text></Pressable>
}
function OwnedFanRow({ connection, busy, onEdit, onRemove, onRenew, onDelete }) {
  const tokens = useContext(FansTheme)
  const styles = useMemo(() => createStyles(tokens), [tokens])
  const [expanded, setExpanded] = useState(false)
  const { width } = useWindowDimensions()
  const narrow = width < 360
  const status = connection.status
  const iconAction = (label, icon, onPress, destructive = false) => <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={`${label} for ${connection.name}`} disabled={busy} onPress={onPress} style={[styles.fanIconAction, busy && { opacity: 0.5 }]}><ParentIcon iconKey={icon} color={destructive ? tokens.danger : tokens.accentText} size={21} /></Pressable>
  const detailLabel = `${expanded ? 'Hide' : 'Show'} access for ${connection.name}`
  return <View testID={`owner-fan-${connection.id}`} style={styles.ownerFan}>
    <View style={styles.ownerFanRow}>
      <Pressable accessibilityRole="button" accessibilityLabel={detailLabel} accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={styles.fanIdentity}>
        {!narrow ? <ParentIcon iconKey={connection.relationship_type === 'player' ? 'child' : 'fans'} color={tokens.accentText} size={24} /> : null}
        <View style={styles.copy}><Text numberOfLines={1} style={styles.fanName}>{connection.name}</Text><Text numberOfLines={1} style={styles.fanEmail}>{connection.email}</Text></View>
      </Pressable>
      <View style={styles.fanStatus}><ParentIcon iconKey="fiber-manual-record" color={status === 'active' ? tokens.success : tokens.textSecondary} size={9} /><Text style={styles.fanStatusText}>{status.slice(0, 1).toUpperCase() + status.slice(1)}</Text></View>
      <View style={styles.fanIconActions}>
        {status === 'active' ? <>{iconAction('Edit access', 'action.edit', onEdit)}{iconAction('Revoke access', 'delete-outline', onRemove, true)}</> : null}
        {status === 'pending' ? <>{iconAction('Resend link', 'fan.email', () => onRenew('email'))}{iconAction('Show QR code', 'fan.qr', () => onRenew('qr'))}</> : null}
        {['cancelled', 'expired'].includes(status) ? iconAction('Delete', 'delete-outline', onDelete, true) : null}
        <Pressable accessibilityRole="button" accessibilityLabel={`${expanded ? 'Collapse' : 'Expand'} ${connection.name} details`} accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={styles.fanIconAction}><ParentIcon iconKey={expanded ? 'section.collapse' : 'action.open'} color={tokens.textSecondary} size={21} /></Pressable>
      </View>
    </View>
    {expanded ? <View style={styles.fanDetails}>
      <Text style={styles.label}>{connection.name}</Text><Text selectable style={styles.helper}>{connection.email}</Text>
      <Text style={styles.helper}>{connection.relationship_type === 'player' ? 'Player account' : 'Fan account'} | {status.slice(0, 1).toUpperCase() + status.slice(1)}</Text>
      <Text style={styles.helper}>{FAN_ACCESS.filter(item => connection.permissions[item.key]).map(item => item.label).join(', ') || 'No shared access'}</Text>
      {status === 'pending' ? <View style={styles.actions}><Action icon="action.edit" label="Edit access" disabled={busy} onPress={onEdit} /><Action icon="delete-outline" label="Cancel invitation" disabled={busy} onPress={onRemove} /></View> : null}
      {status === 'expired' ? <View style={styles.actions}><Action icon="fan.email" label="Resend link" disabled={busy} onPress={() => onRenew('email')} /><Action icon="fan.qr" label="Show QR code" disabled={busy} onPress={() => onRenew('qr')} /></View> : null}
    </View> : null}
  </View>
}
function ClubBrand({ source, matchdayPolicy }) {
  const brand = fanBrandingLink(source, matchdayPolicy)
  const tokens = useContext(FansTheme)
  const [failedUrl, setFailedUrl] = useState('')
  if (!brand.clubName) return null
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50 }}>
    {brand.clubLogoUrl && failedUrl !== brand.clubLogoUrl ? <Image accessibilityLabel={`${brand.clubName} logo`} source={{ uri: brand.clubLogoUrl }} onError={() => setFailedUrl(brand.clubLogoUrl)} resizeMode="contain" style={{ width: 43, height: 43 }} /> : <Text style={{ color: tokens.accentText, fontSize: 28, fontWeight: '800' }}>{brand.clubName.slice(0, 1)}</Text>}
    <Text numberOfLines={2} style={{ color: tokens.textPrimary, fontSize: 17, fontWeight: '900', flex: 1 }}>{brand.clubName}</Text>
  </View>
}
function Qr({ value }) {
  const matrix = useMemo(() => QRCode.create(value, { errorCorrectionLevel: 'M' }).modules, [value])
  const size = 260 / (matrix.size + 8)
  return <View accessibilityLabel="Fan invitation QR code" style={{ backgroundColor: '#fff', padding: 4 * size, width: 260, height: 260 }}>
    {Array.from({ length: matrix.size }, (_, row) => <View key={row} style={{ flexDirection: 'row' }}>{Array.from({ length: matrix.size }, (_, column) => <View key={column} style={{ width: size, height: size, backgroundColor: matrix.get(row, column) ? '#000' : '#fff' }} />)}</View>)}
  </View>
}
export async function clearFanNotificationDevice() {
  const { data } = await supabase.auth.getSession()
  const userId = data?.session?.user?.id
  if (userId) await disableFanDeviceNotifications({ userId, apiBaseUrl: getMobileRuntimeConfig('parent').apiBaseUrl, secureStore: SecureStore, request })
}
function FansScreenContent({ embedded = false, themeTokens, themeMode, onBack, backLabel = 'Back to Parent app', selectedParentLinkId, onSelectedParentLinkChange, scrollViewRef, PlayerHomeComponent }) {
  const [savedMode, setSavedMode] = useState(parentThemePreference.peek)
  const systemTheme = useColorScheme()
  useEffect(() => { let active = true; parentThemePreference.read().then(() => { if (active) setSavedMode(parentThemePreference.peek()) }).catch(() => {}); return () => { active = false } }, [])
  const { user, signOut, refreshUserProfile } = useMobileAuth()
  const matchStorage = useMemo(() => ({
    read: connectionId => readSavedPlayerMatches(user.id, connectionId),
    write: (connectionId, snapshot, isCurrent) => savePlayerMatches(user.id, connectionId, snapshot, isCurrent),
    loadKits: clubId => loadMobileClubKits(clubId),
  }), [user.id])
  const state = useFans({ rpc, request, cacheContent: true, matchStorage })
  const { clearView, reload, open } = state
  const parents = (user?.parentPortalLinks || []).filter((p) => p.linkType !== 'fan' && p.linkType !== 'family')
  const [parentId, setParentId] = useState(user?.selectedParentLinkId || parents[0]?.id || '')
  const [matchdayPolicy, setMatchdayPolicy] = useState(null)
  const parent = parents.find((p) => p.id === (selectedParentLinkId ?? parentId)) || parents[0]
  const viewerShell = !embedded && parents.length === 0
  const followed = state.connections.filter(c => !c.is_owner && c.status === 'active')
  const defaultTeamKey = viewerShell && user?.id && followed.some(c => c.relationship_type === 'player')
    ? 'fp.player.default-team.v1.' + user.id : ''
  const [viewerConnectionId, setViewerConnectionId] = useState('')
  const playerScheduleCache = useRef(new Map()).current
  const [defaultTeam, setDefaultTeam] = useState(null)
  const [savingDefault, setSavingDefault] = useState(false)
  const [defaultError, setDefaultError] = useState('')
  const [playerSelectorOpen, setPlayerSelectorOpen] = useState(false)
  const pickerInsets = useSafeAreaInsets()
  useEffect(() => {
    if (!defaultTeamKey) return undefined
    let current = true
    void AsyncStorage.getItem(defaultTeamKey).catch(() => null).then(id => {
      if (current) setDefaultTeam(id || '')
    })
    return () => { current = false }
  }, [defaultTeamKey])
  const viewerConnection = followed.find(c => c.id === viewerConnectionId)
    || followed.find(c => c.id === defaultTeam && c.relationship_type === 'player')
    || (defaultTeamKey && defaultTeam === null ? undefined : followed[0])
  const prepareMatches = state.prepareMatches
  useEffect(() => {
    if (viewerShell && viewerConnection && !state.view && !user.isOfflineProfile
      && isFanAccessAllowedForPlan(viewerConnection, 'matches', matchdayPolicy)) {
      void prepareMatches(viewerConnection.id)
    }
  }, [viewerShell, viewerConnection, state.view, user.isOfflineProfile, matchdayPolicy, prepareMatches])
  const accountLabel = viewerConnection?.relationship_type === 'player' ? 'Player account' : 'Fan account'
  const brandSource = state.connections.find((c) => c.id === state.view?.connectionId) || parent || viewerConnection
  useLiveActivityStartSubscriptions('parent', state.connections
    .filter(connection => !connection.is_owner && connection.status === 'active'
      && connection.permissions?.game_day && connection.notifications_enabled !== false)
    .map(connection => ({ type: 'fan_connection', id: connection.id,
      logoUrl: fanBrandingLink(connection).clubLogoUrl || '' })), user?.isOfflineProfile ? '' : user?.id)
  const displayMode = resolveDeviceThemeMode(themeMode || savedMode, systemTheme)
  const tokens = useMemo(() => brandSource ? fanBrandTheme(brandSource, displayMode, matchdayPolicy, polishedAppearance).tokens : themeTokens || fanBrandTheme({}, displayMode, matchdayPolicy, polishedAppearance).tokens, [brandSource, displayMode, matchdayPolicy, themeTokens])
  const styles = useMemo(() => createStyles(tokens), [tokens])
  const [form, setForm] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [ready, setReady] = useState(null)
  const [busy, setBusy] = useState(false)
  useMobileActivity(state.loading || busy || state.contentLoading, 'Updating')
  const [convertAccount, setConvertAccount] = useState(null)
  const [formation, setFormation] = useState(null)
  const [section, setSection] = useState('home')
  const [signOutConfirm, setSignOutConfirm] = useState(false)
  const [joining, setJoining] = useState(false)
  const [invitationLink, setInvitationLink] = useState('')
  const { deviceNotifications, refresh: refreshDeviceNotifications, enable: enableDeviceNotifications, disable: disableDeviceNotifications } = useFanDeviceNotifications({
    userId: user?.isOfflineProfile ? '' : user?.id,
    apiBaseUrl: getMobileRuntimeConfig('parent').apiBaseUrl,
    projectId: Constants.easConfig?.projectId || Constants.expoConfig?.extra?.eas?.projectId,
    request,
  })
  const localScrollRef = useRef(null)
  useEffect(() => {
    (scrollViewRef || localScrollRef).current?.scrollTo({ y: 0, animated: false })
  }, [state.view, scrollViewRef])
  const requestId = useRef('')
  const renewalRequests = useRef(new Map())
  const viewRef = useRef(null)
  viewRef.current = state.view
  const handledNotification = useRef('')
  const lastNotification = Notifications.useLastNotificationResponse()
  const run = async (action) => { setBusy(true); state.setError(''); try { await action() } catch (e) { state.setError(e.message) } finally { setBusy(false) } }
  const changeDisplayTheme = async (mode) => {
    state.setError('')
    setSavedMode(mode)
    try {
      await parentThemePreference.write(mode)
    } catch {
      state.setError('Theme preference could not be saved on this device. Please choose it again to retry.')
    }
  }
  const hasMatchdayConnection = [...parents, ...state.connections].some((connection) => String(connection?.planKey || connection?.plan_key || '').toLowerCase() === 'matchday')
  useEffect(() => {
    let active = true
    if (!hasMatchdayConnection) { setMatchdayPolicy(null); return undefined }
    setMatchdayPolicy(null)
    void loadMatchdayPlanConfig().then((policy) => { if (active) setMatchdayPolicy(policy) }).catch(() => { if (active) setMatchdayPolicy(null) })
    return () => { active = false }
  }, [hasMatchdayConnection])
  useEffect(() => {
    const listener = AppState.addEventListener('change', (status) => { if (status !== 'active') { clearView(); setFormation(null); setReady(null) } else void reload().catch(() => {}) })
    return () => listener.remove()
  }, [clearView, reload])
  useEffect(() => {
    const data = lastNotification?.notification?.request?.content?.data
    const notificationId = lastNotification?.notification?.request?.identifier
    const connection = state.connections.find(c => c.id === data?.fanConnectionId)
    const target = fanNotificationTarget(connection, data, matchdayPolicy)
    if (target && notificationId !== handledNotification.current) {
      handledNotification.current = notificationId
      const { action, ...details } = target
      void open(data.fanConnectionId, action, details)
    }
  }, [lastNotification, matchdayPolicy, open, state.connections])
  useEffect(() => { setFormation(null) }, [state.view])
  useEffect(() => {
    if (!state.view) return
    const connection = state.connections.find((item) => item.id === state.view.connectionId)
    if (connection && !isFanAccessAllowedForPlan(connection, state.view.action, matchdayPolicy)) {
      state.clearView()
      state.setError('That section is not available for this player\'s team plan.')
    }
  }, [matchdayPolicy, state, state.connections, state.view])
  const ownerAccess = getFanAccessForPlan(parent, matchdayPolicy)
  const begin = (existing) => {
    clearView(); requestId.current = Crypto.randomUUID(); setReady(null)
    const permissions = existing?.permissions || { game_day: ownerAccess.some((item) => item.key === 'game_day'), schedule: ownerAccess.some((item) => item.key === 'schedule') }
    setForm(existing ? { id: existing.id, name: existing.name, email: existing.email, permissions: restrictFanPermissionsForPlan(permissions, parent, matchdayPolicy) } : { name: '', email: '', permissions: restrictFanPermissionsForPlan(permissions, parent, matchdayPolicy) })
  }
  const review = (mode) => { try { setConfirm({ ...validateFanInvite({ ...form, permissions: restrictFanPermissionsForPlan(form?.permissions, parent, matchdayPolicy) }), id: form.id, mode, parentId: parent?.id, child: parent?.playerName }) } catch (e) { state.setError(e.message) } }
  const openFanSection = (connection, action, details) => {
    if (!isFanAccessAllowedForPlan(connection, action, matchdayPolicy)) {
      state.clearView()
      state.setError('That section is not available for this player\'s team plan.')
      return
    }
    setFormation(null)
    void state.open(connection.id, action, details)
  }
  const complete = () => run(async () => {
    const draft = confirm
    if (draft.id) await state.manage(draft.id, 'permissions', draft.permissions)
    else {
      const result = await rpc('create_fan_invitation', { parent_link_id_value: draft.parentId, name_value: draft.name, email_value: draft.email, permissions_value: draft.permissions, request_id_value: requestId.current })
      const url = fanInviteUrl('https://parent.footballplayer.online', result.invite_token)
      setReady({ ...result, url, mode: draft.mode }); setForm(null); setConfirm(null); await state.reload()
      if (draft.mode === 'email') await request({ action: 'send_invitation', connectionId: result.id })
      if (draft.mode === 'share') await Share.share({ message: `Fan invitation for ${draft.name}: ${url}`, url })
    }
    setForm(null); setConfirm(null); await state.reload()
  })
  const reopenInvitation = (connection, mode) => {
    if (mode === 'qr' && connection.status === 'pending' && connection.invite_token) {
      setReady({ ...connection, url: fanInviteUrl('https://parent.footballplayer.online', connection.invite_token), mode })
      ;(scrollViewRef || localScrollRef).current?.scrollTo({ y: 0, animated: false })
      return
    }
    Alert.alert(mode === 'email' ? 'Resend Fan invitation?' : 'Renew Fan invitation?', `Create a fresh invitation for ${connection.name}? The previous link will stop working. Access permissions stay the same.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: mode === 'email' ? 'Resend link' : 'Show QR code', onPress: () => run(async () => {
        const renewalId = renewalRequests.current.get(connection.id) || Crypto.randomUUID()
        renewalRequests.current.set(connection.id, renewalId)
        const result = await rpc('renew_fan_invitation', { connection_id_value: connection.id, request_id_value: renewalId })
        setReady({ ...result, url: fanInviteUrl('https://parent.footballplayer.online', result.invite_token), mode })
        await state.reload()
        ;(scrollViewRef || localScrollRef).current?.scrollTo({ y: 0, animated: false })
        if (mode === 'email') await request({ action: 'send_invitation', connectionId: result.id })
        renewalRequests.current.delete(connection.id)
      }) },
    ])
  }
  const remove = (connection, self) => Alert.alert(self ? 'Remove my access' : 'End Fan access', `Access to ${connection.player_name} and associated notifications will end. A new invitation will be needed to restore access.`, [
    { text: 'Go back', style: 'cancel' }, { text: 'Remove access', style: 'destructive', onPress: () => run(async () => { state.clearView(); setFormation(null); await state.manage(connection.id, self ? 'remove' : 'revoke'); await refreshUserProfile() }) },
  ])
  const deleteInvitation = (connection) => Alert.alert(`Delete ${connection.status} invitation?`, `Remove the ${connection.status} invitation for ${connection.name} (${connection.email}) from your Fans list?`, [
    { text: 'Go back', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => run(() => state.deleteInvitation(connection.id)) },
  ])
  useEffect(() => {
    if (section !== 'settings') return undefined
    let active = true
    void Promise.resolve().then(() => { if (active) void refreshDeviceNotifications().catch(() => {}) })
    return () => { active = false }
  }, [section, refreshDeviceNotifications])
  const enableDevice = () => run(enableDeviceNotifications)
  const disableDevice = () => run(disableDeviceNotifications)
  const openResource = (resource) => run(async () => {
    const currentView = state.view
    const result = await request({ action: 'open_resource', connectionId: currentView.connectionId, resourceId: resource.id })
    if (viewRef.current !== currentView) return
    if (result.formationBoard && parents.length) throw new Error('Ask your Coach to share a PDF.')
    if (result.formationBoard) setFormation({ ...result.formationBoard, resourceId: resource.id })
    else if (/^https:\/\//.test(result.accessUrl || '')) await Linking.openURL(result.accessUrl)
    else throw new Error('This resource could not be opened.')
  })
  const closeContent = () => { state.clearView(); setFormation(null) }
  const ownedFans = state.connections.filter(c => c.is_owner && c.parent_link_id === parent?.id)
  const showSection = next => { setSection(next); closeContent(); localScrollRef.current?.scrollTo({ y: 0, animated: false }) }
  const content = <FansTheme.Provider value={tokens}><View style={[styles.container, embedded && styles.embedded]}>{!embedded && viewerShell && (section === 'settings' || (section === 'home' && !state.view)) ? <Image accessible={false} pointerEvents="none" source={require('../../mobile-core/assets/club-feature-wave.png')} resizeMode="stretch" style={styles.viewerWave} /> : null}{!embedded && !viewerShell && brandSource ? <ClubBrand source={brandSource} matchdayPolicy={matchdayPolicy} /> : null}<MobileFailureNotice message={isTransientConnectionMessage(state.error) ? state.error : ''} scopeKey={user.id} onRetry={state.reload} />
    {section === 'more' && !state.view ? <>
      <MoreScreen conciseLabels viewerKind={familyTutorialRole(viewerConnection)} onOpen={showSection} themeTokens={tokens} visibleKeys={viewerMoreKeys} />
      {embedded ? <Action label="Back to players" icon="action.back" onPress={() => showSection('home')} /> : null}
    </> : ['feedback', 'bug'].includes(section) && !state.view ? <>
      <Action label="Back to More" icon="action.back" onPress={() => showSection('more')} />
      <UserFeedbackScreen key={section} type={section} appRole="parent" headingStyle={[styles.title, { color: tokens.textPrimary }]} textStyle={styles.helper} />
    </> : section === 'partners' && !state.view ? <>
      <Action label="Back to More" icon="action.back" onPress={() => showSection('more')} />
      <PartnersScreen appRole="parent" headingStyle={styles.title} textStyle={styles.helper} />
    </> : section === 'settings' && !state.view ? <>
      <Action label="Back to More" icon="action.back" onPress={() => showSection('more')} />
      <View style={styles.row}><View style={styles.settingsIcon}><ParentIcon iconKey="settings" color={tokens.accentText} size={23} /></View><Text accessibilityRole="header" style={styles.title}>Settings</Text></View>
      <Text style={styles.helper}>Manage notifications, linked players and your account.</Text>
      {state.error && !isTransientConnectionMessage(state.error) ? <Text accessibilityRole="alert" style={styles.error}>{state.error}</Text> : null}
      {!embedded ? <View style={styles.settingsSection}>
        <View style={styles.row}><View style={styles.settingsIcon}><ParentIcon iconKey="settings.appearance" color={tokens.accentText} size={22} /></View><View style={styles.copy}><Text accessibilityRole="header" style={styles.settingsHeading}>Display</Text><Text style={styles.settingsMeta}>Choose how the app looks on this device.</Text></View></View>
        <DeviceThemeChoices polished value={savedMode} onChange={changeDisplayTheme} palette={{ ...tokens, textMuted: tokens.textSecondary }} />
      </View> : null}
      {followed.some(c => canViewFanNotifications(c, matchdayPolicy)) ? <View style={styles.settingsSection}>
        <View style={styles.row}><View style={styles.settingsIcon}><ParentIcon iconKey="notifications" color={tokens.accentText} size={22} /></View><View style={styles.copy}><Text accessibilityRole="header" style={styles.settingsHeading}>Phone notifications</Text><Text style={styles.settingsMeta}>Get alerts for shared team updates and fixtures.</Text></View></View>
        <Text accessibilityLiveRegion="polite" style={styles.helper}>{({ checking: 'Checking phone notifications...', enabled: deviceNotifications.quiet ? 'Phone notifications are enabled with quiet delivery in phone settings.' : 'Phone notifications are enabled on this device.', paused: 'Phone notifications are paused in this app.', off: 'Phone notifications are off in phone settings.', not_registered: 'This device is not registered for phone notifications.', unknown: 'Phone notification status could not be checked. Retry to check your saved choice.', web: 'Phone notifications are available in the mobile app.' })[deviceNotifications.status]}</Text>
        {deviceNotifications.status === 'off' && deviceNotifications.canAskAgain === false ? <Action icon="settings" label="Open phone settings" disabled={busy} onPress={() => run(() => Linking.openSettings())} /> : deviceNotifications.status === 'unknown' ? <Action icon="notifications" label="Retry phone notifications" disabled={busy} onPress={() => run(() => refreshDeviceNotifications())} /> : ['enabled', 'off', 'paused', 'not_registered'].includes(deviceNotifications.status) ? <View style={styles.settingsToggle}><Text style={styles.settingsHeading}>Enable phone notifications</Text><Switch accessibilityLabel="Enable phone notifications" disabled={busy} value={deviceNotifications.status === 'enabled'} onValueChange={value => value ? enableDevice() : disableDevice()} trackColor={{ false: tokens.borderStrong, true: '#15803d' }} ios_backgroundColor={tokens.borderStrong} thumbColor="#ffffff" /></View> : null}
      </View> : null}
      <Pressable accessibilityRole="button" accessibilityLabel="Open a Fan invitation" onPress={() => { setJoining(true); setInvitationLink('') }} style={[styles.settingsSection, styles.row]}><View style={styles.settingsIcon}><ParentIcon iconKey="person-add" color={tokens.accentText} size={22} /></View><Text style={[styles.settingsHeading, styles.copy]}>Open a Fan invitation</Text><ParentIcon iconKey="action.open" color={tokens.accentText} size={20} /></Pressable>
      <View style={styles.settingsSection}><View style={styles.row}><View style={styles.settingsIcon}><ParentIcon iconKey="fans" color={tokens.accentText} size={22} /></View><Text accessibilityRole="header" style={styles.settingsHeading}>Linked players</Text></View>
      {followed.map(c => <View key={c.id} style={[styles.settingsPerson, styles.row]}><View style={styles.settingsIcon}><ParentIcon iconKey="child" color={tokens.accentText} size={22} /></View><View style={styles.copy}><Text style={styles.settingsHeading}>{c.player_name}</Text><Text style={styles.settingsMeta}>{c.club_name} | {c.team_name}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={`Remove my access to ${c.player_name}`} accessibilityHint="Opens a confirmation before removing your access" disabled={busy} onPress={() => remove(c, true)} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : 1 }}><ParentIcon iconKey="fan.remove" color={tokens.danger} size={22} /></Pressable></View>)}</View>
      {!embedded ? <View style={[styles.settingsSection, styles.row]}><View style={styles.settingsIcon}><ParentIcon iconKey="settings.account" color={tokens.accentText} size={22} /></View><View style={styles.copy}><Text accessibilityRole="header" style={styles.settingsHeading}>Account</Text><Text style={styles.settingsMeta}>{user?.email}</Text></View><Action icon="logout" label="Sign out" compact disabled={busy} onPress={() => setSignOutConfirm(true)} /></View> : <Action label="Back to players" icon="action.back" onPress={() => showSection('home')} />}
    </> : state.view ? <>
      <Action label="Back to Fans" icon="action.back" onPress={closeContent} />
      {!viewerShell ? <Text style={styles.label}>{brandSource?.player_name}</Text> : null}
      {state.error && !isTransientConnectionMessage(state.error) ? <Text accessibilityRole="alert" style={styles.error}>{state.error}</Text> : null}
      {state.contentError && !state.content ? <View><Text accessibilityRole="alert" style={styles.error}>{state.contentError}</Text><Action label="Try again" onPress={() => state.open(state.view.connectionId, state.view.action, state.view.matchId ? { matchId: state.view.matchId } : {})} /></View> : !state.content && state.view.matchId ? <View><Action label="Back to Matchday" icon="action.back" onPress={() => state.open(state.view.connectionId, 'matches')} /><Text accessibilityRole="header" style={styles.heading}>Matchday</Text><MobileLoadingStatus message="Loading match" /></View> : !state.content && !['schedule', 'matches'].includes(state.view.action) ? <MobileLoadingStatus message="Loading shared items" /> : <FanContent suppressParentFormation={parents.length > 0} key={`${state.view.connectionId}:${state.view.action}`} connection={brandSource} matchdayPolicy={matchdayPolicy} view={state.view} content={state.content || {}} loading={!state.content} formation={formation} onCloseFormation={() => setFormation(null)} onOpenResource={openResource} onOpenLink={(url) => run(() => Linking.openURL(url))} onOpen={(action, details) => state.open(state.view.connectionId, action, details)} themeTokens={tokens} />}
      <MobileFailureNotice message={state.content && state.contentError ? state.contentError : ''} scopeKey={`${user.id}:${state.view.connectionId}:${state.view.action}`} onRetry={() => state.open(state.view.connectionId, state.view.action, state.view.matchId ? { matchId: state.view.matchId } : {})} />
    </> : <>
    {onBack ? <Action label={backLabel} icon="action.back" onPress={onBack} /> : null}
    {!viewerShell ? <View style={styles.playersHeading}><View style={styles.copy}><Text accessibilityRole="header" style={styles.title}>Players</Text><Text style={styles.helper}>{parents.length ? 'Players linked to this account.' : 'Follow your players and view what has been shared with you.'}</Text></View>{parents.length ? <Action compact primary icon="person-add" label="Invite a Fan" disabled={busy} onPress={() => begin()} /> : null}</View>
 : null}
    {state.error && !isTransientConnectionMessage(state.error) ? <Text accessibilityRole="alert" style={styles.error}>{state.error}</Text> : null}
    {state.loading ? <MobileLoadingStatus message="Loading your players" /> : null}
    {parents.length ? <>
      <View style={styles.ownerPlayerList}>{parents.map((p) => <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`${p.playerName}${parent?.id === p.id ? ' (selected)' : ''}`} accessibilityState={{ selected: parent?.id === p.id }} disabled={busy} onPress={() => { setParentId(p.id); onSelectedParentLinkChange?.(p.id); setForm(null); setReady(null); state.clearView() }} style={[styles.ownerPlayer, busy && { opacity: 0.5 }]}><ParentIcon iconKey="child" color={tokens.accentText} size={28} /><Text numberOfLines={1} style={styles.playerName}>{p.playerName}</Text>{parent?.id === p.id ? <Text style={styles.selectedBadge}>Selected</Text> : null}<View style={{ flex: 1 }} /><ParentIcon iconKey="action.open" color={tokens.textSecondary} size={21} /></Pressable>)}</View>
      {form ? <View>
        <Text style={styles.label}>Name</Text><TextInput accessibilityLabel="Fan name" autoComplete="name" editable={!form.id} maxLength={120} value={form.name} onChangeText={(name) => setForm({ ...form, name })} style={styles.input} />
        <Text style={styles.label}>Email</Text><TextInput accessibilityLabel="Fan email" autoComplete="email" autoCapitalize="none" keyboardType="email-address" editable={!form.id} maxLength={254} value={form.email} onChangeText={(email) => setForm({ ...form, email })} style={styles.input} />
        <Text style={styles.label}>Choose access</Text>{ownerAccess.map((item) => <View style={styles.permission} key={item.key}><ParentIcon iconKey={item.icon} color={tokens.accentText} size={26} /><View style={styles.copy}><Text style={styles.label}>{item.label}</Text><Text style={styles.helper}>{item.description}</Text></View><FanSwitch accessibilityLabel={item.label} disabled={item.key === 'resources' && !form.permissions.development} value={form.permissions[item.key]} onValueChange={(value) => setForm({ ...form, permissions: normalizeFanPermissions({ ...form.permissions, [item.key]: value }) })} /></View>)}
        {form.id && state.connections.some(connection => connection.id === form.id && connection.status === 'active' && connection.relationship_type !== 'player') ? <Action label="Make this the Player account" disabled={busy} onPress={() => setConvertAccount({ ...form, playerAccount: true })} /> : null}
        {form.id && state.connections.some(connection => connection.id === form.id && connection.status === 'active' && connection.relationship_type === 'player') ? <Action label="Change to a regular Fan" disabled={busy} onPress={() => setConvertAccount({ ...form, playerAccount: false })} /> : null}
        <View style={styles.actions}>{form.id ? <Action label="Review changes" onPress={() => review('edit')} /> : <><Action icon="fan.email" label="Email" onPress={() => review('email')} disabled={busy} /><Action icon="fan.qr" label="QR code" onPress={() => review('qr')} disabled={busy} /><Action icon="fan.share" label="Share link" onPress={() => review('share')} disabled={busy} /></>}<Action label="Cancel" onPress={() => setForm(null)} /></View>
      </View> : null}
      {ready ? <View><Text style={{ color: tokens.textPrimary }}>Invitation ready for {ready.name} ({ready.email}). Expires {formatParentProductDateTime(ready.expires_at, { year: 'numeric' })}.</Text>{ready.mode === 'qr' ? <Qr value={ready.url} /> : null}<View style={styles.actions}><Action icon="fan.share" label="Share invitation" onPress={() => Share.share({ message: ready.url })} /><Action icon="fan.email" label="Send email" onPress={() => run(() => request({ action: 'send_invitation', connectionId: ready.id }))} /></View></View> : null}
      <View style={styles.fansHeading}><View style={styles.row}><Text accessibilityRole="header" style={[styles.heading, { marginTop: 0, flex: 1, fontSize: 22, fontWeight: '800' }]}>Your player's Fans</Text><Text accessibilityLabel={`${ownedFans.length} accounts and invitations`} style={styles.fanCount}>{ownedFans.length}</Text></View><Text style={styles.helper}>Manage sharing for {parent?.playerName}.</Text></View>
      <View style={styles.ownerFanList}>{ownedFans.map(c => <OwnedFanRow key={c.id} connection={{ ...c, permissions: restrictFanPermissionsForPlan(c.permissions, parent, matchdayPolicy) }} busy={busy} onEdit={() => begin(c)} onRemove={() => remove(c, false)} onRenew={mode => reopenInvitation(c, mode)} onDelete={() => deleteInvitation(c)} />)}</View>
      {!state.loading && !ownedFans.length ? <Text style={styles.helper}>No Fan accounts for this player yet.</Text> : null}
    </> : null}
    <View accessibilityLabel="Players you follow">
      {followed.filter(connection => !viewerShell || connection.id === viewerConnection?.id).map(connection => {
        const theme = fanBrandTheme(connection, displayMode, matchdayPolicy, polishedAppearance).tokens
        const actionProps = {
          busy, connection, leagueUser: user, matchdayPolicy, SwitchControl: FanSwitch,
          onOpen: (action, details) => openFanSection(connection, action, details),
          onNotifications: value => run(() => state.manage(connection.id, value ? 'notifications_on' : 'notifications_off')),
        }
        return <FansTheme.Provider key={connection.id} value={theme}>
          {viewerShell && PlayerHomeComponent
            ? <PlayerHomeComponent {...actionProps} key={JSON.stringify([user.id, connection.id, connection.club_id, connection.team_id, connection.player_id, connection.relationship_type, connection.permissions.schedule, isFanAccessAllowedForPlan(connection, 'schedule', matchdayPolicy), user.isOfflineProfile === true])}
                requestSchedule={user.isOfflineProfile ? undefined : request} scheduleCache={playerScheduleCache} tokens={theme} />
            : <FanPlayerCard {...actionProps} hideIdentity={viewerShell} mode={displayMode} />}
        </FansTheme.Provider>
      })}
    </View>
    {!parents.length && !state.loading && !state.connections.some(c => !c.is_owner && c.status === 'active') ? <Text style={styles.helper}>You are not following any players yet. Open a Fan invitation to get started.</Text> : null}


    <Modal visible={Boolean(convertAccount)} transparent animationType="fade" onRequestClose={() => { if (!busy) setConvertAccount(null) }}>
      <View style={styles.overlay}><View style={styles.modal}>
        <Text accessibilityRole="header" style={styles.heading}>{convertAccount?.playerAccount ? 'Make this the Player account?' : 'Change to a regular Fan?'}</Text>
        <Text style={styles.helper}>{convertAccount?.playerAccount
          ? `${convertAccount?.name} will be able to see this player's current attendance. They cannot accept or decline invitations. Existing shared access is retained.`
          : `${convertAccount?.name} will keep their account and existing shared access. The Player-only attendance view will be removed.`}</Text>
        {state.error && !isTransientConnectionMessage(state.error) ? <Text accessibilityRole="alert" style={styles.error}>{state.error}</Text> : null}
        <Action label={convertAccount?.playerAccount ? 'Confirm Player account' : 'Confirm regular Fan'} disabled={busy} onPress={() => run(async () => { await rpc('set_fan_player_account', { connection_id_value: convertAccount.id, player_account_value: convertAccount.playerAccount }); await state.reload(); setConvertAccount(null); setForm(null) })} />
        <Action label="Cancel" disabled={busy} onPress={() => setConvertAccount(null)} />
      </View></View>
    </Modal>
    {embedded && followed.length ? <Action icon="settings" label="Fan settings" onPress={() => showSection('settings')} /> : null}
    </>}
    <Modal visible={signOutConfirm} transparent animationType="fade" onRequestClose={() => { if (!busy) setSignOutConfirm(false) }}><View style={styles.overlay}><ScrollView style={{ flexGrow: 0, maxHeight: "90%", width: "100%", maxWidth: 480, alignSelf: "center" }} contentContainerStyle={styles.modal}><Text accessibilityRole="header" style={styles.heading}>Sign out?</Text><Text style={styles.helper}>You will need to sign in again to see your players.</Text>{state.error && !isTransientConnectionMessage(state.error) ? <Text accessibilityRole="alert" style={styles.error}>{state.error}</Text> : null}<Action label="Stay signed in" disabled={busy} onPress={() => setSignOutConfirm(false)} /><Action label="Confirm sign out" disabled={busy} onPress={() => run(async () => { await signOut(); state.clearView(); setSignOutConfirm(false) })} /></ScrollView></View></Modal>
    <Modal visible={joining} transparent animationType="fade" onRequestClose={() => setJoining(false)}><View style={styles.overlay}><View style={styles.modal}><Text accessibilityRole="header" style={styles.heading}>Open a Fan invitation</Text><Text style={styles.helper}>To follow a player, open the Fan invitation link or scan the QR code shared with you. You can paste the invitation link below.</Text><TextInput accessibilityLabel="Invitation link" autoCapitalize="none" autoCorrect={false} value={invitationLink} onChangeText={setInvitationLink} placeholder="https://parent.footballplayer.online/fan-invite/..." placeholderTextColor={tokens.textSecondary} style={styles.input} /><Action label="Open invitation" disabled={!/^https:\/\/parent\.footballplayer\.online\/fan-invite\/[A-Za-z0-9_-]+\/?$/.test(invitationLink.trim())} onPress={() => run(async () => { await Linking.openURL(invitationLink.trim()); setJoining(false) })} /><Action label="Cancel" onPress={() => setJoining(false)} /></View></View></Modal>
    <Modal visible={Boolean(confirm)} transparent animationType="fade" onRequestClose={() => { if (!busy) setConfirm(null) }}>
      <View style={styles.overlay}><ScrollView contentContainerStyle={styles.modal}><Text accessibilityRole="header" style={styles.heading}>Confirm Fan access</Text>{confirm ? <><Text style={{ color: tokens.textPrimary }}>{confirm.id ? 'You are updating access for' : 'You are inviting'} {confirm.name} ({confirm.email}) to follow {confirm.child}.</Text>{fanAccessSummary(confirm.permissions).map((line) => <Text style={styles.permissionText} key={line}>{line}</Text>)}<Text style={{ color: tokens.textPrimary }}>This person cannot invite others, use parent chat, respond to attendance or change your player's information. Either of you can end this access.</Text></> : null}<View style={styles.actions}><Action label="Go back" disabled={busy} onPress={() => setConfirm(null)} /><Action label={confirm?.id ? 'Confirm changes' : 'Confirm invitation'} disabled={busy} onPress={complete} /></View></ScrollView></View>
    </Modal>
  </View></FansTheme.Provider>
  const activeTab = state.view?.action === 'schedule' ? 'calendar' : state.view?.action === 'matches' ? 'matchday' : state.view || section !== 'home' ? 'more' : 'home'
  const allowed = viewerConnection ? getFanAccessForPlan(viewerConnection, matchdayPolicy).filter(item => viewerConnection.permissions[item.key]) : []
  const tabs = [{ key: 'home', label: 'Home', icon: 'home' },
    ...(viewerShell && allowed.some(item => item.key === 'schedule') ? [{ key: 'calendar', label: 'Calendar', icon: 'action.calendar' }] : []),
    ...(viewerShell && allowed.some(item => item.key === 'game_day') ? [{ key: 'matchday', label: 'Matchday', icon: 'parent.match' }] : []),
    { key: 'more', label: 'More', icon: 'more-horiz' }]
  const changePlayer = () => {
    setDefaultError('')
    setPlayerSelectorOpen(true)
  }
  const saveDefaultTeam = async connectionId => {
    setSavingDefault(true)
    setDefaultError('')
    try {
      await AsyncStorage.setItem(defaultTeamKey, connectionId)
      setDefaultTeam(connectionId)
    } catch {
      setDefaultError('Could not save your default team. Please try again.')
    } finally {
      setSavingDefault(false)
    }
  }
  const navigateTab = key => {
    if (viewerShell && viewerConnection && key === 'calendar') { setSection('home'); openFanSection(viewerConnection, 'schedule') }
    else if (viewerShell && viewerConnection && key === 'matchday') { setSection('home'); openFanSection(viewerConnection, 'matches') }
    else showSection(key)
    localScrollRef.current?.scrollTo({ y: 0, animated: false })
  }
  return embedded ? content : <FansTheme.Provider value={tokens}><SafeAreaView style={styles.safe}>
    {viewerShell ? <View style={styles.viewerHeader}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}><View style={{ flex: 1 }}>{brandSource ? <ClubBrand source={brandSource} matchdayPolicy={matchdayPolicy} /> : null}</View><MobileHeaderActivity /></View>
      <Pressable accessibilityRole="button" accessibilityLabel={viewerConnection?.player_name ? `${accountLabel} for ${viewerConnection.player_name}` : 'Choose a player'} disabled={followed.length < 2} onPress={changePlayer}
        style={({ pressed }) => [styles.viewerPlayer, pressed && { opacity: 0.72 }]}>
        <View style={styles.viewerPlayerIcon}><ParentIcon iconKey="child" color={tokens.accentForeground} size={25} /></View>
        <View style={styles.viewerPlayerCopy}>
          {viewerConnection ? <Text style={styles.viewerPlayerLabel}>{accountLabel}</Text> : null}
          <Text numberOfLines={1} style={styles.viewerPlayerName}>{viewerConnection?.player_name || 'Choose a player'}</Text>
          <Text numberOfLines={1} style={styles.viewerPlayerTeam}>{viewerConnection?.team_name}</Text>
        </View>{followed.length > 1 ? <Text style={styles.viewerPlayerChange}>Change</Text> : null}
      </Pressable>
    </View> : null}
    <Modal visible={playerSelectorOpen} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setPlayerSelectorOpen(false)}>
      <View style={{ flex: 1, backgroundColor: tokens.portalSurface, paddingHorizontal: Math.max(16, pickerInsets.left, pickerInsets.right), paddingTop: pickerInsets.top, paddingBottom: pickerInsets.bottom }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56 }}><Text accessibilityRole="header" style={{ color: tokens.textPrimary, fontSize: 20, fontWeight: '700' }}>Choose player</Text><Pressable accessibilityRole="button" accessibilityLabel="Cancel player selection" onPress={() => setPlayerSelectorOpen(false)} style={{ minHeight: 44, minWidth: 64, justifyContent: 'center', alignItems: 'center' }}><Text style={{ color: tokens.textPrimary, fontWeight: '700' }}>Cancel</Text></Pressable></View>
        {defaultError ? <Text accessibilityRole="alert" style={styles.error}>{defaultError}</Text> : null}
        <ScrollView contentContainerStyle={{ paddingBottom: 12 }}>
          {followed.map(connection => {
            const selected = connection.id === viewerConnection?.id
            return <View key={connection.id} style={styles.viewerOption}>
              <Pressable accessibilityRole="button" accessibilityLabel={'Select player ' + connection.player_name} accessibilityHint={connection.team_name} accessibilityState={{ selected }} onPress={() => {
                setViewerConnectionId(connection.id)
                setPlayerSelectorOpen(false)
                showSection('home')
              }} style={({ pressed }) => [styles.viewerOptionCopy, pressed && { opacity: 0.72 }]}>
                <Text style={{ color: tokens.textPrimary, fontSize: 16, fontWeight: '700' }}>{connection.player_name}</Text>
                <Text style={styles.helper}>{connection.team_name} | {connection.club_name}</Text>
                {selected ? <Text style={styles.selectedBadge}>Active</Text> : null}
              </Pressable>
              {defaultTeamKey && connection.relationship_type === 'player' ? connection.id === defaultTeam ? (
                <Text style={styles.selectedBadge}>Default</Text>
              ) : (
                <Pressable accessibilityRole="button" accessibilityLabel={'Set ' + connection.team_name + ' as default team'} disabled={savingDefault || defaultTeam === null} onPress={() => void saveDefaultTeam(connection.id)} style={styles.defaultTeamAction}>
                  <Text style={{ color: tokens.accentText, fontWeight: '700', textAlign: 'right' }}>Set default</Text>
                </Pressable>
              ) : null}
            </View>
          })}
        </ScrollView>
      </View>
    </Modal>
    <ScrollView ref={localScrollRef} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">{content}</ScrollView>
    <View accessibilityRole="tablist" style={styles.navigation}>{tabs.map(item => <Pressable key={item.key} accessibilityRole="tab" accessibilityLabel={item.label}
      accessibilityState={{ selected: activeTab === item.key }} aria-selected={activeTab === item.key} onPress={() => navigateTab(item.key)} style={[styles.navItem, activeTab === item.key && styles.navItemActive]}>
      <ParentIcon iconKey={item.icon} color={activeTab === item.key ? tokens.accentText : tokens.textSecondary} size={24} />
      <Text adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1} style={[styles.navLabel, activeTab === item.key && styles.navLabelActive]}>{item.label}</Text>
    </Pressable>)}</View>
  </SafeAreaView></FansTheme.Provider>
}
function createStyles(tokens) {
  const surface = { backgroundColor: tokens.portalSurface, borderColor: tokens.border, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 15, shadowColor: tokens.accentText, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.1, shadowRadius: 7, elevation: 2 }
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: tokens.portalBackground },
  viewerWave: { position: 'absolute', bottom: 0, left: 0, width: '100%', height: 155, tintColor: tokens.accentText, opacity: 0.08 },
  viewerHeader: { alignSelf: 'center', maxWidth: 680, width: '100%', paddingHorizontal: 14, paddingTop: 8, paddingBottom: 10 },
  viewerPlayer: { ...surface, alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 8, minHeight: 60, paddingHorizontal: 11, paddingVertical: 7 },
  viewerPlayerIcon: { alignItems: 'center', backgroundColor: tokens.buttonPrimary, borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  viewerPlayerCopy: { flex: 1, minWidth: 0 },
  viewerPlayerLabel: { color: tokens.textSecondary, fontSize: 10, fontWeight: '900', letterSpacing: 0.45, textTransform: 'uppercase' },
  viewerPlayerName: { color: tokens.textPrimary, fontSize: 16, fontWeight: '900' },
  viewerPlayerTeam: { color: tokens.textSecondary, fontSize: 12, fontWeight: '700' },
  viewerPlayerChange: { backgroundColor: tokens.accentSoft, borderRadius: 15, color: tokens.accentText, fontSize: 12, fontWeight: '900', paddingHorizontal: 12, paddingVertical: 6 },
  viewerOption: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: tokens.border },
  viewerOptionCopy: { flex: 1, minWidth: 0, minHeight: 56, justifyContent: 'center', paddingVertical: 8, gap: 3 },
  defaultTeamAction: { minHeight: 44, minWidth: 74, paddingLeft: 6, justifyContent: 'center' },
  navigation: { ...surface, alignSelf: 'center', borderRadius: 16, flexDirection: 'row', gap: 2, maxWidth: 680, marginBottom: 8, padding: 5, width: '96%' },
  navItem: { alignItems: 'center', borderRadius: 12, flex: 1, gap: 3, justifyContent: 'center', minHeight: 52, minWidth: 0, paddingHorizontal: 2, paddingVertical: 7 },
  navItemActive: { backgroundColor: tokens.selectedSurface },
  navLabel: { color: tokens.textSecondary, fontSize: 11, fontWeight: '800', textAlign: 'center', width: '100%' },
  navLabelActive: { color: tokens.accentText },
  account: { marginTop: 24, paddingTop: 8, borderTopWidth: 1, borderColor: tokens.border },
  settingsSection: { gap: 6, paddingVertical: 8, minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: tokens.border },
  settingsIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: tokens.accentSoft, alignItems: 'center', justifyContent: 'center' },
  settingsHeading: { color: tokens.textPrimary, fontSize: 15, lineHeight: 19, fontWeight: '800' },
  settingsMeta: { color: tokens.textSecondary, fontSize: 12, lineHeight: 16 },
  settingsToggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
  settingsPerson: { minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tokens.border },
  container: { alignSelf: 'center', backgroundColor: tokens.portalBackground, flexGrow: 1, maxWidth: 680, paddingHorizontal: 14, paddingVertical: 6, width: '100%', gap: 12 },
  embedded: { maxWidth: undefined, paddingHorizontal: 0, paddingVertical: 0 },
  title: { fontSize: 26, fontWeight: '800', color: tokens.textPrimary }, heading: { fontSize: 20, fontWeight: '700', marginTop: 16, color: tokens.textPrimary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 }, copy: { flex: 1, minWidth: 0 }, helper: { color: tokens.textSecondary, fontSize: 14, lineHeight: 20 }, label: { color: tokens.textPrimary, fontWeight: '700', fontSize: 16 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, action: { minHeight: 46, paddingVertical: 10, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }, actionLabel: { color: tokens.accentText, fontWeight: '700' },
  primaryAction: { minHeight: 54, justifyContent: 'center', paddingHorizontal: 18, marginVertical: 8, borderRadius: 10, backgroundColor: tokens.buttonPrimary }, primaryActionLabel: { fontSize: 17, color: tokens.accentForeground },
  compactAction: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, marginVertical: 0, gap: 7, borderRadius: 9 },
  playersHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ownerPlayerList: { borderRadius: 15, borderColor: tokens.border, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', backgroundColor: tokens.portalSurface }, ownerPlayer: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingVertical: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mixThemeColor(tokens.border, tokens.portalSurface, 0.65) }, playerName: { flexShrink: 1, color: tokens.textPrimary, fontSize: 14, fontWeight: '700' }, selectedBadge: { color: tokens.accentText, backgroundColor: tokens.accentSoft, fontSize: 12, fontWeight: '600', borderRadius: 12, paddingHorizontal: 9, paddingVertical: 4 },
  fansHeading: { gap: 3, marginTop: 8 }, fanCount: { color: tokens.textPrimary, backgroundColor: mixThemeColor(tokens.border, tokens.portalSurface, 0.65), minWidth: 27, textAlign: 'center', borderRadius: 14, fontSize: 13, fontWeight: '700', paddingVertical: 4, paddingHorizontal: 8 },
  ownerFanList: { backgroundColor: tokens.portalSurface, borderColor: tokens.border, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' }, ownerFan: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mixThemeColor(tokens.border, tokens.portalSurface, 0.65) }, ownerFanRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingLeft: 8, gap: 4 }, fanIdentity: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 9 }, fanName: { color: tokens.textPrimary, fontSize: 14, lineHeight: 18, fontWeight: '700' }, fanEmail: { color: tokens.textSecondary, fontSize: 12, lineHeight: 16 }, fanStatus: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 3 }, fanStatusText: { color: tokens.textSecondary, fontSize: 12, lineHeight: 16 }, fanIconActions: { flexDirection: 'row', alignItems: 'center' }, fanIconAction: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, fanDetails: { gap: 6, paddingHorizontal: 12, paddingVertical: 12, backgroundColor: tokens.surfaceRaised },
  input: { minHeight: 48, borderWidth: 1, borderColor: tokens.border, borderRadius: 8, padding: 12, marginVertical: 8, color: tokens.textPrimary }, permission: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: tokens.border },
  person: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: tokens.border, gap: 6 }, error: { color: tokens.danger }, overlay: { flex: 1, backgroundColor: '#0008', justifyContent: 'center', padding: 20 }, modal: { backgroundColor: tokens.portalSurface, padding: 22, gap: 16, borderRadius: 12 }, permissionText: { fontWeight: '600', color: tokens.textPrimary },
}) }

export function FansScreen(props) {
  const activity = useMobileActivity()
  const { user } = useMobileAuth()
  return activity ? <FansScreenContent key={user?.id || 'viewer'} {...props} /> : <MobileActivityProvider key={user?.id || 'viewer'}><FansScreenContent key={user?.id || 'viewer'} {...props} /></MobileActivityProvider>
}
