import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { build } from 'esbuild'
import { chromium, webkit } from 'playwright'

const rootDir = process.cwd()
const modules = path.join(rootDir, 'apps/coach-mobile/node_modules')
const reportBetaTest = process.argv.includes('--report-beta-only')
const reportPlatform = process.argv.includes('--ios') ? 'ios' : 'android'
const dataSource = await readFile('apps/mobile-core/src/coachMatchDayData.js', 'utf8')
const appSource = await readFile('apps/coach-mobile/App.js', 'utf8')
const tabTarget = appSource.match(/const navigateFromTab[\s\S]+?(const target = route === 'matchday'[^\r\n]+)/)?.[1]
assert.ok(tabTarget, 'Use the Coach App tab target in the browser host')
const names = [...dataSource.matchAll(/export (?:async )?function (\w+)/g)].map(match => match[1])
const entry = `
  import React from 'react'; import {createRoot} from 'react-dom/client'; import {View,Alert,ScrollView} from 'react-native';
  const originalAlert=Alert.alert;window.squadConfirmation=null;
  Alert.alert=(title,message,buttons,...rest)=>{if(title==='Send squad notifications'){window.squadConfirmation={message,send:buttons.find(button=>button.text==='Send')?.onPress};return}return originalAlert?.(title,message,buttons,...rest)};
  import {CoachMatchDayScreen} from './apps/coach-mobile/src/CoachMatchDayScreen.js';
  import {useCoachMatchDayBackgroundSync} from './apps/coach-mobile/src/useCoachMatchDayBackgroundSync.js';
  import {createCoachTheme} from './apps/coach-mobile/src/coachThemeCore.js';
  const base = {id:'fixture',clubId:'club',teamId:'team',teamName:'FP TEST',opponent:'Visitors',updatedAt:new Date(Date.now()-300000).toISOString(),
    status:'live',currentMatchPhase:'first_half',timerStatus:'running',timerStartedAt:new Date(Date.now()-300000).toISOString(),timerElapsedSeconds:0,
    homeAway:'away',homeScore:0,awayScore:0,matchDurationMinutes:70,clockMode:'fixed',events:[],squadDecisions:[],isToday:true,hasPresentationState:true,
    eventParticipants:[{id:'scorer-1',teamId:'team',playerName:'FP TEST'},{id:'scorer-2',teamId:'team',playerName:'FP TEST Second'}]};
  window.server=JSON.parse(localStorage.getItem('server')||JSON.stringify(base));
  window.publicationCalls=[];window.pdfCalls=[];
  window.publication={remaining:2,status:window.server.publicationHistorical?'historical':'new',version:1,text:'AI match report from recorded fixture events.',closing:0,admin:true,age:'u15',policy:{mode:'first',locked:false,club:'first',age:false,teamHidden:false}};
  if(window.fixtureScrollTest) {
    window.scrollFixtures=Array.from({length:18},(_,index)=>({...base,id:'fixture-'+index,teamName:'U17 Performance Lab',opponent:'Lab opponent '+index,status:'scheduled',currentMatchPhase:'not_started',timerStatus:'not_started',matchDate:'2099-09-'+String(index+10),isToday:false}));
  }
  if(window.volunteerRefreshTest) {
    window.server={...window.server,status:'scheduled',currentMatchPhase:'not_started',timerStatus:'not_started',
      eligibleParents:[{parentLinkId:'eligible-parent',recipientName:'Parent Example',playerName:'Sample Player'}]};
    localStorage.setItem('resources',JSON.stringify({resources:{matchDayList:[window.server],matchDayDetail:window.server,matchDayPlayers:[]}}));
  }
  if(window.kickoffTest) {
    window.server={...base,status:'scheduled',currentMatchPhase:'pre_match',timerStatus:'not_started',timerStartedAt:null};
  }
  localStorage.setItem('server',JSON.stringify(window.server));
  window.online=localStorage.getItem('offline')!=='1'; window.listeners=[]; window.calls=[];
  window.setSignal=value=>{window.online=value;localStorage.setItem('offline',value?'0':'1');window.listeners.forEach(fn=>fn({isConnected:value,isInternetReachable:value}));};
  window.readJournal=()=>JSON.parse(localStorage.getItem('journal')||'null');
  const user={id:'user',activeTeamId:'team'},context={id:'context',clubId:'club',teamId:'team',role:'coach',roleRank:30,paymentAccess:{canMutate:true}};
  const contexts=[context];
  window.navigations=[];window.lineupRequests=0;window.resetRequests=0;
  window.matchDayReads={list:0,detail:0,players:0,offline:0};
  if(window.startListOnly)localStorage.setItem('resources',JSON.stringify({resources:{matchDayList:[window.server],matchDayPlayers:[],matchDayDetail:null}}));
  if(window.formationRosterTest) {
    window.server={...window.server,status:'scheduled',currentMatchPhase:'not_started',timerStatus:'not_started'};
    localStorage.setItem('resources',JSON.stringify({resources:{
      matchDayPlayers:[{id:'saved-player',playerName:'Saved team player'}],
      matchDayDetail:window.formationCachedDetailTest ? window.server : undefined,
    }}));
    localStorage.setItem('journal',JSON.stringify({baseMatch:window.server,pending:[],verifiedAt:new Date().toISOString()}));
  }
  function App(){const [mode,setMode]=React.useState('dark');window.setMode=setMode;const [show,setShow]=React.useState(!window.fixtureScrollTest);const [target,setTarget]=React.useState(window.tabResumeTest?{fromMatchDayTab:true,requestId:'initial-tab'}:(window.startListOnly||window.performanceTest||window.fixtureScrollTest)?null:JSON.parse(localStorage.getItem('entryTarget')||'null')||{fixtureId:'fixture',requestId:'one'});window.leaveMatch=()=>setShow(false);
    const tabPress=React.useRef(0);
    const viewport=React.useRef(null);
    const renderViewport=(children,{viewportKey,initialOffset})=><ScrollView key={viewportKey} ref={viewport} testID="fixture-scroll" onLayout={()=>{if(initialOffset)viewport.current?.scrollTo({y:initialOffset,animated:false})}} style={{height:640}}>{children}</ScrollView>;
    const openFromHome=id=>{setTarget({fixtureId:id,requestId:'home-'+(++tabPress.current)});setShow(true)};
    window.openMatchDayTab=()=>{const route='matchday'; ${tabTarget}; setTarget({...target,requestId:'tab-'+(++tabPress.current)});setShow(true)};
    window.openFromHome=openFromHome;
    useCoachMatchDayBackgroundSync({user,contexts,enabled:!show});
    return show?<View style={{padding:16,backgroundColor:createCoachTheme({mode,context:{clubAccent:'#1d4079'}}).tokens.background,minHeight:'100vh'}}><CoachMatchDayScreen user={user} context={context} palette={createCoachTheme({mode,context:{clubAccent:'#1d4079'}}).tokens}
      matchDayTarget={target} onMatchDayTargetHandled={id=>setTarget(current=>current?.requestId===id?null:current)} onNavigate={(route,target)=>{window.navigations.push({route,target});setShow(false)}}
      onRequestScrollTop={()=>{window.topRequests=(window.topRequests||0)+1}}
      onRequestScrollTo={y=>{window.reportTarget=y;viewport.current?.scrollTo({y,animated:false})}}
      renderMatchDayViewport={window.fixtureScrollTest || ${reportBetaTest} ? renderViewport : undefined} onCaptureScrollPosition={()=>viewport.current?.getScrollableNode()?.scrollTop||0}/></View>:<div>Home</div>;}
  createRoot(document.getElementById('root')).render(<App/>);
`
const implemented = new Set(['requestCoachPublication','resetCoachMatchDayStart','createCoachMatchDayCommandId','getCoachMatchDayList','getCoachMatchDayDetail','getCoachMatchDayRevision','normalizeCoachMatchDay','selectCoachMatchDayVolunteer','syncCoachMatchDayCommand','setCoachMatchDaySquadDecision','setCoachMatchDaySquadDecisions','notifyCoachMatchDaySquadDecisions','runCoachMatchDayTimerAction','endCoachMatchDayWithoutShootoutResult','saveCoachMatchDayFinalReport','saveCoachConcludedMatchEvent'])
const dataMock = `
  export const publicationBeta=${reportBetaTest};
  export async function requestCoachPublication(match,action,fields={}) {
    window.publicationCalls.push({matchId:match.id,action,fields});
    const report=window.publication;
    if(action==='edit'){report.text=fields.text;report.edited=true}
    if(action==='regenerate'){report.suggestion={text:window.previewText||'A new social draft, ready to review.'};report.remaining--}
    if(action==='accept'){report.text=report.suggestion.text;report.edited=false;delete report.suggestion}
    if(action==='discard')delete report.suggestion;
    if(action==='generate' && fields.comments==='Not enough')return {status:'clarify',commentIssue:'Please describe one football detail.',testUntil:fields.testUntil,testSaved:true};
    if(action==='generate')report.status='ready';
    const testUntil=new Date(Date.now()+86400000).toISOString();
    if(report.status!=='ready')return {status:report.status,testUntil};
    report.testUntil=testUntil;
    if(action==='privacy')report.policy.mode=fields.hidden?'hidden':'first';
    if(action==='rule')report.policy.club=fields.setting;
    if(!['inspect','share'].includes(action))report.version++;
    return {...JSON.parse(JSON.stringify(report)),testSaved:['generate','regenerate'].includes(action)};
  }
  import {projectMatchDayCommand} from './apps/mobile-core/src/matchDayOutboxCore.js';
  export const createCoachMatchDayCommandId=()=>crypto.randomUUID();
  export const normalizeCoachMatchDay=value=>value;
  export async function resetCoachMatchDayStart(_user, match) {
    if (match.events.length) throw new Error('Match already has events')
    window.resetRequests++;
    window.server={...window.server,status:'scheduled',currentMatchPhase:'pre_match',timerStatus:'not_started',timerElapsedSeconds:0,timerStartedAt:null};
    localStorage.setItem('server',JSON.stringify(window.server));return window.server;
  }
  const requireSignal=()=>{if(!window.online){window.failedRefresh=(window.failedRefresh||0)+1;throw new Error('Waiting for a connection.');}};
  export async function getCoachMatchDayList(){window.matchDayReads.list++;requireSignal();if(window.formationCachedDetailTest)throw new Error('Fixture list could not refresh');if(window.startListOnly)await new Promise(resolve=>window.finishList=resolve);return window.scrollFixtures||[window.server]}
  export async function getCoachMatchDayDetail(_user,id){window.matchDayReads.detail++;window.detailStarted=true;requireSignal();await new Promise(resolve=>setTimeout(resolve,50));if(window.detailDelay)await new Promise(resolve=>window.finishDetail=resolve);if(window.detailFailure)throw new Error(window.detailFailureMessage||'Could not connect');return window.scrollFixtures?.find(fixture=>fixture.id===id)||window.server}
  export async function getCoachMatchDayRevision(_user,id){requireSignal();window.revisionReads=(window.revisionReads||0)+1;if(window.detailFailure)throw new Error(window.detailFailureMessage||'Could not connect');return (window.scrollFixtures?.find(fixture=>fixture.id===id)||window.server).updatedAt}
  export async function selectCoachMatchDayVolunteer(user,match,parent,role,selected) {
    requireSignal()
    window.volunteerSelection={fixture:match.id,parent:parent.directParentLinkId,role,selected}
    if(window.holdVolunteer) await new Promise(resolve=>window.finishVolunteer=resolve)
    window.server={...window.server,roleAssignments:[{id:'assignment',parentLinkId:parent.directParentLinkId,recipientName:parent.recipientName,role}]}
    return window.server
  }
  export async function runCoachMatchDayTimerAction(user,match,action){
    if(window.endControlsTest && ['normal_time_complete','full_time','start_penalties'].includes(action)){
      window.timerCalls=[...(window.timerCalls||[]),action];
      const phase=action==='normal_time_complete'?'normal_time_complete':action==='start_penalties'?'penalties':'full_time';
      window.server={...window.server,currentMatchPhase:phase,status:phase==='full_time'?'full_time':phase,timerStatus:phase==='full_time'?'full_time':'paused',updatedAt:new Date().toISOString()};
      localStorage.setItem('server',JSON.stringify(window.server));return window.server;
    }
    if(action!=='conclude') throw new Error('Unexpected timer action: '+action);
    window.concludeCalls=(window.concludeCalls||0)+1;
    if(window.concludeFailure==='rejected') throw new Error('Conclusion rejected');
    window.server={...window.server,concludedAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
    localStorage.setItem('server',JSON.stringify(window.server));
    if(window.concludeFailure==='response-lost') throw new Error('Conclusion response lost');
    if(window.concludeFailure==='response-lost-and-refresh-failed'){window.detailFailure=true;throw new Error('Conclusion response lost');}
    return window.server;
  }
  export async function endCoachMatchDayWithoutShootoutResult(){
    window.shootoutExitCalls=(window.shootoutExitCalls||0)+1;
    window.server={...window.server,currentMatchPhase:'full_time',status:'full_time',timerStatus:'full_time',shootoutWinner:null,updatedAt:new Date().toISOString()};
    localStorage.setItem('server',JSON.stringify(window.server));return window.server;
  }
  export async function saveCoachMatchDayFinalReport(user,match,notes){window.server={...window.server,updatedAt:new Date().toISOString(),finalReport:{staffNotes:notes,updatedAt:new Date().toISOString()}};localStorage.setItem('server',JSON.stringify(window.server));return window.server;}
  export async function saveCoachConcludedMatchEvent(user,match,change){
    window.correction=change;
    const prior=window.server.events.find(event=>event.id===change.eventId);
    const event={...prior,...change.details,id:change.eventId||change.changeId,requestId:change.changeId,eventStatus:change.operation==='void'?'voided':prior?'corrected':'active'};
    window.server={...window.server,updatedAt:new Date().toISOString(),events:[...window.server.events.filter(item=>item.id!==event.id),event]};
    return window.server;
  }
  export async function setCoachMatchDaySquadDecision(user,match,id,decision){await new Promise(resolve=>setTimeout(resolve,30));window.server={...window.server,squadDecisions:[...window.server.squadDecisions.filter(row=>row.playerId!==id),{playerId:id,status:decision,decisionRevision:id+'-revision',decidedAt:'now'}]};return window.server;}
  export async function setCoachMatchDaySquadDecisions(user,match,choices){window.squadSaveCalls=(window.squadSaveCalls||0)+1;for(const {player,decision} of choices) await setCoachMatchDaySquadDecision(user,match,player.id,decision);return window.server;}
  export async function notifyCoachMatchDaySquadDecisions(user,match,choices){window.squadNotifyCalls=(window.squadNotifyCalls||0)+1;return choices.map(p=>({playerId:p.id,revision:p.decisionRevision,sent:true}));}
  export async function syncCoachMatchDayCommand(user,command){
    requireSignal();window.calls.push(command.id); if(localStorage.getItem('conflict')==='1') throw Object.assign(new Error('Match changed on another device'),{code:'40001'});
    if(window.holdKickoff && command.payload.action==='start') await new Promise(resolve=>window.finishKickoff=resolve);
    if(command.id==='rejected-goal') throw Object.assign(new Error('Choose a linked scorer or explicitly choose Other.'),{code:'P0001'});
    if(command.kind==='event' && command.payload.eventType==='substitution' && command.payload.playerName==='Paul') throw Object.assign(new Error('Choose one eligible Match Player from this fixture Team.'),{code:'22023'});
    const accepted=JSON.parse(localStorage.getItem('accepted')||'{}');
    if(!accepted[command.id]){window.server=projectMatchDayCommand(window.server,command);window.server.updatedAt=new Date().toISOString();accepted[command.id]=window.server;
      localStorage.setItem('accepted',JSON.stringify(accepted));localStorage.setItem('server',JSON.stringify(window.server));}
    if(window.loseResponse){window.loseResponse=false;throw new Error('Response lost');}
    return accepted[command.id];
  }
  ${names.filter(name=>!implemented.has(name)).map(name=>`export async function ${name}(){throw new Error('Unexpected call: ${name}')}`).join('\n')}
`
const mocks = [
  ...(reportBetaTest ? [[/coachMatchReportPdf$/, `export const supportsCoachMatchReportPdf=()=>true;export async function exportCoachMatchReportPdf(match,options){window.pdfCalls.push({id:match.id,mode:options.mode,notes:match.finalReport?.staffNotes,current:options.isCurrent()});return options.mode==='save'?'saved':'shared'}`]] : []),
  [/^\.\/supabase$/, `export const supabase={storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:''}})})}}`],
  [/mobileKitImageStorage$/, `export const mobileKitImageStorage={resolve:async uri=>uri}`],
  [/coachFormationBoardData$/, `export const getCoachFormationBoardSummaries=async()=>[];export const getCoachFormationBoard=async()=>null;export const deleteCoachFormationBoard=async()=>{throw new Error('No saved boards in this fixture')}`],
  // Kit rendering and permissions have their own browser and database checks.
  [/ClubKitDisplay(?:\.js)?$/, 'export const ClubKitDisplay=()=>null;'],
  [/coachMatchMinutesData$/, `
    export async function readCoachMatchLineup(){window.lineupRequests++;return JSON.parse(localStorage.getItem('minutesLineup')||'null')}
    export async function readCoachMatchLineupPlayers(){return [{id:'squad-a',name:'Squad Alex'},{id:'squad-b',name:'Squad Bailey'}]}
    export async function saveCoachStartingLineup(user,match,ids){const lineup={player_ids:ids,submitted_at:'2026-12-07T14:00:00Z'};localStorage.setItem('minutesLineup',JSON.stringify(lineup));return lineup}
    export async function readCoachReportMinutes(){return null}
  `],
  [/coachSquadTemplateData$/, 'export const createCoachSquadTemplateStore=()=>async()=>[];'],
  [/coachMatchDayData(?:\.js)?$/, dataMock],
  [/coachPlayersData$/, `export async function getCoachPlayerList(){window.matchDayReads.players++;if(window.performanceTest||window.volunteerRefreshTest||window.formationRosterTest)await new Promise(resolve=>window.finishPlayers=resolve);return [{id:'squad-a',playerName:'Squad Alex'},{id:'squad-b',playerName:'Squad Bailey'}]}`],
  [/\/offline$/, `export async function readCoachOfflineResources(){window.matchDayReads.offline++;if(window.formationCachedDetailTest)await new Promise(resolve=>setTimeout(resolve,150));return JSON.parse(localStorage.getItem('resources')||'null')}
    export function captureCoachMatchDayArchiveGuard(){return ()=>{}}
    export function peekCoachMatchDayOutbox(){return window.readJournal()}
    export async function saveCoachOfflineResources(user,context,resources){localStorage.setItem('resources',JSON.stringify({resources}));}
    export async function readCoachMatchDayOutbox(){if(window.formationCachedDetailTest||window.performanceTest&&window.delayJournal)await new Promise(resolve=>window.finishJournal=resolve);return window.readJournal()}
    export async function getPendingCoachMatchDays(){return window.readJournal()?.pending.length?[{contextId:'context',matchId:'fixture'}]:[]}
    export async function updateCoachMatchDayOutbox(user,context,match,change){if(window.failJournalWrites) throw new Error('Device storage is unavailable');if(window.holdJournalWrite)await new Promise(resolve=>window.finishJournalWrite=resolve);const value=change(window.readJournal());if(value && localStorage.getItem('unprepared')==='1')value.verifiedAt='2000-01-01T00:00:00.000Z';localStorage.setItem('journal',JSON.stringify(value));return value;}`],
  [/\/config$/, 'export const getMobileRuntimeConfig=()=>({isProduction:true,isUsable:true});'],
  [/BrandLoader$/, 'export const BrandLoader=()=>null;'],
  [/CoachFormationBoard$/, `export const CoachFormationBoard=({hasScopedRoster,localMatchDraft,onBack,players,stale})=>window.formationRosterTest
    ? <div><output data-testid="formation-entry">{JSON.stringify({hasScopedRoster,localMatchDraft,playerIds:players.map(player=>player.id),stale})}</output><button onClick={onBack}>Close test formation</button></div>
    : null;`],
  [/CoachFixtureForm$/, `export const CoachFixtureForm=({changesBlocked,match,onCancel,onUpdated})=>match
    ? <div><p>Editing fixture {match.id}</p><button onClick={onCancel}>Cancel fixture edit</button><button onClick={()=>onUpdated({...match,matchDate:'2099-09-20'})}>Save fixture edit</button><button onClick={()=>onUpdated({...match,matchDate:'2099-09-20',notificationNotice:'Notification requested for 2 parent contacts.'})}>Notify and save fixture edit</button></div>
    : <div><button disabled={changesBlocked}>Save new fixture</button><button onClick={onCancel}>Cancel new fixture</button></div>;`],
  [/CoachGuestScorer$/, 'export const CoachGuestScorer=()=>null;'],
  [/LiveMatchFollowAction(?:\.js)?$/, 'export const LiveMatchFollowAction=()=>null;'],
  [/^expo-keep-awake$/, 'export const isAvailableAsync=async()=>false;export const activateKeepAwakeAsync=async()=>{};export const deactivateKeepAwake=async()=>{};'],
  [/^react-native$/, `export * from 'rn-web';import {Platform as WebPlatform} from 'rn-web';export const Platform={...WebPlatform,OS:window.fixturePlatform||WebPlatform.OS};const listeners=new Set();export const AppState={currentState:'active',addEventListener(_name,listener){listeners.add(listener);return {remove:()=>listeners.delete(listener)}}};window.setCoachAppState=state=>{AppState.currentState=state;listeners.forEach(listener=>listener(state))};`],
]
const result = await build({ stdin: { contents: entry, resolveDir: rootDir, loader: 'jsx' }, bundle: true, write: false, jsx: 'automatic', loader: {'.js':'jsx','.ttf':'dataurl','.png':'dataurl'}, platform:'browser',conditions:['browser'],mainFields:['browser','module','main'],nodePaths:[modules],resolveExtensions:['.web.tsx','.web.ts','.web.js','.tsx','.ts','.jsx','.js','.json'], banner:{js:'globalThis.process={env:{NODE_ENV:"production"}};'},
  alias:{'rn-web':path.join(modules,'react-native-web'),react:path.join(modules,'react'),'react-dom':path.join(modules,'react-dom')},
  define:{'process.env.NODE_ENV':'"production"',__DEV__:'false',global:'globalThis'},
  plugins:[{name:'synthetic-transport-and-storage',setup(builder){
    for(const [index,[filter]] of mocks.entries()) builder.onResolve({filter},()=>({path:String(index),namespace:'mock'}));
    builder.onLoad({filter:/.*/,namespace:'mock'},args=>({contents:mocks[Number(args.path)][1],loader:'jsx',resolveDir:rootDir}));
  }}] })
