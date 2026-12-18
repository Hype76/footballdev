import assert from 'node:assert/strict'
import { assertRenderedTextContrast } from './helpers/rendered-text-contrast.mjs'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parse } from '@babel/parser'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const root = process.cwd(), modules = path.join(root, 'apps/parent-mobile/node_modules')
async function extract(file, names) {
  const source = await readFile(file, 'utf8')
  const nodes = parse(source, { sourceType: 'module', plugins: ['jsx'] }).program.body.map(node => node.type === 'ExportNamedDeclaration' ? node.declaration : node)
  return names.map(name => { const node = nodes.find(node => node?.type === 'FunctionDeclaration' && node.id.name === name); assert.ok(node, name); return source.slice(node.start, node.end) }).join('\n')
}
const portal = (await extract('apps/parent-mobile/src/ParentPortalScreens.js', ['PortalFeatureHeading', 'PortalFeatureLink', 'InvitationsScreen', 'MatchdayScreen', 'ParentMatchFormationPlan', 'FormationPresentation', 'FormationSubsStrip', 'isConfirmedGoalkeeperPlacement', 'formationShirtNumber', 'MatchCard', 'scoreVisible', 'MatchStatusBadge', 'MatchdayAction', 'InvitationResponseControl', 'ParentCarpoolControl', 'IconChoice', 'IconAction', 'Button', 'invitationResponsePresentation', 'invitationToneColor', 'volunteerIconKey', 'colorsFor', 'usePortalStyles', 'formatDateOnly', 'formatDate', 'labelize', 'normalizeText']))
  .replaceAll('../../mobile-core/assets/formation-shirt-white.png', './apps/mobile-core/assets/formation-shirt-white.png')
  .replaceAll('../../mobile-core/assets/formation-shirt-gold.png', './apps/mobile-core/assets/formation-shirt-gold.png')
