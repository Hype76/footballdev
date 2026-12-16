import assert from 'node:assert/strict'
import { chromium, devices } from 'playwright'
import { createServer } from 'vite'
import { mkdir } from 'node:fs/promises'
import { MATCHDAY_GUIDE_PATH } from '../src/lib/matchday-guide.js'

const userId = '10000000-0000-4000-8000-000000000001'
const clubId = '20000000-0000-4000-8000-000000000002'
const teamId = '30000000-0000-4000-8000-000000000003'
const authUser = { id: userId, email: 'signup@example.test', email_confirmed_at: '2026-09-30T05:00:00Z', app_metadata: { provider: 'email' }, user_metadata: { name: 'Test Coach', club_name: 'FP TEST Signup', signup_plan_key: 'matchday', account_type: 'coach' } }
const club = { id: clubId, name: 'FP TEST Signup', status: 'active', plan_key: 'matchday', plan_status: 'active', matchday_free_forever: true, workspace_owner_user_id: userId }
const profile = { id: userId, email: authUser.email, name: 'Test Coach', username: 'Test Coach', display_name: 'Test Coach', role: 'head_manager', role_label: 'Team Admin', role_rank: 70, club_id: clubId, status: 'active', onboarding_enabled: false }
const team = { id: teamId, club_id: clubId, name: club.name, archived_at: null }
const jwtPart = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const token = `${jwtPart({ alg: 'HS256', typ: 'JWT' })}.${jwtPart({ sub: userId, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.fixture-signature`
process.env.VITE_AUTH_ACCESS_BROWSER_FIXTURES = 'false'
process.env.VITE_SUPABASE_URL = 'https://signup.example.test'
process.env.VITE_SUPABASE_ANON_KEY = 'fixture-anon-key'
const liveBaseUrl = String(process.env.SIGNUP_BROWSER_BASE_URL || '').replace(/\/$/, '')
const server = liveBaseUrl ? null : await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
if (server) await server.listen()
const baseUrl = liveBaseUrl || `http://127.0.0.1:${server.httpServer.address().port}`
const browser = await chromium.launch()
const fixtureMedia = cut => ({ video: baseUrl + '/test-setup-' + cut + '.mp4', poster: baseUrl + '/marketing-v70/assets/fp-logo.webp', captions: baseUrl + '/test-captions.vtt' })
try {
  const page = await browser.newPage({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } })
  let guideRequests = 0
  let replays = 0
  const errors = []
  let provisioned = false
  let provisionRequests = 0
  const passwordChanges = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    const respond = body => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    if (url.pathname.startsWith('/.netlify/functions/')) {
      if (url.pathname.endsWith('/welcome-guide')) {
        if (route.request().method() === 'GET') {
          assert.equal(url.search, '?replay=phone')
          assert.equal(route.request().headers().authorization, undefined)
          replays++
          return respond({ media: fixtureMedia('phone') })
        }
        assert.equal(provisioned, true)
        assert.equal(route.request().headers().authorization, 'Bearer ' + token)
        assert.deepEqual(route.request().postDataJSON(), { cut: 'phone' })
        guideRequests++
        return respond({ media: fixtureMedia('phone') })
      }
      if (url.pathname.endsWith('/ensure-signup-club-profile')) {
        assert.equal(route.request().headers().authorization, `Bearer ${token}`)
        provisionRequests++
        provisioned = true
        return respond({ success: true, profile, club })
      }
      return respond({ success: true, hasPlatformAdminAccess: false })
    }
    if (url.hostname === 'signup.example.test' || url.hostname.endsWith('.supabase.co')) {
      if (url.pathname === '/auth/v1/token') {
        assert.equal(route.request().postDataJSON().email, authUser.email)
        return respond({ access_token: token, refresh_token: 'fixture-refresh', expires_in: 3600, token_type: 'bearer', user: authUser })
      }
      if (url.pathname === '/auth/v1/user') {
        if (route.request().method() === 'PUT') passwordChanges.push(route.request().postDataJSON())
        return respond(authUser)
      }
      if (url.pathname === '/auth/v1/logout') return respond({})
      if (url.pathname.startsWith('/rest/v1/rpc/')) return respond([])
      const table = url.pathname.split('/').pop()
      const singular = String(route.request().headers().accept || '').includes('object')
      let rows = []
      if (provisioned && table === 'users') rows = [profile]
      if (provisioned && table === 'clubs') rows = [club]
      if (provisioned && table === 'teams') rows = [team]
      if (provisioned && table === 'user_club_memberships') rows = [{ id: 'test-membership', auth_user_id: userId, club_id: clubId, role: profile.role, role_label: profile.role_label, role_rank: 70, clubs: club }]
      if (provisioned && table === 'team_staff') rows = [{ id: 'test-assignment', team_id: teamId, user_id: userId, role_key: profile.role, role_label: 'Team Admin', role_rank: 70, teams: team, team }]
      return respond(singular ? rows[0] || null : rows)
    }
    if (url.origin !== baseUrl) return route.abort()
    return route.continue()
  })
  await page.goto(`${baseUrl}/welcome/coach#access_token=${token}&refresh_token=fixture-refresh&expires_in=3600&token_type=bearer&type=signup`)
  await page.getByRole('link',{name:'Download for iPhone'}).waitFor()
  await page.getByRole('link',{name:'Download for Android'}).waitFor()
  await page.locator('.fp-welcome video[src$="setup-phone.mp4"]').waitFor()
  assert.ok(guideRequests > 0)
  await page.getByRole('link',{name:'Continue on website'}).click()
  await page.waitForURL(url => url.pathname === '/coach', { timeout: 20000 })
  await page.getByText('FP TEST Signup', { exact: true }).first().waitFor({ timeout: 15000 })
  assert.equal(provisionRequests, 1, 'confirmation must provision the workspace once')
  assert.equal(await page.getByText(/Payment is required to continue/).count(), 0)
  assert.deepEqual(errors, [])
  await page.reload()
  await page.getByText('FP TEST Signup', { exact: true }).first().waitFor({ timeout: 15000 })
  assert.equal(provisionRequests, 1, 'existing Coach returns without creating another workspace')
  assert.deepEqual(errors, [])
  console.log('PASS: confirmed account without a staff role provisions once, opens Coach workspace and survives reload')
  const replay = baseUrl + MATCHDAY_GUIDE_PATH
  const priorRequests = guideRequests
  // Simulate a browser already signed into a different plan.
  club.plan_key = 'team'
  club.matchday_free_forever = false
  await page.goto(replay)
  await page.locator('.fp-welcome video[src$="setup-phone.mp4"]').waitFor()
  assert.equal(await page.locator('.website-auth-panel, .fp-continue').count(), 0)
  assert.match(await page.locator('meta[name=robots]').getAttribute('content'), /noindex/)
  await page.goto(replay + '?chapter=parents')
  await page.locator('.fp-welcome video[src$="setup-phone.mp4"]').waitFor()
  await page.locator('.fp-chapters button[aria-current="step"]').filter({ hasText: 'Parent invite' }).waitFor()
  await page.evaluate(() => localStorage.clear())
  club.plan_key = 'matchday'
  club.matchday_free_forever = true
  await page.goto(replay + '?chapter=fixture')
  await page.locator('.fp-welcome video[src$="setup-phone.mp4"]').waitFor()
  await page.locator('.fp-chapters button[aria-current="step"]').filter({ hasText: 'First fixture' }).waitFor()
  assert.equal(page.url(), replay + '?chapter=fixture')
  assert.ok(replays >= 3)
  assert.equal(guideRequests, priorRequests, 'Replays do not call the authenticated signup action')
  assert.equal(await page.locator('.website-auth-panel').count(), 0)
  assert.equal(provisionRequests, 1, 'Watching again cannot provision another team')
  assert.deepEqual(errors, [])
  console.log('PASS: emailed guide opens directly with another plan or signed out, including chapter links')
  // A recovery link issued to the app opens this browser flow without asking for a code.
  await page.evaluate(() => localStorage.clear())
  await page.goto(`${baseUrl}/reset-password#access_token=${token}&refresh_token=fixture-reset&expires_in=3600&token_type=bearer&type=recovery`)
  await page.getByRole('heading', { name: 'Reset password', exact: true }).waitFor()
  assert.equal(await page.locator('input[autocomplete=one-time-code]').count(), 0)
  assert.equal(passwordChanges.length, 0)
  await page.locator('input[name=password]').fill('NewSafer!Demo9372')
  await page.locator('input[name=confirmPassword]').fill('NewSafer!Demo9372')
  await page.getByRole('button', { name: 'Update password', exact: true }).click()
  await page.getByText(/Password updated. You can now log in/).waitFor()
  assert.deepEqual(passwordChanges, [{ password: 'NewSafer!Demo9372', code_challenge: null, code_challenge_method: null }])
  assert.deepEqual(errors, [])
  console.log('PASS: recovery link opens a password form and updates without requesting a code')
  await mkdir('output/playwright/coach-account-access', { recursive: true })
  for (const width of [390,1280]) {
    const fresh = await browser.newPage({ viewport: { width, height: 900 } }), calls=[], freshErrors=[]
    let verified=false, requestCount=0
    fresh.on('pageerror',error=>freshErrors.push(error.message))
    await fresh.route('**/*', async route=>{
      const url=new URL(route.request().url()),body=route.request().postDataJSON?.()
      const respond=(value,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)})
      if(url.pathname.endsWith('/fresh-coach-signup')){
        calls.push(body)
        if(body.action==='request')return respond({success:true,requestId:'40000000-0000-4000-8000-'+String(++requestCount).padStart(12,'0')})
        assert.deepEqual(Object.keys(body).sort(),['action','password','requestId','token'])
        assert.equal(body.password,'Safer!Demo9372')
        assert.equal(route.request().headers()['x-fp-guide-format'], 'wide', 'desktop stays landscape at either window width')
        if(body.token!=='b'.repeat(64))return respond({success:false,message:'This link could not be verified. Open the newest email or request a new link.'},400)
        assert.equal(body.requestId,'40000000-0000-4000-8000-000000000002');verified=true;return respond(width === 1280 ? {success:true, media:fixtureMedia('wide')} : {success:true})
      }
      if(url.pathname.startsWith('/.netlify/functions/'))return respond({success:true,profile,club,hasPlatformAdminAccess:false})
      if(url.hostname==='signup.example.test'||url.hostname.endsWith('.supabase.co')){
        if(url.pathname==='/auth/v1/signup')return respond({...authUser,identities:[]})
        if(url.pathname==='/auth/v1/token'){
          assert.equal(verified,true,'No sign-in before email proof and provisioning')
          assert.equal(body.password,'Safer!Demo9372')
          return respond({access_token:token,refresh_token:'fixture-refresh',expires_in:3600,token_type:'bearer',user:authUser})
        }
        if(url.pathname==='/auth/v1/user')return respond(authUser)
        if(url.pathname==='/auth/v1/logout')return respond({})
        if(url.pathname.startsWith('/rest/v1/rpc/'))return respond([])
        const table=url.pathname.split('/').pop(),singular=String(route.request().headers().accept||'').includes('object')
        const rows=verified?table==='users'?[profile]:table==='clubs'?[club]:table==='teams'?[team]:table==='user_club_memberships'?[{id:'fresh-membership',auth_user_id:userId,club_id:clubId,role:profile.role,role_rank:70,clubs:club}]:table==='team_staff'?[{id:'fresh-assignment',team_id:teamId,user_id:userId,role_key:profile.role,role_rank:70,teams:team,team}]:[]:[]
        return respond(singular?rows[0]||null:rows)
      }
      if(url.origin!==baseUrl)return route.abort()
      return route.continue()
    })
    await fresh.goto(`${baseUrl}/sign-in?mode=signup&plan=matchday`)
    await fresh.locator('.website-auth-panel input[name=clubName]').fill('Fresh Team')
    await fresh.locator('.website-auth-panel input[name=email]').fill(authUser.email)
    await fresh.locator('.website-auth-panel input[name=password]').fill('Safer!Demo9372')
    await fresh.getByRole('button',{name:'Create account',exact:true}).click()
    await fresh.getByRole('heading',{name:'Check your email',exact:true}).waitFor()
    assert.equal(await fresh.getByRole('img',{name:'Football Player',exact:true}).count()>=1,true)
    assert.equal(await fresh.getByText(/verification code|send another code/i).count(),0)
    await fresh.getByRole('button',{name:'Resend confirmation link',exact:true}).click()
    await fresh.getByRole('status').filter({hasText:'Use the link in the newest email'}).waitFor()
    assert.equal(calls.filter(body=>body.action==='request').at(-1).name,'signup','Resend retains the original display name')
    assert.ok(calls.every(body=>body.action==='request' && !body.password && !body.token))
    const finishUrl = baseUrl + '/finish-signup'
    await fresh.goto(finishUrl + '#invalid')
    await fresh.getByRole('heading',{name:'Open your signup email'}).waitFor()
    assert.equal(await fresh.locator('input[type=password]').count(),0)
    assert.equal(verified,false)
    for (const [index, proof] of ['a','b'].entries()) {
      const id = '40000000-0000-4000-8000-00000000000' + (index+1)
      const before = calls.length
      await fresh.goto('about:blank')
      await fresh.goto(finishUrl + '#' + id + '.' + proof.repeat(64))
      await fresh.getByRole('heading',{name:'Finish creating your team'}).waitFor()
      assert.equal(fresh.url(),finishUrl)
      assert.equal(calls.length,before,'opening an email cannot consume a link or create a team')
      assert.equal(verified,false)
      assert.equal(await fresh.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
      await fresh.screenshot({path:`output/playwright/coach-account-access/web-fresh-${width}.png`,fullPage:true})
      await fresh.locator('input[name=password]').fill('Safer!Demo9372')
      await fresh.locator('input[name=confirmation]').fill('Other!Demo9372')
      await fresh.getByRole('button',{name:'Create my team',exact:true}).click()
      await fresh.getByRole('alert').filter({hasText:'Your passwords do not match.'}).waitFor()
      assert.equal(calls.length,before)
      await fresh.locator('input[name=confirmation]').fill('Safer!Demo9372')
      await fresh.getByRole('button',{name:'Create my team',exact:true}).click()
      if (!index) await fresh.getByRole('alert').filter({hasText:'This link could not be verified'}).waitFor()
    }
    if (width === 1280) await fresh.locator('.fp-welcome video[src$="setup-wide.mp4"]').waitFor()
    else await fresh.getByRole('heading',{name:'Your team is ready'}).waitFor()
    assert.equal(verified,true)
    await fresh.getByRole('link',{name:'Download for iPhone'}).waitFor()
    await fresh.getByRole('link',{name:'Download for Android'}).waitFor()
    await fresh.getByRole('link',{name:'Sign in on the website'}).click()
    await fresh.locator('.website-auth-panel input[name=email]').fill(authUser.email)
    await fresh.locator('.website-auth-panel input[name=password]').fill('Safer!Demo9372')
    await fresh.locator('.website-auth-panel button[type=submit]').click()
    await fresh.waitForURL(url=>url.pathname==='/coach',{timeout:20000})
    assert.deepEqual(freshErrors,[])
    await fresh.close()
  }
  console.log('PASS: actual web fresh signup, retained name, resend, expired link, explicit password choice and sign-in at 390/1280px')
} finally {
  await browser.close()
  if (server) await server.close()
}
