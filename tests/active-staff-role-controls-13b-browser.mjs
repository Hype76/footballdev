import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import net from 'node:net'
import { chromium } from 'playwright'

const password = 'FixturePass123!'
const port = 4800 + Math.floor(Math.random() * 100)
const baseUrl = `http://127.0.0.1:${port}`

const roles = [
  ['role-admin', 'admin', 'Club Admin', 90],
  ['role-team-admin', 'head_manager', 'Team Admin', 70],
  ['role-manager', 'manager', 'Manager', 50],
  ['role-coach', 'coach', 'Coach', 30],
  ['role-assistant', 'assistant_coach', 'Assistant Coach', 20],
].map(([id, role_key, role_label, role_rank]) => ({
  id,
  club_id: 'club-fixture',
  role_key,
  role_label,
  role_rank,
  is_system: true,
}))

const users = [
  ['user-club.fixture@footballplayer.test', 'club.fixture@footballplayer.test', 'Club Fixture', 'admin', 'Club Admin', 90],
  ['user-team-admin.fixture@footballplayer.test', 'team-admin.fixture@footballplayer.test', 'Team Admin Fixture', 'head_manager', 'Team Admin', 70],
  ['user-manager.fixture@footballplayer.test', 'manager.fixture@footballplayer.test', 'Manager Fixture', 'manager', 'Manager', 50],
  ['user-coach-target', 'coach-target.fixture@footballplayer.test', 'Coach Target', 'coach', 'Coach', 30],
  ['user-other-team-coach', 'other-team-coach.fixture@footballplayer.test', 'Other Team Coach', 'coach', 'Coach', 30],
].map(([id, email, name, role, role_label, role_rank]) => ({
  id,
  email,
  username: name,
  name,
  display_name: name,
  role,
  role_label,
  role_rank,
  club_id: 'club-fixture',
  status: 'active',
  force_password_change: false,
  onboarding_enabled: false,
  onboarding_completed_steps: [],
}))

const teams = [
  { id: 'team-u12', club_id: 'club-fixture', name: 'U12 Fixture Team', status: 'active' },
  { id: 'team-u14', club_id: 'club-fixture', name: 'U14 Fixture Team', status: 'active' },
  { id: 'team-empty', club_id: 'club-fixture', name: 'Empty Fixture Team', status: 'active' },
]

const invites = [
  ['team-u12', 'u12-invite.fixture@footballplayer.test'],
  ['team-u14', 'u14-invite.fixture@footballplayer.test'],
  [null, 'club-invite.fixture@footballplayer.test'],
].map(([team_id, email], index) => ({
  id: `invite-${index}`, team_id, email, club_id: 'club-fixture', role_key: 'coach', role_label: 'Coach', role_rank: 30,
}))

const assignments = [
  ['assignment-manager-u12', 'team-u12', 'user-manager.fixture@footballplayer.test', 'manager', 'Manager', 50],
  ['assignment-admin-u12', 'team-u12', 'user-team-admin.fixture@footballplayer.test', 'head_manager', 'Team Admin', 70],
  ['assignment-coach-u12', 'team-u12', 'user-coach-target', 'coach', 'Coach', 30],
  ['assignment-coach-u14', 'team-u14', 'user-coach-target', 'assistant_coach', 'Assistant Coach', 20],
  ['assignment-other-coach-u14', 'team-u14', 'user-other-team-coach', 'coach', 'Coach', 30],
].map(([id, team_id, user_id, role_key, role_label, role_rank]) => ({
  id,
  team_id,
  user_id,
  role_key,
  role_label,
  role_rank,
  created_at: '2026-07-31T12:00:00.000Z',
  updated_at: '2026-07-31T12:00:00.000Z',
}))

function startServer() {
  const output = []
  const child = spawn(
    process.env.ComSpec || 'cmd.exe',
    ['/d', '/s', '/c', `npm.cmd run dev -- --host 0.0.0.0 --port ${port} --strictPort`],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        BROWSER: 'none',
        VITE_AUTH_ACCESS_BROWSER_FIXTURES: 'true',
        VITE_APP_URL: baseUrl,
        VITE_PARENT_APP_URL: baseUrl,
      },
      windowsHide: true,
    },
  )
  child.stdout.on('data', (chunk) => output.push(chunk.toString()))
  child.stderr.on('data', (chunk) => output.push(chunk.toString()))
  return { child, output }
}

