import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import test from 'node:test'

const root = fileURLToPath(new URL('../apps/coach-mobile/', import.meta.url))
const entry = `
import React from 'react'
import { createRoot } from 'react-dom/client'
import { CoachTeamAssessments } from './src/TeamAssessmentWorkspace'
const form={id:'form',version:1,createdBy:'owner',name:'Goalkeeper',accessScope:'creator',fields:[
  {id:'notes',roleRank:20,type:'text',label:'Focus'},{id:'staff',label:'Private detail',type:'text',staffPrivate:true,roleRank:20}]}
const player={id:'player',playerName:'Test Player'}
const context={id:'ctx',teamId:'team',clubId:'club'}
const styles={stack:{},body:{},status:{color:'#000'},heading:{},helper:{},developmentSelector:{minHeight:44},row:{},secondary:{minHeight:44}}
window.draft={id:'draft',status:'synced',playerId:'player',formId:'form',serverVersion:1,revision:1,values:{notes:'First',staff:'Only owner',retired:'Keep me'}}
window.server={id:'draft',playerId:'player',formId:'form',ownerId:'owner',version:1,values:{notes:'First',staff:'Only owner'},notes:'Coach summary',updatedAt:'2026-12-31T13:00:00Z',lastEditorName:'Owner Coach'}
window.outbox=[]
window.latestWorkspace={players:[player],forms:[{...form,version:2,accessScope:'team',fields:[{...form.fields[0],label:'Updated focus'},form.fields[1]]}]}
function Test(){
  const [id,switchUser]=React.useState('owner')
  window.switchUser=switchUser
  const [data,setData]=React.useState({forms:[form],players:[player]})
  const user={id,clubId:'club',activeTeamId:'team',roleRank:50,hasActivePlanAccess:true}
  return <CoachTeamAssessments key={id} {...{user,context,data,styles,setData,load:()=>{}}}>{team=> team.editor || <>
    {team.list}{team.templateAction(data.forms[0])}
    {id!=='owner' ? <><button onClick={()=>team.selected(player,data.forms[0])}>Select player and form</button>
      {team.openOwner(player,data.forms[0]) || <span>Private draft</span>}</> : null}
    {id==='owner' ? team.openOwner(player,data.forms[0]) || team.shareAction(window.draft,data.forms[0],true,err=>window.err=err) : null}
  </>}</CoachTeamAssessments>
}
createRoot(document.getElementById('root')).render(<Test/>)
`
const mocks = {
  'react-native': "export * from 'react-native-web'; export const Alert={alert:(title,message,buttons)=>{window.confirmTeam=buttons[1].onPress}}",
  'MaterialIcons': 'export default function Icon(){return null}',
  'coachPhase31EData': "export const getCoachDevelopmentWorkspace=async()=>window.latestWorkspace;export const setCoachDevelopmentTemplateAccess=async(u,f,a)=>({...f,accessScope:a})",
  'coachDevelopmentTemplateCore.js': "export const canBuildCoachDevelopmentTemplate=u=>u.id==='owner'",
  'mobileResourceCache': 'export const invalidateMobileResource=()=>{}',
  'coachOperationalData': 'export const assertCoachOperationalMutation=()=>{},assertCoachCapability=()=>{}',
  'offline': 'export async function updateCoachDevelopmentDraft(id,ctx,key,change){window.outbox.push(id);window.draft=change(window.draft)}',
  'supabase': `export const supabase={rpc:async(name,args)=>{
    if(args.p_team_id!=='team'||args.p_club_id!=='club')throw Error('scope')
    const row=window.server
    if(name==='coach_team_assessment_list')return {data:window.shared?[row]:[]}
    if(args.p_draft_id!==row.id)throw Error('wrong assessment')
    if(name==='coach_team_assessment_history')return {data:[{version:1,updatedAt:'2026-12-31T13:00:00Z',editorId:'owner',editorName:'Owner Coach',values:{notes:'First'},notes:'Earlier summary',allowedFieldIds:['notes']}]}
    if(name==='coach_team_assessment_open')return {data:{...row,values:{notes:row.values.notes},allowedFieldIds:['notes']}}
    if(args.p_version!==row.version)return {error:{code:'40001'}}
    if(name==='coach_team_assessment_access'){window.shared=args.p_shared}
    else if(name==='coach_team_assessment_save'){
      if('staff' in args.p_values)throw Error('private value was sent')
      row.values={...row.values,...args.p_values};row.notes=args.p_notes
    }else throw Error(name)
    row.version++
    return {data:structuredClone(row)}
  }}`,
}
const bundle = await build({ stdin:{contents:entry,resolveDir:root,loader:'jsx'},jsx:'automatic',loader:{'.js':'jsx'},write:false,bundle:true,
  plugins:[{name:'team-transport',setup(builder){
    builder.onResolve({filter:/.*/},args=>{
      const path=args.path.split('/').at(-1)
      if(Object.hasOwn(mocks,path))return {path,namespace:'mock'}
    })
    builder.onLoad({filter:/.*/,namespace:'mock'},args=>({contents:mocks[args.path],resolveDir:root,loader:'js'}))
  }}] })
test('owner shares the blank form and synced player draft separately, teammate edits, owner resumes privately',async()=>{
  const browser=await chromium.launch({headless:true})
  try {
    const page=await browser.newPage({viewport:{width:360,height:800}})
    page.setDefaultTimeout(5000)
    page.on('pageerror',e=>console.error(e.message))
    await page.setContent('<div id="root"></div>')
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    const click=name=>page.getByRole('button',{name,exact:true}).click()
    await click('Share blank template with coaching team')
    await page.evaluate(()=>window.confirmTeam())
    assert.equal(await page.evaluate(()=>!!window.shared),false)
    await click('Save for coaching team')
    await page.evaluate(()=>window.confirmTeam())
    await page.getByText(/Team assessment saved/).waitFor()
    await page.evaluate(()=>window.switchUser('other'))
    await click('Select player and form')
    await page.getByText('Shared answers for Test Player').waitFor()
    assert.equal(await page.getByText('Private draft',{exact:true}).count(),0)
    await click('Open my private draft or start a new one')
    await page.getByText('Private draft',{exact:true}).waitFor()
    await click('Select player and form')
    await click('Continue latest shared assessment')
    assert.equal(await page.getByLabel('Updated focus').inputValue(),'First')
    assert.equal(await page.getByLabel('Private detail').count(),0)
    await page.getByText('Last edited by Owner Coach').waitFor()
    await click('View version history')
    await page.getByText(/Version 1 \| Owner Coach/).waitFor()
    await page.getByText('Updated focus: First').waitFor()
    await page.getByText('Coach summary note: Earlier summary').waitFor()
    assert.equal(await page.getByText(/Only owner/).count(),0)
    await click('Hide version history')
    assert.equal(await page.getByText('Stop sharing').count(),0)
    await page.getByLabel('Updated focus').fill('Second coach')
    await click('Save shared assessment')
    await page.waitForFunction(()=>window.server.version===3)
    await page.evaluate(()=>window.switchUser('owner'))
    await click('Open team assessment')
    await click('Stop sharing')
    await page.evaluate(()=>window.confirmTeam())
    await page.getByText(/Sharing stopped/).waitFor()
    const state=await page.evaluate(()=>[window.shared,window.draft.values,window.draft.serverVersion,window.outbox])
    assert.deepEqual(state,[false,{notes:'Second coach',staff:'Only owner',retired:'Keep me'},4,['owner','owner']])
  } finally {await browser.close()}
})
