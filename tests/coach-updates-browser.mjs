import assert from 'node:assert/strict'
import path from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const modules = path.resolve('apps/coach-mobile/node_modules')
const bundle = await build({
  stdin: { loader:'jsx',resolveDir:process.cwd(),contents:`
    import React from 'react'
    import { createRoot } from 'react-dom/client'
    import { Linking } from 'react-native'
    import { CoachUpdates,UpdatesEntry,useCoachUpdates } from './apps/coach-mobile/src/CoachUpdates'
    import { getCoachNavigationModel,resolveCoachRoute } from './apps/coach-mobile/src/coachNavigationCore'
    const palette={textPrimary:'black',accentText:'navy',border:'grey'}
    Linking.openURL=async url=>{window.guide=url}
    const context={roleRank:50,teamId:'team',role:'coach'}
    function Host(){
      const [page,go]=React.useState('home')
      const [id,login]=React.useState('one')
      window.login=login
      window.go=go
      const updates=useCoachUpdates(id,page==='whats-new')
      const nav=getCoachNavigationModel(id==='club'?{role:'admin',roleRank:90}:context)
      const onNavigate=(route,target)=>{window.target=[resolveCoachRoute(route,context),target];go(route)}
      return page==='whats-new'?<CoachUpdates navigation={nav} palette={palette} onNavigate={onNavigate}/>:
        <UpdatesEntry announcement={page==='home'} palette={palette} updates={updates} onNavigate={onNavigate}/>
    }
    createRoot(document.getElementById('root')).render(<Host/>)
  ` },
  alias:{ react:path.join(modules,'react'),'react-dom':path.join(modules,'react-dom'),'react-native':path.join(modules,'react-native-web') },
  define:{'process.env.NODE_ENV':'"production"',global:'globalThis',__DEV__:'false'},
  jsx:'automatic',loader:{'.js':'jsx'},bundle:true,write:false,
  plugins:[{name:'stubs',setup(b){
    b.onResolve({filter:/MaterialIcons$|async-storage$/},args=>({namespace:'fixture',path:args.path}))
    b.onLoad({namespace:'fixture',filter:/.*/},args=>({contents:args.path.endsWith('MaterialIcons')?'export default ()=>null':
      'const memory=new Map();export default {getItem:async k=>memory.get(k),setItem:async(k,v)=>memory.set(k,v)}'}))
  }}],
})
const browser=await chromium.launch()
try {
  const page=await browser.newPage({viewport:{width:320,height:670}})
  page.setDefaultTimeout(4000)
  await page.setContent('<!doctype html><body><div id="root"></div></body>')
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const click=async(name,index=0)=>page.getByText(name,{exact:true}).nth(index).click()
  await click('Dismiss')
  await page.getByText('Dismiss').waitFor({state:'hidden'})
  await page.evaluate(()=>window.go('more'))
  await page.getByText('NEW',{exact:true}).waitFor()
  await click('What’s New')
  await click('Version 1.5')
  await page.getByText(/Change your display name/).waitFor()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
  for(const [index,id] of [[0,'08'],[2,'07']]){
    await click('Watch tutorial',index)
    assert.equal(await page.evaluate(()=>window.guide),'https://footballplayer.online/how-to/coach/?guide='+id)
  }
  for (const [i,target] of [{startMode:'match'},{startMode:'tournament'},{startTab:'season'},{previousReports:true}].entries()){
    await click('Try it now',i)
    assert.deepEqual(await page.evaluate(()=>window.target),[i===3?'matchday':'quick-match',target])
    await page.evaluate(()=>window.go('more'))
    await page.getByText('What’s New',{exact:true}).waitFor()
    assert.equal(await page.getByText('NEW',{exact:true}).count(),0)
    await click('What’s New')
  }
  await page.evaluate(()=>{window.go('home');window.login('club')})
  await click('See what’s new')
  await page.getByText(/Switch to a team/).waitFor()
  assert.equal(await page.getByText('Try it now').count(),0)
  await page.evaluate(()=>{window.go('more');window.login('one')})
  await page.getByText('What’s New',{exact:true}).waitFor()
  assert.equal(await page.getByText('NEW',{exact:true}).count(),0)
  console.log('Coach updates passed at 320px, including badges, account scope, routes, archive and guides')
} finally { await browser.close() }
