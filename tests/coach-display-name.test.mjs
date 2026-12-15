import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const migration = await readFile(new URL('../supabase/migrations/20261215061804_coach_display_name_and_quick_match_sync.sql', import.meta.url), 'utf8')

test('only signed-in active staff can change their own display name, without changing login or another profile', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  const id = '40000000-0000-4000-8000-000000000001'
  const other = '40000000-0000-4000-8000-000000000002'
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema app_private; grant usage on schema app_private to authenticated;
    create table public.coach_quick_matches(id uuid primary key, state jsonb);
    insert into public.coach_quick_matches values ('${id}','{"status":"active"}');
    create schema auth;
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.actor', true),'')::uuid $$;
    create function public.current_user_has_active_authority() returns boolean language sql as $$ select current_setting('test.active',true)::boolean $$;
    create table public.users(id uuid primary key, display_name text, username text, name text, email text, role text, status text);
    insert into public.users values ('${id}','Old','login','Real Name','one@example.test','coach','active'),
      ('${other}','Other','other','Other Staff','other@example.test','admin','active');
    ${migration}
    set test.actor = '${id}'; set test.active = 'true';
  `)
  assert.deepEqual((await db.query('select state,sync_receipts from public.coach_quick_matches')).rows,[{state:{status:'active'},sync_receipts:[]}])
  await db.exec('set role anon')
  const change = (actor, name) => db.query('select public.set_own_coach_display_name($1, $2) as saved', [actor, name])
  await assert.rejects(change(id, 'One'), { code: '42501' })
  await db.exec('set role authenticated')
  await assert.rejects(change(other, 'Someone else'), { code: '42501' })
  await assert.rejects(change(null, 'Unknown'), { code: '42501' })
  for (const name of ['   ', null, 'a'.repeat(81), 'Name\nHidden']) await assert.rejects(change(id, name), { code: '22023' })
  assert.equal((await change(id, '  Jo Smith  ')).rows[0].saved, 'Jo Smith')
  await db.exec("set test.active = 'false'")
  await assert.rejects(change(id, 'Revoked'), { code: '42501' })
  await db.exec("set test.active = 'true'; set test.actor = ''")
  await assert.rejects(change(id, 'Signed out'), { code: '42501' })
  await db.exec('reset role')
  assert.deepEqual((await db.query('select display_name,username,name from public.users order by id')).rows, [
    { display_name: 'Jo Smith', username: 'login', name: 'Real Name' },
    { display_name: 'Other', username: 'other', name: 'Other Staff' },
  ])
  for (const condition of ["status='suspended'", "status='active', role='parent_portal'", "role='coach',email='demo@playerfeedback.online'"]) {
    await db.exec(`reset role; update public.users set ${condition} where id='${id}'; set test.actor = '${id}'; set role authenticated`)
    await assert.rejects(change(id, 'No change'), { code: '42501' })
  }
})

test('the saved Coach name takes priority over old sign-in metadata, leaving Parent profiles separate', async () => {
  const code = await readFile(new URL('../apps/mobile-core/src/profile.js', import.meta.url), 'utf8')
  const normalize = new Function('getRelatedRow', 'normalizeText', 'normalizeEmail', 'isPastDate',
    code.slice(code.indexOf('function normalizeStaffProfile'),code.indexOf('function getPlanAccessFromClub')) + '\nreturn normalizeStaffProfile'
  )(() => null, v => String(v || '').trim(), v => v, () => false)
  const auth = { user_metadata: { display_name: 'Parent profile', name: 'Login' } }
  assert.equal(normalize({ display_name:'Staff' }, auth).displayName, 'Staff')
  assert.equal(normalize({ display_name:'' }, auth).displayName, 'Parent profile')
})