const invitationCore = await extract('apps/parent-mobile/src/parentPortalData.js', ['getInvitationResponseOptions', 'getParentVolunteerRoleLabel', 'isParentInvitationActionable'])
const formationCore = await extract('apps/mobile-core/src/parentFormationBoardCore.js', ['getParentFormationPlayerLabel', 'getParentFormationPitchPercent', 'getNamedParentFormationPlayers'])
const appSource = await readFile('apps/parent-mobile/App.js', 'utf8')
const handlers = appSource.slice(appSource.indexOf('  async function handleInvitationResponse('), appSource.indexOf('  async function handleAddToCalendar('))
const childChange = appSource.slice(appSource.indexOf('  function handleChildChange('), appSource.indexOf('  async function handleRemoveOwnPlayerAccess('))
const app = await extract('apps/parent-mobile/App.js', ['SyncStatus', 'Notice', 'createParentAppPalette', 'createParentAppStyles'])
const kit = await extract('apps/mobile-core/src/ClubKitDisplay.js', ['ClubKitDisplay']).then(source => source.replaceAll('../assets/', './apps/mobile-core/assets/'))
const entry = `import {PostedText} from "./apps/mobile-core/src/PinnedEventNotes.js";
import {getParentBadgeColours,getParentStatusColours,PARENT_FAN_SIGN_IN_COLOURS,PARENT_POLL_SEPARATOR_COLOUR} from './apps/mobile-core/src/parentStatusColours.js';
import {useAttendanceUiGuard} from './apps/mobile-core/src/useAttendanceOutbox.js';
import {useMobileActivity} from './apps/mobile-core/src/MobileActivityContext.js';
import {MobileFailureNotice} from './apps/mobile-core/src/MobileFailureNotice.js';
import {MobileLoadingStatus} from './apps/mobile-core/src/MobileHeaderActivity.js';
import {MatchTeamsLine} from './apps/mobile-core/src/MatchTeamsLine.js';

import {FormationPitchLines,FormationPlayerArtwork,FormationSubArtwork,formationVisualStyles} from './apps/mobile-core/src/FormationBoardVisuals.js';
import {getFormationMarkerVisualPosition} from './apps/mobile-core/src/formationVisualCore.js';
import {focusParentFormationBoard} from './apps/parent-mobile/src/parentFormationFocus.js';
import React,{useState,useMemo,useEffect,useRef} from 'react';import {createRoot} from 'react-dom/client';
import {View,Text,Pressable,StyleSheet,Platform,Image,Modal,SafeAreaView,ScrollView} from 'react-native';
import {ScorerGuidePulse} from './apps/parent-mobile/src/ParentScorerGuide.js';
import {ClubFeatureWave} from './apps/mobile-core/src/ClubFeatureWave.js';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
const MATCHDAY_STADIUM=require('./apps/mobile-core/assets/matchday-stadium.png');
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import ParentIcon from './apps/parent-mobile/src/ParentIcon.js';
import {MatchTypeIcon} from './apps/parent-mobile/src/MatchTypeIcon.js';
import {HomeAwayIcon} from './apps/parent-mobile/src/HomeAwayIcon.js';
import {PitchTypeIcon} from './apps/parent-mobile/src/PitchTypeIcon.js';
import {createParentMobileTheme,DEFAULT_PARENT_MOBILE_THEME,resolveParentMobileBranding} from './apps/mobile-core/src/parentThemeCore.js';
import {getParentMatchGroups,getParentMatchStatusLabel,getParentScorerInterestInvitation,getParentMatchDirectionsUrl} from './apps/parent-mobile/src/parentExperience.js';
import {getParentMatchTimeline,getParentScorerMatches,getParentScorerActionLabel,isParentScorerGuideMatch} from './apps/parent-mobile/src/parentScorerCore.js';
import {canChangeParentMatchAvailability,getParentMatchAttendanceInvitation,getParentMatchAvailability,getParentMatchSquadStatus,getParentMatchVolunteerInvitations} from './apps/parent-mobile/src/parentMatchAvailability.js';
import {getParentInvitationCounts,getParentInvitationEventKey,getParentInvitationSections,groupParentInvitationsByEvent,getParentInvitationLockReason,isParentInvitationOptionSelected} from './apps/parent-mobile/src/parentPresentationCore.js';
import {getParentEventPresentation} from './apps/parent-mobile/src/parentEventPresentation.js';
import {getMatchDayShirtChoiceLabel} from './src/lib/matchday-model.js';
import {getMatchDayLifecycleState} from './src/lib/matchday-lifecycle.js';
import {getCoachMatchDayPresentation} from './apps/mobile-core/src/coachMatchDayCore.js';
import {getMatchDayDisplayName,getMatchDayShootoutScore} from './src/lib/matchday-display.js';
import {formatParentProductDateTime,formatParentProductTime} from './apps/mobile-core/src/parentDateTimeCore.js';
import {formatMatchAddedTimeClock} from './src/lib/matchday-event-time.js';
import {buildCompletedMatchEventPresentation} from './src/lib/matchday-final-report.js';
const normalize = (value) => String(value ?? '').trim();
const VOLUNTEER_ROLE_STATUS_LABEL='Volunteer role status',getResourceDisplayTitle=()=> 'Resource';
const BrandLoader=()=>null,useConfirmedConnectionIssue=value=>value;
const ResourceState=()=>null;
const Share={share:async ({message})=>{window.sharedFixture=message}};
const ScorerControls=()=> <Text>Authorised scorer controls</Text>;
const LiveMatchFollowAction=()=>null;
const supabase={},peekMobileClubKits=()=>({}),loadMobileClubKits=async()=>({}),peekMobileTeamKits=()=>({}),loadMobileTeamKits=async()=>({}),kitLabel=()=> 'Home kit';
const mobileKitImageStorage={resolve:async uri=>uri};
const kitImageUrl=()=> 'data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="blue"/></svg>').toString('base64')}';
let theme;const useParentTheme=()=>theme;
${kit}\n${invitationCore}\n${formationCore}\n${portal}\n${app}
const initial={id:'match',teamId:'team',clubId:'club',clubName:'Cambourne Town FC',teamName:'U14 JPL 26/27',opponent:'Peterborough Junior Blues U14',status:'scheduled',timerStatus:'not_started',currentMatchPhase:'pre_match',matchDate:'2099-09-19',arrivalTime:'10:00:00',kickoffTime:'10:45:00',venueName:'Bourne AGP',venueAddress:'Fontwell Drive PE10 0YE',fixtureType:'cup',homeAway:'away',shirtChoice:'home',pitchType:'3g',homeScore:0,awayScore:0,notes:'Please arrive at 10:00.',confirmedTeam:['Synthetic Player'],availabilityStatus:'available',squadDecisionState:'selected',events:[],formationPlan:{title:'Published Match Plan',gameFormat:'7v7',formationPresetKey:'7v7-2-3-1',placements:[{playerId:'centre-defender',displayName:'Centre Defender',x:0.5,y:0.82,positionGroup:'defender'},{playerId:'keeper',displayName:'Goalkeeper',shirtNumber:'1',x:0.5,y:0.94,positionGroup:'goalkeeper'},{playerId:'starter',displayName:'Published Starter',shirtNumber:'9',x:0.5,y:0.6},{playerId:'edge-left',displayName:'Left Defender',shirtNumber:'3',x:0.04,y:0.42},{playerId:'edge-right',displayName:'Right Defender',shirtNumber:'2',x:0.96,y:0.42}],bench:[{playerId:'bench',displayName:'Published Bench',shirtNumber:'12',state:'bench'}],notes:'PRIVATE COACH NOTE',unselectedPlayers:[{displayName:'UNSELECTED PRIVATE PLAYER'}]}};
const parentLink={id:'parent',clubId:'club',playerId:'child',linkType:'parent'};
const initialInvitation={invitationId:'invitation',eventId:'match',childId:'child',parentLinkId:'parent',sourceRecordId:'request',invitationType:'match_attendance',invitationState:'active',canRespond:true,canChangeResponse:true,responseState:'available',carpoolEnabled:true};
const getParentFriendlyError=(error)=>error.message,saveParentOfflineSelection=async()=>{};
const respondToParentInvitation=async(user,invitation,response)=>{window.calls.push(['attendance',user.selectedParentLinkId,invitation.sourceRecordId,response]);if(window.defer)await new Promise((resolve,reject)=>window.pending.push(error=>error?reject(new Error(error)):resolve()));window.server={...window.server,availabilityStatus:response};if(invitation.invitationId===window.serverInvitation.invitationId)window.serverInvitation={...window.serverInvitation,responseState:response,isPending:false};else window.serverExtraInvitations=window.serverExtraInvitations.map(item=>item.invitationId===invitation.invitationId?{...item,responseState:response,isPending:false}:item)};
const setParentMatchTransport=async(user,invitation,mode)=>{window.calls.push(['transport',user.selectedParentLinkId,invitation.sourceRecordId,mode]);window.serverInvitation={...window.serverInvitation,transportNeedsLift:mode==='needs_lift',transportCanOfferLift:mode==='offering_lift',transportRespondedAt:'2099-01-01'};window.server={...window.server,squadTransport:[{playerId:'child',playerName:'Synthetic Player',needsLift:mode==='needs_lift',canOfferLift:mode==='offering_lift'}]}};
window.calls=[];window.pending=[];window.server=initial;window.serverInvitation=initialInvitation;window.serverExtraInvitations=[];
function App(){const[match,setMatch]=useState(initial),[suppressFormation,setSuppressFormation]=useState(false),[mode,setMode]=useState('light'),[accent,setAccent]=useState('#075293'),[offline,setOffline]=useState(false),[warning,setWarning]=useState(false),[activeActionId,setActiveActionId]=useState(''),[notice,setNotice]=useState(null),[invitationRows,setInvitationRows]=useState([initialInvitation]),[selectedLinkId,setSelectedLinkId]=useState('parent'),[linkType,setLinkType]=useState('parent'),[showList,setShowList]=useState(false),[fixtures,setFixtures]=useState([]);
const [invitation]=invitationRows;
const setInvitation=update=>setInvitationRows(([first,...rest])=>[typeof update==='function'?update(first):update,...rest]);
const[screen,setScreen]=useState('matchday'),[target,setTarget]=useState('invitation');
const isOffline=offline,selectedMobileUser={id:'account',selectedParentLinkId:selectedLinkId},link={...parentLink,id:selectedLinkId,playerId:selectedLinkId==='parent'?'child':'other-child',linkType},parentLinks=[parentLink,{id:'other'}];
const selectedLink=link,adultLink=null;
const parentSyncScopeRef=useRef(''),parentActionScopeRef=useRef(0),invitationResponsesInFlight=useRef(new Set()),requestIdRef=useRef(0);parentSyncScopeRef.current='account:'+selectedLinkId;
const setChildSwitcherOpen=()=>{},setActiveTab=()=>{};
const scrollViewRef=useRef(null),contentColumnRef=useRef(null);
const setResources=update=>setInvitationRows(items=>update({invitations:{items}}).invitations.items);
const attendanceOutbox={enqueue:async()=>{if(window.defer)await new Promise((resolve,reject)=>window.pending.push(error=>error?reject(new Error(error)):resolve()));const patch={responseState:'available',attendancePending:true,attendancePendingStatus:'pending'};if(window.preserveQueueOnRefresh)window.serverInvitation={...window.serverInvitation,...patch};setInvitation(item=>({...item,...patch}))}};
async function loadParentData(){window.refreshes=(window.refreshes||0)+1;if(window.deferRefresh)await new Promise(resolve=>window.pendingRefresh=resolve);setMatch(window.server);setInvitationRows([window.serverInvitation,...window.serverExtraInvitations])}
${handlers}\n${childChange}
window.suppressFormation=setSuppressFormation;window.match=patch=>setMatch({...initial,...patch});window.mode=setMode;window.accent=setAccent;window.offline=setOffline;window.warning=setWarning;window.linkType=setLinkType;window.switchChild=handleChildChange;window.list=setShowList;window.fixtures=patches=>setFixtures(patches.map(p=>({...initial,...p})));window.invitation=patch=>setInvitation({...initialInvitation,...patch});window.refresh=loadParentData;window.current={activeActionId,notice,selectedLinkId,warning,offline};
window.screen=setScreen;window.target=setTarget;
window.extraInvitations=rows=>{window.serverExtraInvitations=rows.map(patch=>({...initialInvitation,...patch}));setInvitationRows(([first])=>[first,...window.serverExtraInvitations])};
const tokens=createParentMobileTheme({mode,polished:true,selectedLink:{themeAccent:accent}}).tokens,palette=createParentAppPalette(tokens);theme={palette,styles:createParentAppStyles(tokens)};
return <ScrollView testID="response-scroll" ref={scrollViewRef} style={{height:420}}><View ref={contentColumnRef} style={{padding:16,backgroundColor:palette.background,minHeight:'100vh'}}>
<SyncStatus cacheState={{source:'cache',stale:true}} isOffline={offline} summary={{waiting:0,needsAttention:0}}/>
{warning?<Notice compact tone="warning" message="Could not refresh. Showing saved information." onDismiss={()=>setWarning(false)}/>:null}
{notice?<Notice message={notice.message} tone={notice.tone} onDismiss={()=>setNotice(null)}/>:null}
{screen==='invites'?<><View style={{height:120}}/><InvitationsScreen activeActionId={activeActionId} isOffline={isOffline} link={link} resource={{items:invitationRows}} targetInvitationId={target} themeTokens={tokens} onBackTarget={()=>{window.backCalls=(window.backCalls||0)+1;setTarget('')}} onRespond={handleInvitationResponse} onTransport={handleMatchTransport}/><View style={{height:500}}/></>:<MatchdayScreen suppressParentFormation={suppressFormation} formationViewportHeight={420} onFocusFormation={target=>focusParentFormationBoard(target,contentColumnRef.current,scrollViewRef.current)} activeActionId={activeActionId} isOffline={isOffline} invitations={fixtures.length?fixtures.map(f=>({...initialInvitation,eventId:f.id,invitationState:f.demoInvitationState||'active'})):invitationRows} selectedMatch={showList?null:match} resource={{items:fixtures.length?fixtures:[match]}} clubKits={{home:{}}} link={link} themeTokens={tokens} onBack={()=>window.action='back'} onAddToCalendar={()=>window.action='calendar'} onOpenLink={()=>window.action='directions'} onOpen={()=>setShowList(false)} onRespond={handleInvitationResponse} onTransport={handleMatchTransport}/>}
</View></ScrollView>}
createRoot(document.getElementById('root')).render(<App/>);`
const result = await build({ stdin: { contents: entry, resolveDir: root, loader: 'jsx' }, bundle: true, write: false, jsx: 'automatic', loader: { '.js': 'jsx', '.ttf': 'dataurl', '.png': 'dataurl' }, platform: 'browser', conditions: ['browser'], mainFields: ['browser', 'module', 'main'], resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'], nodePaths: [modules], alias: { react: path.join(modules, 'react'), 'react-dom': path.join(modules, 'react-dom'), 'react-native': path.join(modules, 'react-native-web') }, define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'globalThis' }, banner: { js: 'globalThis.process={env:{NODE_ENV:"production"}};' } })
const browser = await chromium.launch({ headless: true })
await mkdir('output/playwright/parent-compact', { recursive: true })
await writeFile('output/playwright/parent-compact/matchday-preview.js', result.outputFiles[0].text)
await writeFile('output/playwright/parent-compact/matchday-preview.html', '<html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0"><div id="root"></div><script src="./matchday-preview.js"></script></body></html>')
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } }), errors = []
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message) })
  await page.setContent('<html><body style="margin:0"><div id="root"></div></body></html>')
  await page.addScriptTag({ content: result.outputFiles[0].text })
  await page.getByRole('button', { name: 'Back to Matchday' }).waitFor()
  await page.waitForFunction(() => [...document.images].some(image => image.src.startsWith('data:image/svg+xml') && image.naturalWidth === 40))
  await page.evaluate(() => window.suppressFormation(true))
  await page.getByRole('button', { name: 'Show formation', exact: true }).waitFor({ state: 'detached' })
  assert.equal(await page.getByText('Published Match Plan', { exact: true }).count(), 0, 'cached Parent formation remains hidden')
  await page.evaluate(() => window.suppressFormation(false))
  await page.getByRole('button', { name: 'Show formation', exact: true }).click()
  await page.waitForFunction(() => {
    const pitch = document.querySelector('[aria-label="Published Match Plan | 7v7 pitch"]')
    if (!pitch) return false
    const bounds = pitch.getBoundingClientRect()
    return bounds.top >= 0 && bounds.bottom <= 420
  })
  await page.getByText('Published Starter', { exact: true }).waitFor()
  await page.getByText('Published Bench', { exact: true }).waitFor()
  const focusedPitch = await page.getByLabel('Published Match Plan | 7v7 pitch', { exact: true }).boundingBox()
  assert.ok(focusedPitch, 'published formation pitch renders')
  assert.ok(focusedPitch.y + focusedPitch.height <= 420, 'focused formation pitch fits the measured content viewport')
  assert.equal(Math.round(focusedPitch.height), 408, 'formation pitch reserves a small viewport inset')
  for (const name of ['Left Defender', 'Right Defender']) {
    const box = await page.getByText(name, { exact: true }).boundingBox()
    assert.ok(box && box.x >= 0 && box.x + box.width <= 390, `${name} remains within the portrait pitch viewport`)
  }
  assert.ok(await page.evaluate(() => [...document.images].some((image) => image.naturalWidth > 200 && image.naturalHeight > 200)), 'published formation shirts render as image assets')
  const marker = page.getByLabel('Published Starter, shirt 9', { exact: true })
  const markerImage = await marker.locator('img').boundingBox()
  assert.equal(Math.round(markerImage.width), 36, 'Parent uses compact shirt artwork on a constrained pitch')
  assert.equal(Math.round(markerImage.height), 32, 'Parent keeps compact shirt artwork readable')
  assert.equal(await page.getByText('Published Starter', { exact: true }).evaluate(el => getComputedStyle(el).fontSize), '11px', 'compact player names remain readable')
  assert.equal(await page.getByText('Published Starter', { exact: true }).evaluate(el => getComputedStyle(el).color), 'rgb(255, 255, 255)', 'Coach white name labels in Parent')
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    const detailNames = page.getByRole('heading', { name: 'Peterborough Junior Blues U14 v Cambourne Town FC', exact: true })
    for (const name of ['Peterborough Junior Blues U14', 'Cambourne Town FC']) {
      const textStyle = await detailNames.getByText(name, { exact: true }).evaluate(element => {
        const style = getComputedStyle(element)
        return { color: style.color, whiteSpace: style.whiteSpace, background: style.backgroundColor }
      })
      assert.deepEqual(textStyle, { color: 'rgb(255, 255, 255)', whiteSpace: 'pre-wrap', background: 'rgba(0, 0, 0, 0)' }, `Fixture banner wraps long team names at ${width}px`)
    }
    const defender = await page.getByText('Centre Defender', { exact: true }).boundingBox()
    const goalkeeper = await page.getByLabel('Goalkeeper, shirt 1, goalkeeper', { exact: true }).locator('img').boundingBox()
    assert.ok(defender.y + defender.height + 4 <= goalkeeper.y, `Defender name clears the goalkeeper at ${width}px`)
  }
  const pitch = await page.getByLabel('Published Match Plan | 7v7 pitch', { exact: true }).boundingBox()
  for (const name of ['Left Defender', 'Right Defender']) {
    const label = await page.getByText(name, { exact: true }).boundingBox()
    assert.ok(label.x >= pitch.x && label.x + label.width <= pitch.x + pitch.width + 1, 'Edge labels stay inside the pitch')
  }
  await page.screenshot({ path: 'output/playwright/parent-compact/formation-expanded.png', fullPage: true })
  assert.equal(await page.getByText('PRIVATE COACH NOTE', { exact: true }).count(), 0)
  assert.equal(await page.getByText('UNSELECTED PRIVATE PLAYER', { exact: true }).count(), 0)
  await page.getByText('Hide', { exact: true }).click()
  await page.getByRole('button', { name: 'Hide formation', exact: true }).click()
  assert.equal(await page.getByText('Match plans', { exact: true }).count(), 0)
  await page.evaluate(() => window.match({ formationPlan: null, formationPlans: [] }))
  await page.getByRole('button', { name: 'Show formation', exact: true }).waitFor({ state: 'detached' })
  assert.equal(await page.getByRole('button', { name: 'Show formation', exact: true }).count(), 0)
  await page.evaluate(() => window.match({}))
  await page.getByRole('button', { name: 'Show formation', exact: true }).waitFor()
  for (const text of ['Scheduled', 'Pre-match', 'Score', 'Match timer', 'Parent view', 'Match Timeline', 'Fixture details', 'Showing saved information while the latest update is checked.']) assert.equal(await page.getByText(text, { exact: true }).count(), 0, text)
  assert.equal(await page.getByText('Authorised scorer controls').count(), 0)
  for (const [name, action] of [['Back to Matchday', 'back'], ['Add to Google Calendar', 'calendar'], ['Get directions', 'directions']]) {
    const button = page.getByRole('button', { name, exact: true })
    assert.equal(await button.evaluate(element => getComputedStyle(element).borderTopWidth), name === 'Get directions' ? '1px' : '0px')
    await button.click()
    assert.equal(await page.evaluate(() => window.action), action)
  }
  await page.getByRole('button', { name: 'Share fixture details', exact: true }).click()
  const sharedFixture = await page.evaluate(() => window.sharedFixture)
  assert.match(sharedFixture, /Peterborough Junior Blues U14.*Cambourne Town FC/)
  assert.match(sharedFixture, /Bourne AGP/)
  assert.doesNotMatch(sharedFixture, /Please arrive|Synthetic Player|PRIVATE COACH NOTE/)
  await page.evaluate(() => window.extraInvitations([
    { invitationId: 'fixture-linesman', invitationType: 'match_role', roleType: 'linesman', responseState: 'awaiting_response' },
    { invitationId: 'other-match-referee', eventId: 'other-match', invitationType: 'match_role', roleType: 'referee', responseState: 'awaiting_response' },
  ]))
  await page.getByRole('button', { name: 'Volunteer to help', exact: true }).click()
  await page.getByRole('heading', { name: 'Volunteer requests for this match' }).waitFor()
  assert.equal(await page.getByText('Referee', { exact: true }).count(), 0)
  await page.getByText('Linesman', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Volunteer to help', exact: true }).click()
  await page.evaluate(() => window.extraInvitations([]))
  const stadium = page.getByTestId('matchday-stadium-art')
  const checkStadium = async () => {
    await stadium.waitFor()
    assert.equal(await stadium.evaluate(element => getComputedStyle(element).opacity), '1')
    const image = stadium.locator('img')
    await image.waitFor({ state: 'attached' })
    await page.waitForFunction(() => {
      const img = document.querySelector('[data-testid="matchday-stadium-art"] img')
      return img?.complete && img.naturalWidth > 0
    })
  }
  await page.evaluate(() => window.accent('#777777'))
  await checkStadium()
  await assertRenderedTextContrast(page, 'Parent fixture with a mid-grey club colour')
  await page.evaluate(() => window.accent('#075293'))
  await checkStadium()
  await page.getByTestId('response-scroll').evaluate(element => { element.style.height = '820px'; element.scrollTop = 0 })
  await page.screenshot({ path: 'output/playwright/parent-compact/fixture-redesign.png' })
  await page.getByTestId('response-scroll').evaluate(element => { element.style.height = '420px' })
  await page.getByRole('button', { name: 'See squad (1)' }).click()
  await page.getByText('Synthetic Player', { exact: true }).waitFor()
  await page.waitForFunction(() => {
    const heading = [...document.querySelectorAll('*')].find(element => element.textContent === 'Selected squad')
    if (!heading) return false
    const bounds = heading.parentElement.getBoundingClientRect()
    return bounds.top >= 0 && bounds.bottom <= 420
  })
  await page.getByRole('button', { name: 'Hide squad' }).click()
  await page.evaluate(() => window.match({ confirmedTeam: Array.from({ length: 16 }, (_, i) => `Squad Player ${i + 1}`) }))
  await page.getByRole('button', { name: 'See squad (16)' }).click()
  await page.waitForFunction(() => {
    const heading = [...document.querySelectorAll('*')].find(element => element.textContent === 'Selected squad')
    const bounds = heading?.getBoundingClientRect()
    return bounds && bounds.top >= 0 && bounds.bottom < 100
  })
  await page.getByText('Squad Player 16', { exact: true }).scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: 'Hide squad' }).click()
  await page.evaluate(() => window.match({}))
  await page.getByRole('button', { name: 'Change availability' }).click()
  await page.getByRole('radio', { name: 'Availability, Not attending', exact: true }).click()
  await page.getByLabel('Availability: Not available', { exact: true }).waitFor()
  assert.deepEqual(await page.evaluate(() => window.calls[0]), ['attendance', 'parent', 'request', 'unavailable'])
  await page.getByRole('button', { name: /Carpool, Optional/ }).click()
  await page.getByRole('radio', { name: 'Need a lift', exact: true }).click()
  await page.getByRole('button', { name: /Carpool, Needs a lift/ }).waitFor()
  await page.getByRole('button', { name: 'See squad (1)' }).click()
  const liftBadge = page.getByLabel('Carpool: Needs a lift', { exact: true })
  await liftBadge.waitFor()
  const name = liftBadge.locator('..').getByText('Synthetic Player', { exact: true })
  assert.equal(await name.evaluate(element => getComputedStyle(element).flexBasis), '100%')
  const nameBox = await name.boundingBox()
  const liftBox = await liftBadge.boundingBox()
  assert.ok(nameBox && liftBox && liftBox.y >= nameBox.y + nameBox.height, 'The badge sits below the full-width player name')
  await page.getByRole('radio', { name: 'Offer a lift', exact: true }).click()
  await page.getByLabel('Carpool: Offering a lift', { exact: true }).waitFor()
  await page.evaluate(() => window.refresh())
  await page.getByLabel('Availability: Not available', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Close availability response' }).click()
  await page.getByRole('button', { name: 'Hide squad' }).click()
  await page.evaluate(() => window.list(true))
  await page.getByLabel('Availability: Not available', { exact: true }).waitFor()
  await page.getByLabel('Match squad: Selected', { exact: true }).waitFor()
  await page.evaluate(() => { window.match({ availabilityStatus: '', squadDecisionState: 'undecided' }); window.invitation({ responseState: 'awaiting_response' }) })
  await page.getByLabel('Availability: Needs response', { exact: true }).waitFor()
  await page.getByLabel('Match squad: Not announced yet', { exact: true }).waitFor()
  await page.evaluate(() => window.invitation({ invitationState: 'expired' }))
  await page.getByLabel('Availability: Not responded', { exact: true }).waitFor()
  await page.evaluate(() => { window.list(false); window.invitation({}); window.match({}) })
  await page.getByRole('button', { name: 'Change availability' }).waitFor()
  for (const role of ['player', 'fan']) {
    await page.evaluate(role => window.linkType(role), role)
    assert.equal(await page.getByRole('button', { name: 'Change availability' }).count(), 0)
  }
  await page.evaluate(() => window.linkType('parent'))
  await page.evaluate(() => window.offline(true))
  assert.equal(await page.getByRole('button', { name: 'Change availability' }).getAttribute('aria-disabled'), 'true')
  await page.evaluate(() => window.offline(false))
  // Exercise the real App handlers across A -> B -> A with delayed responses.
  await page.getByRole('button', { name: 'Change availability' }).click()
  await page.evaluate(() => { window.defer = true })
  await page.getByRole('radio', { name: 'Availability, Attending', exact: true }).click()
  await page.waitForFunction(() => window.pending.length === 1)
  await page.evaluate(() => window.switchChild('other'))
  await page.waitForFunction(() => window.current.activeActionId === '')
  assert.equal(await page.getByRole('button', { name: 'Change availability' }).count(), 0)
  await page.evaluate(() => window.switchChild('parent'))
  // Existing panel may reopen for the same child, but the old request must not control it.
  if (await page.getByRole('button', { name: 'Change availability' }).count()) await page.getByRole('button', { name: 'Change availability' }).click()
  await page.getByRole('radio', { name: 'Availability, Not attending', exact: true }).click()
  await page.waitForFunction(() => window.pending.length === 2)
  const refreshes = await page.evaluate(() => window.refreshes)
  await page.evaluate(() => window.pending[0]())
  await page.waitForTimeout(30)
  assert.equal(await page.evaluate(() => window.current.activeActionId), 'invite:invitation')
  assert.equal(await page.evaluate(() => window.refreshes), refreshes)
  await page.evaluate(() => { window.pending[1](); window.defer = false })
  await page.waitForFunction(() => window.current.activeActionId === '')
  await page.getByLabel('Availability: Not available', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Close availability response' }).click()
  await page.evaluate(() => window.match({}))
  await mkdir('output/playwright/parent-compact', { recursive: true })
  for (const mode of ['light', 'dark']) for (const width of [320, 390]) {
    await page.evaluate(mode => window.mode(mode), mode)
    await page.setViewportSize({ width, height: 844 })
    const positions = await Promise.all(['Match type: Cup', 'Away game', 'Home kit', 'Surface: 3G'].map(label => page.getByLabel(label, { exact: true }).boundingBox()))
    assert.ok(Math.max(...positions.map(box => box.y)) - Math.min(...positions.map(box => box.y)) < 2)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await assertRenderedTextContrast(page, `match detail ${mode} ${width}`)
    await page.screenshot({ path: `output/playwright/parent-compact/${mode}-${width}.png`, fullPage: true })
    await page.evaluate(() => { window.fixtures([
      {id:'one',opponent:'Peterborough Junior Blues U14'},
      {id:'two',opponent:'St Neots U14',availabilityStatus:'',squadDecisionState:'undecided'},
      {id:'three',opponent:'Haverhill U14',availabilityStatus:'unavailable',squadDecisionState:'not_selected'},
      {id:'four',opponent:'Godmanchester U14',availabilityStatus:'',squadDecisionState:'undecided',demoInvitationState:'expired'},
    ]);window.list(true) })
    const teamLine = page.getByLabel('Peterborough Junior Blues U14 versus Cambourne Town FC', { exact: true }).first()
    await teamLine.waitFor()
    const fontSizes = []
    for (const name of ['Peterborough Junior Blues U14', 'Cambourne Town FC']) {
      const teamName = teamLine.getByText(name, { exact: true })
      assert.equal(await teamName.evaluate(element => getComputedStyle(element).whiteSpace), 'nowrap', `${name} stays on one line at ${width}px`)
      fontSizes.push(await teamName.evaluate(element => Number.parseFloat(getComputedStyle(element).fontSize)))
    }
    assert.equal(fontSizes[0], fontSizes[1], 'Both team names use the same font size')
    assert.ok(fontSizes[0] >= 16, 'Fixture names remain readable')
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    // Reserve extra room for browser scrollbars and platform font differences.
    if (width === 320) await page.setViewportSize({ width: 304, height: 844 })
    const availabilityBadge = page.getByLabel('Availability: Needs response', { exact: true }).first()
    const pairedSquadBadge = availabilityBadge.locator('..').getByLabel('Match squad: Not announced yet', { exact: true })
    await pairedSquadBadge.waitFor()
    const [availabilityBounds, squadBounds] = await Promise.all([availabilityBadge.boundingBox(), pairedSquadBadge.boundingBox()])
    assert.ok(availabilityBounds && squadBounds && Math.abs(availabilityBounds.y - squadBounds.y) < 2, `Long status chips share a row in ${mode} mode: ${JSON.stringify({ availabilityBounds, squadBounds })}`)
    assert.ok(availabilityBounds.x + availabilityBounds.width <= squadBounds.x, 'The status chips do not overlap')
    assert.ok(squadBounds.x + squadBounds.width <= (width === 320 ? 304 : width), 'The squad chip fits inside the viewport')
    if (width === 320) await page.setViewportSize({ width, height: 844 })
    const expectedStatusColors = mode === 'dark'
      ? {
        'Availability: Available': ['rgb(134, 239, 172)', 'rgb(20, 83, 45)', 'Available'],
        'Availability: Needs response': ['rgb(252, 211, 77)', 'rgb(113, 63, 18)', 'Needs response'],
        'Availability: Not available': ['rgb(252, 165, 165)', 'rgb(127, 29, 29)', 'Not available'],
        'Availability: Not responded': ['rgb(209, 213, 219)', 'rgb(55, 65, 81)', 'Not responded'],
        'Match squad: Selected': ['rgb(191, 219, 254)', 'rgb(30, 58, 138)', 'Selected'],
        'Match squad: Not announced yet': ['rgb(209, 213, 219)', 'rgb(55, 65, 81)', 'Not announced yet'],
        'Match squad: Not selected': ['rgb(209, 213, 219)', 'rgb(55, 65, 81)', 'Not selected'],
      }
      : {
        'Availability: Available': ['rgb(22, 112, 0)', 'rgb(225, 243, 225)', 'Available'],
        'Availability: Needs response': ['rgb(153, 89, 0)', 'rgb(255, 240, 208)', 'Needs response'],
        'Availability: Not available': ['rgb(185, 28, 28)', 'rgb(254, 226, 226)', 'Not available'],
        'Availability: Not responded': ['rgb(75, 85, 99)', 'rgb(229, 231, 235)', 'Not responded'],
        'Match squad: Selected': ['rgb(29, 78, 216)', 'rgb(219, 234, 254)', 'Selected'],
        'Match squad: Not announced yet': ['rgb(75, 85, 99)', 'rgb(229, 231, 235)', 'Not announced yet'],
        'Match squad: Not selected': ['rgb(75, 85, 99)', 'rgb(229, 231, 235)', 'Not selected'],
      }
    for (const [label, [foreground, background, text]] of Object.entries(expectedStatusColors)) {
      const chip = page.getByLabel(label, { exact: true }).first()
      await chip.waitFor()
      const appearance = await chip.evaluate((element, text) => {
        const label = [...element.querySelectorAll('*')].find(child => child.textContent.trim() === text)
        const style = getComputedStyle(element)
        return {
          background: style.backgroundColor,
          borderWidth: style.borderTopWidth,
          foreground: label ? getComputedStyle(label).color : null,
          radius: Number.parseFloat(style.borderTopLeftRadius),
        }
      }, text)
      assert.deepEqual(appearance, { background, borderWidth: '0px', foreground, radius: 999 }, `${label} pill style`)
    }
    await assertRenderedTextContrast(page, `match list ${mode} ${width}`)
    await page.screenshot({ path: `output/playwright/parent-compact/list-${mode}-${width}.png`, fullPage: true })
    await page.evaluate(() => {window.list(false);window.fixtures([]);window.match({confirmedTeam:['Needs Lift Player','Offering Lift Player'],squadTransport:[{playerId:'one',playerName:'Needs Lift Player',needsLift:true},{playerId:'two',playerName:'Offering Lift Player',canOfferLift:true}]})})
    await page.getByRole('button',{name:'See squad (2)'}).click()
    await page.getByLabel('Carpool: Offering a lift',{exact:true}).waitFor()
    await page.screenshot({ path: `output/playwright/parent-compact/squad-${mode}-${width}.png`, fullPage: true })
    await page.getByRole('button',{name:'Hide squad'}).click()
    await page.evaluate(() => window.match({}))
  }
  await page.evaluate(() => window.match({homeAway:'neutral',pitchType:'',fixtureType:''}))
  await page.getByLabel('Neutral venue',{exact:true}).waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.evaluate(() => window.match({ status: 'live', timerStatus: 'running', currentMatchPhase: 'first_half', timerElapsedSeconds: 60, homeScore: 1 }))
  await page.getByText('Score', { exact: true }).waitFor()
  await page.getByText('Match timer', { exact: true }).waitFor()
  await page.getByText('Match Timeline', { exact: true }).waitFor()
  await page.evaluate(() => window.match({ status: 'full_time', timerStatus: 'full_time', homeScore: 2, awayScore: 1 }))
  await page.getByText('2 - 1', { exact: true }).first().waitFor()
  await page.evaluate(() => window.match({ status: 'cancelled' }))
  await page.getByText('Cancelled', { exact: true }).waitFor()
  assert.equal(await page.getByText('Score', { exact: true }).count(), 0)
  await page.evaluate(() => window.match({ isScorer: true }))
  await page.getByText('Authorised scorer controls').waitFor()
  const scorerBefore = await page.getByText('Authorised scorer controls').boundingBox()
  await page.evaluate(() => window.warning(true))
  await page.waitForFunction(() => window.current.warning)
  assert.equal(await page.getByText('Could not refresh. Showing saved information.').count(), 0)
  assert.deepEqual(await page.getByText('Authorised scorer controls').boundingBox(), scorerBefore)
  await page.evaluate(() => window.warning(false))
  await page.evaluate(() => window.offline(true))
  await page.waitForFunction(() => window.current.offline && !window.current.warning)
  assert.equal(await page.getByText(/Offline. Showing your last saved information./).count(), 0)
  assert.deepEqual(await page.getByText('Authorised scorer controls').boundingBox(), scorerBefore)
  // Reproduce the reported targeted request with a slow server and wider refresh.
  await page.evaluate(()=>{document.body.style.overflow='hidden';window.scrollTo(0,0)})
  for (const mode of ['light','dark']) for (const width of [320,390]) {
    await page.evaluate(({mode})=>{
      window.mode(mode);window.offline(false);window.screen('invites');window.target('invitation');window.pending=[];window.defer=true;window.deferRefresh=true;window.backCalls=0;
      window.invitation({eventTitle:'Cambourne Town FC v Boston United Academy',eventDate:'2099-01-23',eventStart:'2099-01-23T14:00:00Z',responseState:'awaiting_response'});
      window.serverInvitation={...window.serverInvitation,eventTitle:'Cambourne Town FC v Boston United Academy',eventDate:'2099-01-23',eventStart:'2099-01-23T14:00:00Z'};
    },{mode})
    await page.setViewportSize({width,height:844})
    const changeAttendance=page.getByRole('button',{name:'Change attendance response',exact:true})
    if(await changeAttendance.count()) await changeAttendance.click()
    const choice=page.getByRole('radio',{name:'Attendance, Attending',exact:true})
    await choice.scrollIntoViewIfNeeded()
    const position=await choice.boundingBox(),scroll=await page.getByTestId('response-scroll').evaluate(el=>el.scrollTop)
    const rowPosition=await page.getByTestId('invite-response-row').boundingBox()
    await choice.click()
    const pending=page.getByRole('radio',{name:'Attendance, Attending, saving',exact:true})
    await pending.waitFor();assert.equal(await pending.isChecked(),true);assert.equal(await pending.isDisabled(),true)
    await page.getByText('Saving',{exact:true}).waitFor()
    assert.deepEqual(await pending.boundingBox(),position,'Pending feedback keeps the tapped choice in place')
    assert.equal(await page.getByText('Saved',{exact:true}).count(),0,'No server save is claimed while pending')
    await page.evaluate(()=>window.pending[0]())
    await page.getByText("You've confirmed you are attending.",{exact:true}).waitFor()
    await page.waitForFunction(()=>window.current.activeActionId==='')
    assert.ok(await page.getByRole('heading',{name:'Respond to request',exact:true}).count())
    assert.equal(await page.evaluate(()=>window.backCalls),0,'Confirmed reply leaves the request open')
    assert.equal(await page.evaluate(()=>window.current.notice),null,'No top-of-page notice reflows the request')
    await changeAttendance.waitFor()
    assert.deepEqual(await page.getByTestId('invite-response-row').boundingBox(),rowPosition,'Confirmation keeps the same row height and position')
    assert.equal(await page.getByTestId('response-scroll').evaluate(el=>el.scrollTop),scroll)
    await page.evaluate(()=>{window.pendingRefresh();window.deferRefresh=false})
    await page.getByTestId('response-scroll').evaluate(el=>{el.scrollTop=0})
    await page.screenshot({path:'output/playwright/parent-compact/request-saved-'+mode+'-'+width+'.png',fullPage:true})
  }
  await page.evaluate(()=>{window.pending=[];window.defer=true})
  await page.getByRole('button',{name:'Change attendance response',exact:true}).click()
  const failedChoice=page.getByRole('radio',{name:'Attendance, Not attending',exact:true})
  await failedChoice.scrollIntoViewIfNeeded()
  const failurePosition=await failedChoice.boundingBox(),failureScroll=await page.getByTestId('response-scroll').evaluate(el=>el.scrollTop)
  await failedChoice.click()
  await page.getByRole('radio',{name:'Attendance, Not attending, saving',exact:true}).waitFor()
  await page.evaluate(()=>window.pending[0]('Synthetic server save failure'))
  await page.getByRole('alert').filter({hasText:'Synthetic server save failure'}).waitFor()
  assert.equal(await page.getByRole('radio',{name:'Attendance, Attending',exact:true}).isChecked(),true,'Failed save restores the confirmed choice')
  assert.equal(await page.getByRole('radio',{name:'Attendance, Not attending',exact:true}).isChecked(),false)
  assert.deepEqual(await failedChoice.boundingBox(),failurePosition,'Failure feedback keeps the tapped choice in place')
  assert.equal(await page.getByTestId('response-scroll').evaluate(el=>el.scrollTop),failureScroll,'Failure does not move the page')
  await page.evaluate(()=>{window.target('role-invitation');window.invitation({invitationId:'role-invitation',invitationType:'match_role',roleType:'scorer',eventDate:'2099-01-23',eventStart:'2099-01-23T14:00:00Z',responseState:'awaiting_response'});window.pending=[];window.defer=true;window.serverInvitation={...window.serverInvitation,invitationId:'role-invitation',invitationType:'match_role',roleType:'scorer',selectionState:'not_selected'}})
  await page.getByRole('radio',{name:'Scorer, Yes',exact:true}).click()
  await page.getByRole('radio',{name:'Scorer, Yes, saving',exact:true}).waitFor()
  await page.evaluate(()=>{window.pending[0]();window.defer=false})
  await page.getByText('Volunteered as scorer',{exact:true}).waitFor()
  await page.getByText('You volunteered for this role.',{exact:true}).waitFor()
  await page.getByText(/^Role: Not selected$/i).waitFor()
  await page.getByRole('button',{name:'Change scorer response',exact:true}).waitFor()
  await page.evaluate(()=>{window.target('invitation');window.invitation({responseState:'awaiting_response',attendancePreparation:{route:'parent_match'},eventDate:'2099-01-23',eventStart:'2099-01-23T14:00:00Z'});window.offline(true);window.defer=true;window.pending=[]})
  await page.getByRole('radio',{name:'Attendance, Attending',exact:true}).click()
  await page.getByRole('radio',{name:'Attendance, Attending, saving',exact:true}).waitFor()
  await page.evaluate(()=>window.pending[0]())
  await page.getByText('Saved on this phone. Waiting to sync.',{exact:true}).waitFor()
  assert.equal(await page.getByRole('heading',{name:'Respond to request',exact:true}).count(),1)
  assert.equal(await page.evaluate(()=>window.backCalls),0,'Durable local acceptance keeps the request open too')
  assert.equal(await page.getByText('Saved',{exact:true}).count(),0,'Offline acceptance does not claim server confirmation')
  await page.evaluate(() => {
    const fixture={eventTitle:'Synthetic shared fixture',eventDate:'2099-01-23',eventStart:'2099-01-23T14:00:00Z',isPending:true,responseState:'awaiting_response',selectionState:'undecided'};
    window.target('');window.offline(false);window.pending=[];window.preserveQueueOnRefresh=true;
    window.serverInvitation={...window.serverInvitation,...fixture,invitationId:'invitation',invitationType:'match_attendance',attendancePreparation:{route:'parent_match'},attendancePending:false};
    window.invitation(window.serverInvitation);
    window.extraInvitations(['scorer','linesman','referee'].map(roleType=>({...fixture,invitationId:roleType,invitationType:'match_role',roleType})));
  })
  const responseRows = page.getByTestId('invite-response-row')
  await responseRows.last().waitFor()
  assert.equal(await responseRows.count(), 4)
  const rowLayout = () => responseRows.evaluateAll(rows => rows.map(row => ({ y: row.offsetTop, height: row.offsetHeight })))
  const initialLayout = await rowLayout()
  await page.getByRole('radio',{name:'Attendance, Attending',exact:true}).click()
  assert.equal(await page.getByRole('radio',{name:'Attendance, Attending, saving',exact:true}).isChecked(),true)
  await page.getByRole('radio',{name:'Scorer, Yes',exact:true}).click()
  await page.getByRole('radio',{name:'Linesman, Yes',exact:true}).click()
  await page.getByRole('radio',{name:'Referee, Yes',exact:true}).click()
  await page.waitForFunction(() => window.pending.length === 4)
  assert.deepEqual(await rowLayout(),initialLayout,'All four rows retain their positions while responses are in flight')
  await page.evaluate(() => window.pending[0]())
  await page.getByText('Saved on this phone. Syncing.',{exact:true}).waitFor()
  for (const [index,role] of ['Scorer','Linesman','Referee'].entries()) {
    await page.evaluate(i=>window.pending[i](),index+1)
    await page.getByText('Volunteered as '+role.toLowerCase(),{exact:true}).waitFor()
    assert.deepEqual(await rowLayout(),initialLayout,'Accepting a role preserves the height of every response row')
  }
  await page.evaluate(() => window.invitation({...window.serverInvitation,isPending:false,attendancePending:false,responseState:'available'}))
  await page.getByText("You've confirmed you are attending.",{exact:true}).waitFor()
  assert.deepEqual(await rowLayout(),initialLayout,'The answered fixture and all rows remain in place after server confirmation')
  assert.deepEqual(errors, [])
  await page.getByRole('button', { name: 'Volunteer invites', exact: true }).click()
  await page.getByText('Volunteer invite', { exact: true }).waitFor()
  assert.equal(await responseRows.count(), 3, 'Volunteer view shows only role responses')
  assert.equal(await page.getByRole('button', { name: 'Volunteer invites', exact: true }).getAttribute('aria-expanded'), 'true')
  await page.screenshot({ path: 'output/playwright/parent-compact/volunteer-invites-redesign.png' })
  console.log('PASS: Parent Matchday at 320/390px light/dark with contrast and no overflow; availability and squad chips distinct; save/reload availability and carpool; squad lift badges; Parent/Player/Fan and offline gates; real App handlers reject stale A->B->A completion; score/timeline/scorer, back, calendar and directions retained. Targeted invites show immediate Saving selection, accepted confirmations without waiting for full refresh, failure restoration, scorer replies and offline durable status without automatic navigation.')
} finally { await browser.close() }
