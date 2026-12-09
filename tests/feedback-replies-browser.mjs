import assert from 'node:assert/strict'
import path from 'node:path'
import { mkdir, readFile, readdir } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const root = process.cwd()
const reply = { id: '33333333-3333-4333-8333-333333333333', report_id: '22222222-2222-4222-8222-222222222222', message: 'Thanks for reporting this. The fix is ready.', created_at: '2026-12-09T07:00:00Z', read_at: null, tester_feedback_reports: { title: 'Calendar problem', summary: 'The event did not open.' } }
const browser = await chromium.launch({ headless: true })
await mkdir('output', { recursive: true })
async function bundle(contents, mobile = false) {
  const modules = path.join(root, mobile ? 'apps/coach-mobile/node_modules' : 'node_modules')
  return (await build({
    stdin: { contents, resolveDir: root, loader: 'jsx' }, bundle: true, write: false, jsx: 'automatic', loader: { '.js': 'jsx' },
    platform: 'browser', conditions: ['browser'], mainFields: ['browser', 'module', 'main'], resolveExtensions: ['.web.js', '.js', '.jsx', '.json'],
    nodePaths: [modules], alias: { ...(mobile ? { 'react-native': path.join(modules, 'react-native-web') } : {}), react: path.join(modules, 'react'), 'react-dom': path.join(modules, 'react-dom') },
    define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'globalThis' },
    plugins: [{ name: 'reply-fixtures', setup(builder) {
      builder.onResolve({ filter: /(?:lib[\\/]auth\.js$|^\.\/auth$|^\.\/config$|^expo-notifications$|^react-native-safe-area-context$)/ }, args => ({ path: args.path, namespace: 'fixture' }))
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => {
        let contents
        if (args.path === 'expo-notifications') contents = `export const addNotificationResponseReceivedListener=callback=>{window.notifyReply=callback;return {remove(){}}};export const getLastNotificationResponseAsync=async()=>null;export const clearLastNotificationResponseAsync=async()=>{};`
        else if (args.path === 'react-native-safe-area-context') contents = `export {View as SafeAreaView} from 'react-native'`
        else if (args.path === './config') contents = `export const getMobileRuntimeConfig=()=>({apiBaseUrl:'https://fixture.invalid'})`
        else contents = `export const useAuth=()=>window.replyAuth; export const useMobileAuth=()=>window.replyAuth;`
        return { contents, loader: 'js', resolveDir: root }
      })
    } }],
  })).outputFiles[0].text
}
async function prepare(script, width = 390) {
  const page = await browser.newPage({ viewport: { width, height: 844 } })
  page.setDefaultTimeout(6000)
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div>')
  for (const file of (await readdir('dist/assets').catch(() => [])).filter(file => /^index.*\.css$/.test(file))) {
    await page.addStyleTag({ content: await readFile(path.join('dist/assets', file), 'utf8') })
  }
  await page.evaluate(reply => {
    if (!crypto.randomUUID) crypto.randomUUID = () => '55555555-5555-4555-8555-555555555555'
    window.fixtureReply = reply
    window.replyAuth = { user: { id: 'owner-a' }, session: { access_token: 'token-a', user: { id: 'owner-a' } }, isLocked: false }
    window.replyCalls = []
    window.replyMode = 'success'
    window.fetch = async (url, options) => {
      const body = options.body ? JSON.parse(options.body) : null
      window.replyCalls.push({ url, method: options.method, body, token: options.headers.Authorization })
      const result = options.method === 'POST'
        ? { success: true, reply: { ...window.fixtureReply, message: body.message } }
        : options.method === 'PATCH'
          ? { success: true, updated: 1 }
          : { success: true, replies: options.headers.Authorization === 'Bearer token-a' ? [window.fixtureReply] : [] }
      if (window.replyMode === 'failure') throw new Error('Connection unavailable')
      if (window.replyMode === 'pending' && options.method === 'POST') await new Promise(resolve => { window.finishReply = resolve })
      if (options.method === 'PATCH') window.fixtureReply.read_at = new Date().toISOString()
      return { ok: true, json: async () => result }
    }
  }, reply)
  await page.addScriptTag({ content: script })
  return page
}
try {
  const web = await bundle(`
    import React,{useState} from 'react'; import {createRoot} from 'react-dom/client';
    import {FeedbackReportReply} from './src/components/platform-feedback/FeedbackReportReply.jsx';
    import {FeedbackReplyHistory,FeedbackReplyAlert} from './src/components/platform-feedback/FeedbackReplies.jsx';
    function App(){const [key,setKey]=useState(0);window.refreshReplyAuth=()=>setKey(key+1);return <><div className="max-w-3xl bg-[#0b1712] p-5"><FeedbackReportReply reportId="22222222-2222-4222-8222-222222222222"/></div><FeedbackReplyHistory/><FeedbackReplyAlert/></>};
    createRoot(document.getElementById('root')).render(<App/>);`)
  const page = await prepare(web, 1280)
  await page.getByRole('button', { name: 'Reply to sender' }).click()
  await page.getByLabel('Reply', { exact: true }).fill('We have fixed this for you.')
  await page.evaluate(() => { window.replyMode = 'pending' })
  await page.getByRole('button', { name: 'Send reply' }).click()
  assert.equal(await page.getByRole('button', { name: 'Sending...' }).isDisabled(), true)
  await page.waitForFunction(() => typeof window.finishReply === 'function')
  await page.evaluate(() => window.finishReply())
  await page.getByText('Reply sent. The sender will see an unread reply alert in the app.').waitFor()
  assert.equal(await page.evaluate(() => window.replyCalls.filter(call => call.method === 'POST').length), 1)
  assert.equal(await page.getByLabel('Reply', { exact: true }).inputValue(), '')
  await page.evaluate(() => { window.replyMode = 'failure' })
  await page.getByLabel('Reply', { exact: true }).fill('Keep this draft')
  await page.getByRole('button', { name: 'Send reply' }).click()
  await page.getByRole('alert').filter({ hasText: 'Connection unavailable' }).waitFor()
  assert.equal(await page.getByLabel('Reply', { exact: true }).inputValue(), 'Keep this draft')
  await page.evaluate(() => { window.replyMode = 'success' })
  await page.getByRole('button', { name: 'Unread reply: Calendar problem' }).click()
  await page.getByText(reply.message, { exact: true }).waitFor()
  await page.waitForFunction(() => window.replyCalls.some(call => call.method === 'PATCH'))
  await page.screenshot({ path: 'output/feedback-replies-web.png', fullPage: true })
  await page.close()

  const native = await bundle(`
    import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {Text} from 'react-native';
    import {FeedbackReplyInbox} from './apps/mobile-core/src/FeedbackReplyInbox.js';
    function App(){const [key,setKey]=useState(0);window.refreshReplyAuth=()=>setKey(key+1);return <FeedbackReplyInbox appRole="parent"><Text>App content</Text></FeedbackReplyInbox>};
    createRoot(document.getElementById('root')).render(<App/>);`, true)
  const mobile = await prepare(native, 320)
  await mobile.getByRole('button', { name: /You received a reply/ }).click()
  await mobile.getByRole('button', { name: /Unread reply: Calendar problem/ }).click()
  await mobile.getByText(reply.message, { exact: true }).waitFor()
  await mobile.waitForFunction(() => window.replyCalls.some(call => call.method === 'PATCH'))
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await mobile.screenshot({ path: 'output/feedback-replies-mobile.png', fullPage: true })
  await mobile.evaluate(() => { window.replyAuth = { ...window.replyAuth, isLocked: true }; window.refreshReplyAuth() })
  await mobile.getByText(reply.message, { exact: true }).waitFor({ state: 'hidden' })
  await mobile.evaluate(() => { window.replyMode = 'failure'; window.replyAuth = { user: { id: 'owner-b' }, session: { access_token: 'token-b', user: { id: 'owner-b' } }, isLocked: false }; window.refreshReplyAuth() })
  assert.equal(await mobile.getByText(reply.message, { exact: true }).count(), 0)
  await mobile.evaluate(() => window.notifyReply({ notification: { request: { content: { data: { type: 'feedback_reply' } } } } }))
  await mobile.getByRole('heading', { name: 'Your feedback replies' }).waitFor()
  await mobile.getByText('Connection unavailable', { exact: true }).waitFor()
  assert.equal(await mobile.getByText(reply.message, { exact: true }).count(), 0)
  await mobile.close()
  console.log('PASS: web admin send, retained failed draft, recipient read receipts; 320px mobile inbox, unread alert, lock and account-switch privacy.')
} finally { await browser.close() }