const browser = await (process.argv.includes('--fixture-scroll-webkit') || process.argv.includes('--webkit') ? webkit : chromium).launch({headless:true})
function interceptLiveFixturePolls(calendarEditOnly = false) {
  if (calendarEditOnly && !localStorage.getItem('entryTarget')?.includes('edit-fixture')) return
  const start = window.setInterval.bind(window)
  const cancel = window.clearInterval.bind(window)
  const polls = new Map()
  window.setInterval = (callback, interval, ...args) => {
    if (interval !== 15000 && !(window.kickoffTest && interval === 5000)) return start(callback, interval, ...args)
    const timer = start(() => {}, interval)
    polls.set(timer, () => callback(...args))
    return timer
  }
  window.clearInterval = timer => { polls.delete(timer); cancel(timer) }
  window.pollActiveMatch = () => [...polls.values()].forEach(poll => poll())
}
try {
  const page = await browser.newPage({viewport:{width:390,height:844}})
  if (reportBetaTest) await page.addInitScript(platform => { window.fixturePlatform = platform }, reportPlatform)
  if (process.argv.includes('--slow-cpu')) {
    const cpu = await page.context().newCDPSession(page)
    await cpu.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  }
  const errors=[];page.on('pageerror',error=>{errors.push(error.message);console.error(error.message)})
  await page.route('http://localhost:9876/**',route=>route.fulfill({contentType:'text/html',body:'<html style="scrollbar-gutter:stable"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div></body></html>'}))
  const formationCachedDetail = process.argv.includes('--formation-cached-detail-only')
  const formationRoster = formationCachedDetail || process.argv.includes('--formation-roster-only')
  const mount = async()=>{await page.goto('http://localhost:9876/');if(process.argv.includes('--layout-only'))await page.evaluate(()=>window.startListOnly=true);if(process.argv.includes('--performance-only'))await page.evaluate(()=>window.performanceTest=true);if(formationRoster)await page.evaluate(cached=>{window.formationRosterTest=true;window.detailDelay=true;window.formationCachedDetailTest=cached},formationCachedDetail);if(process.argv.includes('--volunteers-only'))await page.evaluate(()=>{window.volunteerRefreshTest=true;window.detailDelay=true});if(process.argv.includes('--denial-only'))await page.evaluate(()=>{if(localStorage.getItem('denyFixture')==='1'){window.detailFailure=true;window.detailFailureMessage='permission denied'}});await page.addScriptTag({content:result.outputFiles[0].text})}
  const verifyTabList = async () => {
    await page.goto('http://localhost:9876/')
    await page.evaluate(() => {
      localStorage.clear()
      window.tabResumeTest = true
      const fixture = { id:'fixture', clubId:'club', teamId:'team', teamName:'FP TEST', opponent:'Visitors',
        homeAway:'away', status:'scheduled', currentMatchPhase:'not_started', timerStatus:'not_started',
        matchDate:'2099-09-19', matchDurationMinutes:70, clockMode:'fixed', events:[], squadDecisions:[] }
      localStorage.setItem('server', JSON.stringify(fixture))
      localStorage.setItem('resources', JSON.stringify({ resources:{ matchDayList:[fixture], matchDayDetail:fixture, matchDayPlayers:[] } }))
    })
    await page.addScriptTag({ content:result.outputFiles[0].text })
    const upcoming = page.getByRole('button',{name:'Upcoming',exact:true})
    const back = page.getByRole('button',{name:'Back to fixtures',exact:true})
    const row = page.getByLabel('Visitors versus FP TEST')
    await row.waitFor()
    assert.equal(await upcoming.getAttribute('aria-selected'),'true')
    assert.equal(await back.count(),0,'A previous session snapshot must not open by itself')
    const listRequests = await page.evaluate(() => window.matchDayReads.list)
    await row.click()
    await back.waitFor()
    assert.equal(await row.isVisible(),false,'The fixture list stays hidden while viewing a fixture')
    assert.equal(await upcoming.count(),0,'The fixture list controls are hidden from accessibility navigation')
    await back.click()
    await row.waitFor()
    assert.equal(await page.evaluate(() => window.matchDayReads.list),listRequests,'Returning to fixtures reuses the loaded list')
    await page.evaluate(()=>window.openFromHome('fixture'))
    await back.waitFor()
    await page.evaluate(()=>window.leaveMatch())
    await page.getByText('Home',{exact:true}).waitFor()
    const detailReads = await page.evaluate(()=>window.matchDayReads.detail)
    await page.evaluate(()=>{
      window.flashedDetail=false
      window.watchTabEntry=new MutationObserver(()=>{
        if(document.getElementById('root').textContent.includes('Back to fixtures'))window.flashedDetail=true
      })
      window.watchTabEntry.observe(document.getElementById('root'),{childList:true,subtree:true})
      window.openMatchDayTab()
    })
    await upcoming.waitFor()
    await row.waitFor()
    assert.equal(await upcoming.getAttribute('aria-selected'),'true')
    assert.deepEqual(await page.evaluate(()=>{window.watchTabEntry.disconnect();return [window.flashedDetail,window.matchDayReads.detail]}),[false,detailReads])
    await row.click()
    await back.waitFor()
    await page.evaluate(()=>window.openMatchDayTab())
    await row.waitFor()
    assert.equal(await back.count(),0,'Reselecting the tab returns to the list from an open fixture')
    assert.deepEqual(errors,[])
    console.log('PASS Match Day tab shows Upcoming without flashing or requesting old detail, and explicit fixture links still open.')
  }
  const verifyFixtureScroll = async () => {
    await page.goto('http://localhost:9876/')
    await page.evaluate(()=>{window.fixtureScrollTest=true})
    await page.addScriptTag({content:result.outputFiles[0].text})
    await page.waitForFunction(()=>typeof window.openMatchDayTab==='function')
    const scroll = page.getByTestId('fixture-scroll')
    const back = page.getByRole('button',{name:'Back to fixtures',exact:true})
    const watchFirstDetail = () => page.evaluate(() => {
      window.firstDetailOffset = null
      const observer = new MutationObserver(() => {
        const viewport = document.querySelector('[data-testid="fixture-scroll"]')
        if (!viewport?.textContent.includes('Back to fixtures')) return
        window.firstDetailOffset = viewport.scrollTop
        observer.disconnect()
      })
      observer.observe(document.getElementById('root'), {childList:true,subtree:true})
    })
    await page.evaluate(()=>window.openMatchDayTab())
    const laterRow = page.getByLabel('Lab opponent 12 versus U17 Performance Lab')
    await laterRow.scrollIntoViewIfNeeded()
    const offset = await scroll.evaluate(node=>node.scrollTop)
    assert.ok(offset > 300, 'The fixture list must actually be scrolled before opening a match')
    const reads = await page.evaluate(()=>window.matchDayReads.list)
    await watchFirstDetail()
    await laterRow.click()
    await back.waitFor()
    assert.equal(await page.evaluate(()=>window.firstDetailOffset),0,'First visible fixture frame starts at the top')
    await back.click()
    await page.waitForFunction(y=>Math.abs(document.querySelector('[data-testid="fixture-scroll"]').scrollTop-y)<2,offset)
    assert.equal(await page.evaluate(()=>window.matchDayReads.list),reads,'Returning preserves the list data')
    await page.evaluate(()=>window.leaveMatch())
    await page.getByText('Home',{exact:true}).waitFor()
    await watchFirstDetail()
    await page.evaluate(()=>window.openFromHome('fixture-3'))
    await back.waitFor()
    assert.equal(await page.evaluate(()=>window.firstDetailOffset),0,'Home fixture opens at the top on its first frame')
    assert.deepEqual(errors,[])
    console.log('PASS U17 Performance Lab fixture scroll from Home and Match Day, including list restoration.')
  }
  if(reportBetaTest) {
    await mount()
    await page.waitForFunction(()=>window.readJournal()?.baseMatch?.id==='fixture')
    await page.evaluate(()=>{
      const fixture={...window.server,status:'full_time',currentMatchPhase:'full_time',timerStatus:'full_time',timerStartedAt:null,concludedAt:'',homeScore:1,awayScore:2,finalReport:{staffNotes:'Original coach notes',updatedAt:'2026-12-14T09:00:00Z'},updatedAt:new Date().toISOString()}
      localStorage.clear();localStorage.setItem('server',JSON.stringify(fixture))
    })
    await mount()
    const previousTop = await page.evaluate(()=>window.topRequests)
    await page.getByRole('button',{name:'Match report',exact:true}).click()
    await page.waitForFunction(()=>window.reportTarget>0)
    assert.equal(await page.evaluate(()=>window.topRequests),previousTop)
    const staffReport=page.getByTestId('coach-match-report')
    await staffReport.waitFor()
    await page.waitForFunction(()=>document.querySelector('[data-testid="fixture-scroll"]').scrollTop>0)
    const position = await page.getByTestId('fixture-scroll').evaluate(element=>({
      offset: element.querySelector('[data-testid="coach-match-report"]').getBoundingClientRect().top - element.getBoundingClientRect().top,
      available: element.scrollHeight - element.clientHeight - element.scrollTop,
      height: element.clientHeight, target:window.reportTarget, top:element.scrollTop,
    }))
    assert.ok(position.offset >= -4 && position.offset < position.height/4 &&
      (position.offset < 20 || position.available < 2), 'Report should align near the top or reach the end of the page '+JSON.stringify(position))
    await page.getByText('Conclude the match above to prepare the social report.',{exact:true}).waitFor()
    assert.equal(await page.evaluate(()=>window.publicationCalls.length),0)
    assert.equal(await page.getByLabel('Coach notes',{exact:true}).inputValue(),'Original coach notes')
    await page.getByLabel('Coach notes',{exact:true}).fill('Coach notes remain editable with report beta enabled.')
    await page.getByRole('button',{name:'Save final report',exact:true}).click()
    await page.getByRole('button',{name:'Confirm',exact:true}).click()
    await page.waitForFunction(()=>window.server.finalReport?.staffNotes==='Coach notes remain editable with report beta enabled.')
    await page.getByRole('button',{name:'Confirm',exact:true}).waitFor({state:'hidden'})
    if(reportPlatform==='android') {
      await staffReport.getByRole('button',{name:'Save PDF',exact:true}).click()
      await page.waitForFunction(()=>window.pdfCalls.some(call=>call.mode==='save'))
      await staffReport.getByRole('button',{name:'Share PDF',exact:true}).click()
    } else {
      assert.equal(await staffReport.getByRole('button',{name:'Save PDF',exact:true}).count(),0)
      await staffReport.getByRole('button',{name:'Save or share PDF',exact:true}).click()
    }
    await page.waitForFunction(()=>window.pdfCalls.some(call=>call.mode==='share'))
    assert.deepEqual(await page.evaluate(()=>window.pdfCalls.map(call=>[call.mode,call.current,call.notes])),(reportPlatform==='android'?['save','share']:['share']).map(mode=>[mode,true,'Coach notes remain editable with report beta enabled.']))
    await page.getByRole('button',{name:'Conclude match',exact:true}).click()
    await page.getByRole('button',{name:'Confirm',exact:true}).click()
    await page.getByText('Match concluded',{exact:true}).waitFor()
    const intake = page.getByLabel('Social media report comments',{exact:true})
    await intake.waitFor()
    assert.ok(await page.evaluate(()=>window.publicationCalls.every(call=>call.action==='inspect')))
    await page.getByText(/Private beta test\. We’ll keep/).waitFor()
    await intake.fill('a'.repeat(8001))
    assert.equal((await intake.inputValue()).length,8001)
    await page.getByText(/Remove 1 characters?/).waitFor()
    assert.equal(await page.getByRole('button',{name:'Create social report',exact:true}).isDisabled(),true)
    await intake.fill('Not enough')
    await page.getByRole('button',{name:'Create social report',exact:true}).click()
    await page.getByText('Please describe one football detail.').waitFor()
    await page.getByText(/Test comments recorded/).waitFor()
    assert.equal(await intake.inputValue(),'Not enough')
    const coachReport='Our high press made a difference. '.repeat(25)+'The final pass opened up the right wing.'
    await intake.fill(coachReport)
    await page.getByRole('button',{name:'Create social report',exact:true}).click()
    await page.getByText('AI match report from recorded fixture events.',{exact:true}).waitFor()
    assert.deepEqual(await page.evaluate(()=>window.publicationCalls.filter(c=>c.action==='generate').map(c=>c.fields.comments)),['Not enough',coachReport])
    await page.getByText(/Private beta test recorded/).waitFor()
    assert.ok(await page.evaluate(()=>window.publicationCalls.filter(c=>c.action==='generate').every(c=>c.fields.testPreview && c.fields.testUntil)))
    const socialHeading=page.getByText('Social match report · Beta',{exact:true})
    assert.ok((await socialHeading.boundingBox()).y>(await staffReport.boundingBox()).y,'Social report follows the staff report inside the report section')
    await page.getByRole('button',{name:'Edit report',exact:true}).click()
    await page.getByLabel('Edit social report',{exact:true}).fill('Edited social report for this normal fixture.')
    await page.getByRole('button',{name:'Save edits',exact:true}).click()
    await page.getByText('Edited social report for this normal fixture.',{exact:true}).waitFor()
    const tap = name=>page.getByRole('button',{name,exact:true}).click()
    await tap('Regenerate')
    await intake.fill('Credit to our opponents, who played well.')
    await tap('Cancel')
    assert.equal(await page.evaluate(()=>window.publicationCalls.some(call=>call.action==='regenerate')),false)
    for (const choice of ['Keep current draft','Use new draft']) {
      const paragraph='Alex set up Blake for our opener in the 40th minute, then got on the scoresheet after the break. Casey and Drew each provided an assist.'
      const preview='Moorland 3-0 Westfield\nU14 | Sunday 30 August 2026 | Friendly\n\nWe played at a high tempo throughout the match.\n\n'+paragraph
      await page.evaluate(value=>window.previewText=value,choice==='Keep current draft'?preview:'')
      await tap('Regenerate')
      await intake.fill('Our opponents were the better team.')
      await tap('Create new draft')
      await page.getByText('Suggested draft',{exact:true}).waitFor()
      if(choice==='Keep current draft'){
        await page.setViewportSize({width:320,height:740})
        const last=page.getByText(paragraph,{exact:true})
        await last.scrollIntoViewIfNeeded()
        const fits=await last.evaluate(el=>{
          const bounds=el.getBoundingClientRect()
          const r=document.createRange()
          r.selectNodeContents(el)
          const end=r.getClientRects()[r.getClientRects().length-1]
          return end.bottom<=bounds.bottom+1 && end.right<=bounds.right+1 && el.scrollHeight<=el.clientHeight+1
        })
        assert.ok(fits,'The last word of the last paragraph is fully visible at 320 px')
        await page.setViewportSize({width:390,height:844})
      }
      await page.getByText('Edited social report for this normal fixture.',{exact:true}).waitFor()
      assert.equal(await page.getByRole('button',{name:'Share',exact:true}).count(),0)
      await tap(choice)
      await page.getByText(choice==='Use new draft'?'New social draft saved.':'Original draft kept.',{exact:true}).waitFor()
    }
    assert.equal(await page.getByRole('button',{name:'Regenerate',exact:true}).count(),0)
    assert.equal(await page.evaluate(()=>window.publication.text),'A new social draft, ready to review.')
    assert.equal(await page.evaluate(()=>window.publicationCalls.filter(call=>call.action==='regenerate').length),2)
    assert.equal(await page.getByLabel('Coach notes',{exact:true}).inputValue(),'Coach notes remain editable with report beta enabled.')
    const privacy=page.getByRole('checkbox',{name:'Hide scores and player names from published reports',exact:true})
    await privacy.click()
    await page.waitForFunction(()=>window.publication.policy.mode==='hidden')
    await page.getByRole('button',{name:'Change closing line',exact:true}).waitFor()
    await privacy.click()
    await page.getByRole('button',{name:'Edit report',exact:true}).waitFor()
    await page.getByRole('button',{name:'Club publication settings',exact:true}).click()
    await page.getByRole('button',{name:'Full names',exact:true}).click()
    await page.waitForFunction(()=>window.publication.policy.club==='full')
    assert.ok(await page.evaluate(()=>window.publicationCalls.some(call=>call.action==='edit')&&window.publicationCalls.some(call=>call.action==='privacy')&&window.publicationCalls.some(call=>call.action==='rule')))
    for(const mode of ['light','dark']) {
      await page.evaluate(value=>window.setMode(value),mode)
      await page.setViewportSize({width:320,height:844})
      await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth,null,{timeout:2000})
    }
    await page.getByRole('button',{name:'Overview',exact:true}).click()
    assert.equal(await socialHeading.count(),0,'Social controls stay inside Report')
    await page.getByRole('button',{name:'Match report',exact:true}).click()
    await socialHeading.waitFor()
    // Opening a fixture never starts or requests a paid generation.
    await page.evaluate(()=>{
      const previous={...window.server,matchDate:'2026-09-01',publicationHistorical:true,updatedAt:new Date().toISOString()}
      localStorage.clear();localStorage.setItem('server',JSON.stringify(previous))
    })
    await mount()
    await page.getByRole('button',{name:'Match report',exact:true}).waitFor()
    assert.equal(await page.evaluate(()=>window.publicationCalls.length),0)
    assert.equal(await socialHeading.count(),0)
    await page.getByRole('button',{name:'Match report',exact:true}).click()
    await page.getByRole('button',{name:'Create social report',exact:true}).click()
    await page.getByText('AI match report from recorded fixture events.',{exact:true}).waitFor()
    assert.ok(await page.getByLabel('Coach notes',{exact:true}).isEditable())
    await page.evaluate(()=>{
      document.addEventListener('copy',()=>{window.copied=window.getSelection().toString()})
      Object.defineProperty(navigator,'share',{value:async ({text})=>{window.shared=text}})
    })
    await page.getByRole('button',{name:'Copy to Clipboard',exact:true}).click()
    await page.getByText('Copied to clipboard.',{exact:true}).waitFor()
    await page.getByRole('button',{name:'Share',exact:true}).click()
    await page.waitForFunction(()=>window.copied===window.publication.text && window.shared===window.publication.text)
    assert.equal(await page.getByRole('button',{name:/Share image|Share report|Share text/}).count(),0)
    assert.equal(await page.evaluate(()=>window.publicationCalls.some(c=>['png','pdf'].includes(c.action))),false)
    assert.deepEqual(errors,[])
    console.log('PASS normal fixture reports with beta enabled on '+reportPlatform+': direct access, staff PDF actions, coach notes, AI/social editing, privacy, explicit generation, comment intake, clipboard, sharing, report focus, past reports and light/dark phone layout.')
  } else if(process.argv.includes('--fixture-scroll-only') || process.argv.includes('--fixture-scroll-webkit')) {
    await verifyFixtureScroll()
  } else if(process.argv.includes('--live-refresh-budget')) {
    await page.addInitScript(interceptLiveFixturePolls)
    await mount()
    await page.waitForFunction(() => {
      const saved = JSON.parse(localStorage.getItem('resources') || 'null')
      return window.readJournal()?.baseMatch?.id === 'fixture' && saved?.resources?.matchDayDetail?.id === 'fixture'
    })
    const baseline = await page.evaluate(() => {
      const reads = { ...window.matchDayReads }
      window.server = { ...window.server, homeScore: 2, updatedAt: new Date().toISOString() }
      window.pollActiveMatch()
      return reads
    })
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('resources') || 'null')?.resources?.matchDayDetail?.homeScore === 2)
    const reads = await page.evaluate(() => ({ ...window.matchDayReads }))
    const delta = Object.fromEntries(Object.keys(reads).map(key => [key, reads[key] - baseline[key]]))
    console.log('Live fixture poll requests:', JSON.stringify(delta))
    assert.deepEqual(delta, { list:0, detail:1, players:0, offline:0 })
    await page.evaluate(() => {
      window.detailFailure = true
      window.detailFailureMessage = 'permission denied'
      window.pollActiveMatch()
    })
    await page.getByRole('heading', { name: 'Game Day', exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Reset match start', exact: true }).count(), 0)
    assert.deepEqual(errors, [])
  } else if(process.argv.includes('--minutes-and-reset-only')) {
    await page.goto('http://localhost:9876/')
  } else if(process.argv.includes('--tab-list-only') || process.argv.includes('--tab-resume-only')) {
    await verifyTabList()
  } else {
  await mount()
  if(formationRoster) {
    await page.waitForFunction(()=>Boolean(window.finishDetail && window.finishPlayers))
    if(formationCachedDetail) await page.waitForFunction(()=>Boolean(window.finishJournal))
    await page.getByRole('button',{name:'Formation',exact:true}).click()
    const entry=page.getByTestId('formation-entry')
    await entry.waitFor()
    assert.deepEqual(JSON.parse(await entry.innerText()),{hasScopedRoster:true,localMatchDraft:true,playerIds:['saved-player'],stale:true})
    await page.getByRole('button',{name:'Close test formation',exact:true}).click()
    await page.getByRole('button',{name:'Back to fixtures',exact:true}).waitFor()
    assert.deepEqual(errors,[])
    console.log(formationCachedDetail
      ? 'PASS Match Day opens saved fixture detail after list failure while the committed journal read is pending.'
      : 'PASS Match Day opens the scoped committed fixture and saved roster while online fixture and roster requests are pending.')
  } else if(process.argv.includes('--kickoff-only')) {
    await page.addInitScript(interceptLiveFixturePolls)
    const startFixture = async () => {
      await page.goto('http://localhost:9876/')
      await page.evaluate(() => { localStorage.clear(); window.kickoffTest=true })
      await page.addScriptTag({content:result.outputFiles[0].text})
      await page.waitForFunction(()=>window.readJournal()?.baseMatch?.id==='fixture')
      await page.getByRole('button',{name:'Live',exact:true}).click()
      await page.getByRole('button',{name:'Start match',exact:true}).waitFor()
    }
    await startFixture()
    await page.evaluate(()=>{window.holdKickoff=true;window.holdJournalWrite=true})
    await page.getByRole('button',{name:'Start match',exact:true}).click()
    await page.getByRole('button',{name:'Start match',exact:true}).last().click()
    await page.getByRole('button',{name:'Starting...',exact:true}).waitFor()
    await page.waitForFunction(()=>Boolean(window.finishKickoff))
    assert.equal(await page.evaluate(()=>window.calls.length),1)
    assert.deepEqual(await page.evaluate(()=>window.readJournal().pending),[])
    await page.evaluate(()=>window.finishKickoff())
    await page.getByText('Match timer',{exact:true}).waitFor()
    assert.equal(await page.getByRole('button',{name:'Start match',exact:true}).count(),0)
    await page.evaluate(()=>{window.holdJournalWrite=false;window.finishJournalWrite?.()})
    await startFixture()
    await page.evaluate(()=>{
      window.setCoachAppState('background')
      window.server={...window.server,status:'live',currentMatchPhase:'first_half',timerStatus:'running',
        timerStartedAt:new Date().toISOString(),updatedAt:new Date().toISOString(),homeScore:1,awayScore:1}
      window.setCoachAppState('active')
    })
    await page.getByText('Match timer',{exact:true}).waitFor()
    await page.getByText('1 - 1',{exact:true}).first().waitFor()
    assert.equal(await page.evaluate(()=>window.calls.length),0)
    assert.deepEqual(errors,[])
    console.log('PASS Coach confirms kickoff ahead of blocked archive writes and picks up the Parent clock and score on a quick app return.')
  } else if(process.argv.includes('--goal-save-only')) {
    const goal = page.getByRole('button', { name: 'Goal', exact: true })
    const recordGoal = page.getByRole('button', { name: 'Record goal', exact: true })
    await goal.waitFor()
    await page.evaluate(() => { window.holdJournalWrite = true })
    await goal.click()
    await page.getByLabel('Scorer', { exact: true }).fill('FP TEST')
    await recordGoal.click()
    await page.getByText('0 - 1', { exact: true }).first().waitFor({ timeout: 3500 })
    await recordGoal.waitFor({ state: 'hidden' })
    assert.equal(await page.evaluate(() => window.calls.length), 1)
    await page.evaluate(() => {
      window.holdJournalWrite = false
      window.finishJournalWrite?.()
      window.loseResponse = true
    })
    await goal.click()
    await page.getByLabel('Scorer', { exact: true }).fill('FP TEST Second')
    await recordGoal.click()
    await page.getByText('0 - 2', { exact: true }).first().waitFor()
    await page.waitForFunction(() => window.readJournal()?.pending.length === 0 && window.calls.length === 3)
    const result = await page.evaluate(() => ({ calls: window.calls, score: window.server.awayScore, events: window.server.events }))
    assert.notEqual(result.calls[0], result.calls[1])
    assert.equal(result.calls[1], result.calls[2])
    assert.equal(result.score, 2)
    assert.equal(result.events.length, 2)
    assert.deepEqual(errors, [])
    console.log('PASS Coach goal receipt updates the score with archive writes blocked and a lost response does not create an extra goal.')
  } else if(process.argv.includes('--volunteers-only')) {
    await page.getByRole('button',{name:'Volunteers',exact:true}).click()
    const choose=page.getByText('Choose another parent',{exact:true}).first().locator('..')
    assert.equal(await choose.isDisabled(),true,'Cached fixture must not enable volunteer changes')
    await page.waitForFunction(()=>Boolean(window.finishDetail && window.finishPlayers))
    await page.evaluate(()=>window.finishDetail())
    await choose.click({timeout:5000})
    await page.evaluate(()=>window.holdVolunteer=true)
    await page.getByRole('button',{name:'Select Parent Example (Sample)',exact:true}).click()
    await page.getByText('Assigning...',{exact:true}).waitFor()
    assert.deepEqual(await page.evaluate(()=>window.volunteerSelection),{fixture:'fixture',parent:'eligible-parent',role:'scorer',selected:true})
    await page.evaluate(()=>window.finishVolunteer())
    await page.getByRole('button',{name:'Remove assignment',exact:true}).waitFor()
    assert.deepEqual(errors,[])
    console.log('PASS Coach volunteers wait for an authorised fixture, show progress, and confirm while the separate roster refresh is still loading.')
  } else if(process.argv.includes('--performance-only')) {
    await page.waitForFunction(()=>Boolean(window.finishPlayers))
    await page.getByText(/Visitors/).first().waitFor()
    const create=page.getByRole('button',{name:'Create match',exact:true})
    await create.click()
    const save=page.getByRole('button',{name:'Save new fixture',exact:true})
    assert.equal(await save.isDisabled(),true,'Starting a draft must not enable saving before the roster loads')
    await page.evaluate(()=>window.finishPlayers())
    await save.click()
    await page.getByRole('button',{name:'Cancel new fixture',exact:true}).click()
    await page.evaluate(()=>{window.delayJournal=true;window.detailDelay=true})
    await page.getByText(/Visitors/).first().click()
    await page.waitForFunction(()=>Boolean(window.finishJournal))
    await page.waitForFunction(()=>Boolean(window.finishDetail))
    await page.getByRole('button',{name:'Back to fixtures',exact:true}).waitFor()
    assert.equal(await page.getByRole('button',{name:'Reset match start',exact:true}).count(),0)
    await page.evaluate(()=>{window.finishJournal();window.finishDetail()})
    assert.deepEqual(errors,[])
    console.log('PASS the read-only fixture appears before its detail or storage completes; draft creation also remains available before the roster.')
  } else if(process.argv.includes('--layout-only')) {
    await page.waitForFunction(()=>Boolean(window.finishList))
    const create=page.getByRole('button',{name:'Create match',exact:true})
    assert.equal(await create.isVisible(),true)
    assert.equal(await create.isEnabled(),true)
    const filter=page.getByRole('button',{name:'Today and live',exact:true})
    const before=await filter.boundingBox()
    await page.evaluate(()=>window.finishList())
    await page.waitForFunction(()=>!document.querySelector('[aria-label="Create match"]').disabled)
    assert.equal(await create.isEnabled(),true)
    assert.equal((await filter.boundingBox()).y,before.y,'Refreshing cached fixtures must not move their filters')
    assert.deepEqual(errors,[])
    console.log('PASS authorised Create match stays available and in place during cached fixture refresh.')
  } else {
  await page.waitForFunction(()=>window.readJournal()?.baseMatch?.id==='fixture')
  if(process.argv.includes('--denial-only')) {
    await page.evaluate(()=>localStorage.setItem('denyFixture','1'))
    await mount()
    await page.getByText(/permission denied/i).first().waitFor({timeout:10000})
    assert.equal(await page.getByText(/Visitors/).count(),0,'Permission denial must hide cached and projected fixture information')
    assert.deepEqual(errors,[])
    console.log('PASS: Match Day permission denial clears cached and outbox-projected fixture details')
  } else if(process.argv.includes('--rejected-goal-only')) {
    for (const finishQueued of [true, false]) {
      await page.evaluate(queued => {
        localStorage.clear()
        const base = { ...window.server, status:'second_half', currentMatchPhase:'second_half', timerStatus:'running', conclusionRule:'normal_time',
          updatedAt:new Date(Date.now()-300000).toISOString(), concludedAt:'', homeScore:0, awayScore:0, events:[] }
        const time = (seconds) => new Date(Date.parse(base.updatedAt)+seconds*1000).toISOString()
        const pending = [
          { id:'rejected-goal', matchId:'fixture', kind:'event', capturedAt:time(60), expectedUpdatedAt:base.updatedAt, previousCommandId:null,
            payload:{eventType:'goal', teamSide:'opponent', isOwnGoal:true, minute:34, stoppageMinute:2, participantRosterVersion:1} },
          { id:'later-goal', matchId:'fixture', kind:'event', capturedAt:time(120), expectedUpdatedAt:null, previousCommandId:'rejected-goal',
            payload:{eventType:'goal',teamSide:'opponent',minute:42,participantRosterVersion:1} },
        ]
        if (queued) pending.push({ id:'queued-ft',matchId:'fixture',kind:'timer',capturedAt:time(180),expectedUpdatedAt:null,previousCommandId:'later-goal',payload:{action:'full_time'} })
        localStorage.setItem('server',JSON.stringify(base))
        localStorage.setItem('journal',JSON.stringify({baseMatch:base,verifiedAt:new Date().toISOString(),pending,error:'Choose a linked scorer or explicitly choose Other.',errorCode:'P0001',errorCommandId:'rejected-goal'}))
      }, finishQueued)
      await mount()
      if (!finishQueued) await page.getByRole('button', {name:'Review saved actions',exact:true}).last().click()
      await page.getByRole('button', {name:'Correct saved goal',exact:true}).click()
      await page.getByRole('button', {name:'Other',exact:true}).first().click()
      await page.getByLabel('Other scorer name',{exact:true}).fill('Match-only scorer')
      await page.getByRole('button', {name:'Save correction and sync',exact:true}).click()
      await page.waitForFunction(() => window.readJournal()?.pending.length === 0)
      if (finishQueued) {
        await page.waitForFunction(() => window.server.status === 'full_time')
      } else {
        await page.getByRole('button', {name:'Return to Game Mode',exact:true}).click()
        await page.getByRole('button', {name:'Full time',exact:true}).click()
        await page.getByRole('button', {name:'Confirm',exact:true}).click()
        await page.waitForFunction(() => window.server.status === 'full_time')
      }
      const result = await page.evaluate(() => ({score:window.server.homeScore,events:window.server.events, calls:window.calls}))
      assert.equal(result.score,2)
      assert.deepEqual(result.events.map(event => event.minute),[34,42])
      assert.equal(result.events[0].stoppageMinute,2)
      assert.equal(result.events[0].scorerName,'Other: Match-only scorer')
      assert.equal(result.events[0].isOwnGoal,true)
      assert.equal(result.calls.includes('rejected-goal'),false)
      assert.ok(result.calls.indexOf(result.events[0].id)<result.calls.indexOf('later-goal'))
      if (finishQueued) assert.deepEqual(result.calls.slice(-2),['later-goal','queued-ft'])
    }
    assert.deepEqual(errors,[])
    console.log('PASS Coach corrects a rejected goal after reload, preserves later goals, and finishes with or without queued Full Time.')
  } else if(process.argv.includes('--end-controls-only')) {
    const setFixture=async fixture=>{
      await page.evaluate(value=>{localStorage.clear();localStorage.setItem('server',JSON.stringify(value))},fixture);
      await mount();
      await page.waitForFunction(()=>window.readJournal()?.baseMatch?.id==='fixture');
      await page.evaluate(()=>window.endControlsTest=true);
    };
    const secondHalf={...await page.evaluate(()=>window.server),status:'second_half',currentMatchPhase:'second_half',matchConclusionRule:'straight_to_penalties',matchDurationMinutes:80,timerStatus:'running',timerElapsedSeconds:2400,timerStartedAt:new Date(Date.now()-208*60000).toISOString()};
    await setFixture(secondHalf);
    await page.evaluate(()=>localStorage.setItem('offline','1'));
    await mount();
    const refreshFinish=page.getByRole('button',{name:'Refresh to finish',exact:true});
    await refreshFinish.waitFor();
    await page.evaluate(()=>{window.online=true;window.endControlsTest=true});
    await refreshFinish.click();
    await page.getByRole('button',{name:'End normal time',exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.timerCalls||[]),[],'Refreshing must not change the match');
    await page.getByRole('button',{name:'End normal time',exact:true}).click();
    await page.getByRole('button',{name:'Confirm',exact:true}).click();
    await page.waitForFunction(()=>window.server.currentMatchPhase==='normal_time_complete');
    assert.deepEqual(await page.evaluate(()=>window.timerCalls),['normal_time_complete']);
    await page.getByRole('button',{name:'Start penalty shootout',exact:true}).waitFor();
    await page.getByRole('button',{name:'Finish match',exact:true}).click();
    await page.getByRole('button',{name:'Confirm',exact:true}).click();
    await page.waitForFunction(()=>window.server.status==='full_time');
    assert.equal(await page.evaluate(()=>window.readJournal()?.pending.length),0);
    assert.equal(await page.evaluate(()=>window.server.currentMatchPhase),'full_time');
    const shootout={...secondHalf,status:'penalties',currentMatchPhase:'penalties',timerStatus:'paused',timerElapsedSeconds:2801,homeShootoutScore:2,awayShootoutScore:1,shootoutWinner:null,shootoutEvents:[]};
    await setFixture(shootout);
    await page.getByRole('button',{name:'End match',exact:true}).click();
    await page.getByText(/Recorded shootout kicks will be voided/).waitFor();
    await page.getByRole('button',{name:'Cancel',exact:true}).click();
    assert.equal(await page.evaluate(()=>window.shootoutExitCalls||0),0);
    await page.getByRole('button',{name:'End match',exact:true}).click();
    await page.getByRole('button',{name:'Confirm',exact:true}).click();
    await page.waitForFunction(()=>window.server.status==='full_time');
    assert.equal(await page.evaluate(()=>window.shootoutExitCalls),1);
    await setFixture(shootout);
    await page.getByRole('button',{name:'Exit Game Mode',exact:true}).click();
    await page.getByRole('button',{name:'More match options',exact:true}).click();
    await page.getByRole('button',{name:'Shootout',exact:true}).click();
    await page.getByRole('button',{name:'End match without shootout result',exact:true}).click();
    await page.getByText(/Recorded shootout kicks will be voided/).waitFor();
    assert.equal(await page.evaluate(()=>window.shootoutExitCalls||0),0);
    await page.getByRole('button',{name:'Confirm',exact:true}).click();
    await page.waitForFunction(()=>window.server.status==='full_time');
    assert.equal(await page.evaluate(()=>window.shootoutExitCalls),1);
    await setFixture(shootout);
    await page.evaluate(()=>{
      const journal=window.readJournal();
      journal.pending=[{id:'pending-goal',matchId:'fixture',kind:'event',payload:{eventType:'goal',minute:40,teamSide:'club',scorerName:'FP TEST'},capturedAt:new Date().toISOString(),expectedUpdatedAt:journal.baseMatch.updatedAt,previousCommandId:null}];
      localStorage.setItem('journal',JSON.stringify(journal));
      localStorage.setItem('offline','1');
    });
    await mount();
    const reviewSaved=page.getByRole('button',{name:'View saved actions',exact:true}).last();
    await reviewSaved.waitFor();
    assert.equal(await reviewSaved.isEnabled(),true,'Saved actions must not hide the route to review them');
    await reviewSaved.click();
    await page.getByRole('button',{name:'Discard saved actions',exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.shootoutExitCalls||0),0,'Opening saved-action recovery must not end the match');
    assert.deepEqual(errors,[]);
    console.log('PASS Coach finish controls end normal time and end an unresolved shootout with confirmation.');
  } else if(process.argv.includes('--offline-conclude-only')) {
    await page.evaluate(()=>{
      localStorage.clear(); const now=Date.now(), t=new Date(now-60000).toISOString();
      const base={...window.server,status:'live',timerStatus:'running',currentMatchPhase:'first_half',timerStartedAt:t,updatedAt:t,homeScore:0,awayScore:0,events:[]};
      const pending=[{id:'saved-score',matchId:'fixture',kind:'score',payload:{homeScore:2,awayScore:1},capturedAt:new Date(now-40000).toISOString(),expectedUpdatedAt:t,previousCommandId:null},
        {id:'saved-full',matchId:'fixture',kind:'timer',payload:{action:'full_time'},capturedAt:new Date(now-30000).toISOString(),expectedUpdatedAt:null,previousCommandId:'saved-score'}];
      localStorage.setItem('server',JSON.stringify(base));localStorage.setItem('resources',JSON.stringify({resources:{matchDayList:[base],matchDayPlayers:[],matchDayDetail:base}}));localStorage.setItem('journal',JSON.stringify({baseMatch:base,pending,verifiedAt:t,error:''}));localStorage.setItem('offline','1');
    });
    await mount();
    await page.getByRole('button',{name:'Review and conclude',exact:true}).click();
    await page.getByRole('button',{name:'Conclude match',exact:true}).click();
    await page.getByRole('button',{name:'Confirm',exact:true}).click();
    await page.waitForFunction(()=>window.readJournal()?.pending.length===3);
    await page.getByText('Match concluded',{exact:true}).waitFor();
    const ids=await page.evaluate(()=>window.readJournal().pending.map(item=>item.id));
    await mount();
    await page.waitForFunction(()=>window.readJournal()?.pending.length===3);
    assert.deepEqual(await page.evaluate(()=>window.readJournal().pending.map(item=>item.id)),ids);
    await page.evaluate(()=>window.setSignal(true));
    await page.waitForFunction(()=>window.readJournal()?.pending.length===0,{timeout:25000});
    const synced=await page.evaluate(()=>({calls:window.calls,server:window.server}));
    assert.deepEqual(synced.calls,ids);assert.equal(synced.server.homeScore,2);assert.ok(synced.server.concludedAt);
    assert.deepEqual(errors,[]);console.log('PASS Offline full time and conclusion survive relaunch and sync in order.');
  } else if(process.argv.includes('--conclude-only')) {
    for (const failure of ['none','cache-failure','response-lost','response-lost-and-refresh-failed','rejected']) {
      await page.evaluate(()=>{
        const fullTime={...window.server,status:'full_time',timerStatus:'full_time',currentMatchPhase:'full_time',updatedAt:new Date(Date.now()-60000).toISOString(),concludedAt:'',homeScore:1,awayScore:0,events:[],finalReport:null};
        localStorage.clear();localStorage.setItem('unprepared','1');localStorage.setItem('server',JSON.stringify(fullTime));
      });
      await mount();
      await page.waitForFunction(()=>window.readJournal()?.baseMatch?.status==='full_time');
      await page.getByRole('button',{name:'Review and conclude',exact:true}).click();
      await page.getByRole('button',{name:'Conclude match',exact:true}).waitFor();
      await page.evaluate(value=>{window.failJournalWrites=value==='cache-failure';window.concludeFailure=value},failure);
      await page.getByRole('button',{name:'Conclude match',exact:true}).click();
      await page.getByRole('button',{name:'Cancel',exact:true}).click();
      assert.equal(await page.evaluate(()=>window.concludeCalls||0),0,'Cancelling must not conclude the fixture');
      await page.getByRole('button',{name:'Conclude match',exact:true}).click();
      await page.getByRole('button',{name:'Confirm',exact:true}).click();
      await page.waitForFunction(()=>window.concludeCalls===1);
      if(failure==='response-lost-and-refresh-failed') {
        await page.getByText('Reconciling the last action',{exact:true}).waitFor();
        await page.getByText(/Refresh to reconcile with the server before retrying/).waitFor();
        assert.equal(await page.getByRole('button',{name:'Conclude match',exact:true}).isDisabled(),true);
        await page.evaluate(()=>{window.detailFailure=false;window.detailDelay=true;window.detailFailureMessage='Authoritative detail failed'});
        await page.getByRole('button',{name:'Refresh',exact:true}).click();
        await page.waitForFunction(()=>Boolean(window.finishDetail));
        assert.equal(await page.getByRole('button',{name:'Conclude match',exact:true}).isDisabled(),true,'An uncertain mutation stays locked during the authoritative read');
        await page.evaluate(()=>{window.detailFailure=true;window.detailDelay=false;window.finishDetail()});
        await page.getByText('Authoritative detail failed',{exact:true}).waitFor();
        assert.equal(await page.getByRole('button',{name:'Conclude match',exact:true}).isDisabled(),true,'A failed authority read must retain the uncertain-operation lock');
        await page.evaluate(()=>window.detailFailure=false);
        await page.getByRole('button',{name:'Refresh',exact:true}).click();
      }
      if(failure==='rejected') {
        await page.getByText(/The server confirmed it was not saved/).waitFor();
        assert.equal(await page.getByText('Match concluded',{exact:true}).count(),0);
        assert.equal(await page.getByRole('button',{name:'Conclude match',exact:true}).count(),1);
        continue;
      }
      await page.getByText('Match concluded',{exact:true}).waitFor({timeout:4000});
      assert.equal(await page.getByRole('button',{name:'Conclude match',exact:true}).count(),0);
      assert.equal(await page.getByText('Review the score and match events below, then conclude the match.',{exact:true}).count(),0);
      assert.equal(await page.getByText('Match concluded',{exact:true}).getAttribute('aria-live'),'polite');
      if(failure==='cache-failure') assert.equal(await page.evaluate(()=>window.readJournal().baseMatch.concludedAt),'','Regression keeps the stale journal to prove server state remains visible');
      await page.getByLabel('Coach notes',{exact:true}).fill('Keep the saved report editable after conclusion.');
      await page.getByRole('button',{name:'Save final report',exact:true}).click();
      await page.getByRole('button',{name:'Confirm',exact:true}).click();
      await page.waitForFunction(()=>window.server.finalReport?.staffNotes==='Keep the saved report editable after conclusion.');
      await page.getByRole('button',{name:'Confirm',exact:true}).waitFor({state:'hidden'});
      assert.equal(await page.getByText('Match concluded',{exact:true}).count(),1);
      if(failure==='none') {
        await mkdir('output/playwright/coach-conclusion',{recursive:true});
        for(const mode of ['light','dark']) for(const width of [320,390]) {
          await page.evaluate(value=>window.setMode(value),mode);await page.setViewportSize({width,height:844});
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
          await page.screenshot({path:`output/playwright/coach-conclusion/concluded-${mode}-${width}.png`,fullPage:true});
        }
        await mount();
        await page.getByRole('button',{name:'More match options',exact:true}).click();
        await page.getByRole('button',{name:'Report',exact:true}).click();
        await page.getByText('Match concluded',{exact:true}).waitFor();
        assert.equal(await page.getByRole('button',{name:'Conclude match',exact:true}).count(),0);
        await page.getByRole('button',{name:'Overview',exact:true}).click();
        assert.equal(await page.getByRole('button',{name:'Edit fixture',exact:true}).count(),0);
        assert.equal(await page.getByRole('button',{name:'Delete match',exact:true}).count(),0);
        await page.getByRole('button',{name:'More match options',exact:true}).click();
        await page.getByRole('button',{name:'Delete match',exact:true}).click();
        await page.getByText('Delete this match?',{exact:true}).waitFor();
        await page.getByRole('button',{name:'Cancel',exact:true}).click();
        assert.equal(await page.getByRole('button',{name:'Delete match',exact:true}).count(),0);
        await page.getByRole('button',{name:'Edit match timeline',exact:true}).click();
        await page.getByRole('button',{name:'Add timeline event',exact:true}).click();
        await page.getByLabel('Match minute',{exact:true}).fill('57');
        await page.getByLabel('Scorer',{exact:true}).fill('Historical scorer');
        await page.getByLabel('Assist (optional)',{exact:true}).fill('Historical assist');
        await page.getByLabel('Reason for the correction',{exact:true}).fill('Missed in the original report');
        const versionWhenOpened = await page.evaluate(()=>window.server.updatedAt);
        await page.getByRole('button',{name:'Save correction',exact:true}).click();
        await page.getByText(/Historical scorer, assisted by Historical assist/).waitFor();
        assert.equal(await page.evaluate(()=>window.correction.expectedUpdatedAt),versionWhenOpened);
        await page.getByRole('button',{name:'Edit event',exact:true}).click();
        await page.getByLabel('Scorer',{exact:true}).fill('Corrected scorer');
        await page.getByLabel('Reason for the correction',{exact:true}).fill('Confirmed with the team');
        await page.getByRole('button',{name:'Save correction',exact:true}).click();
        await page.getByText(/Corrected scorer, assisted by Historical assist/).waitFor();
        assert.equal(await page.evaluate(()=>window.correction.details.scorerName),'Corrected scorer');
      }
    }
    assert.deepEqual(errors,[]);
    console.log('PASS Coach conclusion: cancel, success, cache failure, lost response reconciliation, rejected save, report editing, reload, light/dark and 320/390 px.');
  } else {
  if(!process.argv.includes('--squad-only')) {
  await page.getByRole('button',{name:'Goal',exact:true}).waitFor().catch(async error=>{console.error((await page.locator('body').innerText()).slice(0,2500));throw error})
  await page.evaluate(()=>window.setSignal(false))
  await page.waitForFunction(()=>window.failedRefresh>0, null, {timeout:25000})
  assert.equal(await page.getByRole('button',{name:'Goal',exact:true}).isEnabled(),true)
  await page.getByRole('button',{name:'Goal',exact:true}).click()
  await page.getByLabel('Scorer',{exact:true}).fill('FP TEST')
  await page.getByRole('button',{name:'Record goal',exact:true}).click()
  await page.getByText('1 action saved on this device',{exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>window.server.awayScore),0)
  assert.equal(await page.getByRole('button',{name:'Goal',exact:true}).isEnabled(),true)
  await mount()
  await page.getByText('1 action saved on this device',{exact:true}).waitFor()
  assert.equal(await page.getByRole('button',{name:'Goal',exact:true}).isEnabled(),true)
  await page.evaluate(()=>window.setSignal(true))
  await page.waitForFunction(()=>window.readJournal()?.pending.length===0)
  assert.equal(await page.evaluate(()=>window.server.awayScore),1)
  assert.equal(await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('accepted'))).length),1)
  await page.evaluate(()=>window.setSignal(false))
  await page.getByRole('button',{name:'Goal',exact:true}).click()
  await page.getByLabel('Scorer',{exact:true}).fill('FP TEST Second')
  await page.getByRole('button',{name:'Record goal',exact:true}).click()
  await page.getByText('1 action saved on this device',{exact:true}).waitFor()
  await page.evaluate(()=>window.leaveMatch())
  await page.getByText('Home',{exact:true}).waitFor({timeout:5000}).catch(async error => { console.error(errors, await page.locator('body').innerText()); throw error })
  await page.evaluate(()=>window.setSignal(true))
  await page.waitForFunction(()=>window.readJournal()?.pending.length===0)
  assert.equal(await page.evaluate(()=>window.server.awayScore),2)
  assert.equal(await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('accepted'))).length),2)

  await page.evaluate(()=>{
    const journal=window.readJournal();
    const capturedAt=new Date().toISOString();
    journal.pending=[{id:'conflicting-action',matchId:'fixture',kind:'event',payload:{eventType:'substitution',minute:30,scorerName:'FP TEST'},capturedAt,expectedUpdatedAt:journal.baseMatch.updatedAt,previousCommandId:null}];
    localStorage.setItem('journal',JSON.stringify(journal));
    localStorage.setItem('server',JSON.stringify({...window.server,status:'full_time',timerStatus:'full_time',currentMatchPhase:'full_time',homeScore:2,awayScore:0,updatedAt:capturedAt}));
    localStorage.setItem('conflict','1');
  })
  await mount()
  await page.getByText('1 action saved on this device',{exact:true}).waitFor()
  assert.equal(await page.getByRole('button',{name:'Review and conclude',exact:true}).count(),0)
  await page.getByRole('button',{name:'Discard saved actions',exact:true}).click()
  await page.getByRole('button',{name:'Cancel',exact:true}).click()
  assert.equal(await page.evaluate(()=>window.readJournal().pending.length),1)
  await page.getByRole('button',{name:'Discard saved actions',exact:true}).click()
  await page.getByRole('button',{name:'Confirm',exact:true}).click()
  await page.waitForFunction(()=>window.readJournal().pending.length===0)
  await page.getByRole('button',{name:'Review and conclude',exact:true}).click()
  await page.getByText('Final result',{exact:true}).waitFor()
  assert.equal(await page.getByRole('button',{name:'Conclude match',exact:true}).isEnabled(),true)
  for (const action of ['Cancel', 'Save', 'Notify and save']) {
    await page.evaluate(() => {
      localStorage.clear();
      const fixture={id:'fixture',clubId:'club',teamId:'team',status:'scheduled',timerStatus:'not_started',matchDate:'2099-09-19',opponent:'Visitors',events:[],squadDecisions:[]};
      localStorage.setItem('server',JSON.stringify(fixture));
      localStorage.setItem('entryTarget',JSON.stringify({fixtureId:'fixture',requestId:'calendar-edit',intent:'edit-fixture',returnCalendarTarget:{sourceId:'fixture',sourceType:'match_day'}}));
    })
    await mount()
    await page.getByText('Editing fixture fixture',{exact:true}).waitFor()
    await page.getByRole('button',{name:action+' fixture edit',exact:true}).click()
    await page.getByText('Home',{exact:true}).waitFor()
    assert.deepEqual(await page.evaluate(()=>window.navigations[0]), {route:'calendar',target:{
      sourceId:'fixture',
      sourceType:'match_day',
      ...(action==='Cancel'?{}:{occurrenceDate:'2099-09-20'}),
      ...(action==='Notify and save'?{saveNotice:'Fixture details updated. Notification requested for 2 parent contacts.'}:{}),
    }})
  }
  await page.evaluate(() => {
    const fixture=JSON.parse(localStorage.getItem('server'));
    localStorage.setItem('resources',JSON.stringify({resources:{matchDayList:[fixture],matchDayDetail:fixture,matchDayPlayers:[]}}));
    localStorage.setItem('server',JSON.stringify({...fixture,status:'live',timerStatus:'running'}));
  })
  await page.addInitScript(interceptLiveFixturePolls, true)
  await mount()
  const editFeedback = page.getByText('This fixture cannot be edited in the current Team context or match state.',{exact:true})
  await editFeedback.waitFor()
  assert.equal(await page.getByText('Editing fixture fixture',{exact:true}).count(),0,'A cached scheduled fixture must not open the editor after the server reports it live')
  await page.evaluate(() => {
    window.server = { ...window.server, homeScore: 3, updatedAt: new Date().toISOString() }
    window.pollActiveMatch()
  })
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('resources') || 'null')?.resources?.matchDayDetail?.homeScore === 3)
  assert.equal(await editFeedback.isVisible(), true, 'A successful live poll must preserve feedback about the rejected edit')
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('server',JSON.stringify({id:'fixture',clubId:'club',clubName:'FP TEST Club',teamId:'team',teamName:'U14 JPL 26/27',opponent:'Visitors',homeAway:'away',status:'scheduled',timerStatus:'not_started',matchDate:'2099-09-19',kickoffTime:'10:45',arrivalTime:'10:00',fixtureType:'cup',venueName:'Bourne AGP 3G Fontwell Drive PE10 0YE (Pitch 1)',notes:'Please arrive at 10:00 or just before; we only have 45 mins to change and warm up.',clockMode:'fixed',matchDurationMinutes:70,events:[],squadDecisions:[]}));
    localStorage.setItem('entryTarget',JSON.stringify({requestId:'list'}));
  })
  await mount()
  await page.getByRole('button',{name:'Upcoming',exact:true}).click()
  await page.getByLabel('Visitors versus FP TEST Club').waitFor()
  await page.getByText('19:09:2099 | 10:45',{exact:true}).waitFor()
  assert.equal(await page.getByLabel('Visitors versus U14 JPL 26/27').count(),0)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await mkdir('output/playwright/club-match-name',{recursive:true})
  await page.screenshot({path:'output/playwright/club-match-name/coach-upcoming.png',fullPage:true})
  for (const name of ['Availability', 'Team Chat', 'Calendar']) assert.equal(await page.getByRole('button', { name, exact: true }).count(), 0)
  for (const mode of ['light', 'dark']) for (const width of [320, 390]) {
    await page.evaluate(value => window.setMode(value), mode)
    await page.setViewportSize({ width, height: 844 })
    const tab = page.getByRole('button', { name: 'Upcoming', exact: true })
    assert.equal(await tab.getAttribute('aria-selected'), 'true')
    const look = await tab.evaluate(element => { const style = getComputedStyle(element); return { radius: style.borderTopLeftRadius, top: style.borderTopWidth, bottom: style.borderBottomWidth } })
    assert.deepEqual(look, { radius: '0px', top: '0px', bottom: '2px' })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.screenshot({ path: `output/playwright/club-match-name/compact-${mode}-${width}.png`, fullPage: true })
  }
  await page.getByLabel('Visitors versus FP TEST Club').click()
  await page.getByRole('button', { name: 'Back to fixtures', exact: true }).waitFor()
  assert.equal(await page.getByText('scheduled', { exact: true }).count(), 0)
  await page.getByRole('heading', { name: 'Visitors v FP TEST Club', exact: true }).waitFor()
  const stadium = page.getByTestId('coach-matchday-stadium-art')
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="coach-matchday-stadium-art"] img')
    return image?.complete && image.naturalWidth > 0
  })
  assert.equal(await stadium.evaluate(element => getComputedStyle(element).pointerEvents), 'none')
  assert.equal(await stadium.evaluate(element => getComputedStyle(element).opacity), '1')
  assert.ok(await stadium.evaluate(element => {
    const image = element.getBoundingClientRect()
    const banner = element.parentElement.getBoundingClientRect()
    return Math.abs(image.width - banner.width) < 1 && Math.abs(image.height - banner.height) < 1
  }), 'Artwork fills the fixture banner')
  const fixtureHeading = page.getByRole('heading', { name: 'Visitors v FP TEST Club', exact: true })
  for (const name of ['Visitors', 'v', 'FP TEST Club']) {
    const label = fixtureHeading.getByText(name, { exact: true })
    const look = await label.evaluate(element => {
      const style = getComputedStyle(element)
      return { background: style.backgroundColor, shadow: style.textShadow }
    })
    assert.equal(look.background, 'rgba(0, 0, 0, 0)', 'Fixture text does not cover the artwork')
    assert.notEqual(look.shadow, 'none', 'Fixture text retains its contrast shadow')
  }
  assert.equal(await page.getByText('Pre-match', { exact: true }).count(), 0)
  assert.equal(await page.getByText('Game Day', { exact: true }).count(),0)
  await page.getByRole('button',{name:'Edit fixture',exact:true}).click()
  await page.getByText('Editing fixture fixture',{exact:true}).waitFor()
  await page.getByRole('button',{name:'Cancel fixture edit',exact:true}).click()
  await page.getByRole('button',{name:'More match options',exact:true}).click()
  await page.getByRole('button',{name:'Timeline',exact:true}).click()
  assert.equal(await page.getByRole('button',{name:'More match options',exact:true}).getAttribute('aria-selected'),'true')
  await page.getByRole('button',{name:'Overview',exact:true}).click()
  for(const mode of ['light','dark']) for(const width of [320,390]) {
    await page.evaluate(value=>window.setMode(value),mode)
    await page.setViewportSize({width,height:844})
    const navNames=['Overview','Squad','Formation','Volunteers','Live','More match options']
    const boxes=await Promise.all(navNames.map(name=>page.getByRole('button',{name,exact:true}).boundingBox()))
    assert.ok(boxes.every(box=>box.width>=44 && box.height>=44))
    assert.ok(boxes.every(box=>Math.abs(box.y-boxes[0].y)<1),'All six tabs fit one row')
    const heading=await page.getByRole('heading',{name:'Visitors v FP TEST Club',exact:true}).boundingBox()
    const artwork=await stadium.boundingBox()
    assert.ok(artwork && artwork.width <= width && heading.y >= artwork.y && heading.y + heading.height <= artwork.y + artwork.height)
    assert.ok(heading.y<boxes[0].y,'Match heading precedes navigation')
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.screenshot({path:`output/playwright/club-match-name/overview-${mode}-${width}.png`,fullPage:true})
  }
  }
  await page.evaluate(()=>{window.server={...window.server,status:'scheduled',timerStatus:'not_started',squadDecisions:[],squadNotificationContacts:['squad-a','squad-b'].map(playerId=>({playerId,canNotify:true,hasContact:true,emailRecipientCount:1}))};localStorage.clear();localStorage.setItem('server',JSON.stringify(window.server))})
  await mount()
  const initialSquad = page.getByRole('button',{name:'Choose: Squad Alex',exact:true,includeHidden:true})
  assert.equal(await initialSquad.count(),0,'Fixture overview must not render the hidden roster')
  await page.getByRole('button',{name:'Squad',exact:true}).click()
  await page.getByRole('button',{name:'Choose: Squad Alex',exact:true}).click()
  await page.getByRole('button',{name:'Overview',exact:true}).click()
  await page.getByRole('button',{name:'Squad',exact:true}).click()
  await page.getByRole('button',{name:'Selected: Squad Alex',exact:true}).waitFor()
  await page.getByRole('button',{name:'Choose: Squad Bailey',exact:true}).click()
  await page.getByRole('button',{name:'Save and send notifications',exact:true}).click()
  await page.waitForFunction(()=>Boolean(window.squadConfirmation))
  assert.match(await page.evaluate(()=>window.squadConfirmation.message),/U14 JPL 26\/27 v Visitors/)
  assert.equal(await page.evaluate(()=>window.squadNotifyCalls||0),0,'No notification is sent before confirmation')
  const detailBeforeNotify = await page.evaluate(()=>window.matchDayReads.detail)
  await page.evaluate(()=>{window.detailDelay=30000; window.squadConfirmation.send()})
  await page.waitForFunction(()=>window.squadNotifyCalls===1)
  await page.getByText('Sending parent notifications...', { exact:true }).waitFor({state:'hidden',timeout:1000})
  await page.getByText('Notified', { exact:true }).first().waitFor({timeout:1000})
  assert.equal(await page.evaluate(()=>window.matchDayReads.detail),detailBeforeNotify,'Confirmed notifications do not wait on a full fixture reload')
  await page.evaluate(()=>{window.detailDelay=0})
  assert.equal(await page.evaluate(()=>window.squadSaveCalls),1);
  assert.equal(await page.evaluate(()=>window.squadNotifyCalls),1,'The screen must call Notify after saving without waiting for a React render')
  await page.evaluate(()=>{
    localStorage.clear();
    const now=Date.now();const timestamp=new Date(now-60000).toISOString();
    window.server={...window.server,status:'live',timerStatus:'running',timerStartedAt:timestamp,updatedAt:timestamp,homeScore:1,awayScore:0,events:[],squadDecisions:[]};
    localStorage.setItem('server',JSON.stringify(window.server));
    const pending=[{id:'bad-sub',matchId:'fixture',kind:'event',payload:{eventType:'substitution',teamSide:'club',minute:3,playerName:'Paul',playerOnName:'Other: Pat'},capturedAt:timestamp,expectedUpdatedAt:timestamp,previousCommandId:null},
      {id:'pending-full',matchId:'fixture',kind:'timer',payload:{action:'full_time'},capturedAt:new Date(now-30000).toISOString(),expectedUpdatedAt:null,previousCommandId:'bad-sub'}];
    localStorage.setItem('journal',JSON.stringify({baseMatch:window.server,pending,verifiedAt:timestamp,error:''}));
  });
  await mount();
  await page.getByRole('button',{name:'Correct saved event',exact:true}).click();
  await page.getByText('Full time is saved on this device. Saved actions will sync when your connection returns.',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Review and conclude',exact:true}).count(),1);
  for(const mode of ['light','dark']) for(const width of [320,390]) {
    await page.evaluate(value=>window.setMode(value),mode);await page.setViewportSize({width,height:844});
    await page.screenshot({path:`output/playwright/club-match-name/recovery-${mode}-${width}.png`,fullPage:true});
    const overflow = await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,elements:[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth).map(el=>({tag:el.tagName,text:el.textContent.slice(0,80),right:el.getBoundingClientRect().right})).slice(-12)}));
    assert.ok(overflow.scroll<=width,JSON.stringify({mode,...overflow}));
    for(const label of ['Player off','Player off shirt number']) {
      const fits = await page.getByRole('textbox',{name:label,exact:true}).evaluate(el=>el.parentElement.scrollWidth<=el.parentElement.clientWidth);
      assert.equal(fits,true,`${label} input and Choose action fit their row at ${width}`);
    }
  }
  await page.getByRole('button',{name:'Other',exact:true}).first().click();
  await page.getByRole('button',{name:'Save correction and sync',exact:true}).click();
  await page.waitForFunction(()=>window.readJournal()?.pending.length===0);
  assert.equal(await page.evaluate(()=>window.server.status),'full_time');
  assert.equal(await page.evaluate(()=>window.server.homeScore),1);
  assert.equal(await page.evaluate(()=>window.server.events.at(-1).playerName),'Other: Paul');
  assert.deepEqual(errors,[])
  console.log('PASS actual Coach Match Day screen and hooks: offline goal remains enabled, survives reload, syncs exactly once, and another goal syncs after leaving Match Day.')
  }
  }
  }
  if (process.argv.length === 2 || process.argv.includes('--minutes-and-reset-only')) {
    await page.evaluate(() => {
      localStorage.clear();
      const now = new Date().toISOString();
      localStorage.setItem('server',JSON.stringify({id:'fixture',clubId:'club',teamId:'team',teamName:'FP TEST',opponent:'Visitors',
        status:'live',currentMatchPhase:'first_half',timerStatus:'running',timerStartedAt:now,updatedAt:now,
        homeScore:0,awayScore:0,matchDate:'2099-09-19',hasPresentationState:true,events:[],squadDecisions:[]}));
    });
    await mount();
    await page.getByRole('button',{name:'Reset match start',exact:true}).click();
    await page.getByRole('button',{name:'Confirm',exact:true}).click();
    await page.getByText('Match reset. Ready to start.',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.resetRequests),1);
    assert.equal(await page.evaluate(()=>window.lineupRequests),0);
    await page.getByRole('button',{name:'More match options'}).click();
    await page.getByRole('button',{name:'Match minutes',exact:true}).click();
    await page.getByText('Submit a starting lineup to calculate match minutes.',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Submit starting lineup',exact:true}).click();
    await page.getByRole('checkbox',{name:'Squad Alex',exact:true}).click();
    await page.getByRole('button',{name:'Save starting lineup',exact:true}).click();
    await page.getByText('Starting lineup saved.',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.lineupRequests),1);
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('minutesLineup')).player_ids),['squad-a']);
    console.log('PASS accidental match start resets to Ready and the lineup loads only when Match minutes opens.');
    await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('server'));
      localStorage.setItem('server', JSON.stringify({
        ...saved, status: 'full_time', concludedAt: '2026-12-07T15:00:00Z', timerElapsedSeconds: 4500,
        events: [{ id: 'sub-43', eventType: 'substitution', teamSide: 'club', minute: 43,
          scorerPlayerId: 'squad-b', assistPlayerId: 'squad-a' }],
      }));
      localStorage.setItem('minutesLineup', JSON.stringify({ player_ids: ['squad-a', 'squad-b'] }));
    });
    await mount();
    await page.getByRole('button',{name:'More match options'}).click();
    await page.getByRole('button',{name:'Match minutes',exact:true}).click();
    await page.getByText('At 43 min, Squad Alex was recorded as coming on but was already on the pitch. Check the starting lineup and substitutions.',{exact:true}).waitFor();
    assert.equal(await page.getByText('Unavailable',{exact:true}).count(),0);
    console.log('PASS Coach displays a specific Match minutes reason once, beside the lineup action.');
    if (process.argv.length === 2) {
      await verifyTabList()
      await verifyFixtureScroll()
    }
  }
} finally {await browser.close()}
