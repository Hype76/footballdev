import assert from 'node:assert/strict'
import path from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const modules = path.resolve('apps/parent-mobile/node_modules')
const bundle = await build({
  stdin: { resolveDir: process.cwd(), loader: 'jsx', contents: `
    import React,{useMemo} from 'react';import{createRoot}from'react-dom/client';
    import{useFans}from'./src/lib/use-fans.js';
    const rpc=async()=>window.connections;
    const request=next=>new Promise((resolve,reject)=>window.pending.push({next,resolve,reject}));
    function App(){
      const matchStorage=useMemo(()=>({read:id=>window.holdSavedRead?new Promise(resolve=>{window.finishSaved=()=>resolve(window.saved[id]||null)}):Promise.resolve(window.saved[id]||null),write:async(id,value,current)=>{if(current())window.saved[id]=value},loadKits:async()=>({away:{id:'kit'}})}),[]);
      const state=useFans({rpc,request,cacheContent:true,matchStorage});window.state=state;
      return <div><span id="loading">{String(state.contentLoading)}</span><pre id="content">{JSON.stringify(state.content)}</pre></div>;
    }window.render=()=>{window.root=createRoot(document.getElementById('root'));window.root.render(<App/>)};window.render();` },
  bundle: true, write: false, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
  alias: { react: path.join(modules, 'react'), 'react-dom': path.join(modules, 'react-dom') },
  plugins: [{ name: 'native-message-port', setup(builder) {
    builder.onResolve({ filter: /useConfirmedConnectionIssue$/ }, () => ({ path: 'transient', namespace: 'mock' }))
    builder.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: 'export const isTransientConnectionMessage=message=>/network|timed out/i.test(message)' }))
  } }],
})
const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage()
  await page.setContent('<div id="root"></div>')
  await page.evaluate(() => {
    window.connections = [{ id: 'connection-a', status: 'active', relationship_type: 'player', club_id: 'club-a', team_id: 'team-a', player_id: 'player-a', permissions: { game_day: true, schedule: true }, plan_key: 'club' }]
    window.pending = []; window.saved = {}
  })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  await page.waitForFunction(() => window.state?.connections.length === 1)
  const open = id => page.evaluate(id => { void window.state.open('connection-a', 'matches', id ? { matchId: id } : {}) }, id)
  const settle = (action, matchId, value, error) => page.evaluate(({ action, matchId, value, error }) => {
    const index = window.pending.findIndex(p => p.next.action === action && (p.next.matchId || '') === matchId)
    if (index < 0) throw Error('No pending request: ' + matchId)
    const [request] = window.pending.splice(index, 1)
    if (error) request.reject(Object.assign(Error(error.message), error)); else request.resolve(value)
  }, { action, matchId, value, error })
  const match = { id: 'match-a', status: 'scheduled', opponent: 'Saved visitors', match_date: '2099-12-05', selected_player_names: ['Sample Player'], updated_at: '2026-12-02T10:00:00Z' }
  await page.evaluate(() => { void window.state.prepareMatches('connection-a') })
  await settle('matches', '', { matches: [match] })
  await page.waitForFunction(() => window.saved['connection-a']?.content.matches.length === 1)
  await open('match-a')
  await page.waitForFunction(() => window.state.content?.matches[0]?.opponent === 'Saved visitors')
  assert.equal(await page.locator('#loading').textContent(), 'false', 'Prefetched fixture opens without waiting for its detail request')
  await settle('matches', 'match-a', null, { message: 'Network timed out' })
  await page.waitForFunction(() => window.state.contentError)
  assert.equal(await page.evaluate(() => window.state.content.matches[0].selected_player_names[0]), 'Sample Player')

  // Remount the actual hook with its in-memory caches lost, retaining only device storage.
  await page.evaluate(() => { window.saved['connection-a'].savedAt -= 120_000; window.holdSavedRead=true; window.root.unmount(); window.render() })
  await page.waitForFunction(() => window.state.connections.length === 1 && !window.state.content)
  await open('match-a')
  await page.waitForFunction(() => typeof window.finishSaved === 'function')
  await settle('matches', 'match-a', null, { message: 'Service unavailable', status: 503 })
  await page.waitForFunction(() => window.state.contentError === 'Service unavailable')
  assert.ok(await page.evaluate(() => window.saved['connection-a']), 'Temporary server failure preserves the encrypted snapshot')
  await page.evaluate(() => { window.holdSavedRead=false; window.finishSaved() })
  await page.waitForFunction(() => window.state.content?.matches[0]?.opponent === 'Saved visitors')
  assert.equal(await page.locator('#loading').textContent(), 'false', 'Device snapshot restores before the delayed network response, beyond the old memory TTL')
  await open('match-a')
  await settle('matches', 'match-a', { matches: [{ ...match, opponent: 'Fresh visitors' }], events: [], clubKits: {} })
  await page.waitForFunction(() => window.state.content?.matches[0]?.opponent === 'Fresh visitors')

  await open('brand-new-match')
  await page.waitForFunction(() => window.state.contentLoading)
  assert.equal(await page.evaluate(() => window.state.content), null, 'A new fixture never borrows the previous match')
  await settle('matches', 'brand-new-match', null, { message: 'This Game Day is unavailable.', status: 403 })
  await page.waitForFunction(() => window.state.contentError.includes('unavailable'))
  assert.equal(await page.evaluate(() => window.saved['connection-a']), null)
  await open('match-a')
  await page.waitForFunction(() => window.state.contentLoading)
  assert.equal(await page.evaluate(() => window.state.content), null, 'Denied storage cannot reappear during a retry')
  await settle('matches', 'match-a', { matches: [match] })
  await page.waitForFunction(() => window.state.content?.matches.length === 1)
  await page.evaluate(async () => { window.connections=[{...window.connections[0],team_id:'team-b'}];await window.state.reload() })
  await page.waitForFunction(() => !window.state.view)
  await open('match-a')
  await page.waitForFunction(() => window.state.contentLoading)
  assert.equal(await page.evaluate(() => window.state.content), null, 'Same-ID team changes invalidate saved details')
  console.log('PASS: prefetch, delayed refresh, network failure, cold restore, new fixture, denial and team authority fencing.')
} finally { await browser.close() }
