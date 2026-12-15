import assert from 'node:assert/strict'
import { assertRenderedTextContrast } from './helpers/rendered-text-contrast.mjs'
import { readFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { parse } from '@babel/parser'
import { build } from 'esbuild'
import { chromium } from 'playwright'

// Render the actual app functions and styles, with only native services and data replaced.
const coachSource = await readFile('apps/coach-mobile/App.js', 'utf8')
assert.match(coachSource, /label="Add a coach" iconKey="action\.add-player"/, 'Add a coach uses the person-plus icon')
assert.match(await readFile('apps/mobile-core/src/mobileIconSystem.js', 'utf8'), /'action\.add-player': 'person-add-alt'/)
const root = process.cwd()
const modules = path.join(root, 'apps/coach-mobile/node_modules')
const out = 'output/playwright/settings-menu'
await mkdir(out, { recursive: true })
const virtual = {}
for (const app of ['parent', 'coach']) {
  const source = await readFile(`apps/${app}-mobile/App.js`, 'utf8')
  const functions = parse(source, { sourceType: 'module', plugins: ['jsx'] }).program.body.filter(node => node.type === 'FunctionDeclaration')
  const names = app === 'parent'
    ? ['SettingsScreen', 'ScreenIntro', 'InfoPanel', 'InfoRow', 'Badge', 'PrimaryAction', 'useParentTheme', 'createParentAppPalette', 'createParentAppStyles', 'labelize', 'formatDateTime', 'normalizeText']
    : ['SettingsScreen', 'CoachDisplayName', 'PrimaryAction', 'ScreenIntro', 'Section', 'InfoRow', 'SettingRow', 'SecondaryAction', 'CoachIcon', 'useCoachTheme', 'createCoachThemeContext', 'createCoachStyles']
  const selected = names.map(name => {
    const node = functions.find(candidate => candidate.id.name === name)
    assert.ok(node, `Missing actual ${app} function ${name}`)
    return source.slice(node.start, node.end)
  }).join('\n')
  virtual[app] = `
    import React, {useState, useEffect, useMemo, useContext, useRef, createContext} from 'react';
    import {View, Text, TextInput, Switch, Pressable, StyleSheet, Platform, Linking} from 'react-native';
    import MaterialIcons from '@expo/vector-icons/MaterialIcons';
    import ParentIcon from './apps/parent-mobile/src/ParentIcon.js';
    import {ParentPlayerAccessControls} from './apps/parent-mobile/src/ParentPlayerAccessControls.js';
    import {getMobileIconName} from './apps/mobile-core/src/mobileIconSystem.js';
    import {PasswordInput} from './apps/mobile-core/src/PasswordInput.js';
    import {DeviceThemeChoices} from './apps/mobile-core/src/DeviceThemeChoices.js';
    import {IconSettings, SettingsSection} from './apps/mobile-core/src/IconSettings.js';
    import {NotificationCategorySettings} from './apps/mobile-core/src/NotificationCategorySettings.js';
    import {MOBILE_SETTING_LOAD_STATES} from './apps/mobile-core/src/deviceSettingsCore.js';
    import {getParentNotificationStatusLabel} from './apps/mobile-core/src/parentNotificationsCore.js';
    import {getCoachNotificationStatusLabel} from './apps/mobile-core/src/coachNotificationsCore.js';
    import {formatParentProductDateTime} from './apps/mobile-core/src/parentDateTimeCore.js';
    import {createParentMobileTheme} from './apps/mobile-core/src/parentThemeCore.js';
    import {createCoachTheme} from './apps/coach-mobile/src/coachThemeCore.js';
    import {resolveCoachRoute} from './apps/coach-mobile/src/coachNavigationCore.js';
    import {useQuickActionVisibility} from './apps/coach-mobile/src/useQuickActionVisibility.js';
    import {CoachQuickActions} from './apps/coach-mobile/src/CoachQuickActions.js';
    import {readCoachTeamAdministration,readCoachTeamCoaches} from './apps/mobile-core/src/coachTeamAdministration';
    import {readMobileResource} from './apps/mobile-core/src/mobileResourceCache';
    import {CoachTeamAdministration} from './apps/coach-mobile/src/CoachTeamAdministration.js';
    import {CoachTeamKitSettings} from './apps/coach-mobile/src/CoachTeamKitSettings.js';
    import {getWorkspaceScope} from './src/lib/workspace-scope.js';
    import {isMobileRouteAllowed} from './apps/mobile-core/src/matchdayPolicyCore.js';
    import {TeamLeagueLinkSettings} from './apps/mobile-core/src/TeamLeagueLink.js';
    import {coachTeamLeagueScope,teamLeagueScopeKey} from './src/lib/team-league-link.js';
    const Application={nativeApplicationVersion:'1.0.22',nativeBuildVersion:'44'}, Constants={};
    const config={isProduction:true,isUsable:true,buildProfile:'store-live'};
    const getBuildClassification=()=> 'Production build';
    const createCoachSavedPage=()=>undefined;
    const inspectCoachOfflineState=async()=>({hasDocument:true});
    const coachSupabase={};
    const useMobileAuth=()=>({refreshUserProfile:async()=>{}});
    const canChooseTrainingAttendanceVisibility=user=>Boolean(user.activeTeamId && window.trainingEligible);
    const getTrainingAttendanceVisibility=async()=>{window.trainingReads=(window.trainingReads||0)+1;return true};
    const setTrainingAttendanceVisibility=async(client,user,visible)=>visible;
    const BrandLoader=()=> <Text>Loading...</Text>;
    const CoachOfflineReadiness=({styles})=> <Text style={styles.cardTitle}>Saved automatically</Text>;
    const CoachSpeedDiagnostics=()=>null;
    ${app === 'coach' ? 'const formatDateTime=()=> "Today";' : ''}
    const ParentThemeContext=createContext(null), CoachThemeContext=createContext(null);
    ${selected}
    export default function Preview({mode, accent, ...props}) {
      const quickActionVisibility=useQuickActionVisibility();
      const theme=${app === 'parent' ? 'createParentMobileTheme({mode,selectedLink:{themeAccent:accent}})' : 'createCoachTheme({mode,context:{clubAccent:accent}})'};
      const value=${app === 'parent' ? '{palette:createParentAppPalette(theme.tokens),styles:createParentAppStyles(theme.tokens)}' : 'createCoachThemeContext(theme)'};
      const Provider=${app === 'parent' ? 'ParentThemeContext' : 'CoachThemeContext'}.Provider;
      return <Provider value={value}><View style={{backgroundColor:theme.tokens.background,minHeight:'100%',padding:16}}><SettingsScreen {...props} quickActionVisibility={quickActionVisibility}/></View>{props.testQuickAction && quickActionVisibility.ready && quickActionVisibility.enabled ? <CoachQuickActions actions={[{id:'test',label:'Add Player',icon:'person-add'}]} palette={value.palette} userId="synthetic" onAction={()=>{}}/> : null}</Provider>;
    }
  `
}
const entry = `import {getParentBadgeColours,getParentStatusColours,PARENT_FAN_SIGN_IN_COLOURS,PARENT_POLL_SEPARATOR_COLOUR} from './apps/mobile-core/src/parentStatusColours.js';

import React from 'react'; import {createRoot} from 'react-dom/client';
import {BackHandler} from 'react-native';
import Parent from 'preview:parent'; import Coach from 'preview:coach';
window.calls=[];window.reads=0;
let backHandler=null;
BackHandler.addEventListener=(event,handler)=>{backHandler=handler;return {remove(){if(backHandler===handler)backHandler=null}}};
window.hardwareBack=()=>backHandler?.()||false;
const record=name=>(...args)=>{window.calls.push({name,args});return Promise.resolve()};
function App(){
  const [app,setApp]=React.useState('parent'),[mode,setMode]=React.useState('dark'),[focus,setFocus]=React.useState(null),[overrides,setOverrides]=React.useState({}),[accent,setAccent]=React.useState(undefined);
  window.showApp=value=>{setApp(value);setOverrides({});setFocus(null)};window.setMode=setMode;window.setAccent=setAccent;
  window.openBell=()=>setFocus({id:Date.now()});window.override=setOverrides;
  const props={user:{id:'synthetic',displayName:'Alex',email:'alex@example.invalid'},context:{role:'coach',roleRank:30,roleLabel:'Coach',teamId:'synthetic-team',teamName:'U17',clubName:'Demo FC'},
    appBadgeEnabled:true,biometricAvailable:true,biometricEnabled:true,biometricStateStatus:'ready',notificationStateStatus:'ready',
    cacheState:{source:'live'},syncSummary:{waiting:0,needsAttention:0},communicationPreference:{communicationChannel:'both'},
    notificationState:{enabled:true,registered:true,permissionGranted:true,preferenceEnabled:true,message:''},
    links:[{id:'child-one',playerId:'player-one',playerName:'Demo Player',teamName:'U17',linkType:'parent'}],displayTheme:mode,themeMode:mode,
    notificationSettingsFocusRequest:focus,onNotificationSettingsFocus:()=>{setFocus(null);window.scrollTo(0,0)},
    onPasswordChange:record('password'),onDisplayNameChange:record('name'),onSignOut:record('signout'),
    onRemoveOwnPlayerAccess:record('remove-access'),
    onDisplayThemeChange:setMode,onToggleTheme:setMode,
    onBiometricChange:record('biometric'),onToggleBiometrics:record('biometric'),onAppBadgeEnabledChange:record('badge'),onToggleAppBadge:record('badge'),
    onNotificationModeChange:record('push'),onCommunicationChannelChange:record('communication'),onRestoreDismissedItems:record('restore'),
    onRetryNotificationState:record('retry'),onRefreshNotificationState:record('retry'),onRetryBiometricState:record('retry'),onRefreshBiometricState:record('retry'),...overrides};
  return <div data-app={app} data-mode={mode} data-plan={props.user.planKey || ""} data-role={props.user.role || ""} data-rank={props.user.roleRank || 0} data-team={props.user.activeTeamId || ""}>{app==='parent'?<Parent key={app} mode={mode} accent={accent} {...props}/>:<Coach key={app} mode={mode} accent={accent} {...props}/>}</div>;
}
createRoot(document.getElementById('root')).render(<App/>);
`
const result = await build({ stdin: { contents: entry, resolveDir: root, loader: 'jsx' }, bundle: true, write: false, jsx: 'automatic',
  loader: { '.js': 'jsx', '.ttf': 'dataurl', '.png': 'dataurl' }, platform: 'browser', conditions: ['browser'], mainFields: ['browser', 'module', 'main'],
  resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'], nodePaths: [modules],
  alias: { 'react-native': path.join(modules, 'react-native-web'), react: path.join(modules, 'react'), 'react-dom': path.join(modules, 'react-dom') },
  define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'globalThis' }, banner: { js: 'globalThis.process={env:{NODE_ENV:"production"}};' },
  plugins: [{ name: 'settings-preview', setup(builder) {
    builder.onResolve({ filter: /^preview:/ }, args => ({ path: args.path.slice(8), namespace: 'preview' }))
    builder.onLoad({ filter: /.*/, namespace: 'preview' }, args => ({ contents: virtual[args.path], loader: 'jsx', resolveDir: root }))
    builder.onResolve({ filter: /coachTeamAdministration$/ }, () => ({ path: 'team-administration', namespace: 'administration-fixture' }))
    builder.onLoad({ filter: /.*/, namespace: 'administration-fixture' }, () => ({ loader: 'js', contents: `
      export async function readCoachTeamAdministration(user){return {canManage: user.role === 'admin' && Number(user.roleRank) >= 90 || user.role === 'head_manager' && Number(user.roleRank) >= 70,squadEnabled:false,squadHoursBefore:48,availabilityEnabled:false,availabilityHoursBefore:24};}
      export async function saveCoachTeamReminders(){throw new Error('Read-only coach must not save reminders');}
      export async function addCoachFromPhone(){throw new Error('Read-only coach must not invite staff');}
      export async function readCoachTeamCoaches(user){return {...await readCoachTeamAdministration(user),coaches:[]};}
      export async function removeCoachFromTeam(){throw new Error('Menu discoverability must not remove staff');}
    ` }))
    builder.onResolve({ filter: /mobileKitCache$/ }, () => ({ path: 'kit-cache', namespace: 'kit-fixture' }))
    builder.onResolve({ filter: /coachTeamKitsData$/ }, () => ({ path: 'kit-data', namespace: 'kit-fixture' }))
    builder.onLoad({ filter: /.*/, namespace: 'kit-fixture' }, args => ({ loader: 'js', contents: args.path === 'kit-cache' ? `
      export async function loadMobileClubKits(){return {home:{colour:'#000080'},away:{colour:'#ffffff'}};}
      export function setMobileTeamKits(clubId,teamId,kits){return kits;}
    ` : `
      export async function getCoachTeamKits(){return {home:{colour:'#000080'},away:{colour:'#ffffff'}};}
      export async function saveCoachTeamKits(){throw new Error('Menu discoverability must not save kits');}
    ` }))
    builder.onResolve({ filter: /\/supabase$/ }, () => ({ path: 'supabase', namespace: 'mock' }))
    builder.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ loader: 'js', contents: `
      export const supabase={from(){window.reads++;return {select(){return this},eq(){return this},maybeSingle(){return {abortSignal:async()=>({data:null})}}}},
        rpc(name,args){return {abortSignal:async()=>{window.calls.push({name:'categories',args});return {data:{gameDay:'scores_cards',invites:true,chats:true,resources:true,[args.key_value]:args.value_json}}}}}};
    ` }))
  } }],
})
const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 740 } })
  const errors = []
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message) })
  await page.route('http://localhost:9878/**', route => route.fulfill({ contentType: 'text/html', body: '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div id="root"></div></body></html>' }))
  await page.goto('http://localhost:9878')
  await page.addScriptTag({ content: result.outputFiles[0].text })
  const back = () => page.getByRole('button', { name: 'Back to Settings', exact: true }).click()
  const open = label => page.getByRole('button', { name: label, exact: true }).click()
  for (const app of ['parent', 'coach']) {
    await page.evaluate(app => window.showApp(app), app)
    await page.locator(`[data-app="${app}"]`).waitFor()
    const labels = app === 'parent' ? ['Players', 'Display', 'Security', 'Email & app', 'Notifications', 'App info', 'Hidden items', 'Offline & sync', 'Calendar sync'] : ['Account', 'Display', 'Security', 'Notifications', 'Offline & sync', 'App info']
    await page.getByRole('button', { name: labels[0], exact: true }).waitFor()
    assert.equal(await page.locator('input').count(), 0, 'No editable controls on the menu')
    const readsBeforeNavigation = await page.evaluate(() => window.reads)
    await open(labels[0])
    if (app === 'coach') await page.getByLabel('Display name',{exact:true}).waitFor()
    assert.equal(await page.evaluate(() => window.hardwareBack()), true, 'Android back returns to Settings')
    await page.getByRole('button', { name: labels[0], exact: true }).waitFor()
    assert.equal(await page.evaluate(() => window.hardwareBack()), false, 'Menu releases Android back to app navigation')
    assert.equal(await page.evaluate(() => window.reads), readsBeforeNavigation, 'Notification preferences load only when opened')
    if (app === 'coach') {
      await open('Team reminders')
      await page.getByText('Only the team admin can change reminders.', { exact: true }).waitFor()
      assert.equal(await page.getByRole('switch', { name: 'Squad selection reminder', exact: true }).isDisabled(), true)
      assert.equal(await page.getByRole('switch', { name: 'Automatic availability reminder', exact: true }).isDisabled(), true)
      assert.equal(await page.getByRole('button', { name: 'Save reminders', exact: true }).count(), 0)
      await back()
    }
    for (const width of [390, 320, 360]) {
      await page.setViewportSize({ width, height: 740 })
      for (const mode of ['dark', 'light']) {
        await page.evaluate(mode => window.setMode(mode), mode)
        await page.locator(`[data-mode="${mode}"]`).waitFor()
        await page.screenshot({ path: `${out}/${app}-${mode}-${width}.png`, fullPage: true })
        if (width === 390 && mode === 'dark') {
          const footer = await page.getByRole('button', { name: app === 'parent' ? 'Sign out' : 'Log out', exact: true }).boundingBox()
          await page.screenshot({ path: `${out}/${app}-preview.png`, clip: { x: 0, y: 0, width, height: Math.ceil(footer.y + footer.height + 16) } })
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No horizontal overflow')
        assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), 'Menu fits one screen')
        for (const label of labels) {
          const box = await page.getByRole('button', { name: label, exact: true }).boundingBox()
          assert.ok(box.width >= 44 && box.height >= 44, 'Accessible tap target')
        }
      }
    }
    await open('Display')
    assert.equal(await page.getByRole('radio').count(), 3, 'Appearance offers System, Light and Dark')
    for (const choice of ['Light', 'Dark', 'System']) {
      await page.getByRole('radio', {name: choice, exact: true}).click()
      await page.waitForFunction(value => document.querySelector(`[role="radio"][aria-label="${value}"]`)?.getAttribute('aria-checked') === 'true', choice)
      assert.equal(await page.locator('[data-app]').getAttribute('data-mode'), choice.toLowerCase(), 'Settings passes the chosen preference')
    }
    await page.screenshot({path:`${out}/${app}-system.png`,fullPage:true})
    await back()
    await page.evaluate(() => window.setMode('dark'))
    for (const accent of [undefined, '#2ba7aa', '#000000', '#ffffff', '#777777', '#000080', '#ffff00', 'green', 'blue', 'red', 'purple', 'yellow']) {
      await page.evaluate(accent => window.setAccent(accent), accent)
      for (const mode of ['dark', 'light']) {
        await page.evaluate(mode => window.setMode(mode), mode)
        await page.locator(`[data-mode="${mode}"]`).waitFor()
        await assertRenderedTextContrast(page, `${app} ${mode} ${accent} menu`)
        for (const label of labels) {
          await open(label)
          await page.getByRole('button', { name: 'Back to Settings', exact: true }).waitFor()
          if (label === 'Notifications') {
            await page.getByRole('switch', { name: app === 'coach' ? 'Availability & event updates' : 'Invites', exact: true }).waitFor()
            assert.equal(await page.getByRole('radiogroup', { name: 'Game Day alerts' }).count(), app === 'parent' ? 1 : 0)
            if (app === 'coach') assert.equal(await page.getByText('Game Day', { exact: true }).count(), 0)
          }
          await assertRenderedTextContrast(page, `${app} ${mode} ${accent} ${label}`)
          await back()
        }
      }
    }
    await page.evaluate(() => window.setAccent('#2ba7aa'))
    await page.setViewportSize({ width: 390, height: 740 })
    await page.evaluate(() => window.setMode('dark'))
    const before = await page.evaluate(() => window.calls.length)
    for (const label of labels) {
      await open(label)
      await page.getByRole('button', { name: 'Back to Settings', exact: true }).waitFor()
      assert.equal(await page.getByRole('button', { name: labels[0], exact: true }).count(), 0, 'Only selected section renders')
      await page.screenshot({ path: `${out}/${app}-${label.toLowerCase().replaceAll(/[^a-z]+/g, '-')}.png`, fullPage: true })
      await back()
      assert.equal(await page.locator('input').count(), 0)
    }
    assert.equal(await page.evaluate(() => window.calls.length), before, 'Navigation never mutates settings')
    await page.evaluate(() => window.openBell())
    await page.getByRole('switch', { name: app === 'coach' ? 'Availability & event updates' : 'Invites', exact: true }).waitFor()
    if (app === 'parent') {
      await page.getByRole('radio', { name: 'Score and cards only', exact: true }).waitFor()
      await page.getByRole('radio', { name: 'Off', exact: true }).click()
    } else {
      assert.equal(await page.getByRole('radio').count(), 0, 'Coach has no Game Day notification setting')
      await page.getByRole('switch', { name: app === 'coach' ? 'Availability & event updates' : 'Invites', exact: true }).click()
    }
    await page.getByText('Saved.', { exact: true }).waitFor()
    assert.equal(await page.getByRole('switch', { name: app === 'coach' ? 'Chats & messages' : 'Chats', exact: true }).isChecked(), true)
    await back()
    await page.evaluate(() => window.openBell())
    await page.getByRole('switch', { name: app === 'coach' ? 'Availability & event updates' : 'Invites', exact: true }).waitFor()
    if (app === 'coach') assert.equal(await page.evaluate(() => window.calls.filter(call => call.name === 'categories' && call.args.app_value === 'coach' && call.args.key_value === 'gameDay').length), 0)
    await back()
    if (app === 'parent') {
      await open('Security')
      await page.getByLabel('Current password', { exact: true }).fill('sample-current')
      await page.getByLabel('New password', { exact: true }).fill('sample-next-password')
      await open('Show current password')
      assert.equal(await page.getByLabel('Current password', { exact: true }).evaluate(el => el.type), 'text')
      assert.equal(await page.getByLabel('New password', { exact: true }).evaluate(el => el.type), 'password')
      await open('Hide current password')
      await open('Show new password')
      assert.equal(await page.getByLabel('New password', { exact: true }).evaluate(el => el.type), 'text')
      await open('Hide new password')
      await open('Update password')
      assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.name === 'password').args), ['sample-current', 'sample-next-password'])
      await page.getByLabel('Current password', { exact: true }).fill('draft-must-clear')
      await back(); await open('Security')
      assert.equal(await page.getByLabel('Current password', { exact: true }).inputValue(), '')
      await back()
    }
    if (app === 'coach') {
      await page.evaluate(() => window.override({ biometricAvailable: false, biometricEnabled: false }))
      await open('Security')
      assert.equal(await page.getByRole('switch', { name: 'Biometric lock', exact: true }).isDisabled(), false)
      await page.getByRole('button', { name: 'Check device authentication again', exact: true }).waitFor()
      await page.getByRole('switch', { name: 'Biometric lock', exact: true }).click()
      assert.ok(await page.evaluate(() => window.calls.some(call => call.name === 'biometric')))
      await back()
    }
    await page.evaluate(() => window.override({ notificationStateStatus: 'error' }))
    await open('Notifications')
    await page.getByText(app === 'parent' ? /Notification status could not be read/ : /The latest check failed/).waitFor()
    if (app === 'parent') {
      await page.evaluate(() => window.override({ notificationStateStatus: 'stale' }))
      await page.getByText('Unable to verify', { exact: true }).waitFor()
      assert.equal(await page.getByText('Push alerts enabled', { exact: true }).count(), 0)
      await open('Retry notification check')
      assert.ok(await page.evaluate(() => window.calls.some(call => call.name === 'retry')))
      await open('Enable push alerts on this device')
      assert.ok(await page.evaluate(() => window.calls.some(call => call.name === 'push' && call.args[0] === 'minimal')))
      const enable = await page.getByRole('button', { name: 'Enable push alerts on this device', exact: true }).boundingBox()
      const categories = await page.getByText('Game Day', { exact: true }).boundingBox()
      assert.ok(enable.y < categories.y, 'Recovery is above category preferences')
      await page.getByRole('button', { name: 'Open device notification settings', exact: true }).waitFor()
      await page.screenshot({ path: `${out}/parent-notification-recovery.png`, fullPage: true })
    }
    await back()
    await open(app === 'parent' ? 'Sign out' : 'Log out')
    assert.ok(await page.evaluate(() => window.calls.some(call => call.name === 'signout')))
  }
  // Exercise the actual extracted Settings gate and components with contextual plan/role users.
  await page.evaluate(() => window.showApp('coach'))
  await page.locator('[data-app="coach"]').waitFor()
  let settingsAccessCases = 0
  async function checkSettingsAccess({planKey, role, roleRank, teamId = 'synthetic-team'}, kitsVisible, coachesVisible) {
    await page.evaluate(({planKey, role, roleRank, teamId}) => window.override({
      user:{id:'synthetic',clubId:'synthetic-club',activeTeamId:teamId,planKey,role,roleRank,hasActivePlanAccess:true,displayName:'Alex',matchdayPolicy:{flags:{teamCalendar:true,fixtures:true,matchDay:true,trainingEvents:false}}},
      context:{id:`${planKey}:${role}:${roleRank}:${teamId}`,clubId:'synthetic-club',teamId,planKey,role,roleRank,roleLabel:role,teamName:'U17',clubName:'Demo FC'},
    }), {planKey,role,roleRank,teamId})
    await page.locator(`[data-plan="${planKey}"][data-role="${role}"][data-rank="${roleRank}"][data-team="${teamId}"]`).waitFor()
    await page.getByRole('button', {name:'Account',exact:true}).waitFor()
    await page.waitForFunction(({kitsVisible,coachesVisible}) => {
      const names=[...document.querySelectorAll('[role="button"]')].map(node=>node.getAttribute('aria-label') || node.textContent)
      return names.includes('Team kits') === kitsVisible && names.includes('Add a coach') === coachesVisible
    }, {kitsVisible,coachesVisible})
    assert.equal(await page.getByRole('button',{name:'Team kits',exact:true}).count(), Number(kitsVisible))
    assert.equal(await page.getByRole('button',{name:'Add a coach',exact:true}).count(), Number(coachesVisible))
    if(coachesVisible) {
      await open('Add a coach')
      await page.getByLabel('Coach email address',{exact:true}).waitFor()
      assert.equal(await page.getByRole('button',{name:'Send coach invitation',exact:true}).isDisabled(),true)
      assert.equal(await page.getByRole('switch',{name:'Squad selection reminder',exact:true}).count(),0,'Coach invitations have a dedicated section')
      await back()
    }
    if(kitsVisible) {
      await open('Team kits')
      await page.getByRole('button',{name:'Save kit colours',exact:true}).waitFor()
      await back()
    }
    settingsAccessCases += 1
  }
  const mutationsBeforeAccessChecks=await page.evaluate(()=>window.calls.length)
  for(const planKey of ['club','small_club','development_club','large_club','pilot']) {
    await checkSettingsAccess({planKey,role:'head_manager',roleRank:70},false,true)
    await checkSettingsAccess({planKey,role:'manager',roleRank:50},false,false)
    await checkSettingsAccess({planKey,role:'coach',roleRank:30},false,false)
    await checkSettingsAccess({planKey,role:'admin',roleRank:90},true,true)
    await checkSettingsAccess({planKey,role:'admin',roleRank:90,teamId:''},false,false)
  }
  for(const planKey of ['team','single_team']) {
    await checkSettingsAccess({planKey,role:'head_manager',roleRank:70},true,true)
    await checkSettingsAccess({planKey,role:'admin',roleRank:90},true,true)
  }
  // A context switch must update visibility without a page reload or account remount.
  await checkSettingsAccess({planKey:'club',role:'head_manager',roleRank:70},false,true)
  await checkSettingsAccess({planKey:'team',role:'head_manager',roleRank:70},true,true)
  await checkSettingsAccess({planKey:'club',role:'head_manager',roleRank:70},false,true)
  assert.equal(await page.evaluate(()=>window.calls.length),mutationsBeforeAccessChecks,'Settings discovery never mutates data')
  await page.evaluate(()=>{window.trainingEligible=true;window.trainingReads=0})
  await checkSettingsAccess({planKey:'matchday',role:'head_manager',roleRank:70},true,true)
  await open('Account')
  assert.equal(await page.getByText('Show me in Training attendance',{exact:true}).count(),0,'Matchday hides training attendance')
  assert.equal(await page.evaluate(()=>window.trainingReads),0,'Matchday does not load training attendance')
  await back()
  await checkSettingsAccess({planKey:'team',role:'head_manager',roleRank:70},true,true)
  await open('Account')
  await page.getByText('Show me in Training attendance',{exact:true}).waitFor()
  assert.ok(await page.evaluate(()=>window.trainingReads)>0,'Team plan retains attendance settings')
  await back()
  await page.evaluate(()=>{window.trainingEligible=false})
  console.log(`PASS: ${settingsAccessCases} actual Settings kit/invite visibility cases, legacy Club aliases and live context switching.`)
  await page.evaluate(()=>window.override({}))
  await page.evaluate(() => window.override({ testQuickAction: true }))
  await page.getByRole('button', { name: 'Open Quick Add', exact: true }).waitFor()
  await open('Display')
  const quickToggle = page.getByRole('switch', { name: 'Show quick-action + button', exact: true })
  assert.equal(await quickToggle.isChecked(), true, 'Quick actions are enabled by default')
  await quickToggle.click()
  await page.getByRole('button', { name: 'Open Quick Add', exact: true }).waitFor({ state: 'hidden' })
  await page.evaluate(() => window.showApp('parent'))
  await page.locator('[data-app="parent"]').waitFor()
  await page.evaluate(() => window.showApp('coach'))
  await page.locator('[data-app="coach"]').waitFor()
  await page.evaluate(() => window.override({ testQuickAction: true }))
  await open('Display')
  await page.waitForFunction(() => document.querySelector('[role="switch"][aria-label="Show quick-action + button"]')?.disabled === false)
  assert.equal(await quickToggle.isChecked(), false, 'Hidden preference survives remounting')
  assert.equal(await page.getByRole('button', { name: 'Open Quick Add', exact: true }).count(), 0)
  await quickToggle.click()
  await page.getByRole('button', { name: 'Open Quick Add', exact: true }).waitFor()
  console.log('PASS: Quick action visibility defaults on, hides immediately, survives remounting and can be restored.')
  assert.deepEqual(errors, [])
  console.log('Actual Parent and Coach Settings: compact menus, every section, 320/360/390 widths, dark/light, tap targets, notification shortcut, independent alerts, password update/clearing, failure states and signout passed.')
} finally { await browser.close() }
