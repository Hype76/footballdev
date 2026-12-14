import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { parentDisplayName } from '../src/lib/parent-display-name.js'
import { parentAppAction } from '../netlify/functions/lib/_parent-app-onboarding.js'
import { addEmailAppAccess } from '../netlify/functions/lib/_email-app-access.js'
import { APP_DOWNLOAD_LINKS } from '../src/lib/app-download-links.js'

process.env.VITE_SUPABASE_URL = 'https://parent-onboarding.example.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'local-test'
const { default: endpoint } = await import('../netlify/functions/parent-app-onboarding.mjs')
const { default: schedule, processParentAppReminders } = await import('../netlify/functions/process-parent-app-reminders.mjs')
const { handler: createAccount } = await import('../netlify/functions/create-parent-account.js')
const now = new Date('2026-12-14T12:00:00Z')
const later = hours => new Date(now.getTime() + hours * 3600000)
const user = { id: '10000000-0000-4000-8000-000000000001', email: 'jo@example.test', email_confirmed_at: now.toISOString() }

test('both signup paths require a trimmed display name, preserving accents and punctuation', async t => {
  for (const invalid of [undefined, ' ', ' J ', 'x'.repeat(81), user.email, ['name'], '<test>', 'A\nB']) {
    assert.throws(() => parentDisplayName(invalid), /display name/)
  }
  assert.equal(parentDisplayName('  Éva O’Neal  '), 'Éva O’Neal')
  assert.equal(parentDisplayName('x'.repeat(80)).length, 80)
  const payload = { email: user.email, password: 'LocalFixture!42', inviteToken: 'sample' }
  const signup = data => createAccount({ httpMethod: 'POST', headers: { host: 'parent.footballplayer.online' }, body: JSON.stringify(data) })
  let generated
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = new URL(url).pathname
    if (path.endsWith('/parent_player_links')) return Response.json([{ email: user.email, status: 'pending' }])
    assert.ok(path.endsWith('/admin/generate_link'))
    generated = JSON.parse(options.body)
    // End before delivery. The real Supabase client serialises the actual signup payload.
    return Response.json({ id: user.id, email: user.email })
  })
  assert.equal((await signup(payload)).statusCode, 400)
  assert.equal((await signup({ ...payload, displayName: 'Jo', email: 'other@example.test' })).statusCode, 403)
  assert.equal(generated, undefined)
  const response = await signup({ ...payload, displayName: ' Jo Taylor ' })
  assert.match(response.body, /Confirmation link could not be created/)
  assert.deepEqual(generated.data, { account_type: 'parent', display_name: 'Jo Taylor', name: 'Jo Taylor', username: 'Jo Taylor' })
})

test('preferences cannot be selected by user ID and the processor rejects web requests', async () => {
  const request = (body, headers = {}) => new Request('https://example.test/', { method: 'POST', body: JSON.stringify(body), headers })
  assert.equal((await endpoint(request({ action: 'status' }))).status, 401)
  assert.equal((await endpoint(request({ action: 'remind', auth_user_id: 'other' }, { authorization: 'Bearer fixture' }))).status, 400)
  assert.equal((await schedule(request({}))).status, 404)
})

