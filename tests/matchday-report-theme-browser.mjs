import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { assertRenderedTextContrast } from './helpers/rendered-text-contrast.mjs'

const output = 'output/playwright/matchday-report-theme'
await mkdir(output, { recursive: true })
const entry = `
  import React from 'react';
  import { createRoot } from 'react-dom/client';
  import { MemoryRouter } from 'react-router-dom';
  import { MatchMinutesPanel } from '/src/components/match-day/MatchMinutesPanel.jsx';
  import { MatchDayWorkspaceTabs } from '/src/components/match-day/MatchDayWorkspaceTabs.jsx';
  import { PlayerMatchStats } from '/src/components/players/PlayerMatchStats.jsx';
  import { PlayerProfileWorkspaceNav } from '/src/components/players/PlayerProfileWorkspaceNav.jsx';
  import { FinalMatchReportPanel, MatchTimelinePanel, SubstitutionCorrectionModal } from '/src/pages/MatchDayPage.jsx';
  import { AuthProvider } from '/src/lib/auth.js';
  import { normalizeMatchDay } from '/src/lib/domain/match-day.js';
  import { applyThemeColorVariables } from '/src/lib/theme.js';
  import '/src/index.css';
  window.setReportTheme = mode => {
    document.documentElement.className = 'theme-' + mode;
    document.body.className = 'theme-' + mode;
    document.getElementById('root').className = 'app-theme-scope';
    applyThemeColorVariables(document.getElementById('root'), 'blue', mode);
  };
  const match = normalizeMatchDay({
    id:'theme-fixture',club_id:'test-club',team_id:'test-team',team_name:'U14 Test Team',
    opponent:'Test Opponent',home_away:'home',status:'concluded',match_date:'2026-09-05',
    match_duration_minutes:80,home_score:6,away_score:3,
    match_day_final_reports:[{id:'report',staff_notes:'A strong second half.',created_at:'2026-09-05T13:00:00Z',updated_at:'2026-09-05T13:00:00Z'}],
    match_day_events:[
      {id:'goal',event_type:'goal',event_status:'active',team_side:'club',minute:12,scorer_name:'Alex Player',home_score:1,away_score:0,match_phase:'first_half'},
      {id:'card',event_type:'yellow_card',event_status:'active',team_side:'opponent',minute:24,scorer_name:'Sam Player'},
      {id:'sub',event_type:'substitution',event_status:'active',team_side:'club',minute:44,scorer_name:'Alex Player',assist_name:'Taylor Player'},
      {id:'water',event_type:'water_break',event_status:'active',team_side:'club',minute:52},
      {id:'void',event_type:'goal',event_status:'voided',team_side:'club',minute:60,correction_reason:'Goal awarded in error',voided_at:'2026-09-05T12:00:00Z'},
    ]
  });
  const root=createRoot(document.getElementById('root'));
  window.renderReport=(tone='success')=>root.render(React.createElement(AuthProvider,null,React.createElement(FinalMatchReportPanel,{
    match,clubIdentity:{clubName:'Test Club'},onSave:()=>{},onClose:()=>{},isBusy:false,
    status:{tone,message:tone==='error'?'Report could not be saved.':'Final match report saved.'}
  })));
  window.renderReport();
  window.renderMinutes = () => {
    function FixtureWorkspace() {
      const [section, setSection] = React.useState('timeline');
      return React.createElement(React.Fragment, null,
        React.createElement(MatchDayWorkspaceTabs, { activeSection: section, onChange: setSection }),
        React.createElement('div', { id: 'game-day-workspace-' + section, role: 'tabpanel', style: { padding: 12 } },
          section === 'minutes' && React.createElement(MatchMinutesPanel, {
            match: { ...match, status: 'full_time', timerElapsedSeconds: 70 * 60, events: [
              {eventType:'substitution', teamSide:'club', minute:25, scorerPlayerId:'player-a', assistPlayerId:'player-b'},
              {eventType:'substitution', teamSide:'club', minute:55, scorerPlayerId:'player-b', assistPlayerId:'player-a'},
            ] }, canEdit: true,
          })));
    }
    root.render(React.createElement(FixtureWorkspace));
  };
  window.renderPlayerStats = () => {
    function ProfileWorkspace() {
      const [section, setSection] = React.useState('overview');
      return React.createElement(React.Fragment, null,
        React.createElement(PlayerProfileWorkspaceNav, { activeSection: section, onSectionChange: setSection }),
        section === 'stats' && React.createElement(MemoryRouter, null, React.createElement(PlayerMatchStats, {
          clubId: 'test-club', teamId: 'test-team', playerId: 'player-a',
        })));
    }
    root.render(React.createElement(ProfileWorkspace));
  };
  window.renderSubstitution = (allowed = true) => {
    function TimelineTest() {
      const substitution = match.events.find(event => event.id === 'sub');
      const [correction, setCorrection] = React.useState(null);
      const details = { scorerName: substitution.scorerName, assistName: substitution.assistName, scorerPlayerId: '', assistPlayerId: '', scorerShirtNumber: '', assistShirtNumber: '', minute: substitution.minute, stoppageMinute: '', notes: '', reason: '' };
      return React.createElement(React.Fragment, null,
        React.createElement(MatchTimelinePanel, { events: [substitution], match: {...match, concludedAt:'2026-09-05T15:00:00Z'}, allowSubstitutionCorrection: allowed, onCorrectGoal: () => setCorrection({details,error:''}), onUndoEvent: () => {} }),
        correction && React.createElement(SubstitutionCorrectionModal, {correction, event:substitution, players:[{id:'player-new',playerName:'New player',shirtNumber:'12'}], onClose:()=>setCorrection(null), onUpdate:updates=>setCorrection(current=>({...current,details:{...current.details,...updates}})), onSubmit:event=>{event.preventDefault();window.savedSubstitution=correction.details;setCorrection(null)}}));
    }
    root.render(React.createElement(TimelineTest));
  };
`
const server = await createServer({
  cacheDir: 'node_modules/.vite-report-theme',
  server: { host: '127.0.0.1', port: 0 },
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('http://fixture.supabase.test'),
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('fixture-key'),
    'import.meta.env.VITE_AUTH_ACCESS_BROWSER_FIXTURES': JSON.stringify('true'),
  },
  plugins: [{
    name: 'render-actual-final-report',
    enforce: 'pre',
    resolveId(id) { if (id === '/__report-theme-entry.js') return id },
    load(id) { if (id === '/__report-theme-entry.js') return entry },
    transform(code, id) {
      if (id.split('?')[0].endsWith('/src/pages/MatchDayPage.jsx')) return `${code}\nexport { FinalMatchReportPanel, MatchTimelinePanel, SubstitutionCorrectionModal };`
      if (id.split('?')[0].endsWith('/src/index.css')) return code.replace(/^@import url\([^\n]+\);\r?\n/, '')
    },
    configureServer(vite) {
      vite.middlewares.use(async (request, response, next) => {
        if (request.url !== '/report-theme.html') return next()
        const html = await vite.transformIndexHtml(request.url, '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main id="root" style="max-width:1000px;margin:auto"></main><script type="module" src="/__report-theme-entry.js"></script></body></html>')
        response.setHeader('Content-Type', 'text/html'); response.end(html)
      })
    },
  }],
})
await server.listen()
const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/report-theme.html`, { timeout: 120000 })
  const report = page.getByRole('region', { name: 'Final Match Report' })
  await report.waitFor({ timeout: 120000 })
  for (const mode of ['dark', 'light']) {
    await page.evaluate(mode => window.setReportTheme(mode), mode)
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 })
      const buttons = report.getByLabel('Completed match report sections').getByRole('button')
      for (let index = 0; index < await buttons.count(); index++) {
        const button = buttons.nth(index)
        if (await button.getAttribute('aria-expanded') !== 'true') await button.click()
        await page.waitForTimeout(180)
        await assertRenderedTextContrast(page, `${mode} ${width} ${await button.innerText()}`)
        if (index === 0 || index === 4) await report.screenshot({ path: `${output}/${mode}-${width}-section-${index}.png` })
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.evaluate(() => window.renderReport('error'))
      await report.getByRole('alert').waitFor()
      await assertRenderedTextContrast(page, `${mode} ${width} save error`)
      await page.evaluate(() => window.renderReport())
    }
  }
  await page.evaluate(() => window.renderSubstitution())
  await page.getByRole('button', { name: 'Correct', exact: true }).click()
  const correction = page.getByRole('dialog', { name: 'Edit substitution' })
  await correction.getByLabel('Player off', {exact:true}).selectOption('player-new')
  await correction.getByLabel('Player on name').fill('Correct player on')
  await correction.getByLabel('Minute', {exact:true}).fill('63')
  await correction.getByLabel('Correction reason').fill('Wrong substitution recorded')
  await correction.getByRole('button', {name:'Save substitution correction'}).click()
  const saved = await page.evaluate(() => window.savedSubstitution)
  assert.equal(saved.scorerPlayerId, 'player-new')
  assert.equal(saved.assistName, 'Correct player on')
  assert.equal(saved.minute, '63')
  await page.evaluate(() => window.renderSubstitution(false))
  await page.getByRole('button', {name:'Undo event'}).waitFor()
  await page.getByRole('button', {name:'Correct',exact:true}).waitFor({state:'detached'})
  assert.equal(await page.getByRole('button', {name:'Correct',exact:true}).count(), 0)
  const players = [
    { id: 'player-a', player_name: 'Alex Player' },
    { id: 'player-b', player_name: 'Taylor Player' },
    { id: 'player-c', player_name: 'Jamie Player' },
  ]
  let lineup = null
  let lineupReads = 0
  let saves = 0
  await page.route('http://fixture.supabase.test/rest/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.split('/').at(-1)
    let data = []
    if (path === 'players') data = players
    if (path === 'match_days') data = [{ id: 'theme-fixture', status: 'full_time', opponent: 'Test Opponent',
      match_date: '2026-09-05', timer_elapsed_seconds: 70 * 60 }]
    if (path === 'match_day_events') data = [
      { match_day_id:'theme-fixture', event_type:'substitution', team_side:'club', minute:25, scorer_player_id:'player-a', assist_player_id:'player-b' },
      { match_day_id:'theme-fixture', event_type:'substitution', team_side:'club', minute:55, scorer_player_id:'player-b', assist_player_id:'player-a' },
      { match_day_id:'theme-fixture', event_type:'goal', team_side:'club', minute:59, scorer_player_id:'player-a' },
    ]
    if (path === 'match_day_starting_squads') {
      lineupReads += 1
      data = lineup ? [lineup] : []
    }
    if (path === 'save_match_day_starting_lineup') {
      const request = route.request().postDataJSON()
      assert.equal(request.target_match_day_id, 'theme-fixture')
      assert.equal(request.expected_submitted_at, lineup?.submitted_at ?? null)
      saves += 1
      lineup = { match_day_id: 'theme-fixture', player_ids: request.starting_player_ids, submitted_at: `2026-09-05T20:00:0${saves}Z` }
      data = lineup
    }
    await route.fulfill({ json: data })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => window.renderMinutes())
  await page.getByRole('tab', { name: 'Match minutes' }).click()
  await page.getByText('Submit a starting lineup to calculate match minutes.').waitFor()
  await page.getByRole('button', { name: 'Submit starting lineup' }).click()
  for (const width of [390, 1280, 390]) {
    await page.setViewportSize({ width, height: 844 })
    const alexCheck = page.getByRole('checkbox', { name: 'Alex Player' })
    const taylorCheck = page.getByRole('checkbox', { name: 'Taylor Player' })
    const box = await alexCheck.boundingBox()
    const row = await alexCheck.locator('..').boundingBox()
    const name = await page.getByText('Alex Player', { exact: true }).boundingBox()
    assert.ok(box && row && name && box.x - row.x < 12 && name.x - box.x < 45, 'Player and checkbox are aligned on the left')
    assert.equal((await taylorCheck.boundingBox()).x, box.x, 'Checkboxes share a dedicated column')
  }
  await page.screenshot({ path: `${output}/match-minutes-lineup-390.png` })
  await page.getByRole('checkbox', { name: 'Alex Player' }).check()
  await page.getByRole('button', { name: 'Save starting lineup' }).click()
  const alex = page.getByRole('row', { name: /Alex Player/ })
  await alex.getByText('40', { exact: true }).waitFor()
  const taylor = page.getByRole('row', { name: /Taylor Player/ })
  await taylor.getByText('30', { exact: true }).waitFor()

  await page.getByRole('button', { name: 'Edit starting lineup' }).click()
  await page.getByRole('checkbox', { name: 'Jamie Player' }).check()
  await page.getByRole('button', { name: 'Save starting lineup' }).click()
  await page.getByRole('row', { name: /Jamie Player/ }).getByText('70', { exact: true }).waitFor()
  assert.equal(saves, 2)
  await page.screenshot({ path: `${output}/match-minutes-390.png` })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)

  await page.setViewportSize({ width: 1280, height: 900 })
  const readsBeforeProfile = lineupReads
  await page.evaluate(() => window.renderPlayerStats())
  await page.getByRole('button', { name: /Overview/ }).waitFor()
  assert.equal(lineupReads, readsBeforeProfile)
  await page.getByRole('button', { name: /Match stats/ }).click()
  const profile = page.getByRole('region', { name: 'Player match stats' })
  const fixture = profile.getByRole('row', { name: /Test Opponent/ })
  await fixture.getByText('40', { exact: true }).waitFor()
  assert.equal(await fixture.getByRole('link').getAttribute('href'), '/match-day?fixture=theme-fixture&section=minutes')
  await fixture.getByText('1', { exact: true }).waitFor()
  await page.mouse.move(1270, 870)
  await page.screenshot({ path: `${output}/player-match-stats-1280.png` })
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await page.screenshot({ path: `${output}/player-match-stats-390.png` })
  assert.deepEqual(errors, [])
  console.log('PASS: real Final Match Report and all five expanded sections meet 4.5:1 text contrast in light/dark themes at desktop/mobile widths, including notes, exports, errors and voided events.')
  console.log('PASS: completed lineup submission and correction, rolling match minutes and selected player season stats at desktop and mobile widths.')
} finally {
  await browser.close()
  await server.close()
}
