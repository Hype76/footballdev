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
    f.publications.push({ id: match.id, action })
    if (action === 'edit') f.edit = fields.text
    if (['pdf','png'].includes(action)) return {version:'v',base64:'ZmlsZQ=='}
    return { status:'ready', version:'v', text:f.edit || 'A hard fought match.', policy:{ mode: f.hidden ? 'hidden' : 'first' } }
  }
  let serial = 0
  const copy = value => JSON.parse(JSON.stringify(value))
  export async function loadQuickMatches(user, event) {
    window.fixture.loads.push({ user, event })
    if (window.fixture.failLoad) throw new Error('Match service unavailable')
    return { teamDisplayName: window.fixture.team || "Demo Team", sessions: copy(window.fixture.sessions), players: [{ id: 'p1', playerName: 'Alex' }, { id: 'p2', playerName: 'Sam' }], nowMs: Date.now() + 120000 }
  }
  export async function sendQuickCommand(user, current, command, event) {
    const f = window.fixture
    f.calls.push(copy({ command, event, user, sessionId: current?.id }))
    if (f.failSave) { f.failSave = false; throw new Error('Save failed. Try again.') }
    if (f.delay) await new Promise(resolve => setTimeout(resolve, f.delay))
    const now = Date.now() + 120000
    const game = () => ({ opponent: command.opponent || 'Opposition', label: command.label || '', phase: 'first', elapsedMs: 0, runningSinceMs: now, goals: [], kicks: [] })
    let session = current ? copy(current) : { id: 's' + (++serial), createdAt: new Date().toISOString(), revision: 0, state: { mode: command.mode, status: 'active', games: [] } }
    const s = session.state
    let g = s.games.at(-1)
    const stop = () => { g.elapsedMs += g.runningSinceMs == null ? 0 : Math.max(0, now - g.runningSinceMs); g.runningSinceMs = null }
    switch (command.type) {
      case 'start': s.games.push(game()); break
      case 'next': s.games.push(game()); break
      case 'half': stop(); g.phase = 'half'; break
      case 'resume': g.phase = 'second'; g.runningSinceMs = now; break
      case 'full': stop(); g.phase = 'full'; break
      case 'goal': g.goals.push({ id: 'g' + (++serial), side: command.side, scorerId: command.scorerId, assistId: command.assistId, elapsedMs: g.elapsedMs + (g.runningSinceMs == null ? 0 : now - g.runningSinceMs) }); break
      case 'undo_goal': g.goals = g.goals.filter(item => item.id !== command.goalId); break
      case 'shootout': g.phase = 'shootout'; break
      case 'kick': g.kicks.push({ side: command.side, scored: command.scored }); break
      case 'undo_kick': g.kicks.pop(); break
      case 'end_shootout': g.phase = 'full'; break
      case 'finish': s.status = 'finished'; break
      case 'knocked_out': s.status = 'knocked_out'; break
      default: throw new Error('Unexpected command ' + command.type)
    }
    session.revision++
    f.sessions = [session, ...f.sessions.filter(item => item.id !== session.id)]
    return { session: copy(session), nowMs: now }
  }
`
const entry = `
  import React from 'react'
  import { createRoot } from 'react-dom/client'
  import { createCoachTheme } from './apps/coach-mobile/src/coachThemeCore.js'
  import { CoachQuickMatch } from './apps/coach-mobile/src/CoachQuickMatch.js'
  window.fixture = { sessions: [], calls: [], loads: [], publications: [], failLoad: false, failSave: false, delay: 0 }
  function App() {
    const [revision, setRevision] = React.useState(0)
    const [dark, setDark] = React.useState(false)
    window.remount = () => setRevision(v => v + 1)
    window.dark = setDark
    const palette = createCoachTheme({ mode: dark ? 'dark' : 'light', context: { teamAccent: 'blue' } }).tokens
    return <CoachQuickMatch key={revision} user={{ id: 'coach-1', activeTeamId: 'team-1' }} context={{ teamName: 'Our team' }} palette={palette} event={window.fixture.event} onBack={() => { window.fixture.back = true }} />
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
  await visible('Tournament report · Beta')
  await click('Edit report')
  await page.getByLabel('Edit social report').fill('Our tournament summary')
  await click('Save edits')
  await visible('Our tournament summary')
  await click('Share report')
  await visible('Share PDF')
  await visible('Share image')
  await visible('Share text')
  await page.evaluate(() => {
    window.shared = []
    Object.defineProperty(navigator, 'share', { value: async ({ text }) => window.shared.push(text) })
  })
  await click('Share text')
  await click('Share PDF')
  await click('Share image')
  assert.deepEqual(await page.evaluate(() => window.shared), ['Our tournament summary', 'application/pdf', 'image/png'])
  assert.equal(await page.getByRole('checkbox').count(), 0)
  await click('Back to draft')
  assert.equal((await state()).status, 'knocked_out', 'Coach decides tournament completion regardless of score')

  // A single game can go directly to full time; failed saves retain the draft and result.
  await click('New Match or Tournament')
  await click('Choose Match')
  await click('Start Match')
  await board('Demo Team 0 : 0 Opposition')
  await page.evaluate(() => { window.fixture.failSave = true })
  await saveGoal('Demo Team')
  await visible('Save failed. Try again.')
  await click('Save Goal')
  await board('Demo Team 1 : 0 Opposition')
  await click('Full Time')
  await page.evaluate(() => { window.fixture.hidden = true; window.fixture.edit = '' })
  await click('Finish Match')
  await visible('Match report · Beta')
  await visible('Scores and player names are hidden by the club’s Matchday TV setting.')
  assert.equal(await page.getByRole('checkbox').count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Edit report' }).count(), 0)
  await visible('Match finished')
  await click('History')
  await click('Tournament report for Opposition')
  await visible('Tournament report · Beta')
  await click('History')
  await click('Match report for Opposition')
  await visible('Match report · Beta')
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
  assert.equal(await page.getByTestId('coach-quick-match').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(3, 6, 3)')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await page.evaluate(() => window.dark(false))
  assert.equal(await page.getByTestId('coach-quick-match').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(243, 247, 246)')

  // Planned event context is passed to both loading and writes.
  await page.evaluate(() => { window.fixture.sessions = []; window.fixture.event = { id: 'event-1', kind: 'calendar', title: 'Sunday tournament', mode: 'tournament', opponent: 'City' }; window.remount() })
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

  await page.evaluate(() => { window.fixture.sessions = []; window.fixture.failLoad = true; window.remount() })
  await visible('Match service unavailable')
  assert.equal(await page.getByRole('button', { name: 'Start Match', exact: true }).isDisabled(), true)
  await page.evaluate(() => { window.fixture.failLoad = false })
  await click('Retry')
  await click('Start Match')
  await board('Demo Team 0 : 0 City')
  assert.deepEqual(errors, [])
  console.log('Coach Quick Match browser: PASS (goal correction, optional players, clock/pause, shootout, tournament results/stats/resume, single match, retry, planned context and themes)')
} finally {
  await browser.close()
}
