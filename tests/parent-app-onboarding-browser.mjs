import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit, devices } from 'playwright'
import { preview } from 'vite'
import { APP_DOWNLOAD_LINKS } from '../src/lib/app-download-links.js'

const output = 'output/playwright/parent-app-onboarding'
await mkdir(output, { recursive: true })
const email = 'parent@example.test'
const invite = { email, playerName: 'Sam Taylor', teamName: 'Riverside U15s', clubName: 'Riverside FC' }
const user = { id: '10000000-0000-4000-8000-000000000001', email, email_confirmed_at: new Date().toISOString(),
  app_metadata: { provider: 'email' }, user_metadata: { account_type: 'parent', display_name: 'Jo Taylor' } }
const link = { id: '20000000-0000-4000-8000-000000000001', email, auth_user_id: user.id, link_type: 'parent', status: 'active',
  player_id: 'player-one', club_id: 'club-one', team_id: 'team-one', teams: { name: invite.teamName },
  players: { player_name: invite.playerName, section: 'squad' }, clubs: { name: invite.clubName, plan_key: 'team', plan_status: 'active' } }
const part = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const token = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: user.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.fixture`
const remembered = { ...user, id: '10000000-0000-4000-8000-000000000002', email: 'other-account@example.test' }
const rememberedToken = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: remembered.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.fixture`
const sessionHash = value => `#access_token=${value}&refresh_token=synthetic&expires_in=3600&token_type=bearer&type=signup`
process.env.VITE_SUPABASE_URL = 'https://onboarding.example.test'
process.env.VITE_SUPABASE_ANON_KEY = 'fixture-key'
const live = process.env.PARENT_ONBOARDING_LIVE === '1'
const deploy = process.env.PARENT_ONBOARDING_PREVIEW
if (deploy) assert.match(deploy, /^https:\/\/deploy-preview-\d+--footballplayer-online\.netlify\.app$/)
const server = live || deploy ? null : await preview({ preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
const assets = deploy || (server && `http://127.0.0.1:${server.httpServer.address().port}`)
const base = 'https://parent.footballplayer.online'
const origins = [base, 'https://footballplayer.online']
const staticFiles = new Map()
const cases = [
  ['iphone', webkit, devices['iPhone 13']],
  ['android', chromium, { ...devices['Pixel 5'], viewport: { width: 320, height: 730 } }],
  ['desktop', chromium, { viewport: { width: 1366, height: 820 } }],
]
try {
  for (const [name, engine, options] of cases) {
    const browser = await engine.launch()
    const page = await browser.newPage({ ...options, serviceWorkers: 'block' })
    page.setDefaultTimeout(12000)
    const errors = [], actions = [], signups = []
    const loginEmails = []
    const approvals = []
    let signOuts = 0, wrongAccepts = 0, clubSetupRequests = 0
    let accepted = 0, eligible = true, reminder = 'available', responded = false, portalReloads = 0
    page.on('pageerror', error => errors.push(error.message))
    await page.routeWebSocket('**/*', socket => socket.close())
    await page.route('**/*', async route => {
      const request = route.request()
      const url = new URL(request.url())
      const end = url.pathname.split('/').pop()
      if (request.isNavigationRequest() && url.pathname === '/parent-portal') portalReloads++
      const respond = json => route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } })
      if (url.pathname.startsWith('/.netlify/functions/')) {
        if (end === 'parent-app-signin') {
          approvals.push(request.postDataJSON())
          return respond({ code: 'd'.repeat(64) })
        }
        if (end === 'ensure-signup-club-profile') clubSetupRequests++
        if (end === 'get-parent-invite') return respond({ success: true, invite })
        if (end === 'create-parent-account') {
          signups.push(request.postDataJSON())
          return respond({ success: true, existingAccount: signups.length > 1, needsEmailVerification: signups.length === 1, email })
        }
        if (end === 'parent-app-onboarding') {
          assert.equal(request.headers().authorization, `Bearer ${token}`)
          const { action } = request.postDataJSON()
          actions.push(action)
          if (action === 'remind') reminder = 'pending'
          if (action === 'cancel') reminder = 'closed'
          if (action === 'dismiss') eligible = false
          return respond({ eligible, reminder })
        }
        return respond({ success: true, hasPlatformAdminAccess: false })
      }
      if (url.hostname === 'onboarding.example.test' || url.hostname.endsWith('.supabase.co')) {
        if (end === 'platform_banners') return respond({ banner_key: 'public_site', enabled: false })
        const isRemembered = request.headers().authorization === `Bearer ${rememberedToken}`
        if (url.pathname === '/auth/v1/user') return respond(isRemembered ? remembered : user)
        if (url.pathname === '/auth/v1/logout') {
          signOuts++
          return respond({})
        }
        if (url.pathname === '/auth/v1/token') {
          const body = request.postDataJSON()
          loginEmails.push(body.email)
          if (body.email !== email || body.password !== 'Synthetic!123') {
            return route.fulfill({ status: 400, json: { message: 'Invalid login credentials', code: 'invalid_credentials' }, headers: { 'access-control-allow-origin': '*' } })
          }
          return respond({ user, access_token: token, refresh_token: 'synthetic', expires_in: 3600, token_type: 'bearer' })
        }
        if (end === 'accept_parent_player_link') {
          if (request.headers().authorization !== `Bearer ${token}`) {
            wrongAccepts++
            return route.fulfill({ status: 403, json: { message: 'This Parent app link is for a different email address.' }, headers: { 'access-control-allow-origin': '*' } })
          }
          accepted++
          assert.equal(request.postDataJSON().invite_token_value, 'sample-invite')
          return respond([link])
        }
        if (end === 'get_parent_portal_match_days') return respond([{ id: 'match-one', match_date: '2030-01-10', kickoff_time: '10:00', opponent: 'City', status: 'scheduled' }])
        if (end === 'get_parent_portal_invitation_summary') return respond([{ invitation_id: 'inv-one', invitation_type: 'match_attendance',
          source_record_id: 'request-one', source_event_type: 'match_day', event_id: 'match-one', child_id: link.player_id, child_name: invite.playerName,
          event_start: '2030-01-10T10:00:00Z', can_change_response: true, can_respond: true, is_pending: !responded, response_state: responded ? 'available' : 'awaiting_response' }])
        if (end === 'respond_parent_portal_match_day_invitation') {
          responded = request.postDataJSON().response_value === 'available'
          return respond({})
        }
        const rows = accepted && end === 'parent_player_links' ? [link] : []
        return respond(request.headers().accept?.includes('object') ? rows[0] || null : rows)
      }
      if (!origins.includes(url.origin) || request.method() !== 'GET') return route.abort()
      const target = (assets || url.origin) + url.pathname + url.search
      if (staticFiles.has(target)) return route.fulfill(staticFiles.get(target))
      const response = await route.fetch({ url: target, maxRedirects: 0 })
      const file = { body: await response.body(), status: response.status(), headers: response.headers() }
      delete file.headers['content-encoding']
      delete file.headers['content-length']
      if (response.ok() && request.resourceType() !== 'document') staticFiles.set(target, file)
      return route.fulfill(file)
    })
    try {
      const invitation = `${base}/parent-invite/sample-invite`
      const browserStart = base + '/parent-app-signin#' + 'c'.repeat(64)
      await page.goto(browserStart)
      await page.getByRole('link', { name: 'Sign in with a password in the app' }).waitFor()
      assert.equal(await page.getByText(/email me a code|six-digit code|get a code|request an email code/i).count(), 0)
      assert.equal(approvals.length, 0)
      // Use a different account already signed in on both origins, just as on a shared phone.
      if (name !== 'desktop') {
        for (const origin of origins) {
          await page.goto(`${origin}/parent-invite/sample-invite${sessionHash(rememberedToken)}`)
          await page.waitForLoadState('networkidle')
          assert.equal(wrongAccepts, 0, 'opening a link must not try the remembered account')
          assert.equal(clubSetupRequests, 0)
          assert.equal(signOuts, 0)
          assert.equal(accepted, 0)
        }
      }
      await page.goto(invitation)
      const field = page.locator('input[name="displayName"]')
      await field.waitFor()
      assert.equal(await page.getByText(/Family access not opened|Sign out and use invited account|other-account@example\.test/).count(), 0)
      assert.equal(await page.locator('input[type="email"]').inputValue(), email)
      assert.ok(await page.locator('input[type="email"]').isEditable() === false)
      await page.screenshot({ path: `${output}/signup-${name}.png`, fullPage: true })
      await field.fill('  ')
      await page.getByPlaceholder('Create a password').fill('Synthetic!123')
      await page.getByRole('button', { name: 'Create account' }).click()
      await page.getByText(/Use 2 to 80 characters/).first().waitFor()
      assert.equal(signups.length, 0)
      await field.fill('  Jo Taylor  ')
      await page.getByRole('button', { name: 'Create account' }).click()
      await page.getByText('Please confirm your email.').waitFor()
      assert.equal(signups[0].displayName, 'Jo Taylor')
      assert.equal(signups[0].inviteToken, 'sample-invite')
      if (name === 'desktop') {
        await page.goto(`${base}/parent-login?parentInvite=sample-invite&confirmed=1`)
        await page.waitForURL(url => url.origin === 'https://footballplayer.online' && url.searchParams.get('parentInvite') === 'sample-invite')
        assert.equal(accepted, 0)
        await page.getByRole('button', { name: 'Sign up', exact: true }).click()
        await field.fill('Jo Taylor')
        assert.equal(await page.locator('input[type=email]:visible').first().inputValue(), email)
        assert.equal(await page.locator('input[type=email]:visible').first().isEditable(), false)
        await page.locator('input[type=password]').first().fill('Synthetic!123')
        await page.getByRole('button', { name: 'Create account' }).click()
        await page.getByText(/You already have an account/).first().waitFor()
        assert.equal(signups[1].displayName, 'Jo Taylor')
        assert.equal(await page.locator('input[type=password]').first().inputValue(), '')
      }
      if (name === 'android') {
        await page.goto(`${invitation}?accept=1`)
        await page.waitForURL(url => url.origin === origins[1] && url.searchParams.get('parentInvite') === 'sample-invite')
        const address = page.getByPlaceholder('you@club.com')
        await address.waitFor()
        assert.equal(await address.inputValue(), email)
        assert.equal(await address.isEditable(), false)
        await page.getByText('Signing in will switch accounts in this browser.').waitFor()
        assert.equal(await page.getByText(remembered.email).count(), 0)
        assert.equal(await page.getByText(/Could not create your club profile|Family access not opened/).count(), 0)
        assert.equal(await page.getByRole('button', { name: 'Open Football Player help' })
          .evaluate(button => button.getBoundingClientRect().top >= document.querySelector('input[type="password"]').getBoundingClientRect().bottom), true)
        assert.equal(accepted, 0)
        await page.screenshot({ path: `${output}/signin-${name}.png`, fullPage: true })
        await page.getByPlaceholder('Enter password').fill('Wrong!123')
        const login = page.getByRole('button', { name: 'Log in', exact: true })
        await login.click()
        await page.waitForLoadState('networkidle')
        assert.deepEqual(loginEmails, [email])
        assert.equal(accepted, 0)
        await page.getByPlaceholder('Enter password').fill('Synthetic!123')
        await login.click()
      } else {
        await page.goto(`${base}/parent-login?parentInvite=sample-invite&confirmed=1${sessionHash(token)}`)
      }
      const setup = page.getByRole('dialog', { name: /matchday ready/ })
      await setup.waitFor()
      assert.equal(wrongAccepts, 0)
      assert.equal(signOuts, 0)
      assert.equal(clubSetupRequests, 0, 'an invite must not provision a club for either account')
      if (name === 'android') assert.deepEqual(loginEmails, [email, email])
      assert.equal(accepted, 1)
      assert.equal(portalReloads, 0, 'an already linked profile should continue without a page reload')
      assert.equal(new URL(page.url()).origin, name === 'android' ? origins[1] : base)
      assert.equal(new URL(page.url()).hash, '')
      await setup.getByText(invite.teamName).waitFor()
      assert.equal(await setup.evaluate(el => el.scrollWidth <= el.clientWidth), true)
      assert.equal(await setup.locator('a[href^="footballplayerparents://"]').count(), name === 'desktop' ? 0 : 1)
      for (const store of ['apple', 'android']) {
        const target = APP_DOWNLOAD_LINKS.parent[store]
        const expected = name === 'desktop' || (name === 'iphone') === (store === 'apple')
        assert.equal(await setup.locator(`a[href="${target}"]`).count(), expected ? 1 : 0)
      }
      await setup.evaluate(el => Promise.all([...el.querySelectorAll('img')].map(img => img.decode())))
      await page.screenshot({ path: `${output}/app-${name}.png` })
      await setup.locator('a').first().evaluate(el => { el.addEventListener('click', event => event.preventDefault(), { once: true }); el.click() })
      await setup.getByText('Email me once in 24 hours').click()
      await setup.getByText(/Reminder set/).waitFor()
      assert.ok(actions.includes('store'))
      await setup.getByText('Cancel reminder').click()
      await setup.getByText('Cancel reminder').waitFor({ state: 'hidden' })
      await setup.getByText('Continue in browser').click()
      await page.waitForURL(url => url.searchParams.get('parentLinkId') === link.id && !url.searchParams.has('linked'))
      await page.getByTestId('parent-portal-page').waitFor()
      await page.waitForLoadState('networkidle')
      const portal = page.url()
      if (name === 'desktop') {
        await page.goto(portal + '&eventId=match-one')
        await page.getByRole('button', { name: 'Available', exact: true }).click()
        await page.getByText('Get a phone alert if this fixture changes.').waitFor()
        assert.ok(responded)
      }
      await page.goto(portal)
      await page.getByRole('button', { name: 'Get the Parent app' }).click()
      await page.getByRole('dialog', { name: /team updates/ }).waitFor()
      await page.keyboard.press('Escape')
      await page.waitForLoadState('networkidle')
      await page.reload({ waitUntil: 'networkidle' })
      await Promise.all([
        page.waitForResponse(response => response.url().endsWith('/parent-app-onboarding') && response.request().postDataJSON().action === 'dismiss'),
        page.getByRole('button', { name: 'Dismiss app prompt' }).click(),
      ])
      assert.equal(eligible, false)
      await Promise.all([
        page.waitForResponse(response => response.url().endsWith('/parent-app-onboarding') && response.request().postDataJSON().action === 'status'),
        page.goto(portal + '&linked=1'),
      ])
      await page.getByTestId('parent-portal-page').waitFor()
      await page.getByText('Player linked', { exact: true }).first().waitFor()
      await page.waitForLoadState('networkidle')
      assert.equal(await page.locator('dialog[open]').count(), 0)
      assert.equal(await page.getByRole('button', { name: 'Get the Parent app' }).count(), 0)
      await page.goto(browserStart)
      const approval = page.getByRole('button', { name: 'Continue with this account' })
      await approval.waitFor()
      const expectedEmail = name === 'android' ? remembered.email : user.email
      await page.getByText(expectedEmail, { exact: true }).waitFor()
      assert.equal(approvals.length, 0)
      assert.equal(new URL(page.url()).hash, '')
      assert.equal(await page.getByRole('link', { name: 'Sign in with a password in the app' }).getAttribute('href'), 'footballplayerparents://signin/password')
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
      await page.screenshot({ path: output + '/browser-' + name + '.png' })
      if (name !== 'android') {
        await approval.click()
        await page.getByRole('link', { name: 'Open the app' }).waitFor()
        assert.deepEqual(approvals, [{ action: 'approve', challenge: 'c'.repeat(64) }])
        assert.equal(await page.getByRole('link', { name: 'Open the app' }).getAttribute('href'), 'footballplayerparents://signin/finish#' + 'd'.repeat(64))
      }
      assert.deepEqual(errors, [])
      console.log('PASS', name, 'invitation, name, confirmation, acceptance, app choice, reminder, portal, suppression')
    } catch (error) {
      console.error(name, new URL(page.url()).pathname, errors, actions, (await page.locator('body').innerText()).slice(0, 680))
      throw error
    } finally {
      await browser.close()
    }
  }
} finally {
  await server?.httpServer.close()
}