async function waitForServer(timeoutMs = 60000) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    const ready = await new Promise((resolve) => {
      const socket = net.createConnection({ host: '127.0.0.1', port })
      const timer = setTimeout(() => {
        socket.destroy()
        resolve(false)
      }, 250)
      socket.once('connect', () => {
        clearTimeout(timer)
        socket.destroy()
        resolve(true)
      })
      socket.once('error', () => {
        clearTimeout(timer)
        resolve(false)
      })
    })
    if (ready) return
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('Timed out waiting for the Phase 13B browser server.')
}

async function stopServer(server) {
  if (!server?.child || server.child.exitCode !== null) return
  const killer = spawn(
    process.env.ComSpec || 'cmd.exe',
    ['/d', '/s', '/c', `taskkill /PID ${server.child.pid} /T /F`],
    { windowsHide: true },
  )
  await once(killer, 'exit').catch(() => {})
}

async function preparePage(browser, contextOptions = {}) {
  const context = await browser.newContext(contextOptions)
  await context.route('**/rest/v1/**', async (route) => {
    const url = new URL(route.request().url())
    let body = []
    if (url.pathname.endsWith('/club_roles')) body = roles
    if (url.pathname.endsWith('/teams')) body = teams
    if (url.pathname.endsWith('/team_staff')) body = assignments
    if (url.pathname.endsWith('/users')) {
      body = url.searchParams.get('email')?.startsWith('in.') ? [] : users
    }
    if (url.pathname.endsWith('/club_user_invites')) body = invites
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
  await context.route('**/auth/v1/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  })
  const page = await context.newPage()
  return { context, page }
}

async function signIn(page, email, profilePatch = {}) {
  await page.goto(`${baseUrl}/sign-in/coach`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.evaluate(({ email, profilePatch }) => {
    localStorage.setItem(`auth-access-browser-fixture-profile-patch:${email}`, JSON.stringify(profilePatch))
  }, { email, profilePatch })
  await page.getByPlaceholder('you@club.com').waitFor({ state: 'visible', timeout: 60000 })
  await page.getByPlaceholder('you@club.com').fill(email)
  await page.getByPlaceholder('Enter password').fill(password)
  await page.locator('form').filter({ has: page.getByPlaceholder('Enter password') }).evaluate((form) => form.requestSubmit())
  await page.waitForURL('**/coach', { timeout: 30000 })
  await page.goto(`${baseUrl}/user-access`, { waitUntil: 'domcontentloaded', timeout: 60000 })
}

async function optionLabels(locator) {
  return locator.locator('option').allTextContents()
}

async function checkTeamRolesOnly(page) {
  const users = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Active users', exact: true }) })
  assert.doesNotMatch(await users.innerText(), /club(?:-level| profile)? role/i)
  assert.equal(await users.getByLabel(/^Club role for /i).count(), 0)
  assert.equal(await users.getByRole('button', { name: 'Review club role change' }).count(), 0)
}

const server = startServer()
let browser

try {
  await waitForServer()
  browser = await chromium.launch()

  {
    const { context, page } = await preparePage(browser)
    await signIn(page, 'manager.fixture@footballplayer.test')
    await page.getByRole('heading', { name: 'This feature is not available', exact: true }).waitFor()
    assert.equal(await page.getByRole('heading', { name: 'Active users', exact: true }).count(), 0)
    await context.close()
    console.log('ok Manager remains outside the Coach Access route')
  }

  {
    const { context, page } = await preparePage(browser)
    await signIn(page, 'team-admin.fixture@footballplayer.test')
    const selector = page.getByLabel('Team role for Coach Target in U12 Fixture Team')
    await selector.waitFor({ state: 'visible' })
    await checkTeamRolesOnly(page)
    assert.ok(await page.getByRole('button', { name: 'Save name', exact: true }).count() > 0)
    assert.ok(await page.getByRole('button', { name: 'Remove', exact: true }).count() > 0)
    assert.deepEqual(await optionLabels(selector), ['Team Admin', 'Manager', 'Coach', 'Assistant Coach'])
    assert.equal((await optionLabels(selector)).includes('Club Admin'), false)
    await selector.focus()
    await page.keyboard.press('Home')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: 'Confirm team role change' }).waitFor({ state: 'visible' })
    assert.match(await page.getByRole('dialog').innerText(), /New role\s+Team Admin/i)
    await page.getByRole('button', { name: 'Cancel' }).click()
    await context.close()
    console.log('ok Team Admin normal Team User Access ceiling')
  }

  {
    const { context, page } = await preparePage(browser)
    await signIn(page, 'club.fixture@footballplayer.test', { roleRank: 90 })
    const clubSelector = page.getByLabel('Club role for Coach Target')
    await clubSelector.waitFor({ state: 'visible' })
    assert.ok(await page.getByText(/^Club role: Coach$/i).count() > 0)
    assert.equal((await optionLabels(clubSelector)).includes('Platform Admin'), false)
    const firstTeamSelector = page.getByLabel('Team role for Coach Target in U12 Fixture Team')
    const secondTeamSelector = page.getByLabel('Team role for Coach Target in U14 Fixture Team')
    await firstTeamSelector.waitFor({ state: 'visible' })
    await secondTeamSelector.waitFor({ state: 'visible' })
    await page.getByText('other-team-coach.fixture@footballplayer.test', { exact: true }).waitFor()
    assert.equal(await firstTeamSelector.inputValue(), 'coach')
    assert.equal(await secondTeamSelector.inputValue(), 'assistant_coach')
    await clubSelector.selectOption('manager')
    await page.locator('button:not([disabled])', { hasText: 'Review club role change' }).click()
    await page.getByRole('heading', { name: 'Confirm club role change' }).waitFor({ state: 'visible' })
    assert.match(await page.getByRole('dialog').innerText(), /Team assignments\s+Existing team roles remain unchanged\./i)
    await page.getByRole('button', { name: 'Cancel' }).click()

    const accessView = page.getByLabel('Access view')
    await accessView.selectOption('team-u12')
    await page.getByText('Scope: U12 Fixture Team.', { exact: false }).waitFor()
    await firstTeamSelector.waitFor()
    const activeUsers = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Active users', exact: true }) })
    await checkTeamRolesOnly(page)
    assert.equal(await secondTeamSelector.count(), 0)
    assert.equal(await clubSelector.count(), 0)
    assert.equal(await page.getByRole('button', { name: 'Save name', exact: true }).count(), 0)
    assert.equal(await activeUsers.getByRole('button', { name: 'Remove', exact: true }).count(), 0)
    assert.equal(await activeUsers.getByText('club.fixture@footballplayer.test', { exact: true }).count(), 0)
    assert.equal(await activeUsers.getByText('other-team-coach.fixture@footballplayer.test', { exact: true }).count(), 0)
    await page.getByText('u12-invite.fixture@footballplayer.test', { exact: true }).waitFor()
    assert.equal(await page.getByText('u14-invite.fixture@footballplayer.test', { exact: true }).count(), 0)
    assert.equal(await page.getByText('club-invite.fixture@footballplayer.test', { exact: true }).count(), 0)
    assert.deepEqual(await optionLabels(page.locator('select[name="roleKey"]')), ['Team Admin', 'Manager', 'Coach', 'Assistant Coach'])

    await accessView.selectOption('team-u14')
    await page.getByText('Scope: U14 Fixture Team.', { exact: false }).waitFor()
    await secondTeamSelector.waitFor()
    assert.equal(await firstTeamSelector.count(), 0)
    await activeUsers.getByText('other-team-coach.fixture@footballplayer.test', { exact: true }).waitFor()
    assert.equal(await activeUsers.getByText('team-admin.fixture@footballplayer.test', { exact: true }).count(), 0)
    await page.getByText('u14-invite.fixture@footballplayer.test', { exact: true }).waitFor()

    await accessView.selectOption('team-empty')
    await page.getByText('No active staff assigned to this team.', { exact: true }).waitFor()
    assert.equal(await secondTeamSelector.count(), 0)

    await accessView.selectOption('')
    await clubSelector.waitFor()
    await firstTeamSelector.waitFor()
    await secondTeamSelector.waitFor()
    await page.getByText('club-invite.fixture@footballplayer.test', { exact: true }).waitFor()
    await context.close()
    console.log('ok Club Admin switches between scoped team staff, pending invites and all club staff')
  }

  {
    const { context, page } = await preparePage(browser, {
      isMobile: true,
      viewport: { width: 390, height: 844 },
    })
    await signIn(page, 'team-admin.fixture@footballplayer.test', { planKey: 'single_team' })
    await page.getByLabel('Team role for Coach Target in U12 Fixture Team').waitFor({ state: 'visible' })
    await checkTeamRolesOnly(page)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
    await context.close()
    console.log('ok mobile Team User Access has no horizontal overflow')
  }
} catch (error) {
  console.error(server.output.join(''))
  throw error
} finally {
  await browser?.close()
  await stopServer(server)
}
