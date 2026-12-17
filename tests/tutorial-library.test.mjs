import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { tutorials } from '../src/lib/tutorial-catalogue.js'
import { coachTutorialRole, familyTutorialRole, tutorialLink, tutorialsFor } from '../src/lib/tutorials.js'
import { tutorialMedia } from '../src/components/tutorials/tutorial-media.js'
import { setupChapters } from '../src/components/tutorials/setup-chapters.js'
import { tutorialCut } from '../src/components/tutorials/device.js'
import { setupFolders } from '../netlify/functions/lib/_setup-folders.js'
import { createWelcomeGuideHandler } from '../netlify/functions/lib/_welcome-guide.js'

test('the public library replaces the old page with 36 paired films and cut-specific chapters', () => {
  const page = JSON.parse(readFileSync('src/components/marketing/reference-pages.json'))['how-to']
  assert.match(page.html, /data-tutorial-library/)
  assert.doesNotMatch(page.html, /assets\/tutorials|tutorial-item/)
  assert.ok(!page.scripts.includes('tutorials.js'))
  assert.equal(tutorials.length, 36)
  assert.equal(new Set(tutorials.map(item => item.id)).size, 36)
  assert.deepEqual(Object.keys(tutorialMedia).sort(), tutorials.map(item => item.id).sort())
  for (const item of [...tutorials, { id: 'setup' }]) {
    for (const cut of ['wide', 'phone']) {
      const film = (item.id === 'setup' ? setupChapters : tutorialMedia[item.id])[cut]
      const folder = item.id === 'setup' ? setupFolders[cut] : film.folder
      assert.match(folder, new RegExp('^v1/' + item.id + '-' + cut + '-[0-9a-f]{16}$'))
      assert.equal(film.steps[0][0], 0)
      assert.ok(film.steps.length > 2 && film.seconds > 0)
      for (const [i, [start, name]] of film.steps.entries()) {
        assert.ok(name && start < film.seconds && (!i || start > film.steps[i - 1][0]))
      }
    }
  }
  assert.notEqual(tutorialMedia['24'].wide.steps[2][0], tutorialMedia['24'].phone.steps[2][0])
})

test('a rotated phone stays portrait and a narrow desktop window stays landscape', () => {
  for (const screen of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    for (const userAgent of ['iPhone Safari', 'Android Mobile Chrome', 'Windows Phone', 'iPod']) {
      assert.equal(tutorialCut({ userAgent }, screen), 'phone')
    }
    assert.equal(tutorialCut({ userAgentData: { mobile: true } }, screen), 'phone')
    assert.equal(tutorialCut({ maxTouchPoints: 3 }, screen), 'phone')
    assert.equal(tutorialCut({ userAgent: 'Windows NT', maxTouchPoints: 1 }, screen), 'wide')
    assert.equal(tutorialCut({ userAgent: 'Macintosh' }, screen), 'wide')
    assert.equal(tutorialCut({ maxTouchPoints: 0 }, screen), 'wide')
  }
  assert.equal(tutorialCut({ userAgent: 'iPad', maxTouchPoints: 5 }, { width: 820, height: 1180 }), 'wide')
})

test('More follows the active account and includes both new public Coach tutorials', () => {
  assert.equal(coachTutorialRole({ type: 'club', role: 'admin' }), 'club')
  assert.equal(coachTutorialRole({ type: 'team', teamId: 'fixture', role: 'admin' }), 'coach')
  assert.equal(coachTutorialRole({ type: 'club', role: 'guest' }), '')
  assert.equal(familyTutorialRole({ relationship_type: 'player' }), 'player')
  assert.equal(familyTutorialRole({ relationship_type: 'fan' }), 'fan')
  assert.equal(familyTutorialRole(null), '')
  const ids = (role, beta) => tutorialsFor(role, beta).map(item => item.id)
  assert.deepEqual(ids('player'), ['36'])
  assert.deepEqual(ids('fan'), ['18'])
  assert.deepEqual(ids('parent'), ['01', '11', '14', '15', '16', '17', '18', '19', '20', '35', '36'])
  assert.deepEqual(ids('club'), ['29', '31', '32', '34'])
  assert.equal(ids('coach').length, 22)
  assert.deepEqual(ids('coach').filter(id => ['07','08'].includes(id)), ['07', '08'])
  assert.equal(tutorialLink('coach', '07'), 'https://footballplayer.online/how-to/coach/?guide=07')
  assert.equal(tutorialLink('player', '01'), '')
  assert.equal(tutorialLink('coach', 'setup', true), '')
  assert.equal(tutorialLink('parent', '35'), 'https://footballplayer.online/how-to/parent/?guide=35')
  assert.equal(tutorialLink('coach', '08', true), 'https://footballplayer.online/how-to/coach-beta/?guide=08')
  assert.deepEqual(tutorialsFor('unknown'), [])
})

