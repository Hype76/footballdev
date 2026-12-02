import assert from 'node:assert/strict'
import { assertRenderedTextContrast } from './helpers/rendered-text-contrast.mjs'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { build } from 'esbuild'
import { parse } from '@babel/parser'
import { chromium, devices, webkit } from 'playwright'
import { themeContrastRatio } from '../apps/mobile-core/src/themeContrast.js'

// Exercise the real Fans screen and hook; replace device services and network only.
const root = process.cwd()
const modules = path.join(root, 'apps/parent-mobile/node_modules')
const out = 'output/playwright/fans-mobile'
await mkdir(out, { recursive: true })
const app = await readFile('apps/parent-mobile/App.js', 'utf8')
const declarations = parse(app, { sourceType: 'module', plugins: ['jsx'] }).program.body
const playerHome = ['PlayerHome', 'HomeCollapsibleSection', 'SectionHeading', 'SummaryButton', 'CalendarCard', 'createParentAppPalette', 'createParentAppStyles']
  .map(name => {
    const declaration = declarations.find(node => (node.declaration || node).id?.name === name)?.declaration
      || declarations.find(node => node.id?.name === name)
    assert.ok(declaration, name)
    return app.slice(declaration.start, declaration.end)
  }).join('\n')
const handler = app.slice(app.indexOf('  function handleChildChange('), app.indexOf('  async function handleOpenMessage('))
const sectionReset = app.match(/setMoreSection\(\(section\) => section === 'fans' \? section : ''\)/)?.[0]
assert.ok(sectionReset, 'Authority refresh preserves the Fans route')
assert.match(app, /renderedActiveTab === 'more' && renderedMoreSection \? <BackButton/, 'Embedded Fans retains the shared Back to More action')
assert.match(app, /selectedParentLinkId=\{selectedLink\?\.id\} onSelectedParentLinkChange=\{\(linkId\) => handleChildChange\(linkId, \{ stayOnFans: true \}\)\}/)
const mocks = {
  auth: `export const useMobileAuth=()=>({user:window.user,refreshUserProfile:async()=>window.remount(),signOut:async()=>{if(window.failSignOut)throw Error('Could not sign out. Try again.');window.signedOut=(window.signedOut||0)+1}});`,
  supabase: `export const getAccessToken=async()=> {if(window.holdPhoneAuth){window.holdPhoneAuth=false;await new Promise(resolve=>{window.releasePhoneAuth=resolve})}return 'synthetic'}; export const supabase={auth:{getSession:async()=>({data:{session:{user:window.user}}})},rpc:async(name,args)=>({data:await window.rpc(name,args)}),from:()=>{window.directKitReads=(window.directKitReads||0)+1;throw Error('Fan has no direct club access')},storage:{from:()=>({getPublicUrl:key=>({data:{publicUrl:'http://localhost:9877/kits/'+key}})})}};`,
  config: `export const getMobileRuntimeConfig=()=>({apiBaseUrl:'http://localhost:9877'});`,
  'expo-crypto': `export const randomUUID=()=>crypto.randomUUID();`,
  'expo-notifications': `const listeners=new Set();window.rotatePhoneToken=token=>{window.currentPhoneToken=token;for(const listener of listeners)listener({type:'ios',data:'native-rotated'})};export const addPushTokenListener=listener=>{listeners.add(listener);return {remove:()=>listeners.delete(listener)}};export const useLastNotificationResponse=()=>null;export const getPermissionsAsync=async()=>window.phonePermission||{status:'denied'};export const requestPermissionsAsync=async()=>{window.phonePrompts=(window.phonePrompts||0)+1;return getPermissionsAsync()};export const getExpoPushTokenAsync=async()=>({data:window.currentPhoneToken||'ExpoPushToken[synthetic]'});`,
  'expo-secure-store': `window.fanPhoneStorage=new Map();export const getItemAsync=async key=>key==='fan-notification-device'?window.phoneToken||null:window.fanPhoneStorage.get(key)||null;export const deleteItemAsync=async key=>{if(key==='fan-notification-device')window.phoneToken=null;else window.fanPhoneStorage.delete(key)};export const setItemAsync=async(key,value)=>{if(key==='fan-notification-device')window.phoneToken=value;else window.fanPhoneStorage.set(key,value)};`,
  'expo-constants': `export default {};`,
  '@react-native-async-storage/async-storage': `export default {getItem:async key=>localStorage.getItem(key),setItem:async(key,value)=>{if(window.failThemeSave)throw Error('Storage unavailable');localStorage.setItem(key,value)}};`,
  'expo-keep-awake': `export const activateKeepAwakeAsync=async()=>{},deactivateKeepAwake=()=>{},isAvailableAsync=async()=>false;`,
  'expo-file-system/legacy': `export const cacheDirectory='',downloadAsync=async()=>({}),deleteAsync=async()=>{};`,
  'expo-sharing': `export const isAvailableAsync=async()=>false,shareAsync=async()=>{};`,
  offline: `const key=(scope,id)=>'synthetic-preview.'+scope+'.'+id;export const readSavedPlayerSchedule=async(scope,id)=>JSON.parse(localStorage.getItem(key(scope,id)));export const savePlayerSchedule=async(scope,id,snapshot,isCurrent)=>{if(isCurrent())localStorage.setItem(key(scope,id),JSON.stringify(snapshot))};export const readSavedPlayerMatches=async(scope,id)=>JSON.parse(localStorage.getItem('synthetic-matches.'+scope+'.'+id));export const savePlayerMatches=async(scope,id,snapshot,isCurrent)=>{if(isCurrent()){const key='synthetic-matches.'+scope+'.'+id;if(snapshot)localStorage.setItem(key,JSON.stringify(snapshot));else localStorage.removeItem(key)}};`,
  'react-native-safe-area-context': `import React from 'react';import {View} from 'react-native';export const useSafeAreaInsets=()=>({top:/Android/.test(navigator.userAgent)?24:59,bottom:12,left:0,right:0});export const SafeAreaView=({children,style})=><View style={[style,{paddingTop:useSafeAreaInsets().top,height:'100dvh'}]}>{children}</View>;`,
}
const entry = `
import React,{createContext,useContext,useMemo,useState,useEffect,useRef} from 'react'; import {createRoot} from 'react-dom/client';
import {Alert,AppState,Share,Platform,Linking,View,Text,Pressable,StyleSheet,useWindowDimensions} from 'react-native';
window.openedResourceUrls=[];Linking.openURL=async url=>{window.openedResourceUrls.push(url)};
window.phonePlatform=value=>{Platform.OS=value};
import {FansScreen,clearFanNotificationDevice} from './apps/parent-mobile/src/FansScreen.js';
import ParentIcon from './apps/parent-mobile/src/ParentIcon.js';
import {useParentHomeSections} from './apps/parent-mobile/src/useParentHomeSections.js';
import {usePlayerHomeSchedule} from './apps/parent-mobile/src/usePlayerHomeSchedule.js';
import {TeamLeagueLinkRow} from './apps/mobile-core/src/TeamLeagueLink.js';
import {supabase as leagueSupabase} from './apps/mobile-core/src/supabase';
import {parentPlayerTeamLeagueScope} from './src/lib/team-league-link.js';
import {canViewFanNotifications,getFanAccessForPlan,isFanAccessAllowedForPlan} from './src/lib/fans.js';
import {getFanScheduleStart,upcomingFanSchedule} from './src/lib/fan-schedule.js';
import {getParentEventPresentation,getParentEventDateTimeLabel} from './apps/parent-mobile/src/parentEventPresentation.js';
import {getParentCalendarDirectionsUrl} from './apps/parent-mobile/src/parentExperience.js';
import {getParentBadgeColours,getParentStatusColours,PARENT_FAN_SIGN_IN_COLOURS,PARENT_POLL_SEPARATOR_COLOUR} from './apps/mobile-core/src/parentStatusColours.js';
import {openVenueDirections} from './apps/mobile-core/src/venueDirections.js';
const ParentThemeContext=createContext(null),useParentTheme=()=>useContext(ParentThemeContext);
${playerHome}
window.clearPhoneNotifications=clearFanNotificationDevice;
window.user={id:'parent-test',parentPortalLinks:[{id:'first',playerName:'First Child',clubName:'Demo FC',themeAccent:'#414b92',planKey:'large_club',planStatus:'active'},{id:'second',playerName:'Second Child',clubName:'Demo FC',themeAccent:'#414b92',planKey:'large_club',planStatus:'active'}]};
window.calls=[];window.rows=[];window.saved='';window.alert=null;
window.ownerFixture=()=>{
 window.ownerCompact=true;window.standalone=false;
 window.user={id:'parent-test',parentPortalLinks:[{id:'first',playerName:'Jenson Bailey',clubName:'Cambourne Town FC',themeAccent:'#073e83',planKey:'large_club',planStatus:'active'},{id:'second',playerName:'Lucas Turner',clubName:'Football Player Demo FC',themeAccent:'#073e83',planKey:'large_club',planStatus:'active'}]};
 window.rows=['Jenson Bailey','Steve','Julie','Elyse','Grandad','Brian'].map((name,index)=>({id:'compact-'+index,parent_link_id:'first',is_owner:true,name,email:name.toLowerCase().replaceAll(' ','.')+'@example.test',relationship_type:index===0?'player':'fan',status:index===4?'expired':'active',plan_key:'large_club',plan_status:'active',permissions:{schedule:true,game_day:true,development:index===0,resources:false}}));
};
const ownerPreview=location.pathname.endsWith('/owner-preview.html');
if(ownerPreview)window.ownerFixture();
const appearancePreview=new URLSearchParams(location.search).get('appearance');
const phonePreview=new URLSearchParams(location.search).has('phone');
if(['fan','player'].includes(appearancePreview)){
 window.standalone=true;window.user={id:'viewer-test',parentPortalLinks:[]};
 window.rows=[{id:'appearance-player',is_owner:false,status:'active',relationship_type:appearancePreview,player_name:'Appearance Player',club_name:'Demo FC',team_name:'Under 17',plan_key:'large_club',plan_status:'active',permissions:{schedule:true,game_day:phonePreview,development:false,resources:false}}];
}
window.rpc=async(name,args)=>{
  window.calls.push({name,args});
  if(name==='list_fan_connections')return window.rows.filter(r=>!r.deleted);
  if(name==='get_parent_player_team_league_url')return [{team_id:'team-a',team_name:'U14 JPL 26/27',league_url:'https://league.example/fan',league_link_enabled:true}];
  if(name==='partner_feed')return {items:[],linkedAnalytics:null};
  if(name==='set_fan_player_account') {if(window.failConversion){window.failConversion=false;throw new Error('Could not change account. Try again.')}const row=window.rows.find(r=>r.id===args.connection_id_value);row.relationship_type=args.player_account_value?'player':'fan';if(args.player_account_value)row.permissions.schedule=true;return null;}
  if(name==='create_fan_invitation'){
    const row={id:crypto.randomUUID(),name:args.name_value,email:args.email_value,parent_link_id:args.parent_link_id_value,is_owner:true,status:'pending',permissions:args.permissions_value,invite_token:crypto.randomUUID(),expires_at:new Date(Date.now()+86400000).toISOString()};window.rows.push(row);return row;
  }
  if(name==='renew_fan_invitation'){
    const row=window.rows.find(r=>r.id===args.connection_id_value);row.status='pending';row.invite_token=crypto.randomUUID();row.expires_at=new Date(Date.now()+86400000).toISOString();return row;
  }
  if(name==='delete_cancelled_fan_invitation'){
    if(window.failDelete)throw Error('Could not delete. Try again.');
    const row=window.rows.find(r=>r.id===args.connection_id_value);if(!['cancelled','expired'].includes(row.status))throw Error('Only cancelled or expired');row.deleted=true;
  }
};
window.readRequests=[];window.responses={};window.failRead=false;window.delayRead=false;
if(phonePreview){
 window.responses.schedule={schedule:[{id:'phone-training',title:'Shared Tuesday training',event_type:'training',date:'2099-11-17',time:'16:00',location:'Demo Training Ground, Ring Road, Demo Town'}]};
 window.responses.schedule.schedule.push({id:'phone-future',title:'Shared Saturday fixture',event_type:'match_day',date:'2099-11-20',time:'14:00',location:'Demo Stadium, Stadium Road, Demo Town'});
 window.responses.matches={matches:[
  {id:'phone-live',status:'live',opponent:'Live visitors',home_away:'home',match_date:'2099-11-15',home_score:1,away_score:0},
  {id:'phone-future',status:'scheduled',opponent:'Next visitors',home_away:'home',match_date:'2099-11-20'},
  {id:'phone-final',status:'full_time',opponent:'Previous visitors',home_away:'home',match_date:'2099-11-12',home_score:2,away_score:1}
 ]};
}
window.emailRequests=0;window.fetch=async(_url,options)=>{
 const body=JSON.parse(options.body);if(body.action==='send_invitation'){window.emailRequests++;return {ok:true,status:200,json:async()=>({success:true})}}
 if(['device_status','register_device','unregister_device'].includes(body.action)){window.phoneRequests.push(body)}
 if(body.action==='device_status')return {ok:true,status:200,json:async()=>({registered:window.phoneRegistered===true&&window.registeredPhoneToken===body.token&&window.registeredPhoneAccount===window.user.id})};
 if(body.action==='register_device'){if(window.failPhoneRegistration)return {ok:false,status:503,json:async()=>({message:'Phone registration failed. Try again.'})};window.phoneRegistered=true;window.registeredPhoneToken=body.token;window.registeredPhoneAccount=window.user.id;return {ok:true,status:200,json:async()=>({success:true})}}
 if(body.action==='unregister_device'){if(window.registeredPhoneToken===body.token&&window.registeredPhoneAccount===window.user.id)window.phoneRegistered=false;return {ok:true,status:200,json:async()=>({success:true})}}
 window.readRequests.push(body);const payload=structuredClone(window.responses[body.action]||{});if(body.action==='matches'&&body.matchId&&payload.matches)payload.matches=payload.matches.filter(match=>match.id===body.matchId);const fail=window.failRead;
 if(window.delayRead)await new Promise(resolve=>{window.finishRead=resolve});
 return {ok:!fail,status:fail?503:200,json:async()=>fail?{message:'Could not load shared items. Try again.'}:payload};
};
Alert.alert=(title,message,buttons)=>{window.alert={title,message,buttons}};
window.phoneRequests=[];const appListeners=new Set();AppState.addEventListener=(_event,fn)=>{appListeners.add(fn);return {remove(){appListeners.delete(fn)}}};window.background=()=>{for(const fn of appListeners)fn('background');for(const fn of appListeners)fn('active')};
Share.share=async()=>{window.background();return {action:'sharedAction'}};
function App(){
 const [selectedLinkId,setSelectedLinkId]=useState('first'),[activeTab,setActiveTab]=useState('more'),[moreSection,setMoreSection]=useState('fans'),[key,setKey]=useState(0),[mode,setMode]=useState(ownerPreview?'light':'dark');
 const [, refreshAuth] = useState(0);
 window.swapViewerAccount = () => { window.user={...window.user,id:'viewer-second'}; window.rows[0].player_name='Second account player'; refreshAuth(value=>value+1) };
 const [activeActionId,setActiveActionId]=useState('invite:stale'),[notice,setNotice]=useState({message:'stale notice'});
 const parentSyncScopeRef=useRef('parent-test:first'),parentActionScopeRef=useRef(0),requestIdRef=useRef(0);
 const parentLinks=window.user.parentPortalLinks,selectedMobileUser=window.user,adultLink=null;
 const saveParentOfflineSelection=async(_user,id)=>{window.saved=id};const setChildSwitcherOpen=()=>{};
 ${handler}
 useEffect(()=>{${sectionReset}},[selectedLinkId]);
 window.remount=()=>setKey(k=>k+1);window.mode=setMode;window.navigate=()=>{setMoreSection('fans');setActiveTab('more')};window.normalSwitch=id=>handleChildChange(id);
 window.parentSwitchSnapshot=()=>({syncScope:parentSyncScopeRef.current,actionGeneration:parentActionScopeRef.current,requestId:requestIdRef.current,activeActionId,notice});
 return <div data-mode={mode} data-tab={activeTab} data-section={moreSection} style={window.ownerCompact?{padding:16,maxWidth:518,margin:'auto',background:mode==='light'?'#f4f8f7':'#071916'}:undefined}>{!window.ownerCompact?<div data-testid="header">{parentLinks.find(p=>p.id===selectedLinkId)?.playerName}</div>:null}{activeTab==='more'&&moreSection==='fans'?<FansScreen key={key} PlayerHomeComponent={PlayerHome} embedded={!window.standalone} themeMode={appearancePreview?undefined:mode} selectedParentLinkId={selectedLinkId} onSelectedParentLinkChange={id=>handleChildChange(id,{stayOnFans:true})}/>:null}</div>;
}
createRoot(document.getElementById('root')).render(<App/>);
`
const result = await build({ stdin: { contents: entry, resolveDir: root, loader: 'jsx' }, bundle: true, write: false, jsx: 'automatic',
  loader: { '.js': 'jsx', '.ttf': 'dataurl', '.png': 'dataurl' }, platform: 'browser', conditions: ['browser'], mainFields: ['browser', 'module', 'main'],
  resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'], nodePaths: [modules],
  alias: { 'react-native': path.join(modules, 'react-native-web'), react: path.join(modules, 'react'), 'react-dom': path.join(modules, 'react-dom') },
  define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'globalThis' }, banner: { js: 'globalThis.process={env:{NODE_ENV:"production"}};' },
  plugins: [{ name: 'fans-services', setup(builder) {
    builder.onResolve({ filter: /.*/ }, args => {
      const key = args.path.split('/').at(-1)
      if (mocks[args.path] || mocks[key]) return { path: mocks[args.path] ? args.path : key, namespace: 'mock' }
    })
    builder.onLoad({ filter: /.*/, namespace: 'mock' }, args => ({ contents: mocks[args.path], loader: 'jsx', resolveDir: root }))
  } }],
})
await writeFile(`${out}/owner-preview.js`, result.outputFiles[0].text)
await writeFile(`${out}/owner-preview.html`, '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;font-family:system-ui,sans-serif"><div id="root"></div><script src="./owner-preview.js"></script></body></html>')
const serveViewer = route => {
  const isBundle = new URL(route.request().url()).pathname === '/fans-test-bundle.js'
  const body = isBundle ? result.outputFiles[0].text : '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;font-family:system-ui,sans-serif"><div id="root"></div><script src="/fans-test-bundle.js"></script></body></html>'
  return route.fulfill({ contentType: isBundle ? 'application/javascript' : 'text/html', body })
}
const browser = await chromium.launch({ headless: true })
const iosBrowser = process.env.FANS_IOS_WEBKIT === '1' ? await webkit.launch({ headless: true }) : browser
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('http://localhost:9877/**', serveViewer)
  await page.goto('http://localhost:9877')
  await page.clock.install({time:new Date('2026-09-09T10:00:00Z')});
  const button = name => page.getByRole('button', { name, exact: true })
  const homeTab = name => page.getByRole('tab', { name, exact: true })
  await button('Second Child').click()
  await button('Second Child (selected)').waitFor()
  assert.equal(await page.getByTestId('header').innerText(), 'Second Child')
  assert.equal(await page.evaluate(() => window.saved), 'second')
  assert.deepEqual(await page.evaluate(() => window.parentSwitchSnapshot()), {
    syncScope: 'parent-test:second', actionGeneration: 1, requestId: 1, activeActionId: '', notice: null,
  }, 'Child switching updates authority scope and invalidates prior requests and actions')
  for (const mode of ['dark', 'light']) {
    await page.evaluate(mode => window.mode(mode), mode)
    await page.locator(`[data-mode="${mode}"]`).waitFor()
    const box = await button('Invite a Fan').boundingBox()
    assert.ok(box.height >= 44 && box.width >= 120 && box.width < 200,'Invite action is compact beside Players')
    await assertRenderedTextContrast(page, `Fans ${mode}`)
    await page.screenshot({ path: `${out}/invite-${mode}.png`, fullPage: true })
  }
  for (const method of ['Email', 'QR code', 'Share link']) {
    await button('Invite a Fan').click()
    await page.getByLabel('Fan name', { exact: true }).fill(`${method} Fan`)
    await page.getByLabel('Fan email', { exact: true }).fill('test@example.test')
    await assertRenderedTextContrast(page, `Fans invitation ${method}`)
    for (const mode of ['light', 'dark']) {
      await page.evaluate(mode => window.mode(mode), mode)
      await page.locator(`[data-mode="${mode}"]`).waitFor()
      const gameDay = page.getByRole('switch', { name: 'Game Day', exact: true })
      await gameDay.waitFor()
      assert.equal(await gameDay.isChecked(), true)
      const assertSwitchContrast = async () => {
        await page.waitForFunction(() => {
          const track = document.querySelector('[role="switch"][aria-label="Game Day"]').firstElementChild
          return [track, track.firstElementChild].every(element => getComputedStyle(element).backgroundColor === element.style.backgroundColor)
        })
        const colors = await gameDay.evaluate(control => {
          const track = control.firstElementChild
          return [track, track.firstElementChild].map(element => getComputedStyle(element).backgroundColor)
        })
        const hex = rgb => '#' + rgb.match(/\d+/g).slice(0, 3).map(n => Number(n).toString(16).padStart(2, '0')).join('')
        assert.ok(themeContrastRatio(hex(colors[0]), hex(colors[1])) >= 4.5, 'Switch thumb contrasts with its track')
        assert.ok(themeContrastRatio(hex(colors[0]), mode === 'light' ? '#ffffff' : '#10231f') >= 3, `Switch track contrasts with the page: ${mode} ${colors}`)
      }
      await assertSwitchContrast()
      await gameDay.uncheck()
      assert.equal(await gameDay.isChecked(), false)
      await assertSwitchContrast()
      await gameDay.check()
      assert.equal(await page.getByRole('switch', { name: 'Include resources' }).isDisabled(), true)
      await page.getByText('Unavailable', {exact:true}).waitFor()
      await page.getByText('On', {exact:true}).first().waitFor()
      await page.getByText('Off', {exact:true}).first().waitFor()
      await assertRenderedTextContrast(page, `Fan switches ${mode}`)
      await page.screenshot({path: `${out}/switches-${mode}.png`,fullPage:true})
    }
    await button(method).click()
    await page.getByText(/to follow Second Child/).waitFor()
    await assertRenderedTextContrast(page, `Fans confirmation ${method}`)
    await button('Confirm invitation').click()
    await page.getByText(`${method} Fan`, { exact: true }).waitFor()
    assert.equal(await page.getByRole('alert').count(), 0)
    await page.evaluate(() => window.remount())
    await button('Second Child (selected)').waitFor()
    assert.equal(await page.getByTestId('header').innerText(), 'Second Child')
  }
  const creates = await page.evaluate(() => window.calls.filter(c => c.name === 'create_fan_invitation'))
  assert.equal(creates.length, 3)
  assert.equal(await page.evaluate(() => window.emailRequests), 1)
  await button('Expand Email Fan details').click()
  await button('Edit access').click()
  await page.getByRole('textbox',{name:'Fan name',exact:true}).waitFor()
  assert.equal(await page.getByRole('textbox',{name:'Fan name',exact:true}).inputValue(),'Email Fan')
  await button('Cancel').click()
  await button('Cancel invitation').click()
  assert.equal(await page.evaluate(()=>window.alert.title),'End Fan access')
  await page.evaluate(()=>window.alert.buttons[0].onPress?.())
  await button('Collapse Email Fan details').click()
  await button('Show QR code').first().click()
  await page.getByLabel('Fan invitation QR code').waitFor()
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.name==='renew_fan_invitation').length),0)
  await button('Resend link').first().click()
  assert.match(await page.evaluate(()=>window.alert.message),/previous link will stop working/)
  await page.evaluate(()=>window.alert.buttons[0].onPress?.())
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.name==='renew_fan_invitation').length),0)
  await button('Resend link').first().click()
  await page.evaluate(()=>window.alert.buttons[1].onPress())
  await page.waitForFunction(()=>window.emailRequests===2)
  assert.equal(await page.evaluate(()=>window.rows.length),3)
  await page.evaluate(()=>{window.rows[1].expires_at=new Date(Date.now()-60000).toISOString();window.rows[1].status='expired';window.remount()})
  await page.getByText('Expired',{exact:true}).waitFor()
  await button('Expand QR code Fan details').click()
  await button('Show QR code').nth(1).click()
  await page.evaluate(()=>window.alert.buttons[1].onPress())
  await page.getByLabel('Fan invitation QR code').waitFor()
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.name==='renew_fan_invitation').length),2)
  await page.screenshot({path:`${out}/renewed-qr.png`,fullPage:true})

  assert.ok(creates.every(c => c.args.parent_link_id_value === 'second'))
  assert.equal(await button('Delete').count(), 0)
  await page.evaluate(() => { window.rows[0].status='cancelled'; window.rows[1].status='revoked'; window.remount() })
  await button('Delete').click()
  assert.match(await page.evaluate(() => window.alert.message), /Email Fan/)
  await page.evaluate(() => window.alert.buttons[0].onPress?.())
  assert.equal(await page.evaluate(() => window.calls.filter(c=>c.name==='delete_cancelled_fan_invitation').length), 0)
  await button('Delete').click()
  await page.evaluate(() => { window.failDelete=true; window.alert.buttons[1].onPress() })
  await page.getByRole('alert').getByText('Could not delete. Try again.').waitFor()
  await button('Delete').click()
  await page.evaluate(() => { window.failDelete=false; window.alert.buttons[1].onPress() })
  await page.getByText('Email Fan', { exact: true }).waitFor({ state: 'hidden' })
  await page.evaluate(() => window.remount())
  await page.getByText('QR code Fan', { exact: true }).waitFor()
  assert.equal(await button('Delete').count(), 0)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await page.screenshot({ path: `${out}/after-delete.png`, fullPage: true })
  await page.evaluate(() => { window.rows[1].status='expired'; window.remount() })
  await button('Delete').click()
  assert.equal(await page.evaluate(() => window.alert.title), 'Delete expired invitation?')
  await page.evaluate(() => window.alert.buttons[0].onPress?.())
  assert.equal(await page.evaluate(() => Boolean(window.rows[1].deleted)), false)
  await button('Delete').click()
  await page.evaluate(() => window.alert.buttons[1].onPress())
  await page.getByText('QR code Fan', { exact: true }).waitFor({ state: 'hidden' })
  await page.evaluate(() => window.normalSwitch('first'))
  await page.locator('[data-tab="home"]').waitFor()
  await page.evaluate(() => window.navigate())
  await button('First Child (selected)').waitFor()
  await page.evaluate(() => {
    window.standalone=true;window.user={id:'fan-test',parentPortalLinks:[]};
    window.rows=[{id:'followed-child',is_owner:false,status:'active',player_name:'Followed Child',club_name:'Demo FC',team_name:'Under 17',plan_key:'large_club',plan_status:'active',permissions:{schedule:true,game_day:true,development:true,resources:true}}];
    window.responses={schedule:{schedule:[{id:'training',title:'Shared training',date:new Date(Date.now()+7*86400000).toISOString().slice(0,10),time:'18:00'}]},matches:{matches:[{id:'match',opponent:'Away Club',home_score:0,away_score:0,match_date:new Date(Date.now()+8*86400000).toISOString().slice(0,10),status:'live',fixture_type:'league',pitch_type:'3g'}]},development:{reports:[{id:'report',form:{name:'Shared report'},recordDate:'2026-09-01'}]},resources:{resources:[{id:'resource',title:'Shared practice',category:'match_day'}]},notifications:{notifications:[{id:'notice',title:'Shared goal',body:'Goal scored'}]}};
    window.remount();
  });
  await page.getByText('Followed Child',{exact:true}).waitFor();
  await page.getByText('Fan account',{exact:true}).waitFor();
  await page.getByRole('tab',{name:'Calendar',exact:true}).waitFor();
  await page.getByRole('tab',{name:'Matchday',exact:true}).waitFor();
  assert.equal(await page.getByRole('tab',{name:'Chat',exact:true}).count(),0,'Fans do not gain Parent chat through the shared navigation');
  assert.equal(await button('Join club').count(),0,'Join club is removed from Home');
  assert.equal(await button('Open Followed Child').count(),0,'Player identity does not duplicate a content shortcut');
  await page.getByRole('tab',{name:'More',exact:true}).click();
  await button('Partners and Special Offers').click();
  await page.getByRole('heading',{name:'Partners & Special Offers',exact:true}).waitFor();
  await page.getByText('Our partners and their offers will appear here. Check back soon.').waitFor();
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.name==='partner_feed').at(-1).args.p_app),'parent');
  await button('Back to More').click();
  await button('Settings').click();
  await button('Open a Fan invitation').click();
  await page.getByLabel('Invitation link',{exact:true}).fill('https://unrelated.example/fan-invite/test');
  assert.equal(await button('Open invitation').isDisabled(),true);
  await page.getByLabel('Invitation link',{exact:true}).fill('https://parent.footballplayer.online/fan-invite/test-token');
  assert.equal(await button('Open invitation').isEnabled(),true);
  await button('Cancel').click();
  await button('Open invitation').waitFor({state:'hidden'});
  await page.getByRole('tab',{name:'Home',exact:true}).click();
  assert.equal(await button('Remove my access to Followed Child').count(),0,'Removal is absent from the player card');
  assert.equal(await page.getByRole('button',{name:/More actions|Player options/}).count(),0);
  assert.equal(await button('Sign out').count(),0,'Sign out is absent from Home');
  await page.getByRole('tab',{name:'More',exact:true}).click();
  await button('Settings').click();
  await button('Remove my access to Followed Child').waitFor();
  await page.getByText('Phone notifications are available in the mobile app.').waitFor();
  await page.evaluate(()=>{window.phonePlatform('ios');window.phonePermission={status:'granted',canAskAgain:true};window.remount()});
  await page.getByRole('tab',{name:'More',exact:true}).click();await button('Settings').click();
  await page.getByText('This device is not registered for phone notifications.').waitFor();
  const phoneSwitch = page.getByRole('switch',{name:'Enable phone notifications',exact:true});
  assert.equal(await phoneSwitch.getAttribute('aria-checked'),'false');
  await phoneSwitch.click();
  await page.getByText('Phone notifications are enabled on this device.').waitFor();
  assert.equal(await phoneSwitch.getAttribute('aria-checked'),'true','Enabled registration checks the switch');
  await page.screenshot({path:`${out}/phone-notifications-enabled.png`,fullPage:true});
  await page.evaluate(()=>{window.phoneRegistered=false;window.remount()});
  await page.waitForFunction(()=>window.phoneRegistered===true);
  await page.getByRole('tab',{name:'More',exact:true}).click();await button('Settings').click();
  await page.getByText('Phone notifications are enabled on this device.').waitFor();
  assert.equal(await page.evaluate(()=>window.phonePrompts||0),0,'Restart restores registration without an OS permission prompt');
  await page.evaluate(()=>window.rotatePhoneToken('ExpoPushToken[rotated]'));
  await page.waitForFunction(()=>window.registeredPhoneToken==='ExpoPushToken[rotated]'&&window.phoneRequests.some(body=>body.action==='unregister_device'&&body.token==='ExpoPushToken[synthetic]'));
  await page.getByText('Phone notifications are enabled on this device.').waitFor();
  await page.evaluate(()=>{window.phoneRegistered=false;window.background()});
  await page.waitForFunction(()=>window.phoneRegistered===true);
  await page.getByText('Phone notifications are enabled on this device.').waitFor();
  await page.evaluate(()=>{window.phoneToken=null;window.phoneRegistered=false;window.remount()});
  await page.getByRole('tab',{name:'More',exact:true}).click();await button('Settings').click();
  await page.getByText('Phone notifications are paused in this app.').waitFor();
  assert.equal(await page.evaluate(()=>window.phoneRegistered),false,'A pause made by an older rollback client survives returning to the fix');
  await phoneSwitch.click();
  await page.getByText('Phone notifications are enabled on this device.').waitFor();
  await phoneSwitch.click();
  await page.getByText('Phone notifications are paused in this app.').waitFor();
  await page.evaluate(()=>{window.background();window.rotatePhoneToken('ExpoPushToken[paused]')});
  await page.getByText('Phone notifications are paused in this app.').waitFor();
  assert.equal(await page.evaluate(()=>window.phoneRegistered),false,'Foreground and token changes respect the explicit pause');
  await phoneSwitch.waitFor();
  assert.equal(await phoneSwitch.getAttribute('aria-checked'),'false');
  await phoneSwitch.click();
  await page.getByText('Phone notifications are enabled on this device.').waitFor();
  await page.evaluate(()=>{window.phonePermission={status:'denied',canAskAgain:false}});
  await button('Back to More').click();await button('Settings').click();
  await page.getByText('Phone notifications are off in phone settings.').waitFor();
  await button('Open phone settings').waitFor();
  await page.evaluate(()=>{window.phonePermission={status:'granted'};window.phoneRegistered=false;window.failPhoneRegistration=true});
  await button('Back to More').click();await button('Settings').click();
  await button('Retry phone notifications').click();
  await page.getByRole('alert').getByText('Phone registration failed. Try again.').waitFor();
  assert.equal(await page.getByText('Phone notifications are enabled on this device.').count(),0,'Registration failure cannot show enabled');
  await page.evaluate(()=>{window.failPhoneRegistration=false});
  await button('Retry phone notifications').click();
  await page.getByText('Phone notifications are enabled on this device.').waitFor();
  const originalPhoneAccount = await page.evaluate(()=>window.user.id);
  await page.evaluate(()=>{window.holdPhoneAuth=true;window.background()});
  await page.waitForFunction(()=>typeof window.releasePhoneAuth==='function');
  await page.evaluate(()=>{window.user={...window.user,id:'another-fan'};window.remount()});
  await page.getByRole('tab',{name:'More',exact:true}).click();await button('Settings').click();
  await page.getByText('This device is not registered for phone notifications.').waitFor();
  const afterSwitch = await page.evaluate(()=>window.phoneRequests.length);
  await page.evaluate(()=>{window.holdPhoneAuth=false;window.releasePhoneAuth()});
  await page.getByText('This device is not registered for phone notifications.').waitFor();
  assert.equal(await page.evaluate(()=>window.phoneRequests.length),afterSwitch,'A stale authenticated request cannot send after the account changes');
  await page.evaluate(id=>{window.user={...window.user,id};window.remount()},originalPhoneAccount);
  await page.waitForFunction(()=>window.phoneRegistered===true);
  await page.getByRole('tab',{name:'More',exact:true}).click();await button('Settings').click();
  await page.getByText('Phone notifications are enabled on this device.').waitFor();
  await page.evaluate(async()=>{await window.clearPhoneNotifications();window.remount()});
  await page.getByRole('tab',{name:'More',exact:true}).click();await button('Settings').click();
  await page.getByText('Phone notifications are paused in this app.').waitFor();
  assert.equal(await page.evaluate(()=>window.phoneRegistered),false,'Sign-out cleanup persists a pause and prevents automatic re-registration');
  await page.evaluate(()=>window.phonePlatform('web'));

  await page.evaluate(()=>window.mode('light'));
  await page.locator('[data-mode="light"]').waitFor();
  await page.screenshot({path:`${out}/settings-light-390.png`,fullPage:true});
  await button('Sign out').click();
  await button('Stay signed in').waitFor();
  await page.waitForFunction(()=>{let el=[...document.querySelectorAll('[role=heading]')].find(el=>el.textContent==='Sign out?'); if(!el)return false; while(el){if(Number(getComputedStyle(el).opacity)<0.99)return false;el=el.parentElement}return true});
  await page.screenshot({path:`${out}/signout-confirmation-light-390.png`,fullPage:true});
  await button('Stay signed in').click();
  assert.equal(await page.evaluate(()=>window.signedOut||0),0);
  await button('Sign out').click();
  await page.evaluate(()=>{window.failSignOut=true});
  await button('Confirm sign out').click();
  await page.getByRole('alert').filter({hasText:'Could not sign out. Try again.'}).last().waitFor();
  assert.equal(await page.evaluate(()=>window.signedOut||0),0);
  await page.evaluate(()=>{window.failSignOut=false});
  await button('Confirm sign out').click();
  await page.waitForFunction(()=>window.signedOut===1);
  await button('Confirm sign out').waitFor({state:'hidden'});
  await page.getByRole('tab',{name:'Home',exact:true}).click();
  for(const width of [320,390,430,512]) {
    await page.setViewportSize({width,height:850});
    for(const mode of ['light','dark']) {
      await page.evaluate(mode=>window.mode(mode),mode);
      await page.screenshot({path:`${out}/players-cards-${mode}-${width}.png`,fullPage:true});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await assertRenderedTextContrast(page,`Player cards ${mode} ${width}`);
      const developmentBox=await button('Development records').boundingBox();
      assert.ok(developmentBox.width >= 84 && developmentBox.height >= 44,'Shared feature rows retain readable width and touch targets');
      const nav=await page.getByRole('tablist').boundingBox();
      assert.ok(nav.y > 700 && nav.height >= 52,'Navigation stays at bottom of the viewport');
      const roundedNav=await page.getByRole('tablist').evaluate(el=>getComputedStyle(el).borderTopLeftRadius);
      assert.ok(parseFloat(roundedNav)>=12,'Navigation matches the rounded floating reference');
      const selectedTab=page.getByRole('tab',{name:'Home',exact:true});
      assert.equal(await selectedTab.getAttribute('aria-selected'),'true');
      assert.ok(parseFloat(await selectedTab.evaluate(el=>getComputedStyle(el).borderTopLeftRadius))>=8,'Selected tab has a rounded highlight');
    }
  }
  await page.setViewportSize({width:390,height:844});
  for(const mode of ['light','dark']) {
    await page.evaluate(mode=>window.mode(mode),mode);
    for(const [label,title,expected] of [['Schedule','Calendar','Shared training'],['Game Day','Matchday','Demo FC v Away Club'],['Development records','Development','Shared report'],['Resources','Resources','Shared practice'],['View notifications','Notifications','Shared goal']]) {
      if (label === 'Schedule' || label === 'Game Day') await homeTab(title).click();
      else await button(label).click();
      await page.getByRole('heading',{name:title,exact:true}).waitFor();
      if (title === 'Matchday') await button('Open ' + expected).waitFor();
      else await page.getByText(expected,{exact:expected!=='Shared report'}).waitFor();
      await page.waitForFunction(title=>[...document.querySelectorAll('[role=heading]')].some(el=>el.textContent===title&&el.getBoundingClientRect().y>=0&&el.getBoundingClientRect().y<330),title);
      const heading=await page.getByRole('heading',{name:title,exact:true}).boundingBox();
      assert.ok(heading.y>=59&&heading.y<330,'Opened section heading is visible immediately');
      const backBox=await button('Back to Fans').boundingBox();assert.ok(backBox.y>=59&&backBox.height>=44,'Back is below the iPhone status area and has a usable touch target');
      assert.equal(await button('Hide Development report').count(),0);assert.equal(await button('Hide resource').count(),0);
      if(title==='Calendar'){assert.equal(await button('History').count(),0);assert.equal(await button('Needs response').count(),0);const date=new Date((await page.evaluate(()=>window.responses.schedule.schedule[0].date))+'T12:00:00Z');const label=date.getUTCDate()+' '+new Intl.DateTimeFormat('en-GB',{month:'short',timeZone:'Europe/London'}).format(date).slice(0,3);await page.getByText(new RegExp(label)).waitFor();}
      await assertRenderedTextContrast(page,`Fan content ${mode} ${title}`);
      await page.screenshot({path:`${out}/content-${mode}-${title.replaceAll(' ','-')}.png`});
      if(title==='Matchday'){
        await page.evaluate(() => { Object.assign(window.responses.matches.matches[0], { timer_status: 'running', timer_elapsed_seconds: 2100, timer_started_at: new Date(Date.now()-60000).toISOString(), match_duration_minutes: 70, current_match_phase: 'second_half', status: 'second_half' }); window.responses.matches.events = [
          { id: 'assisted-goal', event_type: 'goal', team_side: 'club', minute: 70, scorer_name: 'Alex Scorer', assist_name: 'Jamie Assist', home_score: 1, away_score: 0, created_at: '2026-09-24T19:10:00Z' },
          { id: 'solo-goal', event_type: 'goal', team_side: 'club', minute: 80, scorer_name: 'Sam Solo', home_score: 2, away_score: 0, created_at: '2026-09-24T19:20:00Z' },
        ] })
        await page.route('http://localhost:9877/kits/**',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56"><path fill="#af2555" d="M16 5h24l12 12-8 8-5-5v31H17V20l-5 5-8-8z"/></svg>'}));
        for(const choice of ['home','away','tbc']) {
          await page.evaluate(choice=>{window.responses.matches.matches[0].shirt_choice=choice;window.responses.matches.clubKits={home:{colour:'#123456',imagePath:'club/home/custom.png'},away:{colour:'#af2555',imagePath:'club/away/custom.png'}}},choice);
          await button('Open Demo FC v Away Club').click();
          await page.getByRole('heading',{name:'Demo FC v Away Club',exact:true}).waitFor();
          await page.getByLabel('Match type: League',{exact:true}).waitFor();
          await page.getByLabel('Surface: 3G',{exact:true}).waitFor();
          await page.getByText('Match timer',{exact:true}).waitFor();
          await page.getByRole('progressbar',{name:'Updating',exact:true}).waitFor({state:'hidden'});
          await page.getByText('Goal Alex Scorer',{exact:true}).waitFor();
          assert.equal(await page.getByText(/^(35:59|36:0[0-5])$/).count(),1,'Fan detail uses the Parent clock from saved elapsed and start');
          assert.equal(await page.getByText('Goal Alex Scorer',{exact:true}).locator('..').getByText('Assist: Jamie Assist',{exact:true}).count(),1,'Recorded assist appears on its own line below the Fan goal')
          assert.equal(await page.getByText('Goal Sam Solo',{exact:true}).locator('..').getByText(/^Assist:/).count(),0,'Goals without a recorded assist have no assist line')
          if(mode==='light' && choice==='home') {
            await page.getByText('Match Timeline',{exact:true}).scrollIntoViewIfNeeded()
            await page.screenshot({path:`${out}/fan-goal-assist-line.png`})
          }
          assert.equal(await page.getByRole('button',{name:/See squad|Register interest|Start match/}).count(),0);
          const matchDate=new Date((await page.evaluate(()=>window.responses.matches.matches[0].match_date))+'T12:00:00Z');await page.getByText(new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/London'}).format(matchDate),{exact:true}).waitFor();
          const label=choice==='tbc'?'Kit to be confirmed':choice==='home'?'Home kit':'Away kit';
          await page.getByText(label,{exact:true}).waitFor();
          if(choice!=='tbc') {
            await page.waitForFunction(choice=>[...document.querySelectorAll('img')].some(img=>img.src.endsWith('/'+choice+'/custom.png')&&img.complete&&img.naturalWidth>0),choice);
            await page.screenshot({path:`${out}/custom-kit-${mode}-${choice}.png`});
          } else assert.equal(await page.locator('img[src*="/kits/"]').count(),0);
          assert.equal(await page.evaluate(()=>window.directKitReads||0),0);
          await button('Back to Matchday').click();
        }
      }
      if(title==='Development'){await button('View Development report').click();await button('Back to Development').waitFor();assert.equal(await button('Share PDF').count(),0);await page.getByText(/1 Sept 2026/).waitFor();}
      if(title==='Resources'){await page.evaluate(()=>{window.failRead=true});await page.getByText('Shared practice',{exact:true}).click();await page.getByRole('alert').getByText('Could not load shared items. Try again.').waitFor();await page.evaluate(()=>{window.failRead=false});}
      await button('Back to Fans').click();
    }
  }
  await page.evaluate(()=>{window.responses.schedule={schedule:[]}});
  await homeTab('Calendar').click();
  await page.getByText('There are no shared calendar events for this player.').waitFor();
  await button('Back to Fans').click();
  await page.evaluate(()=>{window.failRead=true});
  await homeTab('Calendar').click();
  await page.getByRole('alert').getByText('Could not load shared items. Try again.').waitFor();
  await page.evaluate(()=>{window.failRead=false});
  await button('Try again').click();
  await page.getByText('There are no shared calendar events for this player.').waitFor();
  await button('Back to Fans').click();
  await page.evaluate(()=>{window.delayRead=true});
  await homeTab('Calendar').click();
  await page.getByRole('heading',{name:'Calendar',exact:true}).waitFor();
  await page.getByText('There are no shared calendar events for this player.').waitFor();
  await page.waitForFunction(()=>typeof window.finishRead==='function');
  assert.equal(await page.getByText('Loading schedule...').count(),0,'Cached schedule remains visible while it refreshes');
  await button('Back to Fans').click();
  await page.evaluate(()=>{window.delayRead=false;window.finishRead()});
  await homeTab('Matchday').click();
  await button('Open Demo FC v Away Club').waitFor();
  assert.equal(await page.getByText('There are no shared calendar events for this player.').count(),0);
  await button('Back to Fans').click();
  await page.evaluate(()=>{window.rows[0].permissions.schedule=false;window.responses.matches.matches.push({id:'future-private',status:'scheduled',opponent:'Hidden upcoming fixture',match_date:'2099-01-01'});window.remount()});
  await homeTab('Matchday').waitFor();
  await homeTab('Calendar').waitFor({state:'hidden'});
  assert.equal(await page.getByRole('heading', { name: 'Next up', exact: true }).count(),0,'Schedule preview is absent without permission');
  assert.equal(await button('Open Followed Child').count(),0,'Identity row never opens a fallback destination');
  await homeTab('Matchday').click();
  await page.getByRole('button',{name:/^Live matches \(/}).waitFor();
  await button('Open Demo FC v Away Club').waitFor();
  assert.equal(await page.getByText(/Hidden upcoming fixture/).count(),0,'Defensive client filter hides an unstarted match');
  assert.equal(await page.getByRole('button',{name:/Coming up/}).count(),0,'Game Day has no schedule tab');
  await page.evaluate(()=>{window.rows[0].permissions.game_day=false;window.background()});
  await button('Back to Fans').waitFor({state:'hidden'});
  await homeTab('Matchday').waitFor({state:'hidden'});
  await page.evaluate(()=>{
    window.rows=[
      {id:'sample-a',is_owner:false,status:'active',player_name:'Jenson Bailey',club_name:'Cambourne Town FC',team_name:'U14 JPL 26/27',theme_accent:'#0645a6',plan_key:'large_club',plan_status:'active',notifications_enabled:true,permissions:{schedule:true,game_day:true,development:true,resources:false}},
      {id:'sample-b',is_owner:false,status:'active',player_name:'John Barnes',club_name:'Football Player Demo FC',team_name:'U17 Green',theme_accent:'#0645a6',plan_key:'large_club',plan_status:'active',notifications_enabled:true,permissions:{schedule:true,game_day:true,development:true,resources:true}},
    ];window.rows.push({...window.rows[1],id:'sample-c',player_name:'Third Player'},{...window.rows[1],id:'sample-d',player_name:'Fourth Player'});window.user={...window.user,parentPortalLinks:[{id:'sample-a',linkType:'fan',relationshipType:'fan',playerId:'player-a',clubId:'club-a',teamId:'team-a'}]};window.mode('light');window.remount();
  });
  await page.getByText('Jenson Bailey',{exact:true}).waitFor();
  await page.getByLabel('Game Day notifications for Jenson Bailey',{exact:true}).waitFor();
  await page.getByRole('link',{name:'Current league for U14 JPL 26/27',exact:true}).waitFor();
  assert.equal(await page.getByLabel('Game Day notifications for John Barnes',{exact:true}).count(),0,'Only the active player is shown in the compact Home screen');
  assert.equal(await button('Resources').count(),0,'The active player permission set controls Home shortcuts');
  await button('Fan account for Jenson Bailey').click();
  assert.equal(await page.getByRole('button',{name:/^Select player /}).count(),4,'The scrollable native selector reaches more players than Android Alert supports');
  await button('Cancel player selection').click();
  await page.getByRole('heading',{name:'Choose player',exact:true}).waitFor({state:'hidden'});
  await page.getByLabel('Game Day notifications for Jenson Bailey',{exact:true}).waitFor();
  await button('Fan account for Jenson Bailey').click();
  await button('Select player John Barnes').click();
  await page.getByRole('heading',{name:'Choose player',exact:true}).waitFor({state:'hidden'});
  await page.getByLabel('Game Day notifications for John Barnes',{exact:true}).waitFor();
  assert.equal(await page.getByRole('link',{name:'Current league for U14 JPL 26/27',exact:true}).count(),0,'The league follows the active authorised player');
  assert.equal(await button('Resources').count(),1,'Changing the active player uses that player permission set');
  await page.getByRole('tab',{name:'More',exact:true}).click();
  await button('Settings').click();
  await button('Remove my access to Jenson Bailey').waitFor();
  await page.setViewportSize({width:512,height:850});
  await page.screenshot({path:`${out}/players-reference-layout.png`,fullPage:true});
  await assertRenderedTextContrast(page,'Players reference layout');
  await button('Remove my access to Jenson Bailey').click();
  assert.equal(await page.evaluate(()=>window.alert.title),'Remove my access');
  await page.evaluate(()=>{
    window.standalone=false;window.user={id:'parent-test',parentPortalLinks:[{id:'second',playerName:'FP TEST Player',clubName:'Demo FC',planKey:'large_club',planStatus:'active'}]};
    window.rows=[{id:'convert-player',is_owner:true,parent_link_id:'second',status:'active',relationship_type:'fan',name:'FP TEST Account',email:'player@example.test',player_name:'FP TEST Player',plan_key:'large_club',plan_status:'active',permissions:{schedule:false,game_day:true,development:false,resources:false}}];window.remount();
  });
  await button('Edit access').click();await button('Make this the Player account').click();
  await page.getByText('Make this the Player account?',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.name==='set_fan_player_account').length),0);
  await button('Confirm Player account').click();
  await page.waitForFunction(()=>window.rows[0].relationship_type==='player');
  await page.evaluate(()=>{window.standalone=true;window.user={id:'fan-test',parentPortalLinks:[]};window.rows[0].is_owner=false;window.responses.attendance={attendance:[{id:'event',title:'FP TEST Match',date:'2026-09-19',response:'available'}]};window.remount()});
  const attendanceViewport = page.viewportSize();
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 850 });
    const label = button('Attendance').getByText('Attendance', { exact: true });
    await label.waitFor();
    assert.ok((await label.boundingBox()).height <= 18, `Attendance fits one line at ${width}px`);
  }
  await page.setViewportSize(attendanceViewport);
  await button('Attendance').click();await page.getByText('My attendance',{exact:true}).waitFor();
  await page.getByText('Available',{exact:true}).waitFor();
  await button('Back to Fans').click();
  await page.evaluate(()=>{window.responses.schedule={schedule:[{id:'squad-match',title:'FP TEST Selected squad fixture',date:new Date(Date.now()+86400000).toISOString().slice(0,10),event_type:'match_day',selected_player_names:['Alex Selected','Sam Selected']}]}});
  await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
  await page.getByRole('button',{name:'FP TEST Selected squad fixture',exact:true}).click();
  await page.getByText('Selected squad (2)',{exact:true}).waitFor();
  await page.getByText('Alex Selected',{exact:true}).waitFor();
  await page.getByText('Sam Selected',{exact:true}).waitFor();
  await button('Back to Calendar').click();
  await button('Back to Fans').click();
  await button('Attendance').click();
  assert.equal(await page.getByRole('button',{name:/^(Accept|Decline|Maybe)$/}).count(),0);
  await page.evaluate(()=>{window.standalone=false;window.user={id:'parent-test',parentPortalLinks:[{id:'second',playerName:'FP TEST Player',clubName:'Demo FC'}]};window.rows[0].is_owner=true;window.remount()});
  await button('Edit access').click();await button('Change to a regular Fan').click();
  await page.getByText('Change to a regular Fan?',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.rows[0].relationship_type),'player');
  await page.evaluate(()=>window.failConversion=true);
  await button('Confirm regular Fan').click();
  await page.getByText('Could not change account. Try again.',{exact:true}).last().waitFor();
  assert.equal(await page.evaluate(()=>window.rows[0].relationship_type),'player');
  await button('Confirm regular Fan').click();
  await page.waitForFunction(()=>window.rows[0].relationship_type==='fan');
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.name==='set_fan_player_account').at(-1).args.player_account_value),false);
  assert.equal(await page.evaluate(()=>window.rows[0].permissions.schedule),true);
  await page.evaluate(()=>{window.standalone=true;window.user={id:'fan-test',parentPortalLinks:[]};window.rows[0].is_owner=false;window.remount()});
  await homeTab('Calendar').waitFor();assert.equal(await button('Attendance').count(),0);
  await page.evaluate(()=>{window.ownerFixture();window.mode('light');window.remount();window.normalSwitch('first');window.navigate()});
  await button('Jenson Bailey (selected)').waitFor();
  assert.equal(await page.getByTestId('owner-fan-compact-0').count(),1,'The real Player account is retained alongside Fans');
  assert.equal(await page.getByLabel('6 accounts and invitations',{exact:true}).count(),1);
  assert.equal(await page.getByText('You are not following any players yet. Open a Fan invitation to get started.').count(),0,'Parent owner view has no irrelevant follow invitation footer');
  for(const width of [320,390,518]) {
    await page.setViewportSize({width,height:850});
    for(const mode of ['light','dark']) {
      await page.evaluate(mode=>window.mode(mode),mode);
      await page.locator('[data-mode="'+mode+'"]').waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await assertRenderedTextContrast(page,'Compact owner Fans '+mode+' '+width);
      for(const label of ['Edit access','Revoke access','Delete']) {
        const box=await button(label).first().boundingBox();assert.ok(box.width>=44&&box.height>=44,'Icon actions retain 44px targets');
      }
      const first=await page.getByTestId('owner-fan-compact-0').boundingBox();
      const last=await page.getByTestId('owner-fan-compact-5').boundingBox();
      assert.ok(last.y+last.height-first.y<=324,'All six rows remain compact');
      await page.screenshot({path:`${out}/owner-compact-${mode}-${width}.png`,fullPage:true});
    }
  }
  await page.setViewportSize({width:390,height:844});
  await button('Expand Jenson Bailey details').click();
  await page.getByText('Player account | Active',{exact:true}).waitFor();
  await page.getByText('jenson.bailey@example.test',{exact:true}).last().waitFor();
  await button('Collapse Jenson Bailey details').click();
  await button('Revoke access').nth(1).click();
  assert.equal(await page.evaluate(()=>window.alert.title),'End Fan access');
  await page.evaluate(()=>window.alert.buttons[0].onPress?.());
  assert.equal(await page.getByTestId('owner-fan-compact-0').count(),1);
  assert.equal(await page.getByTestId('owner-fan-compact-1').count(),1,'Cancelling revoke keeps the Fan');
  await page.getByTestId('owner-fan-compact-4').getByRole('button',{name:/^Expand /}).click();
  await button('Show QR code').click();
  assert.equal(await page.evaluate(()=>window.alert.title),'Renew Fan invitation?');
  await page.evaluate(()=>window.alert.buttons[0].onPress?.());
  await button('Edit access').first().click();
  await page.getByRole('textbox',{name:'Fan name',exact:true}).waitFor();
  assert.equal(await page.getByRole('textbox',{name:'Fan name',exact:true}).inputValue(),'Jenson Bailey');
  assert.equal(await button('Make this the Player account').count(),0,'Existing Player account is preserved, not converted again');
  await button('Cancel').click();
  await button('Lucas Turner').click();
  await button('Lucas Turner (selected)').waitFor();
  await page.getByText('No Fan accounts for this player yet.').waitFor();
  assert.equal(await page.getByTestId('owner-fan-compact-0').count(),0,'Changing child scopes the owner list');
  await button('Jenson Bailey').click();
  await button('Jenson Bailey (selected)').waitFor();
  await page.getByTestId('owner-fan-compact-0').waitFor();
  for (const relationship of ['fan', 'player']) {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto(`http://localhost:9877/?appearance=${relationship}`)
    await page.evaluate(() => {
      localStorage.setItem('fp.parent.display-theme.v1', 'dark')
      localStorage.removeItem('fp.parent.display-theme.v2')
    })
    await page.reload()
    const openSettings = async () => {
      await page.getByRole('tab', { name: 'More', exact: true }).click()
      await button('Settings').click()
    }
    const choice = name => page.getByRole('radio', { name, exact: true })
    const background = () => page.getByRole('tablist').evaluate(element => getComputedStyle(element).backgroundColor)
    await openSettings()
    assert.equal(await choice('Light').getAttribute('aria-checked'), 'true')
    const lightBackground = await background()
    await page.emulateMedia({ colorScheme: 'dark' })
    assert.equal(await background(), lightBackground, `${relationship}: Light default ignores dark device appearance`)
    await choice('System').click()
    await page.waitForFunction(light => getComputedStyle(document.querySelector('[role="tablist"]')).backgroundColor !== light, lightBackground)
    const darkBackground = await background()
    assert.notEqual(lightBackground, darkBackground, `${relationship}: System follows live device appearance`)
    for (const mode of ['Light', 'Dark', 'System']) {
      await choice(mode).click()
      await page.waitForFunction(value => localStorage.getItem('fp.parent.display-theme.v2') === value, mode.toLowerCase())
      await page.emulateMedia({ colorScheme: mode === 'Dark' ? 'light' : 'dark' })
      const expected = mode === 'Light' ? lightBackground : darkBackground
      await page.waitForFunction(colour => getComputedStyle(document.querySelector('[role="tablist"]')).backgroundColor === colour, expected)
      await assertRenderedTextContrast(page, `${relationship} ${mode} appearance`)
      await page.reload()
      await openSettings()
      assert.equal(await choice(mode).getAttribute('aria-checked'), 'true', `${relationship}: ${mode} survives reopening`)
      assert.equal(await background(), expected)
    }
    await page.setViewportSize({ width: 320, height: 844 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    for (const mode of ['System', 'Light', 'Dark']) {
      const bounds = await choice(mode).boundingBox()
      assert.ok(bounds.width >= 44 && bounds.height >= 44)
    }
    await page.screenshot({ path: `${out}/${relationship}-appearance-system.png`, fullPage: true })
    await page.evaluate(() => { window.failThemeSave = true })
    await choice('Light').click()
    await page.getByRole('alert').filter({ hasText: 'Theme preference could not be saved' }).waitFor()
    await page.evaluate(() => { window.failThemeSave = false })
    await choice('Light').click()
    await page.waitForFunction(() => localStorage.getItem('fp.parent.display-theme.v2') === 'light')
    await page.getByRole('alert').filter({ hasText: 'Theme preference could not be saved' }).waitFor({ state: 'hidden' })
    await page.reload()
    await openSettings()
    assert.equal(await choice('Light').getAttribute('aria-checked'), 'true')
    await page.setViewportSize({ width: 390, height: 844 })
  }
  await page.goto('http://localhost:9877')
  await page.evaluate(() => {
    window.standalone=true;window.user={id:'player-test',parentPortalLinks:[]};
    window.rows=[{id:'training-player',is_owner:false,status:'active',relationship_type:'player',player_name:'FP TEST Player',club_name:'Demo FC',team_name:'Under 14',plan_key:'club',plan_status:'active',permissions:{schedule:true,game_day:false,development:true,resources:true}}];
    const date=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
    const laterDate=new Date(Date.now()+8*86400000).toISOString().slice(0,10);
    const resource={id:'10000000-0000-4000-8000-000000000021',title:'FP TEST Training card',category:'training'};
    window.responses={schedule:{schedule:[{id:'later-fixture',title:'FP TEST Later fixture',event_type:'match_day',date:laterDate,time:'14:00'}, {id:'10000000-0000-4000-8000-000000000020:'+date,title:'FP TEST Thursday training',event_type:'training',date,time:'18:00',location:'Premier Plus Stadium, Kester Way, St Neots PE19',resources:[resource]}]},resources:{resources:[resource]},open_resource:{accessUrl:'https://synthetic.test/training-card.pdf'},notifications:{notifications:[{id:'training-resource-notice',type:'resource_shared',title:'FP TEST Training resource shared',body:'Open your shared training card.'}]}};
    window.remount();
  })
  await page.getByText('FP TEST Player',{exact:true}).waitFor()
  await page.getByRole('heading',{name:'Next up',exact:true}).waitFor()
  await page.getByLabel('Player actions', { exact: true }).waitFor()
  await page.getByText('Premier Plus Stadium', { exact: true }).waitFor()
  assert.equal(await page.getByText('Premier Plus Stadium, Kester Way, St Neots PE19', { exact: true }).count(), 0)
  await page.waitForFunction(() => localStorage.getItem('synthetic-preview.player-test.training-player'))
  await page.evaluate(() => {
    window.rows.push({ ...window.rows[0], id: 'second-team', team_name: 'Second team', player_name: 'Second team player' })
    window.background()
  })
  await page.getByText('Change', { exact: true }).waitFor()
  await button('Player account for FP TEST Player').click()
  const pickerHeading = page.getByRole('heading', { name: 'Choose player', exact: true })
  assert.ok((await pickerHeading.boundingBox()).y >= 59, 'Picker heading begins below simulated iPhone system chrome')
  await button('Set Second team as default team').click()
  await page.getByText('Default', { exact: true }).waitFor()
  await button('Select player FP TEST Player').click()
  await page.evaluate(() => { window.delayRead = true; window.remount() })
  await button('Player account for Second team player').waitFor()
  await button('Player account for Second team player').click()
  await button('Select player FP TEST Player').click()
  await page.getByText('Premier Plus Stadium', { exact: true }).waitFor()
  await page.waitForFunction(() => typeof window.finishRead === 'function')
  await page.evaluate(() => { window.delayRead = false; window.finishRead() })
  await page.evaluate(() => {
    window.rows = window.rows.filter(row => row.id !== 'second-team')
    window.background()
  })
  await page.getByText('Change', { exact: true }).waitFor({ state: 'hidden' })
  await page.evaluate(() => window.remount())
  await button('Player account for FP TEST Player').waitFor()
  await page.getByText('Premier Plus Stadium', { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Polls', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Invites', exact: true }).count(), 0)
  const fixturesToggle = page.getByRole('button', { name: 'Fixtures', exact: true })
  await page.getByRole('button', { name: 'FP TEST Later fixture', exact: true }).waitFor()
  await fixturesToggle.click()
  await page.getByRole('button', { name: 'FP TEST Later fixture', exact: true }).waitFor({ state: 'hidden' })
  await fixturesToggle.click()
  await page.getByRole('button', { name: 'FP TEST Thursday training', exact: true }).click()
  await page.getByRole('heading',{name:'FP TEST Thursday training',exact:true}).waitFor()
  await page.getByText('Premier Plus Stadium, Kester Way, St Neots PE19', { exact: true }).waitFor()
  await button('Open FP TEST Training card').click()
  await page.waitForFunction(()=>window.openedResourceUrls.includes('https://synthetic.test/training-card.pdf'))
  assert.equal(await page.evaluate(()=>window.readRequests.filter(r=>r.action==='open_resource').at(-1).resourceId),'10000000-0000-4000-8000-000000000021')
  await page.screenshot({path:`${out}/player-training-attachment.png`})
  await page.getByRole('tab',{name:'Home',exact:true}).click()
  await button('Resources').click()
  await page.getByRole('button',{name:/FP TEST Training card/}).click()
  await page.waitForFunction(()=>window.openedResourceUrls.length===2)
  await page.evaluate(()=>{window.responses.open_resource={formationBoard:{id:'formation-version',title:'FP TEST Training formation',gameFormat:'7v7',formation:'2-3-1',placements:[],bench:[]}}})
  await page.getByRole('tab',{name:'Calendar',exact:true}).click()
  await button('Open FP TEST Training card').click()
  await page.getByRole('heading',{name:'FP TEST Training formation',exact:true}).waitFor()
  await button('Back to Calendar').click()
  await page.getByRole('heading',{name:'Calendar',exact:true}).waitFor()
  await page.getByRole('tab',{name:'Home',exact:true}).click()
  await button('View notifications').click()
  await page.getByRole('heading',{name:'Notifications',exact:true}).waitFor()
  await page.getByText('FP TEST Training resource shared',{exact:true}).waitFor()
  await page.clock.fastForward(30_001)
  await page.getByText('FP TEST Training resource shared',{exact:true}).waitFor()
  assert.equal(await page.getByRole('heading',{name:'Notifications',exact:true}).count(),1,'Resource-only Player inbox remains open across authority refresh without Game Day access')
  await page.screenshot({path:`${out}/player-resource-only-notifications.png`})
  for (const revoked of ['resources','development','schedule','relationship_type','status','is_owner','connection']) {
    await page.evaluate(()=>{
      window.rows=[{id:'training-player',is_owner:false,status:'active',relationship_type:'player',player_name:'FP TEST Player',club_name:'Demo FC',team_name:'Under 14',plan_key:'club',plan_status:'active',permissions:{schedule:true,game_day:false,development:true,resources:true}}]
      window.responses.notifications={notifications:[
        {id:'training-resource-notice',title:'FP TEST Training resource shared',body:'Open your shared training card.'},
        {id:'direct-resource-notice',direct_resource_link_id:'direct-player-share',title:'FP TEST Direct resource shared',body:'A new resource is ready to view.'},
      ]}
      window.remount()
    })
    await button('View notifications').click()
    await page.getByText('FP TEST Training resource shared',{exact:true}).waitFor()
    const beforeRefresh=await page.evaluate(()=>window.calls.filter(call=>call.name==='list_fan_connections').length)
    await page.evaluate(revoked=>{
      const connection={...window.rows[0],permissions:{...window.rows[0].permissions}}
      if (['resources','development','schedule'].includes(revoked)) connection.permissions[revoked]=false
      else if (revoked==='relationship_type') connection.relationship_type='fan'
      else if (revoked==='status') connection.status='revoked'
      else if (revoked==='is_owner') connection.is_owner=true
      window.rows=revoked==='connection'?[]:[connection]
      if (revoked==='schedule') window.responses.notifications.notifications=window.responses.notifications.notifications.filter(item=>item.direct_resource_link_id)
    },revoked)
    await page.clock.fastForward(30_001)
    await page.waitForFunction(before=>window.calls.filter(call=>call.name==='list_fan_connections').length>before,beforeRefresh)
    await page.getByRole('heading',{name:'Notifications',exact:true}).waitFor({state:'hidden'})
    assert.equal(await page.getByText('FP TEST Training resource shared',{exact:true}).count(),0,`${revoked} revocation clears the live resource-only inbox without remount or background navigation`)
    if (revoked==='schedule') {
      await button('View notifications').click()
      await page.getByText('FP TEST Direct resource shared',{exact:true}).waitFor()
      assert.equal(await page.getByText('FP TEST Training resource shared',{exact:true}).count(),0,'Schedule revocation removes Calendar notices and keeps direct shares available')
    } else {
      assert.equal(await button('View notifications').count(),0,`${revoked} revocation removes the inbox action`)
    }
  }
  await page.evaluate(()=>{
    window.rows=[{id:'ordinary-fan',is_owner:false,status:'active',relationship_type:'fan',player_name:'FP TEST Fan player',club_name:'Demo FC',team_name:'Under 14',plan_key:'club',plan_status:'active',permissions:{schedule:true,game_day:true,development:true,resources:true}}]
    window.remount()
  })
  await button('View notifications').waitFor()
  await page.getByRole('heading',{name:'Next up',exact:true}).waitFor()
  await button('FP TEST Later fixture').waitFor()
  assert.equal(await button('FP TEST Thursday training').count(),0,'Fan Home shows only shared fixtures')
  await button('View notifications').click()
  await page.getByText('FP TEST Training resource shared',{exact:true}).waitFor()
  await page.evaluate(()=>{window.rows=[{...window.rows[0],permissions:{...window.rows[0].permissions,game_day:false}}]})
  await page.clock.fastForward(30_001)
  await page.getByRole('heading',{name:'Notifications',exact:true}).waitFor({state:'hidden'})
  assert.equal(await button('View notifications').count(),0,'Ordinary Fans still lose inbox access when Game Day is revoked even when resource permissions remain')
  await page.evaluate(()=>{
    window.rows=[{id:'training-player',is_owner:false,status:'active',relationship_type:'player',player_name:'FP TEST Player',club_name:'Demo FC',team_name:'Under 14',plan_key:'club',plan_status:'active',permissions:{schedule:true,game_day:false,development:true,resources:true}}]
    window.remount()
  })
  await page.evaluate(()=>{window.rows[0].permissions.resources=false;window.remount()})
  await page.getByRole('tab',{name:'Calendar',exact:true}).click()
  await page.getByText('FP TEST Thursday training',{exact:true}).waitFor()
  assert.equal(await button('Open FP TEST Training card').count(),0,'Current resource revocation hides cached Calendar attachments')
  console.log('PASS: player training resource opens from Calendar and Resources using the resource ID; Calendar formation viewer and return work; current permission revocation hides attachments.')
  console.log('PASS: resource-only Player inbox survives live refresh. Schedule revocation clears Calendar notices and preserves direct access. Other permission and connection revocations still remove inbox access.')
  assert.deepEqual(errors, [])
  console.log('PASS: Fans and Players can choose System, Light or Dark; live device following, explicit overrides, reload persistence, save retry, contrast and 320px touch targets.')
  console.log('PASS: native Fans child/header sync, persisted selection, invitation renewal, confirmed cancelled/expired deletion, Player-to-Fan conversion, retry after failure, normal child navigation.')
  for (const [label, engine, device] of [['iPhone', iosBrowser, 'iPhone 13'], ['Android', browser, 'Pixel 7']]) {
    for (const relationship of ['fan', 'player']) {
      const phone = await engine.newPage({ ...devices[device] })
      const errors = []
      phone.on('pageerror', error => errors.push(error.message))
      await phone.route('http://localhost:9877/**', serveViewer)
      await phone.goto(`http://localhost:9877/?appearance=${relationship}&phone`)
      const tab = name => phone.getByRole('tab', { name, exact: true })
      const roleLabel = relationship === 'player' ? 'Player account' : 'Fan account'
      const player = phone.getByRole('button', { name: roleLabel + ' for Appearance Player', exact: true })
      await player.waitFor()
      await player.getByText(roleLabel, { exact: true }).waitFor()
      const corners = await player.evaluate(element => parseFloat(getComputedStyle(element).borderTopLeftRadius))
      assert.ok(corners >= 14, 'Shared active-player styling')
      await phone.getByRole('heading', { name: 'Next up', exact: true }).waitFor()
      if (relationship === 'player') {
        await phone.getByLabel('Player actions', { exact: true }).waitFor()
        await phone.getByText('Demo Training Ground', { exact: true }).waitFor()
        assert.equal(await phone.getByText('Demo Training Ground, Ring Road, Demo Town', { exact: true }).count(), 0)
      } else {
        await phone.getByLabel('Fan actions', { exact: true }).waitFor()
        await phone.getByText('Demo Stadium', { exact: true }).waitFor()
        assert.equal(await phone.getByText('Demo Stadium, Stadium Road, Demo Town', { exact: true }).count(), 0)
        assert.equal(await phone.getByText('Shared Tuesday training', { exact: true }).count(), 0)
        assert.equal(await phone.getByRole('button', { name: /Attendance|View stats|Polls|Invites/ }).count(), 0)
        assert.equal(await phone.evaluate(() => Object.keys(localStorage).some(key => key.startsWith('synthetic-preview.'))), false)
      }
      await phone.screenshot({ path: `${out}/${label}-${relationship}-home.png` })

      const holdRead = () => phone.evaluate(() => { window.finishRead = null; window.delayRead = true })
      const releaseRead = () => phone.evaluate(() => { window.delayRead = false; window.finishRead() })
      if (relationship === 'player') {
        await phone.waitForFunction(() => Object.keys(localStorage).some(key => key.startsWith('synthetic-matches.')))
        await holdRead()
        await phone.getByRole('button', { name: /Shared Saturday fixture/ }).click()
        assert.equal(await phone.getByRole('tab', { name: 'Matchday', exact: true }).getAttribute('aria-selected'), 'true')
        await phone.getByText('Next visitors', { exact: true }).waitFor()
        assert.equal(await phone.getByText('Loading match', { exact: true }).count(), 0, 'Home opens the saved selected fixture directly in Matchday')
        await phone.waitForFunction(() => typeof window.finishRead === 'function')
        await releaseRead()
        await phone.screenshot({ path: `${out}/${label}-player-home-fixture-matchday.png` })
        await tab('Home').click()
        await phone.getByText('Shared Tuesday training', { exact: true }).waitFor()
      }
      await holdRead()
      await tab('Calendar').click()
      await phone.getByRole('heading', { name: 'Calendar', exact: true }).waitFor()
      await phone.waitForFunction(() => typeof window.finishRead === 'function')
      assert.equal(await phone.getByText('Shared Tuesday training', { exact: true }).count(), 0)
      await releaseRead()
      await phone.getByText('Shared Tuesday training', { exact: true }).waitFor()
      await holdRead()
      await tab('Matchday').click()
      await phone.getByRole('heading', { name: 'Matchday', exact: true }).waitFor()
      await phone.waitForFunction(() => typeof window.finishRead === 'function')
      assert.equal(await phone.getByRole('button', { name: /Open Demo FC v Live visitors/ }).count(), relationship === 'player' ? 1 : 0)
      await releaseRead()
      await phone.getByRole('button', { name: /Open Demo FC v Live visitors/ }).waitFor()
      assert.equal(await phone.getByRole('button', { name: /Open Demo FC v Next visitors/ }).count(), relationship === 'player' ? 1 : 0)
      await phone.getByRole('button', { name: relationship === 'player' ? /^History/ : /^Results/ }).click()
      await phone.getByRole('button', { name: /Open Demo FC v Previous visitors/ }).waitFor()
      await tab('More').click()
      await phone.getByRole('button', { name: 'Feedback & Suggestions', exact: true }).waitFor()
      assert.equal(await phone.getByRole('button', { name: /^Invites/ }).count(), 0)
      assert.equal(await phone.getByRole('tab', { name: 'Chat' }).count(), 0)
      assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Phone layout stays within the viewport')
      assert.deepEqual(errors, [])
      await phone.screenshot({ path: `${out}/${label}-${relationship}-more.png` })
      if (relationship === 'player') {
        await holdRead()
        await tab('Calendar').click()
        await phone.getByText('Shared Tuesday training', { exact: true }).waitFor()
        await phone.waitForFunction(() => typeof window.finishRead === 'function')
        await phone.evaluate(() => {
          window.delayRead = false
          window.swapViewerAccount()
          window.responses.schedule.schedule[0].title = 'Second account training'
          window.finishRead()
        })
        await phone.getByRole('button', { name: 'Player account for Second account player', exact: true }).waitFor()
        await tab('Calendar').click()
        await phone.getByText('Second account training', { exact: true }).waitFor()
        assert.equal(await phone.getByText('Shared Tuesday training', { exact: true }).count(), 0, 'Old account data is fenced even when the synthetic connection ID is reused')
      }
      await phone.close()
    }
    console.log(`PASS ${label} ${engine.browserType().name()} phone profile: immediate shells, delayed refresh, account fence, navigation and role boundaries.`)
  }
} finally {
  if (iosBrowser !== browser) await iosBrowser.close()
  await browser.close()
}
