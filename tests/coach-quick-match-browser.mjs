import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const root = process.cwd()
const modules = path.join(root, 'apps/coach-mobile/node_modules')
const iconsPath = path.join(modules, '@expo/vector-icons/build/vendor/react-native-vector-icons')
const glyphs = JSON.parse(await readFile(path.join(iconsPath, 'glyphmaps/MaterialIcons.json'), 'utf8'))
const font = (await readFile(path.join(iconsPath, 'Fonts/MaterialIcons.ttf'))).toString('base64')
const api = `
  export async function requestQuickPublication(match, action, fields) {
    const f = window.fixture
    f.publications.push({ id: match.id, action, fields })
    if (action === 'edit') f.edit = fields.text
    if (action === 'regenerate') f.suggestion = {text:'New tournament comment.'}
    if (action === 'discard') delete f.suggestion
    if (action === 'generate') f.created[match.id] = true
    if (!f.created[match.id]) return {status:'new'}
    return { status:'ready', version:'v', remaining:2, suggestion:f.suggestion, text:f.edit || 'A hard fought match.', policy:{ mode: f.hidden ? 'hidden' : 'first' } }
  }
`
const entry = `
  import React from 'react'
  import { createRoot } from 'react-dom/client'
  import { createCoachTheme } from './apps/coach-mobile/src/coachThemeCore.js'
  import { CoachQuickMatch } from './apps/coach-mobile/src/CoachQuickMatch.js'
  import { createQuickMatchJournal } from './apps/mobile-core/src/quickMatchJournal.js'
  import { applyQuickCommand } from './apps/mobile-core/src/quickMatchCore.js'
  const f = window.fixture = { sessions: [], calls: [], loads: [], publications: [], created:{}, failLoad: false, failSave: false, delay: 0 }
  let serial = 0
  const players = [{id:'p1',playerName:'Alex'},{id:'p2',playerName:'Sam'}]
  const workspace = () => createQuickMatchJournal({
    actorId:'coach-1', online:()=>!f.offline,
    uuid:()=> '11111111-1111-4111-8111-' + String(++serial).padStart(12,'0'),
    storage: {
      key:'coach-team', read:async()=>structuredClone(f.storage), roster:async()=>players,
      update: async change=>{ f.storage=structuredClone(change(f.storage));return f.storage }
    },
    async load(event) {
      f.loads.push({event})
      if (f.failLoad) throw new Error('Match service unavailable')
      if (f.delayLoad) await new Promise(resolve=>f.releaseLoad=resolve)
      return { teamDisplayName:'Demo Team', sessions:structuredClone(f.sessions), players, nowMs:Date.now()+120000 }
    },
    async send(body) {
      f.calls.push(structuredClone(body))
      if (f.failSave) { f.failSave=false;throw new Error('Offline') }
      if (f.hold) await new Promise(resolve=>f.release=resolve)
      const event=body.event
      const item = structuredClone(f.sessions.find(s=>s.id===body.sessionId)) || {
        id:body.sessionId, createdAt:new Date().toISOString(), revision:0, state:null, eventId:event?.id,eventKind:event?.kind,occurrenceDate:event?.occurrenceDate }
      for (const entry of body.entries) {
        item.state = applyQuickCommand(item.state,entry.command,entry.atMs,['p1','p2'])
        item.revision++
      }
      f.sessions=[item,...f.sessions.filter(s=>s.id!==item.id)]
      return { session:structuredClone(item), nowMs:Date.now()+120000, accepted:item.revision }
    },
  })
  function App() {
    const [revision, setRevision] = React.useState(0)
    const [dark, setDark] = React.useState(false)
    window.remount = () => setRevision(v => v + 1)
    window.dark = setDark
    const palette = createCoachTheme({ mode: dark ? 'dark' : 'light', context: { teamAccent: 'blue' } }).tokens
    const controller=React.useMemo(workspace,[revision])
    React.useEffect(()=>()=>controller.stop(),[controller])
    return <CoachQuickMatch workspace={controller} key={revision} user={{ id: 'coach-1', activeTeamId: 'team-1' }} context={{ teamName: 'Our team' }} palette={palette} event={window.fixture.event} onBack={() => { window.fixture.back = true }} />
  }
  createRoot(document.getElementById('root')).render(<App />)
`
const bundle = await build({
  stdin: { contents: entry, loader: 'jsx', resolveDir: root }, bundle: true, write: false,
  jsx: 'automatic', loader: { '.js': 'jsx' },
  alias: { react: path.join(modules, 'react'), 'react-dom': path.join(modules, 'react-dom'), 'react-native': path.join(modules, 'react-native-web') },
  define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'globalThis' },
  plugins: [{ name: 'quick-match-fixture', setup(builder) {
    builder.onResolve({ filter: /coachQuickMatchData$/ }, () => ({ path: 'api', namespace: 'fixture' }))
    builder.onResolve({ filter: /@expo\/vector-icons\/MaterialIcons$/ }, () => ({ path: 'icons', namespace: 'fixture' }))
    builder.onResolve({ filter: /coachMatchDayData$|expo-file-system\/legacy$|expo-sharing$/ }, () => ({ path: 'other', namespace: 'fixture' }))
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path: id }) => ({ contents: id === 'api' ? api : id === 'icons'
      ? `import React from 'react';import { Text } from 'react-native';const icons=${JSON.stringify(glyphs)};
        export default ({name,size,style}) => <Text aria-hidden style={[style,{fontFamily:'MaterialIcons',fontSize:size}]}>{String.fromCodePoint(icons[name])}</Text>`
      : 'export const requestCoachPublication=()=>{throw Error("Wrong report service")};export const cacheDirectory="cache/";export const isAvailableAsync=async()=>true;export const EncodingType={Base64:"base64"};export function deleteAsync(){return Promise.resolve()};export function shareAsync(file,options){window.shared.push(options.mimeType)}; export function writeAsStringAsync(file,data){if(data!=="ZmlsZQ==")throw Error("Missing file")}', loader: 'jsx', resolveDir: root }))
  } }],
})
const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(5000)
  await page.setContent(`<html><style>@font-face{font-family:MaterialIcons;src:url(data:font/ttf;base64,${font})}#root{display:flex;height:100vh}</style><body style="margin:0"><div id="root"></div></body></html>`)
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const visible = text => page.getByText(text, { exact: true }).waitFor()
  const board = text => page.getByLabel(text, { exact: true }).waitFor()
  const state = () => page.evaluate(() => window.fixture.sessions[0].state)
  const saveGoal = async side => { await click('Goal'); await click(side); await click('Save Goal') }

  await click('Choose Tournament')
  await page.getByRole('textbox', { name: 'Round or stage (optional)', exact: true }).fill('Group Stage')
  await click('Start Match')
  await board('Demo Team 0 : 0 Opposition')
  assert.equal((await state()).games[0].opponent, 'Opposition')
  assert.equal((await state()).games[0].label, 'Group Stage')
  await page.waitForTimeout(1100)
  assert.equal(await page.getByText('Us', { exact: true }).count(), 0)
  await page.screenshot({ path:'output/quick-live.png' })
  await page.setViewportSize({width:320,height:620})
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await page.evaluate(() => window.dark(true))
  await page.screenshot({ path:'output/quick-dark.png' })
  await page.evaluate(() => window.dark(false))
  await page.setViewportSize({width:390,height:844})
  const firstClock = await page.getByTestId('quick-match-clock').innerText()
  assert.match(firstClock, /^00:0[1-5]$/, 'Clock uses server offset without adding two minutes')

  // Goal saving never requires a player, and opposing goals expose no player fields.
  await saveGoal('Demo Team')
  await board('Demo Team 1 : 0 Opposition')
  await click('Goal')
  await click('Demo Team')
  await click('Choose optional scorer')
  await click('Scorer Alex')
  await click('Choose optional assist')
  await click('Assist Sam')
  await click('Save Goal')
  await board('Demo Team 2 : 0 Opposition')
  await click('Goal')
  await click('Opposition')
  assert.equal(await page.getByRole('button', { name: 'Choose optional scorer', exact: true }).count(), 0)
  await click('Save Goal')
  await board('Demo Team 2 : 1 Opposition')
  await click('Undo goal 1')
  await board('Demo Team 1 : 1 Opposition')
  assert.equal((await state()).games[0].goals[0].scorerId, 'p1', 'Can correct an earlier goal')

  await click('Half Time')
  await visible('Half Time')
  assert.equal(await page.getByRole('button', { name: 'Goal', exact: true }).count(), 0)
  const paused = await page.getByTestId('quick-match-clock').innerText()
  await page.waitForTimeout(1100)
  assert.equal(await page.getByTestId('quick-match-clock').innerText(), paused)
  await click('Start Second Half')
  await visible('Second half')
  await click('Full Time')
  await visible('Full Time')
  assert.equal(await page.getByRole('button', { name: 'Goal', exact: true }).count(), 0)
  await click('Penalty shootout')
  await click('Demo Team scored penalty')
  await click('Opposition missed penalty')
  await click('Undo last penalty')
  assert.equal((await state()).games[0].kicks.length, 1)
  await click('Opposition scored penalty')
  await click('End shootout')
  await click('Stats')
  await visible('1 goals · 0 assists')
  await visible('0 goals · 1 assists')
  await click('History')
  await visible('Penalties 1 : 1')
  await click('Resume current match')
  await click('Next Match')
  await page.getByRole('textbox', { name: 'Opponent (optional)', exact: true }).fill('Rovers')
  await page.getByRole('textbox', { name: 'Round or stage (optional)', exact: true }).fill('Final')
  await click('Start Match')
  await board('Demo Team 0 : 0 Rovers')
  assert.equal((await state()).games.length, 2)

  // Reload resumes the active game and retains previous results and attributed totals.
  await page.evaluate(() => window.remount())
  await board('Demo Team 0 : 0 Rovers')
  await click('Stats')
  await visible('1 goals · 0 assists')
  await click('Match')
  await click('Full Time')
  await click('Knocked Out')
  await visible('Knocked Out')
  await visible('Tournament report')
  await page.getByLabel('Social media report comments').fill('Really good passing')
  assert.equal(await page.getByRole('button',{name:'Create social report',exact:true}).isDisabled(),true)
  await page.getByRole('checkbox',{name:/Allow OpenAI/}).click()
  await click('Create social report')
  assert.equal(await page.evaluate(()=>window.fixture.publications.find(c=>c.action==='generate').fields.comments),'Really good passing')
  await click('Edit report')
  await page.getByLabel('Edit social report').fill('Our tournament summary')
  await click('Save edits')
  await visible('Our tournament summary')
  assert.equal(await page.getByText('Regenerate',{exact:true}).count(),0)
  await page.evaluate(() => {
    window.shared = []
    document.addEventListener('copy',()=>{window.copied=window.getSelection().toString()})
    Object.defineProperty(navigator, 'share', { value: async ({ text }) => window.shared.push(text) })
  })
  await click('Copy to Clipboard')
  await visible('Copied to clipboard.')
  await click('Share')
  await page.waitForFunction(()=>window.shared.length)
  assert.equal(await page.evaluate(()=>window.copied),'Our tournament summary')
  assert.deepEqual(await page.evaluate(() => window.shared), ['Our tournament summary'])
  assert.equal(await page.getByRole('button',{name:/Share PDF|Share image|Share text/}).count(),0)
  assert.equal(await page.getByRole('checkbox').count(), 0)
  assert.equal((await state()).status, 'knocked_out', 'Coach decides tournament completion regardless of score')

  // A single game can go directly to full time; failed saves retain the draft and result.
  await click('New Match or Tournament')
  await click('Choose Match')
  await click('Start Match')
  await board('Demo Team 0 : 0 Opposition')
  await page.evaluate(() => { window.fixture.failSave = true })
  await saveGoal('Demo Team')
  await visible('Saved on this phone. 1 action waiting to sync.')
  await click('Retry sync')
  await board('Demo Team 1 : 0 Opposition')
  await click('Full Time')
  await page.evaluate(() => { window.fixture.hidden = true; window.fixture.edit = '' })
  await click('Finish Match')
  await visible('Match report')
  assert.equal(await page.getByRole('button',{name:'Create social report',exact:true}).isDisabled(),true)
  await page.getByRole('checkbox',{name:/Allow OpenAI/}).click()
  await click('Create social report')
  await visible('Club privacy settings hide scores and player names.')
  assert.equal(await page.getByRole('checkbox').count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Edit report' }).count(), 0)
  await visible('Match finished')
  await click('History')
  await click('Tournament report for Opposition')
  await visible('Tournament report')
  await click('History')
  await click('Match report for Opposition')
  await visible('Match report')
  await click('History')
  await page.evaluate(() => {
    const tournament = window.fixture.sessions.find(item => item.state.mode === 'tournament')
    const old = JSON.parse(JSON.stringify(tournament))
    old.id = 'old-tournament'
    old.createdAt = new Date(Date.now() - 400 * 86400000).toISOString()
    const current = JSON.parse(JSON.stringify(tournament))
    current.id = 'another-current-tournament'
    window.fixture.sessions.push(old, current)
    window.remount()
  })
  await click('Tournament stats')
  await visible('2 goals · 0 assists')
  await visible('0 goals · 2 assists')

  // Both palettes remain readable and compact at phone width.
  await page.evaluate(() => window.dark(true))
  await page.waitForFunction(expected => getComputedStyle(document.querySelector('[data-testid="coach-quick-match"]')).backgroundColor === expected, 'rgb(3, 6, 3)')
  assert.equal(await page.getByTestId('coach-quick-match').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(3, 6, 3)')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await page.evaluate(() => window.dark(false))
  await page.waitForFunction(expected => getComputedStyle(document.querySelector('[data-testid="coach-quick-match"]')).backgroundColor === expected, 'rgb(243, 247, 246)')
  assert.equal(await page.getByTestId('coach-quick-match').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(243, 247, 246)')

  // Planned event context is passed to both loading and writes.
  await page.evaluate(() => { window.fixture.sessions = []; window.fixture.event = { id: 'event-1', kind: 'calendar', occurrenceDate:'2026-12-13', title: 'Sunday tournament', mode: 'tournament', opponent: 'City' }; window.remount() })
  await visible('Sunday tournament')
  await click('Start Match')
  await board('Demo Team 0 : 0 City')
  assert.equal(await page.evaluate(() => window.fixture.loads.at(-1).event.id), 'event-1')
  assert.equal(await page.evaluate(() => window.fixture.calls.at(-1).event.id), 'event-1')
  await click('Full Time')
  await click('Finish Tournament')
  await visible('Tournament finished')
  await page.evaluate(() => window.remount())
  await visible('Tournament finished')
  assert.equal(await page.getByRole('button', { name: 'Start Match', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: 'New Match or Tournament', exact: true }).count(), 0)

  await page.evaluate(() => {
    const f=window.fixture;f.sessions=[];f.storage=null;f.event=null;f.offline=true;f.team='Our team';window.remount()
  })
  await visible('Offline. You can keep score on this phone.')
  await click('Choose Match')
  await click('Start Match')
  await board('Our team 0 : 0 Opposition')
  await saveGoal('Our team')
  await page.evaluate(()=>window.remount())
  await board('Our team 1 : 0 Opposition')
  await click('Full Time')
  await click('Finish Match')
  await visible('Connect and sync this result to create the social report.')
  await page.evaluate(()=>{window.fixture.offline=false})
  await click('Retry sync')
  await page.waitForFunction(()=>!window.fixture.storage.pending.length)
  assert.equal((await state()).games[0].goals.length,1)
  await page.evaluate(()=>{ const f=window.fixture; f.sessions=[]; f.storage=null; f.hold=true; f.delayLoad=true; window.remount() })
  await click('Choose Match')
  await click('Start Match')
  await board('Our team 0 : 0 Opposition')
  await saveGoal('Our team')
  await board('Our team 1 : 0 Opposition')
  await click('Half Time')
  await visible('Half Time')
  assert.equal(await page.evaluate(()=>window.fixture.storage.pending.length),3)
  await page.evaluate(()=>{const f=window.fixture; f.hold=false; f.releaseLoad(); f.release()})
  await page.waitForFunction(()=>!window.fixture.storage.pending.length)
  assert.equal((await state()).games[0].goals.length,1)
  assert.equal((await state()).games[0].phase,'half')
  assert.deepEqual(errors, [])
  console.log('Coach Quick Match browser: PASS (goal correction, optional players, clock/pause, shootout, tournament results/stats/resume, single match, retry, planned context and themes)')
} finally {
  await browser.close()
}