test('service-only preferences enforce ownership, one row per account and account deletion cleanup', async () => {
  const db = new PGlite()
  try {
    await db.exec('create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls;')
    await db.exec(await readFile('supabase/migrations/20261214083233_parent_app_onboarding.sql', 'utf8'))
    await db.query('insert into auth.users values ($1)', [user.id])
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`)
      await assert.rejects(db.query('select * from parent_app_onboarding'), /permission denied/)
      await assert.rejects(db.query('insert into parent_app_onboarding(auth_user_id) values ($1)', [user.id]), /permission denied/)
      await db.exec('reset role')
    }
    await db.exec('set role service_role')
    const insert = () => db.query('insert into parent_app_onboarding(auth_user_id) values ($1)', [user.id])
    await insert()
    await assert.rejects(insert(), /duplicate key/)
    await db.exec('update parent_app_onboarding set reminder_due_at = now(); reset role; delete from auth.users;')
    assert.deepEqual((await db.query('select * from parent_app_onboarding')).rows, [])
  } finally { await db.close() }
})

// Exercise conditional claims, opt-in and retry logic against mutable synthetic rows.
function fixture() {
  const rows = {
    parent_app_onboarding: [],
    parent_player_links: [{ auth_user_id: user.id, email: user.email, status: 'active', link_type: 'parent' }],
    parent_mobile_app_installations: [{ auth_user_id: 'another-parent' }],
  }
  const client = {
    auth: { admin: { getUserById: async id => ({ data: { user: id === user.id ? user : null } }) } },
    from(table) {
      let matches = rows[table].slice(), changes
      const filter = fn => { matches = matches.filter(fn); return query }
      const query = {
        select() { return query }, order() { return query }, limit() { return query },
        eq(key, value) { return filter(row => row[key] === value) },
        is(key) { return filter(row => row[key] == null) },
        not(key) { return filter(row => row[key] != null) },
        lte(key, value) { return filter(row => row[key] <= value) },
        or(rule) { return filter(row => !row.reminder_attempted_at || row.reminder_attempted_at < rule.split('.lt.')[1]) },
        upsert(row, options) {
          assert.equal(options.ignoreDuplicates, true)
          if (!matches.some(item => item.auth_user_id === row.auth_user_id)) rows[table].push(row)
          return query
        },
        update(values) { changes = values; return query },
        maybeSingle() { return query.then(({ data }) => ({ data: data[0] || null })) },
        then(resolve) {
          if (changes) matches.forEach(row => Object.assign(row, changes))
          return resolve({ data: matches.map(row => ({ ...row })) })
        },
      }
      return query
    },
  }
  const sent = []
  const send = async (payload, options) => sent.push({ payload: addEmailAppAccess(payload), options })
  return { client, rows, sent, send, action: (action, date = now) => parentAppAction(client, user, action, date),
    run: (hours, deliver = send) => processParentAppReminders(client, deliver, later(hours)) }
}

test('only opt-in schedules a single reminder, store clicks and siblings cannot reset it', async () => {
  const { rows, sent, action, run } = fixture()
  assert.deepEqual(await action('status'), { eligible: true, reminder: 'available' })
  assert.equal(rows.parent_app_onboarding.length, 0)
  await action('store')
  await action('store', later(2))
  assert.equal(rows.parent_app_onboarding[0].first_store_click_at, now.toISOString())
  assert.equal((await run(25)).sent, 0)
  assert.equal((await action('remind')).reminder, 'pending')
  await action('remind', later(2))
  assert.equal((await run(23)).sent, 0)
  assert.equal((await run(24)).sent, 1)
  assert.equal((await action('remind')).reminder, 'closed')
  assert.equal((await run(25)).sent, 0)
  assert.equal(sent.length, 1)
  assert.deepEqual(sent[0].payload.to, [user.email])
  assert.equal(sent[0].options.idempotencyKey, `parent-app-reminder-${user.id}`)
  for (const store of ['apple', 'android']) assert.ok(sent[0].payload.text.includes(APP_DOWNLOAD_LINKS.parent[store]))
  assert.ok(!sent[0].payload.text.includes(APP_DOWNLOAD_LINKS.coach.apple))
})

test('first mobile use without push, loss of access, email mismatch, cancellation and dismissal suppress delivery', async () => {
  for (const reason of ['installed', 'revoked', 'changed', 'cancel', 'dismiss']) {
    const { rows, action, run, sent } = fixture()
    await action('remind')
    if (reason === 'installed') rows.parent_mobile_app_installations.push({ auth_user_id: user.id })
    else if (reason === 'revoked') rows.parent_player_links[0].status = 'revoked'
    else if (reason === 'changed') rows.parent_player_links[0].email = 'other@example.test'
    else await action(reason)
    if (reason !== 'cancel') assert.equal((await action('status')).eligible, false)
    await run(24)
    assert.equal(sent.length, 0, reason)
  }
})

test('failed attempts can be cancelled, retries are bounded and expired reminders stay silent', async () => {
  for (const cancel of [true, false]) {
    const { action, run } = fixture()
    assert.equal((await action('remind')).reminder, 'pending')
    assert.equal((await run(24, async () => { throw new Error('offline') })).failed, 1)
    assert.equal((await action('status')).reminder, 'pending')
    if (cancel) await action('cancel')
    assert.equal((await run(24.01)).sent, 0)
    assert.equal((await run(25)).sent, cancel ? 0 : 1)
  }
  const expired = fixture()
  await expired.action('remind')
  assert.equal((await expired.run(48)).skipped, 1)
})
