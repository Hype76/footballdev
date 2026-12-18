import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { assertRenderedTextContrast } from './helpers/rendered-text-contrast.mjs'

const root=process.cwd(),modules=path.join(root,'apps/coach-mobile/node_modules'),out='output/playwright/compact-match-invites'
await mkdir(out,{recursive:true})
const source=await readFile('apps/coach-mobile/src/CoachPhase31EScreens.js','utf8')
const appSource=(await readFile('apps/coach-mobile/App.js','utf8')).replace(/\r\n/g,'\n')
const scrollLifecycle=appSource.slice(appSource.indexOf('  const scrollContentToTop ='),appSource.indexOf('  const {\n    biometricAvailable',appSource.indexOf('  const scrollContentToTop =')))
const helpers=source.slice(source.indexOf('function phaseStyles('),source.indexOf('export function CoachPhase31EScreen'))
const inviteTile=source.slice(source.indexOf('function CoachInviteTile('),source.indexOf('async function readSavedMatchInvites('))
const domain=source.slice(source.indexOf('function InvitesDomain('))
const core=source.match(/import \{\s+COACH_PHASE_31E_BACKEND_DELTAS,[\s\S]*?from '..\/..\/mobile-core\/src\/coachPhase31ECore'/)[0].replace('../../mobile-core/src/coachPhase31ECore','./apps/mobile-core/src/coachPhase31ECore.js')
const names=['Brendan Templeton','Ethan Clarke','Finn Saunders','Freddie Norman','Freddy Davison','Jenson Bailey','Josh Allen','Joshua Mcgrory','Kaylan Thorley','Kyle De Dominicis','Lewis Gibbs','Louis Burton','Marcell Danner','Mason Wright','Salvador','Stanley Mcgaw','Thadeous Knight']
const entry=`import {boundCoachOfflineResource} from './apps/mobile-core/src/coachPhase31FCore.js';import {hasCompleteCoachAvailabilitySnapshot} from './apps/mobile-core/src/coachAvailabilityCache.js';import {canRespondToCoachInviteOnBehalf,getCoachInviteAvailabilityTargets,getCoachInviteAttendanceChoice,projectCoachInviteReceipt} from './apps/mobile-core/src/coachPhase31ECore.js';import {useMobileActivity} from './apps/mobile-core/src/MobileActivityContext.js';import {useCoachMatchInvites} from './apps/coach-mobile/src/useCoachMatchInvites.js';
import {useAttendanceUiGuard,useAttendanceOutbox} from './apps/mobile-core/src/useAttendanceOutbox.js';
import {attendanceTargetKey,hasUnsettledAttendanceChoice,withCoachAttendanceResponse} from './apps/mobile-core/src/attendanceOutboxCore.js';
const invalidateMobileResource=()=>{};
import {AttendancePendingRows} from './apps/mobile-core/src/AttendancePendingRows.js';
import React,{useState,useEffect,useMemo,useRef,useCallback,useLayoutEffect}from'react';import{createRoot}from'react-dom/client';import{View,Text,StyleSheet,Pressable,Modal,Alert,KeyboardAvoidingView,TextInput,Platform,ScrollView}from'react-native';import MaterialIcons from'@expo/vector-icons/MaterialIcons';import{CoachMatchInviteTable}from'./apps/coach-mobile/src/CoachMatchInviteTable.js';import{InviteStatusBadge}from'./apps/mobile-core/src/InviteStatusBadge.js';import{createMatchInvitesTheme}from'./apps/coach-mobile/src/coachThemeCore.js';import{createCoachScrollBounds}from'./apps/coach-mobile/src/coachScrollBounds.js';${core}
import {getMatchDayDisplayParts} from './src/lib/matchday-display.js';const getCoachInviteHistory=async()=>({firstEmailSentAt:'2026-09-10T17:46:00Z',emailSends:3,resendRequests:2,automaticCount:1,recentAutomatic:[{at:'2026-09-16T10:00:00Z',sent:1,queued:0,failed:0}],recentEmailSends:['2026-09-15T10:00:00Z'],recentResendRequests:[{at:'2026-09-17T07:09:00Z',queued:2,failed:0},{at:'2026-09-15T12:38:00Z',queued:2,failed:0}]});const commandStores=new Map();const commandScope=(user,context)=>JSON.stringify([user.id,context.id]);const readCoachAttendanceCommands=async(user,context)=>commandStores.get(commandScope(user,context))||[];const updateCoachAttendanceCommands=async(user,context,change)=>{const key=commandScope(user,context),next=change(commandStores.get(key)||[]);commandStores.set(key,next);return next};window.availabilityWrites=[];window.coachAttendanceWrites=[];const setCoachInviteAvailabilityOnBehalf=async(u,invite,status)=>{if(window.failAvailability)throw new Error('Synthetic save failed');if(window.holdAvailability)await new Promise(resolve=>{window.finishAvailability=resolve});window.availabilityWrites.push({id:invite.playerId,status});return{changed:true,responseStatus:status,respondedAt:'2099-09-03T12:00:00Z'}};const submitOwnTrainingCoachAttendance=async(u,attendance,status)=>{if(window.holdTrainingResponse)await new Promise(resolve=>{window.finishTrainingResponse=resolve});window.coachAttendanceWrites.push({id:attendance.id,status});return{changed:true,status,respondedAt:'2099-09-03T12:00:00Z'}};
import {formatFixtureDateTime} from './src/lib/calendar-datetime-integrity.js';
import {formatParentProductDateTime} from './apps/mobile-core/src/parentDateTimeCore.js';const config={isProduction:true};const getCoachFriendlyError=e=>e.message;window.sends=[];window.followups=[];window.previews=[];const previewCoachInviteResend=async(user,invite,options)=>{window.previews.push({playerId:invite.playerId,key:options.idempotencyKey});return {recipientCount:1,recipients:[{address:invite.playerId+'@example.invalid'}],renewalRequired:false,expectedRenewalRequests:[],alreadyCompleted:false}};let followUpKey=0;const createCoachFollowUpKey=()=>String(++followUpKey);const recordCoachInviteIntent=async(user,invite,action,options)=>{if(action==='follow_up')window.followups.push({playerId:invite.playerId,...options});else window.sends.push(invite.playerId);return{recipientCount:1}};Alert.alert=(title,message,buttons)=>window.alert={title,message,buttons};
const fixtureSnapshots=new Map();const readSavedMatchInvites=async(user,context)=>fixtureSnapshots.get(user.id+':'+context.id);const createMatchInviteSaver=(user,context,fixtureId)=>async snapshot=>{window.cacheWrites=(window.cacheWrites||0)+1;if(window.fixtureSaveFailure)throw Error('Synthetic save failed');fixtureSnapshots.set(user.id+':'+context.id,{fixtureId,rows:snapshot.rows,checkedAt:snapshot.checkedAt,availabilityCacheVersion:1})};
const getCoachMatchInvites=async(user,fixture,{onReady})=>{window.fixtureReads=(window.fixtureReads||0)+1;if(window.fixtureFailure)throw Error('Synthetic fixture read failed');if(window.fixtureDelay)await new Promise(resolve=>{window.finishFixtureRead=resolve});const found=(window.fixtureRows||window.liveInvites||window.rows||[]).filter(row=>row.eventId===fixture.id);onReady(found);if(window.fixturePreparationDelay)await new Promise(resolve=>{window.finishFixturePreparation=resolve});return window.fixtureEnrich?found.map(row=>({...row,attendancePreparation:{route:'coach_player_match',target:{eventId:row.eventId,playerId:row.playerId},baseline:{status:row.status,respondedAt:'2099-09-03',revision:0}}})):found};
${helpers}\n${inviteTile}
${domain}
const names=${JSON.stringify(names)};const match={id:'fixture-one',title:'FP TEST Club v POSSIBLE CUP MATCH',teamId:'team',status:'scheduled',matchDate:'2099-09-06',clubName:'FP TEST Club',homeAway:'away',opponent:'St Neots',kickoffTime:'10:45',venueName:'St Neots'};
const rows=names.map((playerName,i)=>({clubId:'club',teamId:'team',id:'invite-'+i,playerId:'player-'+i,playerName,kind:'match',eventId:match.id,status:[9,14,15].includes(i)?'awaiting':'available',deliveryState:'delivered',deliveryStatus:'delivered',sentAt:'2099-09-01',respondedAt:[9,14,15].includes(i)?'':'2099-09-02'}));
function App(){const[cacheVersion,setCacheVersion]=useState(undefined);window.cacheVersion=setCacheVersion;window.clearFixtureCopies=()=>fixtureSnapshots.clear();window.boundAvailability=value=>boundCoachOfflineResource('phase31e:invites',value);const[mode,setMode]=useState('dark'),[invites,setInvites]=useState(rows),[stale,setStale]=useState(false),[rank,setRank]=useState(50),[key,setKey]=useState(0),[notice,setNotice]=useState(''),[longList,setLongList]=useState(false),[activeRoute,setActiveRoute]=useState('more'),[contextId,setContextId]=useState('team-one');window.notice=setNotice;window.mode=setMode;window.invites=value=>{window.liveInvites=value;setInvites(value)};window.stale=setStale;window.rank=setRank;window.reset=()=>{setKey(k=>k+1);window.liveInvites=rows;setInvites(rows)};window.rows=rows;window.longList=setLongList;window.navigateAway=()=>setActiveRoute('home');window.returnToInvites=()=>setActiveRoute('more');window.switchContext=setContextId;
const moreRoute='invites',contentScrollRef=useRef(null),pendingScrollRestoreRef=useRef(null);const scrollBounds=useMemo(()=>createCoachScrollBounds(options=>contentScrollRef.current?.scrollTo(options)),[]);const activeContext={id:contextId},user={id:'coach-one',clubId:'club',activeTeamId:'team',roleRank:rank,isOfflineProfile:stale};${scrollLifecycle}
window.navigationCalls=window.navigationCalls||[];const extraMatches=longList?Array.from({length:18},(_,i)=>({...match,id:'earlier-'+i,opponent:'Earlier opponent '+i,matchDate:'2099-08-'+String(i+1).padStart(2,'0')})):[];
const palette=createMatchInvitesTheme({clubAccent:'#1d3f78'},mode).tokens;return <ScrollView ref={contentScrollRef} {...scrollBounds.handlers} testID="coach-content-scroll" scrollEventThrottle={16} style={{height:'100vh'}}><View dataSet={{mode,rank,stale:String(stale)}} style={{backgroundColor:palette.background,padding:8,minHeight:'100vh'}}>{notice?<Text style={{color:palette.textPrimary}}>{notice}</Text>:null}{activeRoute==='more'?<InvitesDomain context={activeContext} key={contextId+':'+key} data={{availabilityCacheVersion:cacheVersion,matches:[...extraMatches,match,{...match,id:'fixture-two',opponent:'Second opponent'}],match:invites,players:names.map((playerName,i)=>({id:'player-'+i,playerName,shirtNumber:String([4,1,7,10,9,22,27,98,11,27,5,8,15,3,18,20,6][i])})),training:rows.map((r,i)=>({...r,id:'training-'+i,kind:'training',eventId:'training-one',occurrenceDate:'2099-09-14',title:'Monday Training',status:i===0?'maybe':i===1?'unavailable':r.status})),trainingCoaches:[{id:'coach-attendance-one',clubId:'club',teamId:'team',eventId:'training-one',occurrenceDate:'2099-09-14',coachUserId:'coach-one',coachName:'Dave Miller',status:'available',respondedAt:'2099-09-01',notificationStatus:'sent',notificationSentAt:'2099-09-01'},{id:'coach-attendance-two',clubId:'club',teamId:'team',eventId:'training-one',occurrenceDate:'2099-09-14',coachUserId:'coach-two',coachName:'Jon Roberts',status:'pending',respondedAt:'',notificationStatus:'sent',notificationSentAt:'2099-09-01'},{id:'coach-attendance-three',clubId:'club',teamId:'team',eventId:'training-one',occurrenceDate:'2099-09-14',coachUserId:'coach-three',coachName:'Emily Carter',status:'unavailable',respondedAt:'2099-09-02',notificationStatus:'sent',notificationSentAt:'2099-09-01'}]}} palette={palette} styles={phaseStyles(palette)} user={user} stale={stale} load={async()=>{if(window.failTrainingRefresh)throw Error('Synthetic refresh failed')}} reloadHome={async()=>{if(window.failTrainingRefresh)throw Error('Home refresh failed')}} setNotice={setNotice} onCaptureScrollPosition={scrollBounds.getOffset} onRestoreScrollPosition={restoreContentScrollPosition} onNavigate={(route,target)=>window.navigationCalls.push({route,target})}/>:<Text>Another tab</Text>}</View></ScrollView>};createRoot(document.getElementById('root')).render(<App/>);`
const result=await build({stdin:{contents:entry,resolveDir:root,loader:'jsx'},bundle:true,write:false,jsx:'automatic',loader:{'.js':'jsx','.ttf':'dataurl'},platform:'browser',conditions:['browser'],mainFields:['browser','module','main'],nodePaths:[modules],resolveExtensions:['.web.tsx','.web.ts','.web.js','.tsx','.ts','.jsx','.js','.json'],alias:{react:path.join(modules,'react'),'react-dom':path.join(modules,'react-dom'),'react-native':path.join(modules,'react-native-web')},define:{'process.env.NODE_ENV':'"production"',__DEV__:'false',global:'globalThis'},banner:{js:'globalThis.process={env:{NODE_ENV:"production"}};'}})
await writeFile(`${out}/app.js`,result.outputFiles[0].text)
await writeFile(`${out}/index.html`,'<meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0"><div id="root"></div><script src="app.js"></script>')
const browser=await chromium.launch({headless:true})
try{
 const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 await page.setContent('<body style="margin:0"><div id="root"></div>');await page.addScriptTag({content:result.outputFiles[0].text})
 const fixtureCard=page.getByRole('button',{name:'Open availability for St Neots'})
 assert.match(await fixtureCard.innerText(),/Available 14.*Awaiting 3/s,'Collapsed fixture totals agree with the expanded player table')
 assert.match(await fixtureCard.innerText(),/St Neots v FP TEST Club/)
 assert.doesNotMatch(await fixtureCard.innerText(),/POSSIBLE CUP MATCH/)
 await page.evaluate(()=>window.stale(true))
 await page.getByText('Showing last saved fixture details. Connect and refresh to check for changes.').waitFor()
 assert.match(await fixtureCard.innerText(),/St Neots v FP TEST Club/)
 await fixtureCard.click()
 const expandedHeader=page.getByRole('button',{name:'Hide availability for St Neots'})
 assert.ok((await expandedHeader.boundingBox()).height>=44,'Expanded fixture retains a 44-pixel touch target')
 await page.getByText('Showing last saved fixture details. Connect and refresh to check for changes.').waitFor({state:'hidden'})
 await page.evaluate(()=>window.stale(false))
 const boxes=()=>page.getByRole('checkbox')
 await boxes().first().click()
 await page.getByRole('button',{name:'Mark unavailable',exact:true}).click()
 await page.getByRole('heading',{name:'Confirm unavailability',exact:true}).waitFor()
 await page.getByText(/It does not sign in as or impersonate the Parent or Player/).waitFor()
 assert.deepEqual(await page.evaluate(()=>window.availabilityWrites),[])
 await page.evaluate(()=>window.failAvailability=true)
 await page.getByRole('button',{name:'Confirm response',exact:true}).click()
 await page.getByText(/1 could not be saved and remain selected.*Synthetic save failed/).last().waitFor()
 await page.evaluate(()=>{window.failAvailability=false;window.holdAvailability=true})
 await page.getByRole('button',{name:'Mark unavailable',exact:true}).click()
 await page.getByRole('button',{name:'Confirm response',exact:true}).click()
 await page.getByRole('button',{name:'Confirm response',exact:true}).waitFor({state:'hidden'})
 await page.waitForFunction(()=>typeof window.finishAvailability==='function')
 assert.deepEqual(await page.evaluate(()=>window.availabilityWrites),[],'Confirmation closes before the response has saved')
 await page.evaluate(()=>{window.holdAvailability=false;window.finishAvailability()})
 await page.getByText('Recorded Unavailable for 1 player.',{exact:true}).waitFor()
 assert.deepEqual(await page.evaluate(()=>window.availabilityWrites),[{id:'player-0',status:'unavailable'}])
 await page.getByRole('checkbox',{name:/Brendan Templeton, Unavailable/}).waitFor()
 await page.getByRole('button',{name:'Refresh this fixture'}).click()
 await page.getByRole('checkbox',{name:/Brendan Templeton, Unavailable/}).waitFor()
 await page.evaluate(()=>window.reset())
 await fixtureCard.click()
 await page.evaluate(()=>{window.fixtureRows=window.rows.map((row,i)=>i===9?{...row,participationRemoved:true}:row)})
 await page.getByRole('button',{name:'Refresh this fixture'}).click()
 const removedPlayer=page.getByRole('checkbox',{name:/Kyle De Dominicis, Removed/})
 await removedPlayer.waitFor();await removedPlayer.click()
 await page.getByText(/This player was removed from this match/).waitFor()
 assert.equal(await page.getByRole('button',{name:'Mark unavailable',exact:true}).isEnabled(),false)
 assert.equal(await page.getByRole('button',{name:'Accept on behalf of player',exact:true}).isEnabled(),false)
 assert.equal(await page.getByRole('button',{name:'Resend 1 invite',exact:true}).isEnabled(),true)
 assert.equal(await page.getByRole('button',{name:'Send follow-up message',exact:true}).isEnabled(),false)
 assert.deepEqual(await page.evaluate(()=>window.sends),[])
 await removedPlayer.click()
 await page.evaluate(()=>{window.fixtureRows=null})
 await page.getByRole('button',{name:'Refresh this fixture'}).click()
 await page.getByRole('checkbox',{name:/Kyle De Dominicis, Awaiting/}).waitFor()
 await page.evaluate(()=>window.notice(''))
 assert.equal(await boxes().count(),17)
 assert.equal(await page.getByText('98',{exact:true}).count(),1,'Saved shirt numbers are displayed')
 await page.getByRole('button',{name:'Filter Available, 14 players'}).waitFor()
 await page.getByRole('button',{name:'Filter Awaiting, 3 players'}).click();assert.equal(await boxes().count(),3)
 await boxes().first().click();await page.getByText('1 Player selected.',{exact:true}).waitFor();await page.evaluate(()=>window.invites(window.rows.map(r=>r.playerId==='player-9'?{...r,status:'available'}:r)));await page.getByText('1 Player selected.',{exact:true}).waitFor({state:'hidden'});assert.equal(await boxes().count(),2,'An incoming response cannot leave a hidden player selected');await page.evaluate(()=>window.invites(window.rows));await page.getByRole('button',{name:'Filter Awaiting, 3 players'}).waitFor()
 await boxes().first().click();await page.getByText('1 Player selected.',{exact:true}).waitFor()
 await page.getByRole('button',{name:'Filter Available, 14 players'}).click();assert.equal(await boxes().count(),14)
 assert.equal(await page.getByText('1 Player selected.',{exact:true}).count(),0,'Filter changes clear hidden selections')
 await page.getByRole('button',{name:'Filter Unavailable, 0 players'}).click();await page.getByText('No players match this filter.').waitFor()
 await page.getByRole('button',{name:'All 17',exact:true}).click();assert.equal(await boxes().count(),17)
 await page.getByRole('button',{name:'Sort by player'}).click();assert.match(await boxes().first().getAttribute('aria-label'),/^Thadeous/)
 await page.getByRole('button',{name:'Sort by player'}).click();assert.match(await boxes().first().getAttribute('aria-label'),/^Brendan/)
 await page.getByRole('button',{name:'Sort by response'}).click();await page.getByRole('button',{name:'Sort by response'}).click();assert.match(await boxes().first().getAttribute('aria-label'),/^Kyle/);await page.getByRole('button',{name:'Sort by player'}).click()
 for(const mode of ['dark','light'])for(const width of [390,320]){
  await page.evaluate(mode=>window.mode(mode),mode);await page.locator(`[data-mode="${mode}"]`).waitFor();await page.setViewportSize({width,height:844})
  await assertRenderedTextContrast(page,`Compact invites ${mode} ${width}`)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  const height=await boxes().first().boundingBox();assert.ok(height.height<70,'Rows remain compact'); if(width===390) {const last=await boxes().last().boundingBox();const bottom=last.y+last.height;assert.ok(bottom<720,`All 17 players fit above the bottom navigation area (bottom: ${bottom})`)}
  await page.screenshot({path:`${out}/${mode}-${width}.png`,fullPage:true})
 }
 await page.getByRole('button',{name:'Kyle De Dominicis invitation details'}).click();await page.getByText('Sent: 10:09:2026 18:46',{exact:true}).waitFor();await page.getByText('Manual reminder 1: 15:09:2026 13:38 (requested)',{exact:true}).waitFor();await page.getByText('Automatic reminder 1: 16:09:2026 11:00 (sent)',{exact:true}).waitFor();await page.getByText('Manual reminder 2: 17:09:2026 08:09 (requested)',{exact:true}).waitFor();await page.waitForTimeout(400);await page.screenshot({path:'output/playwright/coach-invite-history-simple.png',fullPage:true});await page.getByRole('button',{name:'Close invitation details'}).click()
 assert.equal(await page.getByRole('button',{name:'Notify awaiting players'}).count(),0,'Notify is removed from the header')
 await page.getByRole('button',{name:'Filter Awaiting, 3 players'}).click()
 for(const box of await boxes().all()) await box.click()
 await page.getByRole('button',{name:'Resend 3 invites',exact:true}).click();await page.waitForFunction(()=>window.alert?.title==='Confirm invitation resend?');assert.equal(await page.evaluate(()=>window.previews.length),3);assert.match(await page.evaluate(()=>window.alert.message),/Queue 3 emails/);assert.equal(await page.evaluate(()=>window.sends.length),0)
 await page.evaluate(()=>window.alert.buttons[0].onPress?.());assert.equal(await page.evaluate(()=>window.sends.length),0)
 await page.getByRole('button',{name:'Resend 3 invites',exact:true}).click();await page.waitForFunction(()=>window.previews.length===6);await page.evaluate(()=>window.alert.buttons[1].onPress());await page.waitForFunction(()=>window.sends.length===3);assert.deepEqual(await page.evaluate(()=>window.sends),['player-9','player-14','player-15'])
 await page.getByRole('button',{name:'All 17',exact:true}).click()
 await page.evaluate(()=>window.stale(true));await page.locator('[role=checkbox][aria-disabled=true]').first().waitFor();assert.equal(await boxes().first().getAttribute('aria-disabled'),'true')
 await page.evaluate(()=>{window.stale(false);window.rank(20)});await page.locator('[role=checkbox]:not([aria-disabled=true])').first().waitFor()
 await page.getByRole('button',{name:'Filter Awaiting, 3 players'}).click();await boxes().first().click();assert.equal(await page.getByRole('button',{name:'Resend 1 invite',exact:true}).getAttribute('aria-disabled'),'true');await page.getByRole('button',{name:'All 17',exact:true}).click()
 await page.evaluate(()=>{window.invites(window.rows.map((r,i)=>i===0?{...r,status:'maybe'}:i===1?{...r,responseSource:'staff_on_behalf'}:r))})
 await page.getByRole('button',{name:'Filter Maybe, 1 players'}).click();assert.equal(await boxes().count(),1)
 await boxes().first().click();assert.equal(await page.getByRole('button',{name:'Resend 1 invite',exact:true}).getAttribute('aria-disabled'),'true')
 await page.getByRole('button',{name:'Send follow-up message',exact:true}).click()
 assert.ok((await page.locator('body').innerText()).includes('06 Sept'));assert.ok((await page.locator('body').innerText()).includes('10:45'));
 await page.getByRole('textbox',{name:'Follow-up message'}).fill('Please confirm for Saturday.')
 await page.getByRole('button',{name:'Send message',exact:true}).click()
 await page.waitForFunction(()=>window.followups.length===1)
 assert.equal(await page.evaluate(()=>window.followups[0].playerId),'player-0')
 assert.equal(await page.evaluate(()=>window.followups[0].message),'Please confirm for Saturday.')
 await page.getByText('Follow-up queued for 1 Player. Existing responses have not changed.',{exact:true}).waitFor()
 assert.equal(await boxes().count(),1)

 if(await page.getByRole('button',{name:'All 17',exact:true}).count())await page.getByRole('button',{name:'All 17',exact:true}).click();await page.getByRole('button',{name:'Ethan Clarke invitation details'}).click();await page.getByText('Sent: 10:09:2026 18:46',{exact:true}).waitFor();await page.getByText('Manual reminder 1: 15:09:2026 13:38 (requested)',{exact:true}).waitFor();await page.getByText('Automatic reminder 1: 16:09:2026 11:00 (sent)',{exact:true}).waitFor();await page.getByText('Manual reminder 2: 17:09:2026 08:09 (requested)',{exact:true}).waitFor();await page.getByRole('button',{name:'Close invitation details'}).click()
 await page.getByRole('button',{name:'All events',exact:true}).click();await page.getByRole('button',{name:'Open availability for Second opponent'}).click();await page.getByText('No availability requests have been sent for this fixture.').waitFor();assert.equal(await boxes().count(),0)
 await page.getByRole('button',{name:'All events',exact:true}).click();await page.getByRole('button',{name:'Open availability for Monday Training'}).click()
 await page.getByRole('heading',{name:'Training Invites'}).waitFor();assert.equal(await boxes().count(),17)
 await page.getByRole('heading',{name:'Coaches (3)'}).waitFor();await page.getByRole('heading',{name:'Players (17)'}).waitFor()
 await page.evaluate(()=>{window.holdTrainingResponse=true;window.failTrainingRefresh=true})
 await page.getByRole('button',{name:'Dave Miller attendance details'}).click()
 const notAttending=page.getByRole('button',{name:'Not attending',exact:true})
 await notAttending.click()
 await page.getByText('Saving your response...',{exact:true}).waitFor()
 assert.equal(await notAttending.isEnabled(),false)
 await page.evaluate(()=>{window.holdTrainingResponse=false;window.finishTrainingResponse()})
 await page.getByText('Your Training response is now Not attending.',{exact:true}).waitFor()
 await page.getByLabel(/Dave Miller, Not attending/).waitFor()
 assert.deepEqual(await page.evaluate(()=>window.coachAttendanceWrites),[{id:'coach-attendance-one',status:'unavailable'}])
 assert.equal(await page.getByRole('button',{name:'Open availability for St Neots'}).count(),0,'Only the chosen training session is shown')
 for(const [label,count] of [['Attending',12],['Awaiting',3],['Not attending',1],['Maybe',1]]) {
  await page.getByRole('button',{name:`Filter ${label}, ${count} players`}).click();assert.equal(await boxes().count(),count)
  await boxes().first().click();await page.getByText('1 Player selected.',{exact:true}).waitFor()
  await page.getByRole('button',{name:'All 17',exact:true}).click();assert.equal(await page.getByText('1 Player selected.',{exact:true}).count(),0)
 }
 for(const width of [390,320]) {await page.setViewportSize({width,height:844});await assertRenderedTextContrast(page,`Training ${width}`);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:`${out}/training-${width}.png`,fullPage:true})}
 await page.getByRole('button',{name:'All events',exact:true}).click();await page.getByRole('button',{name:'Open availability for St Neots'}).waitFor()
 await page.setViewportSize({width:390,height:844})
 await page.evaluate(()=>{window.rank(50);window.notice('');window.reset();window.longList(true)})
 const scroll=page.getByTestId('coach-content-scroll')
 await page.getByRole('button',{name:'Open availability for Earlier opponent 0',exact:true}).waitFor()
 assert.equal(await page.getByRole('button',{name:'Invitation actions',exact:true}).count(),0,'No empty menu is offered before choosing an event')
 await fixtureCard.scrollIntoViewIfNeeded()
 await page.waitForFunction(()=>document.querySelector('[data-testid="coach-content-scroll"]').scrollTop>1000)
 const previousOffset=await scroll.evaluate(element=>element.scrollTop)
 const previousCardTop=(await fixtureCard.boundingBox()).y
 await fixtureCard.click()
 await page.getByRole('button',{name:'Filter Awaiting, 3 players'}).waitFor()
 await page.waitForFunction(()=>document.querySelector('[data-testid="coach-content-scroll"]').scrollTop===0)
 await page.getByRole('button',{name:'Filter Awaiting, 3 players'}).click()
 await page.getByRole('button',{name:'Sort by player'}).click()
 assert.match(await boxes().first().getAttribute('aria-label'),/^Stanley/)
 await boxes().first().click()
 await page.getByRole('button',{name:'Invitation actions',exact:true}).click()
 const menu=page.getByLabel('Invitation actions menu',{exact:true})
 await menu.waitFor()
 const menuBox=await menu.boundingBox()
 assert.ok(menuBox.y>=40&&menuBox.y+menuBox.height<600,'The menu opens within the visible viewport above the player table')
 assert.equal(await boxes().count(),3,'Opening actions preserves the response filter')
 assert.match(await boxes().first().getAttribute('aria-label'),/^Stanley/,'Opening actions preserves player sorting')
 assert.equal(await page.getByText('1 Player selected.',{exact:true}).count(),1,'Opening actions preserves selection')
 await menu.getByRole('button',{name:'Open Match Day',exact:true}).click()
 assert.deepEqual(await page.evaluate(()=>window.navigationCalls.at(-1)),{route:'matchday',target:{fixtureId:'fixture-one'}})
 await menu.getByRole('button',{name:'Open Calendar',exact:true}).click()
 assert.deepEqual(await page.evaluate(()=>window.navigationCalls.at(-1)),{route:'calendar',target:{sourceId:'fixture-one',sourceType:'match_day',occurrenceDate:'2099-09-06'}})
 await page.screenshot({path:`${out}/visible-invitation-menu.png`})
 await menu.getByRole('button',{name:'Close actions',exact:true}).click()
 await page.getByRole('button',{name:'All events',exact:true}).click()
 await fixtureCard.waitFor()
 await page.waitForFunction(expected=>Math.abs(document.querySelector('[data-testid="coach-content-scroll"]').scrollTop-expected)<2,previousOffset)
 assert.ok(Math.abs((await fixtureCard.boundingBox()).y-previousCardTop)<2,'Back returns the chosen fixture to its previous position in the event list')
 await page.screenshot({path:`${out}/restored-event-list.png`})
 // Repeat the video journey to catch positions accidentally overwritten by detail scrolling.
 await fixtureCard.click()
 await page.getByRole('button',{name:'Invitation actions',exact:true}).click()
 await page.getByRole('button',{name:'Close actions',exact:true}).click()
 await page.getByRole('button',{name:'All events',exact:true}).click()
 await page.waitForFunction(expected=>Math.abs(document.querySelector('[data-testid="coach-content-scroll"]').scrollTop-expected)<2,previousOffset)
 await page.getByRole('button',{name:'Open availability for Second opponent',exact:true}).click()
 await page.getByRole('button',{name:'Invitation actions',exact:true}).click()
 await page.evaluate(()=>window.stale(true))
 await page.locator('[data-stale="true"]').waitFor()
 assert.equal(await page.getByRole('button',{name:'Choose 17 Team Players with no request',exact:true}).getAttribute('aria-disabled'),'true','Offline actions cannot create requests')
 await page.evaluate(()=>{window.stale(false);window.rank(10)})
 await page.locator('[data-rank="10"][data-stale="false"]').waitFor()
 assert.equal(await page.getByRole('button',{name:'Choose 17 Team Players with no request',exact:true}).getAttribute('aria-disabled'),'true','Request creation retains the staff role gate')
 await page.evaluate(()=>window.rank(50))
 await page.getByRole('button',{name:'Choose 17 Team Players with no request',exact:true}).click()
 const requestHeading=page.getByText('Create availability requests',{exact:true})
 await requestHeading.waitFor()
 assert.ok((await requestHeading.boundingBox()).y<400,'Request setup appears where the menu was opened, above the table')
 await page.getByRole('button',{name:'All events',exact:true}).click()
 await page.getByRole('button',{name:'Open availability for Monday Training',exact:true}).click()
 await page.getByRole('button',{name:'Invitation actions',exact:true}).click()
 await menu.waitFor()
 assert.equal(await menu.getByRole('button',{name:'Open Match Day',exact:true}).count(),0)
 await menu.getByRole('button',{name:'Open Calendar',exact:true}).click()
 assert.deepEqual(await page.evaluate(()=>window.navigationCalls.at(-1)),{route:'calendar',target:{sourceId:'training-one',sourceType:'calendar_event',occurrenceDate:'2099-09-14'}})
 await page.evaluate(()=>window.navigateAway())
 await page.getByText('Another tab',{exact:true}).waitFor()
 await page.evaluate(()=>window.returnToInvites())
 await page.getByRole('button',{name:'Open availability for Earlier opponent 0',exact:true}).waitFor()
 await page.waitForFunction(()=>document.querySelector('[data-testid="coach-content-scroll"]').scrollTop===0)
 await fixtureCard.click()
 await page.getByRole('button',{name:'Invitation actions',exact:true}).waitFor()
 await page.evaluate(()=>window.switchContext('team-two'))
 await page.getByRole('button',{name:'Open availability for Earlier opponent 0',exact:true}).waitFor()
 await page.waitForFunction(()=>document.querySelector('[data-testid="coach-content-scroll"]').scrollTop===0)
 assert.equal(await page.getByRole('button',{name:'Invitation actions',exact:true}).count(),0,'Context changes clear the selected event and previous list position')
 // Reproduce the reported 12-player saved snapshot with 17 complete current invitations.
 await page.evaluate(()=>{window.stale(false);window.fixtureFailure=false;window.fixtureRows=window.rows.map((row,i)=>({...row,status:i===7?'unavailable':'available'}));window.reset();window.invites(window.fixtureRows.filter((row,i)=>![1,4,10,14,16].includes(i)));window.longList(false)})
 await page.getByRole('button',{name:'Open availability for St Neots'}).click()
 await page.getByText(/Players checked/).waitFor()
 assert.equal(await boxes().count(),17,'Focused read replaces a cached 12-player roster')
 await page.getByRole('button',{name:'Filter Available, 16 players'}).waitFor()
 await page.getByRole('button',{name:'Filter Unavailable, 1 players'}).waitFor()
 for(let reopen=0;reopen<3;reopen++){
  await page.getByRole('button',{name:'All events',exact:true}).click()
  assert.match(await page.getByRole('button',{name:'Open availability for St Neots'}).innerText(),/Available 16.*Awaiting 0/s,'Returning to events preserves the checked fixture count')
  await page.getByRole('button',{name:'Open availability for St Neots'}).click()
  await page.getByText(/Players checked/).waitFor();assert.equal(await boxes().count(),17)
 }
 await page.evaluate(()=>{window.fixturePreparationDelay=true});await page.getByRole('button',{name:'Refresh this fixture'}).click();await page.getByText(/Players checked/).waitFor();assert.equal(await boxes().count(),17,'Roster publication does not wait for offline preparation');await page.evaluate(()=>{window.fixturePreparationDelay=false;window.finishFixturePreparation()})
 // Optional storage failure and genuine network failure preserve all loaded rows.
 // Duplicate requests must keep their transport winner before and after attendance enrichment.
 await page.evaluate(()=>{
  const other=window.fixtureRows.filter(row=>row.playerId!=='player-5');
  const current=window.fixtureRows.find(row=>row.playerId==='player-5');
  window.fixtureRows=[...other,{...current,id:'jenson-old',respondedAt:'2099-09-01',transportCanOfferLift:false},
   {...current,id:'jenson-current',respondedAt:'2099-09-02',transportCanOfferLift:true}];
  window.fixturePreparationDelay=true;
  window.fixtureEnrich=true;
  window.writesBeforePreparation=window.cacheWrites;
 });
 await page.getByRole('button',{name:'Refresh this fixture'}).click();await page.waitForFunction(()=>window.finishFixturePreparation);
 const jenson=()=>page.getByRole('checkbox',{name:/^Jenson Bailey,/});
 await jenson().getByLabel('Offering a lift',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.cacheWrites),await page.evaluate(()=>window.writesBeforePreparation),'The interim display does not create a second phone write')
 await page.evaluate(()=>{window.fixturePreparationDelay=false;window.finishFixturePreparation()});
 await page.getByText(/Players checked/).waitFor();
 await jenson().getByLabel('Offering a lift',{exact:true}).waitFor();
 assert.equal(await boxes().count(),17,'Enrichment cannot duplicate or drop players');
 await page.evaluate(()=>{window.fixtureRows=window.fixtureRows.map(row=>({...row,transportCanOfferLift:false}))});
 await page.getByRole('button',{name:'Refresh this fixture'}).click();
 await jenson().getByLabel('Offering a lift',{exact:true}).waitFor({state:'hidden'});
 await page.evaluate(()=>{window.fixtureEnrich=false;window.fixtureRows=window.fixtureRows.filter(row=>row.id!=='jenson-old')});
 await page.setViewportSize({width:320,height:844})
 await page.evaluate(()=>{window.fixtureSaveFailure=true});await page.getByRole('button',{name:'Refresh this fixture'}).click()
 await page.getByText('Offline copy unavailable. Retry saving.',{exact:true}).waitFor();assert.equal(await boxes().count(),17)
 const failedTable=await boxes().first().boundingBox(),readsBeforeRetry=await page.evaluate(()=>window.fixtureReads)
 await page.evaluate(()=>window.fixtureSaveFailure=false);await page.getByRole('button',{name:'Retry saving invitations on this phone'}).click()
 await page.getByText('Offline copy unavailable. Retry saving.',{exact:true}).waitFor({state:'hidden'})
 assert.equal(await page.evaluate(()=>window.fixtureReads),readsBeforeRetry,'A phone-copy retry does not refetch invitations')
 assert.deepEqual(await boxes().first().boundingBox(),failedTable,'Recovery does not move the invitation table')
 await page.evaluate(()=>window.fixtureFailure=true);await page.getByRole('button',{name:'Refresh this fixture'}).click()
 await page.getByText('Saved | check failed',{exact:true}).waitFor();assert.equal(await boxes().count(),17)
 // A valid smaller server roster must remove players rather than merge the old 17 back in.
 await page.evaluate(()=>{window.fixtureFailure=false;window.fixtureRows=window.fixtureRows.slice(0,12)});await page.getByRole('button',{name:'Refresh this fixture'}).click()
 await page.getByText(/Players checked/).waitFor();await page.waitForFunction(()=>document.querySelectorAll('[role=checkbox]').length===12)
 // A late response cannot leak into a different selected fixture or Team context.
 await page.evaluate(()=>{window.fixtureDelay=true});await page.getByRole('button',{name:'Refresh this fixture'}).click();await page.waitForFunction(()=>window.finishFixtureRead);await page.evaluate(()=>{window.oldFixtureRead=window.finishFixtureRead})
 await page.getByRole('button',{name:'All events',exact:true}).click();await page.getByRole('button',{name:'Open availability for Second opponent'}).click()
 await page.waitForFunction(()=>window.finishFixtureRead!==window.oldFixtureRead);await page.evaluate(()=>{window.fixtureDelay=false;window.finishFixtureRead()})
 await page.getByText(/Players checked/).waitFor();assert.equal(await boxes().count(),0,'Another fixture cannot inherit the previous roster');await page.evaluate(()=>window.oldFixtureRead());await page.waitForTimeout(50);await page.getByText(/Players checked/).waitFor();assert.equal(await boxes().count(),0,'Late old-fixture completion is ignored')
 await page.evaluate(()=>window.switchContext('new-team'));await page.getByRole('button',{name:'Refresh this fixture'}).waitFor({state:'detached'});assert.equal(await page.getByRole('button',{name:'Refresh this fixture'}).count(),0)
 // Legacy truncated phone snapshots must never present partial totals as complete.
 await page.evaluate(()=>{window.reset();window.clearFixtureCopies();window.stale(true);window.cacheVersion(0);window.fixtureFailure=true;window.invites(window.rows.slice(0,8))})
 const legacyFixture=page.getByRole('button',{name:'Open availability for St Neots',exact:true})
 await legacyFixture.waitFor()
 assert.match(await legacyFixture.innerText(),/Saved totals need refreshing/)
 assert.doesNotMatch(await legacyFixture.innerText(),/Available \d/)
 await legacyFixture.click()
 await page.getByText('Connect to refresh complete player availability.',{exact:true}).waitFor()
 assert.equal(await boxes().count(),0,'An unverified partial player roster is not shown as a complete table')
 await page.evaluate(()=>{window.stale(false);window.fixtureFailure=false;window.fixtureRows=window.rows})
 await page.getByText(/Players checked/).waitFor()
 assert.equal(await boxes().count(),17,'A fresh focused read replaces an untrusted legacy roster')
 await page.getByRole('button',{name:'All events',exact:true}).click()
 assert.match(await page.getByRole('button',{name:'Open availability for St Neots',exact:true}).innerText(),/Available 14.*Awaiting 3/s,'Returning to the legacy list keeps complete focused counts')
 // Reproduce the video pattern through the actual cache compactor, then return repeatedly offline.
 await page.evaluate(()=>{
  const target=Array.from({length:20},(_,i)=>({...window.rows[i%window.rows.length],id:'target-'+i,playerId:'target-player-'+i,eventId:'fixture-one',status:i<12?'available':i<15?'unavailable':i<19?'awaiting':'maybe'}));
  const filler=Array.from({length:348},(_,i)=>({...window.rows[0],id:'other-'+i,eventId:'other-event-'+(i%19),playerId:'other-player-'+i}));
  const saved=JSON.parse(JSON.stringify(window.boundAvailability({match:[...filler.slice(0,170),...target.slice(0,10),...filler.slice(170),...target.slice(10),...target.slice(0,12)],training:[],calendar:[]})));
  window.stale(true);window.invites(saved.match);window.cacheVersion(saved.availabilityCacheVersion);
 });
 await page.getByRole('button',{name:'Open availability for St Neots',exact:true}).getByText('Available 12',{exact:true}).waitFor()
 for(let reopen=0;reopen<3;reopen++){
  await page.getByRole('button',{name:'Open availability for St Neots',exact:true}).waitFor()
  assert.match(await page.getByRole('button',{name:'Open availability for St Neots',exact:true}).innerText(),/Available 12.*Awaiting 4/s,'Complete cached counts survive repeated app returns')
  await page.evaluate(()=>window.navigateAway());await page.getByText('Another tab',{exact:true}).waitFor();await page.evaluate(()=>window.returnToInvites());
 }
 await page.screenshot({path:out+'/complete-cached-counts.png',fullPage:true})
 assert.deepEqual(errors,[])
 console.log('PASS: compact Match table filters/counts, sorting and permissions; visible contextual actions, exact fixture/calendar targets, request setup, repeated Back scroll restoration, route/context resets, light/dark contrast, 320/390px and no console errors.')
}finally{await browser.close()}