function fixture({ auth = {}, metadata = {}, profile = {}, club = {}, member = true, failSign = false } = {}) {
  const calls = []
  const user = { id: 'owner', email_confirmed_at: '2026-12-01T11:34:00Z', user_metadata: { account_type: 'coach', signup_plan_key: 'matchday', ...metadata }, ...auth }
  const workspace = { id: 'active-club', status: 'active', plan_key: 'matchday', plan_status: 'active', matchday_free_forever: true, workspace_owner_user_id: 'owner', ...club }
  const account = { id: 'owner', role: 'head_manager', role_rank: 70, status: 'active', club_id: workspace.id, clubs: workspace, ...profile }
  const db = {
    auth: { getUser: async token => ({ data: { user: token === 'valid' ? user : null } }) },
    from(table) {
      const rows = { users: account, clubs: workspace, user_club_memberships: member && { auth_user_id: user.id } }
      return {
        select() { return this },
        eq(key, value) { if (table === 'users' && key === 'id') assert.equal(value, user.id); return this },
        async maybeSingle() { return { data: rows[table] } },
      }
    },
    storage: { from: bucket => ({ createSignedUrls: async (paths, ttl) => {
      calls.push({ bucket, paths, ttl })
      if (failSign) throw new Error('Private service detail')
      return { data: paths.map(path => ({ path, signedUrl: 'https://media.example.test/' + path })).reverse() }
    } }) },
  }
  const handler = createWelcomeGuideHandler(() => db)
  const run = (body = { cut: 'wide' }, headers = { authorization: 'Bearer valid' }, httpMethod = 'POST') =>
    handler({ httpMethod, headers, body: JSON.stringify(body) })
  const replay = queryStringParameters => handler({ httpMethod: 'GET', queryStringParameters, headers: {} })
  return { calls, run, replay }
}

test('the unlisted email replay returns only the two fixed editions, independently of sign-in', async () => {
  for (const cut of ['wide', 'phone']) {
    const f = fixture({ member: false, club: { plan_key: 'club' } })
    const result = await f.replay({ replay: cut })
    assert.equal(result.statusCode, 200)
    assert.match(result.headers['Cache-Control'], /no-store/)
    assert.match(result.headers['X-Robots-Tag'], /noindex/)
    const paths = ['guide.mp4', 'cover.jpg', 'captions.vtt'].map(file => setupFolders[cut] + '/' + file)
    assert.deepEqual(f.calls, [{ bucket: 'fp-welcome-guides', paths, ttl: 3600 }])
    assert.equal(JSON.parse(result.body).media.video, 'https://media.example.test/' + paths[0])
  }
  const f = fixture()
  for (const query of [{}, { replay: '../private' }, { replay: 'constructor' }, { replay: 'wide', path: 'other' }]) {
    const result = await f.replay(query)
    assert.ok([400, 405].includes(result.statusCode))
    assert.equal(JSON.parse(result.body).media, null)
  }
  assert.deepEqual(f.calls, [])
  const failure = await fixture({ failSign: true }).replay({ replay: 'phone' })
  assert.equal(failure.statusCode, 503)
  assert.deepEqual(JSON.parse(failure.body), { media: null })
})

test('automatic signup playback still requires a verified active Free owner', async () => {
  for (const cut of ['wide', 'phone']) {
    const f = fixture()
    const response = await f.run({ cut })
    assert.equal(response.statusCode, 200)
    assert.match(response.headers['Cache-Control'], /no-store/)
    const root = setupFolders[cut] + '/'
    assert.deepEqual(f.calls, [{ bucket: 'fp-welcome-guides', paths: ['guide.mp4', 'cover.jpg', 'captions.vtt'].map(name => root + name), ttl: 3600 }])
    assert.equal(JSON.parse(response.body).media.video, 'https://media.example.test/' + root + 'guide.mp4')
  }
})

test('a claimed Free plan, bad token or arbitrary storage path cannot authorise a guide', async () => {
  const f = fixture()
  for (const args of [[{}, {}, 'GET'], [undefined, {}], [undefined, { authorization: 'Bearer invalid' }], [{ cut: 'constructor' }], [{ cut: 'wide', path: 'elsewhere' }], [{ cut: '../private' }], [null]]) {
    assert.ok([400, 401, 405].includes((await f.run(...args)).statusCode))
  }
  assert.equal(f.calls.length, 0)
  for (const options of [
    { auth: { email_confirmed_at: null } }, { metadata: { account_type: 'parent' } }, { metadata: { signup_plan_key: 'team' } },
    { metadata: { tester_access_code: 'fixture' } }, { metadata: { club_signup_intent: true } }, { member: false },
    { profile: { role: 'manager' } }, { profile: { status: 'suspended' } }, { club: { workspace_owner_user_id: 'someone-else' } },
    { club: { plan_key: 'club' } }, { club: { plan_key: 'team' } }, { club: { matchday_free_forever: false } },
    { club: { is_plan_comped: true } }, { club: { stripe_subscription_id: 'paid' } }, { club: { status: 'suspended' } },
    { club: { archived_at: '2026-12-11' } }, { club: { plan_status: 'inactive' } },
  ]) {
    const denied = fixture(options)
    assert.ok([401, 403].includes((await denied.run()).statusCode))
    assert.equal(denied.calls.length, 0)
  }
  const failure = await fixture({ failSign: true }).run()
  assert.equal(failure.statusCode, 503)
  assert.deepEqual(JSON.parse(failure.body), { media: null })
})
