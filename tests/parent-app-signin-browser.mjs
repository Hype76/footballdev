import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const output = 'output/playwright/parent-app-signin'
await mkdir(output, { recursive: true })
const root = process.cwd()
const modules = path.join(root, 'apps/parent-mobile/node_modules')
const native = path.join(modules, 'react-native-web/dist/index.js').replaceAll('\\','/')
const entry = `
import React from 'react'
import { createRoot } from 'react-dom/client'
import { MobileLoginScreen } from './apps/mobile-core/src/ui.js'
import { ParentSignInOptions } from './apps/parent-mobile/src/ParentSignInOptions.js'
import { ParentTeamInvitations, ParentInvitationRows } from './apps/parent-mobile/src/ParentTeamInvitations.js'
window.calls = []
window.saved = {}
window.sessions = []
window.refreshes = 0
window.pending = [{ id:'invite', sentAt:'2026-12-10T10:00:00Z', player:'Sam Taylor', club:'United', team:'The Blues' }]
window.fetch = async (url, options) => {
  const body = JSON.parse(options.body)
  if(url !== 'https://footballplayer.online/.netlify/functions/parent-app-signin') throw Error('unexpected origin')
  window.calls.push(body)
  const reply = (value, status=200) => new Response(JSON.stringify(value), {status})
  if(body.action !== 'browser') throw Error('Only browser approval is available')
  const bytes=await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body.verifier))
  const digest=Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,'0')).join('')
  const phone = window.started.split('#')[1]
  if(digest!==phone || body.code!=='c'.repeat(64)) return reply({},403)
  return reply({userId:'verified-parent',access:'app-only',refresh:'temporary'})
}
const root = createRoot(document.getElementById('root'))
window.showLogin = () => root.render(<MobileLoginScreen appRole="parent" SignInOptions={ParentSignInOptions}
  title="Your team in one place" kicker="Parent and Player access" copy="Use the email address your club invited. If you already have an account, you can sign in here."
  logoSource={require('./apps/parent-mobile/assets/football-player-logo.png')} emailPlaceholder="you@example.com"
  meta="Only your verified account can accept your team invitation." onCreateAccount={()=>{}} signIn={(email,password)=>{window.login={email,password}}} requestPasswordReset={email=>{window.reset=email}}/>)
window.showInbox = (response=null,hasParent=true) => root.render(<ParentTeamInvitations hasParent={hasParent} response={response} onHandled={id=>{window.handled=id}}>
  <ParentInvitationRows palette={{text:'#16251e',accentText:'#047857',border:'#cccccc'}} />
</ParentTeamInvitations>)
window.showLogin()
`
const mocks = {
  native: `export * from '${native}';export const Linking={getInitialURL:async()=>null,addEventListener(_,cb){window.emit=cb;return {remove(){}}},async openURL(url){window.started=url}};
    export const AppState={addEventListener(_,cb){window.foreground=cb;return {remove(){}}}}`,
  auth: 'const finishSignIn = () => { window.finished=true };export const useMobileAuth=()=>({finishSignIn,refreshUserProfile:async()=>{window.refreshes++;return {id:"verified-parent"}}})',
  BrandLoader: 'export const BrandLoader=()=>null',
  config: 'export const getMobileRuntimeConfig=()=>({isUsable:true,isProduction:true,appRole:"parent"})',
  supabase: `export const supabase={auth:{getSession:async()=>({data:{session:window.existing}}),setSession:async credentials=>{window.sessions.push(credentials);return {data:{user:{id:'verified-parent'}}}}},
    rpc(name,args){if(name!=='parent_app_invitations') throw Error('unexpected call');return {async abortSignal(){
      if(args.p_accept){window.accepted=args;if(window.deny)return {error:Error('withdrawn')};window.pending=[];return {data:{acceptedId:'accepted-link'}}}
      return {data:{invitations:window.pending}}}}}}`,
  store: 'export async function getItemAsync(k){return window.saved[k]};export async function setItemAsync(k,v){window.saved[k]=v};export async function deleteItemAsync(k){delete window.saved[k]};export const WHEN_UNLOCKED_THIS_DEVICE_ONLY=1',
  storage: 'export default {async getItem(){return "light"}}',
  crypto: `export const getRandomBytesAsync=async n=>crypto.getRandomValues(new Uint8Array(n));export const CryptoDigestAlgorithm={SHA256:'SHA-256'};
    export async function digestStringAsync(algorithm,value){const bytes=await crypto.subtle.digest(algorithm,new TextEncoder().encode(value));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')}`,
  safe: "export {View as SafeAreaView} from 'react-native'",
  notifications: 'export async function parentInvitationInstallation(){return null};export function addNotificationReceivedListener(cb){window.received=cb;return {remove(){}}}',
}
const stubs = { './notifications':'notifications', 'react-native':'native', 'expo-crypto':'crypto','expo-secure-store':'store','react-native-safe-area-context':'safe',
  '@react-native-async-storage/async-storage':'storage','expo-notifications':'notifications' }
