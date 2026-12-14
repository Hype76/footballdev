import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { assertRenderedTextContrast } from './helpers/rendered-text-contrast.mjs'

const root = process.cwd()
const modules = path.join(root, 'apps/coach-mobile/node_modules')
const source = await readFile('apps/coach-mobile/src/CoachOperationalScreens.js', 'utf8')
const helpers = source.slice(source.indexOf('function useDomainStyles('), source.indexOf('export function CoachCalendarScreen('))
const screen = source.slice(source.indexOf('export function CoachPlayersScreen('), source.indexOf('export function CoachSessionsScreen('))
  .replace('  const cancelForm =', '  window.submitPlayerForm = save;\n  const cancelForm =')
  .replace('  const load = useCallback', '  window.viewedEvaluationId = selectedEvaluation?.id || null;window.currentPlayerSection = form?.section || null;\n  const load = useCallback')
const entry = `
import React,{useState,useMemo,useEffect,useCallback,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {View,Text,StyleSheet,Pressable,TextInput,Modal,ScrollView} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {createCoachTheme} from './apps/coach-mobile/src/coachThemeCore.js';
import {getCoachFormationAuthorityScope} from './apps/coach-mobile/src/coachFormationEntryCore.js';
import {coachPlayerFormFromPlayer,filterCoachPlayers,formatCoachParentAppInstallationStatus,getCoachPlayerMutationPolicy,normalizeCoachPlayerEvaluation} from './apps/mobile-core/src/coachPlayersCore.js';
import {getPlayerParentInviteContacts,getUnlistedParentAccessLinks} from './src/lib/parent-portal-invite-actions.js';
import {adultPlayerLinkStatusLabel,getAdultPlayerSetupEmail,isAdultPlayerBirthDate} from './src/lib/adult-player-setup.js';
import {CAPABILITIES,getFeatureAccess} from './src/lib/paywall-access.js';
import {sendNewMatchdayParentInvites} from './apps/mobile-core/src/coachParentAutoInvite.js';
import {getCoachParentInviteStatus} from './apps/mobile-core/src/coachParentInviteStatus.js';
import {formatUkDate} from './src/lib/date-format.js';
import {formatFootballSeasonLabel} from './src/lib/football-season.js';
import {PLAYER_SECTIONS} from './src/lib/player-participation.js';
import {withMobileAsyncTimeout} from './apps/mobile-core/src/http.js';
const BrandLoader=()=>null,useConfirmedConnectionIssue=v=>v,useConfirmedConnectionMessage=v=>v,getMobileIconName=()=> 'person',message=e=>e.message;
const getCoachClubPlayerTypes=async()=>PLAYER_SECTIONS.map(name=>({name}));
window.profileCache={};
const readCoachOfflineResources=async()=>({resources:{...window.profileCache}}),saveCoachOfflineResources=async()=>{},peekMobileResource=()=>undefined,readMobileResource=async(u,k,fn)=>fn(),invalidateMobileResource=()=>{};
const createCoachOfflineResourceSaver=()=>async resources=>{for(const [key,value] of Object.entries(resources))if(key.startsWith('playerStats:'))window.profileCache[key]=value};
const players=Array.from({length:16},(_,i)=>({id:'player-'+i,teamId:'team',clubId:'club',playerName:'FP TEST Player '+i,section:'Squad',positions:['Defender'],shirtNumber:String(i+1),status:'active',parentContacts:[{name:'FP TEST Parent',email:'parent@example.test',type:'parent'},{name:'Second Parent',email:'second@example.test',type:'parent'}],parentAppInstallationStatusAvailable:true,parentAppContactCount:2,parentAppInstalledContactCount:1}));
const sendCoachAdultPlayerSetupInvite=async id=>{window.adultInvite=id;return {state:'sent'}};
window.adultStatus='awaiting_acceptance';window.adultStatusChecks=0;
const getCoachAdultPlayerLinkStatus=async()=>{window.adultStatusChecks++;return {state:window.adultStatus}};
const getCoachPlayerList=async()=>players.map(p=>({...p}));window.saved=[];window.inviteCalls=[];let parentLinks=[];window.setParentLinks=links=>{parentLinks=links};const saveCoachPlayer=async(u,f,p)=>{window.saved.push(f);if(window.holdSave)await new Promise((resolve,reject)=>{window.resolveSave=resolve;window.rejectSave=()=>reject(new Error('Earlier save failed.'))});const saved={...(p||{id:'created-player',status:'active',clubId:u.clubId,teamId:u.activeTeamId}),...f,positions:f.positions?f.positions.split(','):[]};const i=players.findIndex(row=>row.id===saved.id);if(i>=0)players[i]=saved;else players.push(saved);return saved};const sendCoachParentInvite=async(u,id,c)=>{window.inviteCalls.push(c.email);if(window.failInviteEmail===c.email)throw new Error('Invite failed');parentLinks=[...parentLinks.filter(l=>l.email!==c.email),{id:'link-'+c.email,email:c.email,status:'pending',invite_sent_at:'2026-09-21'}];return{success:true}};const getCoachParentLinks=async()=>parentLinks;const revokeCoachParentAccess=async()=>{parentLinks=[]};
window.requests=[];window.statsRequests=[];window.scrollRequests=0;window.pending={};
const getCoachPlayerStats=async(_user,id)=>{window.statsRequests.push(id);if(window.statsError)throw Object.assign(new Error('Synthetic stats failure'),{status:window.statsError});if(window.holdStats)await new Promise(resolve=>window.releaseStats=resolve);return {season:{startDate:'2026-07-01',endDate:'2027-06-30'},matchdaySquad:6,appearances:1,playingMinutes:45,playingTimeMatches:1,goals:3,assists:2,yellowCards:1,redCards:0,fixtures:[{id:'stats-fixture',opponent:'Stats opponent',date:'2026-09-15',starts:true,appeared:true,seconds:2700,goals:1,assists:0,yellowCards:1,redCards:0}]}};
window.removals=[];
const previewCoachTeamRemoval=async(user,player,scope)=>({scope,playerAction:player.id==='player-9'?'archive':'remove',upcomingStandaloneEventsAffected:2,recurringOccurrencesAffected:1,unsentInvitationsSuppressed:2});
const removeCoachTeamMember=async(user,player,preview)=>{
  window.removals.push([user.activeTeamId,player.id,preview.playerAction==='archive'?'archive':preview.scope]);
  return {scope:preview.scope,playerAction:preview.playerAction,affectedOccurrenceCount:3};
};
const getCoachPlayerDetail=async(user,id)=>{
 window.requests.push(id);
 if(window.secondary===id)return {membershipOnly:true,player:players.find(p=>p.id===id),parentLinks:[],fields:[],sessions:[],evaluations:[]};
 if(window.hold===id)await new Promise(resolve=>window.pending[id]=resolve);
 if(window.fail){window.fail=false;throw new Error('Player details could not be loaded.');}
 return {player:{...players.find(p=>p.id===id),notes:'Private profile for '+id},parentLinks,fields:[],sessions:[],evaluations:[normalizeCoachPlayerEvaluation({id:'evaluation-a-'+id,player_id:id,date:'2026-09-15',session:'FP TEST Session',feedback_form_name:'FP TEST Saved Review A',status:'Submitted',average_score:7,comments:{overall:'Development notes'},scores:{Finishing:7,'Restricted manager score':9,'Unknown hidden score':10},form_responses:{rating:7,choices:['near','far'],ready:false,repetitions:0,note:'Exact A response for '+id,restricted:'Restricted private response',invalid:'Malformed rank response',unknown:'Unmatched snapshot response'},feedback_form_snapshot:{fields:[{id:'rating',label:'Finishing',minimumRoleRank:20},{id:'choices',label:'Chosen targets',options:[{value:'near',label:'Near post'},{value:'far',label:'Far post'}]},{id:'ready',label:'Ready'},{id:'repetitions',label:'Repetitions'},{id:'note',label:'Saved review note',options:{invalid:true}},{id:'restricted',label:'Restricted manager score',minimumRoleRank:80},{id:'invalid',label:'Malformed field',minimumRoleRank:'invalid'}]}}),normalizeCoachPlayerEvaluation({id:'evaluation-b-'+id,player_id:id,date:'2026-09-14',session:'FP TEST Session B',status:'Submitted',average_score:5,comments:{overall:'Exact B summary for '+id},scores:{'Legacy finishing':5},form_responses:{legacy:'Exact B response for '+id}}),normalizeCoachPlayerEvaluation({id:'wrong-player-evaluation',player_id:'wrong-player',date:'2026-09-13',session:'Wrong player',scores:{},comments:{}})]};
};
${helpers}
${screen}
const user={id:'coach',clubId:'club',activeTeamId:'team',planKey:'large_club',planStatus:'active',role:'coach',roleRank:30,hasActivePlanAccess:true,paymentAccess:{canMutate:true},matchdayPolicy:{flags:{players:true,parentPortal:true,parentInvitations:true}}};
function App(){const [mode,setMode]=useState('light'),[readOnly,setReadOnly]=useState(false),[quickAction,setQuickAction]=useState(null),[plan,setPlan]=useState('large_club'),[rank,setRank]=useState(30),[team,setTeam]=useState('team'),[account,setAccount]=useState('coach');window.role=value=>{user.roleRank=value;setRank(value)};window.team=value=>{user.activeTeamId=value;setTeam(value)};window.account=value=>{user.id=value;setAccount(value)};window.matchday=()=>{user.planKey='matchday';setPlan('matchday')};window.mode=setMode;window.readOnly=setReadOnly;window.quickAdd=()=>setQuickAction({intent:'create-player'});const handled=useCallback(()=>setQuickAction(null),[]);
 const context=useMemo(()=>({id:team,authorityId:account,clubId:'club',teamId:team,planKey:plan,matchdayPolicy:user.matchdayPolicy,planStatus:'active',roleRank:rank,paymentAccess:{canMutate:!readOnly}}),[readOnly,plan,rank,team,account]);
 const palette=createCoachTheme({mode,context:{clubAccent:'#1d4079'}}).tokens;
 return <View style={{minHeight:'100vh',backgroundColor:palette.background,padding:12}}><CoachPlayersScreen context={context} user={user} palette={palette} quickAction={quickAction} onQuickActionHandled={handled} onNavigate={(route,target)=>{window.statsNavigation={route,target}}} onRequestScrollTop={()=>{window.scrollRequests++;window.scrollTo(0,0)}}/></View>;
}
createRoot(document.getElementById('root')).render(<App/>);`
const result = await build({stdin:{contents:entry,resolveDir:root,loader:'jsx'},bundle:true,write:false,jsx:'automatic',loader:{'.js':'jsx','.ttf':'dataurl'},platform:'browser',conditions:['browser'],mainFields:['browser','module','main'],nodePaths:[modules],resolveExtensions:['.web.tsx','.web.ts','.web.js','.tsx','.ts','.jsx','.js','.json'],alias:{react:path.join(modules,'react'),'react-dom':path.join(modules,'react-dom'),'react-native':path.join(modules,'react-native-web')},define:{'process.env.NODE_ENV':'"production"',__DEV__:'false',global:'globalThis'},banner:{js:'globalThis.process={env:{NODE_ENV:"production"}};'}})
const browser = await chromium.launch({headless:true})
await mkdir('output/playwright/coach-player-profile',{recursive:true})
await writeFile('output/playwright/coach-player-profile/preview.js',result.outputFiles[0].text)
await writeFile('output/playwright/coach-player-profile/index.html','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Coach player profile preview</title></head><body style="margin:0;max-width:390px;margin-inline:auto"><div id="root"></div><script src="preview.js"></script></body></html>')
try {
  const page = await browser.newPage({viewport:{width:390,height:844}})
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  const expectProfile = async (id) => {
    await page.getByRole('button',{name:'Show private notes',exact:true}).or(page.getByRole('button',{name:'Hide private notes',exact:true})).waitFor()
    if(await page.getByRole('button',{name:'Show private notes',exact:true}).count()) await page.getByRole('button',{name:'Show private notes',exact:true}).click()
    await page.getByText('Private profile for '+id,{exact:true}).waitFor()
  }
  await page.setContent('<body style="margin:0"><div id="root"></div></body>')
  await page.addScriptTag({content:result.outputFiles[0].text})
  await page.getByText('FP TEST Player 12',{exact:true}).click()
  await page.getByRole('button',{name:'Show private notes',exact:true}).waitFor()
  assert.equal(await page.getByText('Private profile for player-12',{exact:true}).count(),0)
  await page.screenshot({path:'output/playwright/coach-player-profile/compact-default-390.png',fullPage:true})
  await expectProfile('player-12')
  assert.ok(await page.evaluate(()=>window.scrollRequests>0 && window.scrollY===0))
  assert.equal(await page.getByLabel('Search Players',{exact:true}).count(),0)
  assert.equal(await page.getByText('FP TEST Player 11',{exact:true}).count(),0)
  assert.deepEqual(await page.evaluate(()=>window.statsRequests),[])
  await page.evaluate(()=>window.holdStats=true)
  await page.getByRole('button',{name:'Show match stats',exact:true}).click()
  await page.getByText('Loading match stats...', { exact:true }).waitFor()
  assert.deepEqual(await page.evaluate(()=>window.statsRequests),['player-12'])
  await page.getByText('FP TEST Player 12',{exact:true}).waitFor()
  await page.evaluate(()=>{window.holdStats=false;window.releaseStats()})
  await page.getByText('Season 26/27',{exact:true}).waitFor()
  await page.getByText('Matchday squad',{exact:true}).waitFor()
  const fixtureStats = page.getByRole('button',{name:/Stats opponent/})
  await fixtureStats.getByText('45 min',{exact:true}).waitFor()
  await fixtureStats.click()
  assert.deepEqual(await page.evaluate(()=>window.statsNavigation),{route:'matchday',target:{fixtureId:'stats-fixture',intent:'match-minutes'}})

  await page.getByRole('button',{name:'Show player details',exact:true}).click()
  await page.getByText('No Session history.',{exact:true}).waitFor()
  await page.getByRole('button',{name:'Show parent and player contacts',exact:true}).click()
  await page.getByRole('button',{name:'Hide parent and player contacts',exact:true}).waitFor()
  assert.equal(await page.getByText('parent@example.test',{exact:true}).count(),1)
  assert.equal(await page.getByRole('button',{name:'Hide player details',exact:true}).getAttribute('aria-expanded'),'true')
  await page.getByRole('button',{name:'Hide player details',exact:true}).click()
  assert.equal(await page.getByText('No Session history.',{exact:true}).count(),0)
  assert.equal(await page.getByRole('button',{name:/send parent app invite/i}).count(),0)
  await page.getByRole('button',{name:'Show recent records',exact:true}).click()
  await page.getByRole('button',{name:'Open development record FP TEST Saved Review A, 15:09:2026',exact:true}).waitFor()
  assert.equal(await page.getByRole('button',{name:/Open development record Wrong player/}).count(),0)
  const loadedRequests=await page.evaluate(()=>window.requests.length)
  const recordStarted=Date.now();await page.getByRole('button',{name:'Open development record FP TEST Saved Review A, 15:09:2026',exact:true}).click()
  await page.getByLabel('Saved development record',{exact:true}).waitFor({timeout:1000});const recordOpenMs=Date.now()-recordStarted;assert.ok(recordOpenMs<1000)
  assert.equal(await page.evaluate(()=>window.viewedEvaluationId),'evaluation-a-player-12')
  assert.equal(await page.evaluate(()=>window.requests.length),loadedRequests,'Already loaded saved records open without another network request')
  for(const copy of ['FP TEST Saved Review A','Exact A response for player-12','Near post, Far post','0'])await page.getByLabel('Saved development record',{exact:true}).getByText(copy,{exact:true}).waitFor()
  await page.getByText('No',{exact:true}).waitFor()
  for(const hidden of ['Restricted private response','Malformed rank response','Unmatched snapshot response','Restricted manager score','Unknown hidden score'])assert.equal(await page.getByText(hidden,{exact:true}).count(),0)
  assert.equal(await page.getByLabel('Finishing',{exact:true}).count(),0,'Saved detail never mounts an editable draft')
  await page.getByRole('button',{name:'Back to recent records',exact:true}).click()
  await page.getByRole('button',{name:'Open development record FP TEST Session B, 14:09:2026',exact:true}).click()
  await page.getByText('Exact B response for player-12',{exact:true}).waitFor();await page.getByText('Legacy finishing',{exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>window.viewedEvaluationId),'evaluation-b-player-12')
  assert.equal(await page.getByText('Exact A response for player-12',{exact:true}).count(),0)
  await page.evaluate(()=>window.team('other-team'));await page.getByLabel('Saved development record',{exact:true}).waitFor({state:'hidden',timeout:1000})
  assert.equal(await page.getByRole('button',{name:'Open development record FP TEST Saved Review A, 15:09:2026',exact:true}).count(),0)
  await page.evaluate(()=>window.team('team'));await page.getByText('FP TEST Player 12',{exact:true}).click();await expectProfile('player-12')
  await page.getByRole('button',{name:'Show recent records',exact:true}).click()
  await page.getByRole('button',{name:'Open development record FP TEST Saved Review A, 15:09:2026',exact:true}).click()
  await page.evaluate(()=>window.account('another-coach'));await page.getByLabel('Saved development record',{exact:true}).waitFor({state:'hidden',timeout:1000})
  assert.equal(await page.getByRole('button',{name:'Open development record FP TEST Saved Review A, 15:09:2026',exact:true}).count(),0)
  await page.evaluate(()=>window.account('coach'));await page.getByText('FP TEST Player 12',{exact:true}).click();await expectProfile('player-12');await page.getByRole('button',{name:'Show recent records',exact:true}).click()
  await page.getByRole('button',{name:'Open development record FP TEST Saved Review A, 15:09:2026',exact:true}).click()
  await page.evaluate(()=>window.role(0));await page.getByLabel('Saved development record',{exact:true}).waitFor({state:'hidden',timeout:1000})
  await page.evaluate(()=>window.role(30));await page.getByText('FP TEST Player 12',{exact:true}).click();await expectProfile('player-12');await page.getByRole('button',{name:'Show recent records',exact:true}).click()
  await page.getByRole('button',{name:'Open development record FP TEST Saved Review A, 15:09:2026',exact:true}).click()
  await page.screenshot({path:'output/playwright/coach-player-profile/saved-record-390.png',fullPage:true})
  await page.getByRole('button',{name:'Back to recent records',exact:true}).click()
  for(const mode of ['light','dark'])for(const width of [320,390]){
    await page.evaluate(mode=>window.mode(mode),mode);await page.setViewportSize({width,height:844})
    await page.getByRole('button',{name:'Back to Players',exact:true}).waitFor()
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await assertRenderedTextContrast(page, `compact Coach profile ${mode} ${width}`)
    await page.screenshot({path:'output/playwright/coach-player-profile/'+mode+'-'+width+'.png',fullPage:true})
  }
  await page.getByRole('button',{name:'Edit Player',exact:true}).click()
  await page.getByLabel('Player name',{exact:true}).waitFor()
  assert.equal(await page.getByLabel('Contact 2 email',{exact:true}).inputValue(),'second@example.test')
  await page.getByLabel('Contact 1 name',{exact:true}).fill('Edited Parent')
  assert.equal(await page.getByLabel('Contact 2 email',{exact:true}).inputValue(),'second@example.test')
  await page.getByRole('button',{name:'Add another contact',exact:true}).click()
  await page.getByLabel('Contact 3 name',{exact:true}).fill('Third Parent')
  await page.getByRole('button',{name:'Remove contact 3',exact:true}).click()
  assert.equal(await page.getByLabel('Contact 3 name',{exact:true}).count(),0)
  await page.getByRole('button',{name:'Back to player profile',exact:true}).click()
  await expectProfile('player-12')
  await page.getByRole('button',{name:'Edit Player',exact:true}).click()
  await page.getByLabel('Player name',{exact:true}).fill('FP TEST Renamed Player')
  await page.getByRole('button',{name:'Save Player',exact:true}).click()
  await page.getByText('FP TEST Renamed Player',{exact:true}).waitFor()
  await page.getByRole('button',{name:'Back to Players',exact:true}).click()
  await page.getByText('FP TEST Renamed Player',{exact:true}).waitFor()
  assert.equal(await page.getByText('FP TEST Player 12',{exact:true}).count(),0)
  await page.getByRole('button',{name:/Add Player/}).click()
  await page.getByLabel('Player name',{exact:true}).fill('FP TEST Created Player')
  await page.getByRole('button',{name:'Save Player',exact:true}).click()
  await expectProfile('created-player')
  await page.getByRole('button',{name:'Back to Players',exact:true}).click()
  await page.getByText('FP TEST Created Player',{exact:true}).waitFor()
  await page.getByText('FP TEST Created Player',{exact:true}).click()
  await page.getByRole('button',{name:'Edit Player',exact:true}).click()
  await page.getByLabel('Player name',{exact:true}).fill('FP TEST Deferred Save')
  const savesBefore = await page.evaluate(()=>{window.holdSave=true;return window.saved.length})
  // Invoke the real save handler twice before React can commit disabled state.
  await page.evaluate(()=>{void window.submitPlayerForm();void window.submitPlayerForm()})
  await page.waitForFunction(()=>typeof window.resolveSave==='function')
  assert.equal(await page.evaluate(()=>window.saved.length),savesBefore+1)
  await page.evaluate(()=>window.quickAdd())
  await page.waitForFunction(()=>document.querySelector('[aria-label="Player name"]')?.value==='')
  await page.getByLabel('Player name',{exact:true}).fill('FP TEST Unsaved New Player')
  await page.getByLabel('Contact 1 email',{exact:true}).fill('new-parent@synthetic.test')
  await page.evaluate(()=>window.resolveSave())
  await page.getByRole('button',{name:'Save Player',exact:true}).waitFor()
  assert.equal(await page.getByLabel('Player name',{exact:true}).inputValue(),'FP TEST Unsaved New Player')
  assert.equal(await page.getByLabel('Contact 1 email',{exact:true}).inputValue(),'new-parent@synthetic.test')
  assert.equal(await page.getByText('Player saved. Use the Parent invite button beside a contact to send their invitation.',{exact:true}).count(),0)
  await page.getByRole('button',{name:'Cancel',exact:true}).click()
  await page.getByText('FP TEST Deferred Save',{exact:true}).waitFor()
  await page.getByText('FP TEST Deferred Save',{exact:true}).click()
  await page.getByRole('button',{name:'Edit Player',exact:true}).click()
  await page.getByRole('button',{name:'Save Player',exact:true}).click()
  await page.getByRole('button',{name:'Saving...',exact:true}).waitFor()
  await page.evaluate(()=>window.quickAdd())
  await page.waitForFunction(()=>document.querySelector('[aria-label="Player name"]')?.value==='')
  await page.getByLabel('Player name',{exact:true}).fill('FP TEST Keep After Earlier Error')
  await page.evaluate(()=>{window.rejectSave();window.holdSave=false})
  await page.getByRole('button',{name:'Save Player',exact:true}).waitFor()
  assert.equal(await page.getByLabel('Player name',{exact:true}).inputValue(),'FP TEST Keep After Earlier Error')
  assert.equal(await page.getByText('Earlier save failed.',{exact:true}).count(),0)
  await page.getByRole('button',{name:'Cancel',exact:true}).click()
  await page.getByLabel('Search Players',{exact:true}).fill('Player 1')
  await page.evaluate(()=>window.fail=true)
  await page.getByText('FP TEST Player 14',{exact:true}).click()
  await page.getByText('Player details could not be loaded.',{exact:true}).waitFor()
  await page.getByRole('button',{name:'Try again',exact:true}).click()
  await expectProfile('player-14')
  assert.deepEqual(await page.evaluate(()=>window.requests.slice(-2)),['player-14','player-14'])
  await page.getByRole('button',{name:'Back to Players',exact:true}).click()
  assert.equal(await page.getByLabel('Search Players',{exact:true}).inputValue(),'Player 1')
  await page.evaluate(()=>window.hold='player-10')
  await page.getByText('FP TEST Player 10',{exact:true}).click()
  await page.getByText('Opening FP TEST Player 10...',{exact:true}).waitFor()
  await page.getByText('FP TEST Player 10',{exact:true}).waitFor({timeout:1000})
  assert.equal(await page.getByRole('button',{name:'Edit Player',exact:true}).count(),0)
  await page.getByRole('button',{name:'Back to Players',exact:true}).click()
  await page.getByText('FP TEST Player 11',{exact:true}).click()
  await page.getByRole('button',{name:'Show match stats',exact:true}).waitFor()
  assert.equal(await page.getByRole('button',{name:'Show private notes',exact:true}).getAttribute('aria-expanded'),'false')
  await expectProfile('player-11')
  await page.evaluate(()=>window.pending['player-10']())
  assert.equal(await page.getByText('Private profile for player-10',{exact:true}).count(),0)
  await page.evaluate(()=>window.setParentLinks([{id:'former-link',email:'former@example.test',status:'active'}]))
  await page.getByRole('button',{name:'Refresh player details',exact:true}).click()
  await page.getByRole('button',{name:'Show parent and player contacts',exact:true}).click()
  await page.getByText('Additional Parent access',{exact:true}).waitFor()
  await page.getByText('former@example.test',{exact:true}).waitFor()
  await page.getByRole('button',{name:'Remove Parent access',exact:true}).click()
  await page.getByRole('button',{name:'Keep access',exact:true}).click()
  await page.getByText('former@example.test',{exact:true}).waitFor()
  await page.getByRole('button',{name:'Remove Parent access',exact:true}).click()
  await page.getByRole('button',{name:'Confirm remove access',exact:true}).click()
  await page.getByText('Additional Parent access',{exact:true}).waitFor({state:'hidden'})
  await page.evaluate(()=>window.readOnly(true))
  await page.getByRole('button',{name:'Edit Player',exact:true}).waitFor({state:'hidden'})
  await page.getByLabel('Search Players',{exact:true}).waitFor()
  assert.equal(await page.getByText('Private profile for player-11',{exact:true}).count(),0)
  await page.evaluate(()=>window.quickAdd())
  assert.equal(await page.getByLabel('Player name',{exact:true}).count(),0,'Read-only quick action cannot open a new player form')
  await page.evaluate(()=>{window.readOnly(false);window.matchday();window.quickAdd();window.inviteCalls=[];window.failInviteEmail='fail@example.test'})
  await page.getByLabel('Player name',{exact:true}).fill('FP TEST Automatic Invites')
  assert.equal(await page.evaluate(()=>window.currentPlayerSection),'Squad','Floating plus defaults to Squad without requiring a hidden Trial selection to be corrected')
  assert.equal(await page.getByRole('button',{name:'Trial',exact:true}).count(),0)
  for(const width of [320,390]) {
    await page.setViewportSize({width,height:844})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.screenshot({path:'output/playwright/coach-player-profile/squad-add-'+width+'.png',fullPage:true})
  }
  await page.getByLabel('Contact 1 email',{exact:true}).fill('auto@example.test')
  await page.getByRole('button',{name:'Add another contact',exact:true}).click()
  await page.getByLabel('Contact 2 email',{exact:true}).fill('fail@example.test')
  await page.evaluate(()=>{void window.submitPlayerForm();void window.submitPlayerForm()})
  await page.getByText('Player saved. An invitation could not be sent. Edit the player and select Save Player to retry.',{exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>window.saved.at(-1).section),'Squad')
  assert.deepEqual(await page.evaluate(()=>window.inviteCalls),['auto@example.test','fail@example.test'])
  await page.getByText('Invite sent awaiting acceptance',{exact:true}).waitFor()
  await page.getByText('Invite failed: Save the player again to retry.',{exact:true}).waitFor()
  await page.screenshot({path:'output/playwright/coach-player-profile/matchday-invite-status.png',fullPage:true})
  await page.evaluate(()=>window.failInviteEmail='')
  await page.getByRole('button',{name:'Edit Player',exact:true}).click()
  await page.getByRole('button',{name:'Save Player',exact:true}).click()
  await page.getByText('Player saved. See each contact for their invitation status.',{exact:true}).waitFor()
  assert.equal(await page.getByText('Invite sent awaiting acceptance',{exact:true}).count(),2)
  const sentBeforeEdit=await page.evaluate(()=>window.inviteCalls.length)
  await page.getByRole('button',{name:'Edit Player',exact:true}).click()
  await page.getByLabel('Player name',{exact:true}).fill('FP TEST Edited Automatic Invites')
  await page.getByRole('button',{name:'Save Player',exact:true}).click()
  await page.getByText('FP TEST Edited Automatic Invites',{exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>window.inviteCalls.length),sentBeforeEdit)
  await page.getByRole('button',{name:'Back to Players',exact:true}).click()
  await page.getByRole('button',{name:/Add Player/}).click()
  await page.getByLabel('Player name',{exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>window.currentPlayerSection),'Squad','Regular Add Player uses the same Matchday default')
  await page.getByRole('button',{name:'Cancel',exact:true}).click()
  await page.getByRole('button',{name:/Add Player/}).click()
  await page.getByLabel('Player name',{exact:true}).fill('FP TEST Adult Login')
  await page.getByRole('button',{name:'Adult Player',exact:true}).click()
  await page.getByLabel('Player date of birth (DD:MM:YYYY)',{exact:true}).fill('13:11:1996')
  await page.getByLabel('Contact 1 email',{exact:true}).fill('adult@example.test')
  const priorParentInvites = await page.evaluate(() => window.inviteCalls.length)
  await page.getByRole('button',{name:'Save Player',exact:true}).click()
  await page.getByText('Invitation sent. Delivery is unconfirmed; waiting for the player to accept.',{exact:true}).waitFor()
  assert.equal(await page.evaluate(() => window.saved.at(-1).dateOfBirth), '1996-11-13')
  assert.equal(await page.evaluate(() => window.adultInvite), 'created-player')
  assert.equal(await page.evaluate(() => window.inviteCalls.length), priorParentInvites)
  await page.evaluate(() => { window.adultStatus='linked' })
  await page.getByRole('button',{name:'Refresh Player account status'}).click()
  await page.getByText('Player account linked',{exact:true}).waitFor()
  assert.equal(await page.evaluate(() => window.adultStatusChecks), 2)
  await page.evaluate(() => { window.adultStatus='parent_linked';window.setParentLinks([{id:'legacy-link',email:'former@example.test',status:'active'}]) })
  await page.getByRole('button',{name:'Refresh player details',exact:true}).click()
  await page.getByRole('button',{name:'Show parent and player contacts',exact:true}).click()
  await page.getByText('Another account has Parent access to this player record. Ask the club to review that link.',{exact:true}).waitFor()
  await page.evaluate(() => { window.adultStatus='not_invited' })
  await page.getByRole('button',{name:'Remove Parent access',exact:true}).click()
  await page.getByRole('button',{name:'Confirm remove access',exact:true}).click()
  await page.getByText('Player account not linked. Save the player to send an invitation.',{exact:true}).waitFor()
  await page.evaluate(() => {
    window.profileCache['playerDetail:created-player'] = {
      player: { id:'created-player', clubId:'club', teamId:'team', playerName:'FP TEST Adult Login', positions:[], parentContacts:[] },
      evaluations: [], fields: [], sessions: [], parentLinks: [],
      matchStats: { season:{startDate:'2026-07-01',endDate:'2027-06-30'}, goals:99 },
    }
    window.statsError=403
  })
  await page.getByRole('button',{name:'Show match stats',exact:true}).click()
  await page.getByText('Access to these match stats has changed.',{exact:true}).waitFor()
  await page.waitForFunction(()=>window.profileCache['playerStats:created-player']?.denied===true)
  await page.getByRole('button',{name:'Hide match stats',exact:true}).click()
  await page.getByRole('button',{name:'Show match stats',exact:true}).click()
  await page.getByText('Access to these match stats has changed.',{exact:true}).waitFor()
  assert.equal(await page.getByText('99',{exact:true}).count(),0)
  await page.evaluate(()=>{window.statsError=503;window.role(31)})
  await page.getByLabel('Search Players',{exact:true}).waitFor()
  await page.getByText('FP TEST Adult Login',{exact:true}).click()
  await page.getByRole('button',{name:'Show match stats',exact:true}).click()
  await page.getByText('Match stats could not be refreshed.',{exact:true}).waitFor()
  assert.equal(await page.getByText('99',{exact:true}).count(),0,'Saved permission denial suppresses legacy stats after the screen remounts without a network response')
  const action = name => page.getByRole('button',{name,exact:true})
  await action('Show player details').click()
  assert.equal(await action('Delete from team').count(),0)
  await page.evaluate(()=>window.role(50))
  page.setDefaultTimeout(4000)
  await page.getByText('FP TEST Player 14',{exact:true}).click()
  await action('Show player details').click()
  await action('Delete from team').click()
  await page.getByText('Existing events and invitations will stay unchanged.',{exact:true}).waitFor()
  await action('Cancel').click()
  assert.deepEqual(await page.evaluate(()=>window.removals),[])
  await action('Delete from team').click()
  await page.getByRole('checkbox',{name:'Also remove from upcoming team events'}).click()
  await page.getByText(/Upcoming events affected: 3/).waitFor()
  await page.getByText(/This player belongs to more than one team/).waitFor()
  await page.evaluate(()=>Promise.all(document.getAnimations().map(animation=>animation.finished)))
  await page.screenshot({path:'output/playwright/coach-player-profile/team-removal.png'})
  await action('Remove from team and events').click()
  await page.getByText(/FP TEST Player 14 removed from this team/).waitFor()
  assert.equal(await page.getByText('FP TEST Player 14',{exact:true}).count(),0)
  assert.deepEqual(await page.evaluate(()=>window.removals),[['team','player-14','team_and_future_events']])
  await page.getByText('FP TEST Player 13',{exact:true}).click()
  await action('Show player details').click()
  await action('Delete from team').click()
  await action('Remove from team only').click()
  await page.getByText(/FP TEST Player 13 removed from this team/).waitFor()
  assert.deepEqual(await page.evaluate(()=>window.removals.at(-1)),['team','player-13','team_only'])
  await page.evaluate(()=>window.secondary='player-15')
  await page.getByText('FP TEST Player 15',{exact:true}).click()
  await action('Delete from team').click()
  await action('Cancel').click()
  assert.equal(await action('Edit Player').count(),0)
  assert.equal(await action('Show private notes').count(),0)
  assert.equal(await page.evaluate(()=>window.removals.length),2)
  await action('Back to Players').click()
  await page.getByText('FP TEST Player 9',{exact:true}).click()
  await action('Delete from team').click()
  await page.getByText(/Restore them within three months/).waitFor()
  assert.equal(await action('Remove from team only').count(),0)
  assert.equal(await page.getByRole('checkbox',{name:'Also remove from upcoming team events'}).count(),0)
  await action('Cancel').click()
  assert.equal(await page.evaluate(()=>window.removals.length),2)
  await action('Delete from team').click()
  await action('Archive player').click()
  await page.getByText(/FP TEST Player 9 archived/).waitFor()
  assert.deepEqual(await page.evaluate(()=>window.removals.at(-1)),['team','player-9','archive'])
  assert.equal(await page.getByText('FP TEST Player 9',{exact:true}).count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS: Exact saved development A/B records, selected-player guard, read-only authorised snapshot responses, legacy fallback, team/account/role revocation and immediate open ('+recordOpenMs+'ms). Coach player profiles preserve contacts, reject duplicate saves, preserve newer Quick Add forms after delayed save success/error, retain filters, reject late detail responses, preserve permissions, and render at 320/390px in light/dark themes.')
} finally {await browser.close()}