const result=await build({
  stdin:{contents:entry,resolveDir:root,loader:'jsx'},bundle:true,write:false,jsx:'automatic',loader:{'.js':'jsx','.png':'dataurl'},
  platform:'browser',conditions:['browser'],mainFields:['browser','module','main'],nodePaths:[modules],
  alias:{react:path.join(modules,'react'),'react-dom':path.join(modules,'react-dom')},
  define:{'process.env.NODE_ENV':'"production"',__DEV__:'false',global:'globalThis'},
  plugins:[{name:'parent-device-fixtures',setup(builder) {
    builder.onResolve({filter:/.*/},args=>{
      const name=stubs[args.path] || args.path.match(/\/(auth|config|supabase|BrandLoader)$/)?.[1]
      if (name) return {path:name,namespace:'mock'}
    })
    builder.onLoad({filter:/.*/,namespace:'mock'},args=>({contents:mocks[args.path],loader:'js',resolveDir:root}))
  }}],
})
const browser=await chromium.launch()
try {
  const page=await browser.newPage({viewport:{width:320,height:740}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.route('**/*',route=>route.request().url()==='http://localhost:9876/'
    ?route.fulfill({contentType:'text/html',body:'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div id="root" style="height:100dvh;display:flex;flex-direction:column"></div></body></html>'}):route.abort())
  const button=name=>page.getByRole('button',{name,exact:true})
  const mount=async()=>{
    await page.goto('http://localhost:9876/')
    await page.addScriptTag({content:result.outputFiles[0].text})
    await button('Continue with browser').waitFor()
    await page.waitForFunction(()=>Boolean(window.emit))
  }
  const finish='footballplayerparents://signin/finish#'+'c'.repeat(64)
  const emit=async url=>page.evaluate(url=>window.emit({url}),url)
  await mount()
  await page.screenshot({path:output+'/login.png'})
  assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true)
  await emit(finish)
  assert.equal(await page.evaluate(()=>window.calls.length),0)
  await button('Continue with browser').click()
  await page.waitForFunction(()=>window.started)
  assert.match(await page.evaluate(()=>window.started),/^https:\/\/parent\.footballplayer\.online\/parent-app-signin#[a-f0-9]{64}$/)
  await emit(finish+'?token=ignored')
  assert.equal(await page.evaluate(()=>window.calls.length),0)
  await emit(finish)
  await page.waitForFunction(()=>window.finished)
  await emit(finish)
  assert.deepEqual(await page.evaluate(()=>[window.calls.length,window.sessions.length,Object.keys(window.saved).length]),[1,1,0])
  await mount()
  await button('Continue with browser').click()
  await page.waitForFunction(()=>window.started)
  await emit('footballplayerparents://signin/email')
  assert.equal(await page.getByText(/Email me a code|six-digit code|resend|verification code/i).count(),0)
  await page.getByLabel('Email',{exact:true}).fill('parent@example.test')
  await emit('footballplayerparents://signin/password')
  await page.waitForFunction(()=>!Object.keys(window.saved).length)
  await emit(finish)
  assert.deepEqual(await page.evaluate(()=>[window.calls.length,window.sessions.length]),[0,0])
  await button('Forgot password?').click()
  await page.getByText(/open the reset link/).waitFor()
  assert.equal(await page.evaluate(()=>window.reset),'parent@example.test')
  await page.getByLabel('Password',{exact:true}).fill('Synthetic!123')
  await button('Log in').click()
  assert.deepEqual(await page.evaluate(()=>window.login),{email:'parent@example.test',password:'Synthetic!123'})
  assert.equal(await page.evaluate(()=>window.calls.length),0)
  await page.evaluate(()=>window.showInbox())
  const acceptance='Accept invitation for Sam Taylor at The Blues'
  await button(acceptance).waitFor()
  await page.evaluate(()=>window.showInbox({notification:{request:{identifier:'test-id',content:{data:{app:'parent',type:'parent_access_invitation'}}}}}))
  await page.getByText('Team invitations',{exact:true}).waitFor()
  assert.deepEqual(await page.evaluate(()=>[window.handled,window.accepted]),['test-id',undefined])
  await page.screenshot({path:output+'/invitation.png'})
  await page.evaluate(()=>{window.deny=true})
  await button(acceptance).last().click()
  await page.getByText(/Couldn’t confirm/).last().waitFor()
  assert.equal(await page.evaluate(()=>window.refreshes),0)
  await page.evaluate(()=>{window.deny=false})
  await button(acceptance).last().click()
  await page.getByText(/Invitation accepted/).last().waitFor()
  assert.equal(await page.evaluate(()=>window.refreshes),1)
  assert.deepEqual(await page.evaluate(()=>window.accepted),{p_accept:'invite',p_sent_at:'2026-12-10T10:00:00Z'})
  assert.equal(await button(acceptance).count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS Parent React Native components at 320px. Browser and password sign-in, no email codes, link recovery, replay, invitation review, rejection and acceptance. Device services and network mocked.')
} finally { await browser.close() }
