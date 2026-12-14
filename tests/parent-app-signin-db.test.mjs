import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const migration = await readFile(new URL('../supabase/migrations/20261214131835_parent_app_signin_and_invitations.sql', import.meta.url), 'utf8')
const account = '10000000-0000-4000-8000-000000000001'
const id = '20000000-0000-4000-8000-000000000002'
const other = '30000000-0000-4000-8000-000000000003'
const session = '40000000-0000-4000-8000-000000000004'

test('Parent sign-in and invitations enforce the database boundary, current account and a single claimant', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  const scalar = async (sql, args = []) => (await db.query('select ' + sql + ' as result', args)).rows[0]?.result
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz default now(), deleted_at timestamptz, banned_until timestamptz, is_anonymous boolean default false, is_sso_user boolean default false);
    create table auth.sessions (id uuid, user_id uuid, not_after timestamptz);
    create table auth.mfa_factors(user_id uuid, status text);
    create function auth.uid() returns uuid language sql as $$select '${account}'::uuid$$;
    create function auth.jwt() returns jsonb language sql as $$select '{"email":"parent@example.test"}'::jsonb$$;
    create table public.parent_player_links (id uuid primary key, auth_user_id uuid, club_id int default 1, player_id int default 2, team_id int default 3,
      email text default 'Parent@example.test', link_type text default 'parent', status text default 'pending', invite_token uuid default gen_random_uuid(), invite_sent_at timestamptz default now(), expires_at timestamptz default now()+interval '1 day');
    create table public.players (id int, club_id int, player_name text, status text, archived_at timestamptz);
    create table public.teams (id int, club_id int, name text);
    create table public.clubs (id int, name text, status text, archived_at timestamptz);
    create table public.player_team_memberships (club_id int, player_id int, team_id int, status text, ended_at timestamptz);
    create table public.parent_mobile_push_installations(installation_id uuid,auth_user_id uuid,enabled boolean,status text);
    insert into public.parent_mobile_push_installations values ('${id}','${account}',true,'active'), ('${other}','${other}',true,'active');
    create function public.accept_parent_player_link(token uuid) returns setof public.parent_player_links language sql as $$
      update public.parent_player_links set auth_user_id = auth.uid(), status = 'active'
        where invite_token = token and status = 'pending' returning *
    $$;
    insert into auth.users(id,email) values ('${account}','parent@example.test');
    insert into auth.sessions(id,user_id) values ('${session}','${account}');
    insert into public.players values(2,1,'Sam','active',null);
    insert into public.teams values(3,1,'Blues');
    insert into public.clubs values(1,'United','active',null);
    insert into public.player_team_memberships values(1,2,3,'active',null);
    insert into public.parent_player_links(id) values ('${id}');
    insert into public.parent_player_links(id,email) values ('${other}','parentx@example.test');
  `)
  await db.exec(migration)
  const who = () => scalar("public.parent_app_account_id('Parent@example.test',true,$1)", [session])
  const pending = () => scalar('public.parent_app_invitations()')
  const attempt = () => scalar("public.consume_parent_app_signin('email',$1,$2)", ['a'.repeat(64),'c'.repeat(64)])
  await t.test('anonymous and authenticated clients cannot issue, read or redeem secrets', async () => {
    for (const role of ['anon','authenticated']) {
      await db.exec('set role ' + role)
      await assert.rejects(who(), /permission denied/)
      await assert.rejects(attempt(), /permission denied/)
      await assert.rejects(db.exec('select * from parent_app_signins'), /permission denied/)
      await assert.rejects(db.exec('delete from parent_app_signins'), /permission denied/)
      if (role === 'anon') await assert.rejects(pending(), /permission denied/)
      await db.exec('reset role')
    }
  })
  await t.test('MFA, stale session, changed address, SSO and suspension cannot use a fresh low assurance session', async () => {
    await db.exec('set role service_role')
    assert.equal(await who(), account)
    await db.exec('reset role')
    for (const change of [
      "insert into auth.mfa_factors select id, 'verified' from auth.users",
      'delete from auth.sessions', "update auth.sessions set not_after=now()",
      "update auth.users set email='other@example.test'", 'update auth.users set deleted_at=now()',
      "update auth.users set banned_until=now()+interval '2 days'", 'update auth.users set is_sso_user=true',
      'update auth.users set email_confirmed_at=null', 'update parent_player_links set invite_sent_at=null',
    ]) {
      await db.exec('begin; ' + change)
      assert.equal(await who(), null, change)
      await db.exec('rollback')
    }
  })
  await t.test('expired, wrong, exhausted and concurrently redeemed proofs fail closed', async () => {
    const issue = () => db.query("insert into public.parent_app_signins(auth_user_id,method,challenge,email_digest,code_digest,expires_at) values($1,'email',$2,$3,$4,now()+interval '1 minute') on conflict(auth_user_id,method) do update set attempts=0, expires_at=excluded.expires_at", [account,'a'.repeat(64),'b'.repeat(64),'c'.repeat(64)])
    await db.exec('set role service_role')
    await issue()
    await db.exec("update public.parent_app_signins set expires_at=now()")
    assert.equal(await attempt(), null)
    await issue()
    for (let n=0;n<5;n++) assert.equal(await scalar("public.consume_parent_app_signin('email',$1,'bad')", ['a'.repeat(64)]), null)
    assert.equal(await attempt(), null)
    await issue()
    assert.equal(await scalar("public.consume_parent_app_signin('browser',$1,$2)", ['a'.repeat(64),'c'.repeat(64)]), null)
    const results = await Promise.all([attempt(),attempt()])
    assert.deepEqual(results.filter(Boolean), [{ userId:account,emailDigest:'b'.repeat(64),sessionId:null }])
    await db.exec('reset role')
  })
  await t.test('only matching current sent invitations are visible, and acceptance uses the original authority once', async () => {
    await db.exec('set role authenticated')
    await scalar('public.parent_app_invitations(null,null,$1)', [other])
    const { invitations } = await scalar('public.parent_app_invitations(null,null,$1)', [id])
    await db.exec('reset role')
    assert.deepEqual((await db.query('select installation_id from parent_mobile_push_installations where team_inbox_seen_at is not null')).rows, [{installation_id:id}])
    await db.exec('set role authenticated')
    assert.equal(invitations.length, 1)
    const invitation = invitations[0]
    assert.deepEqual(invitation, { id, sentAt:invitation.sentAt, player:'Sam', club:'United', team:'Blues' })
    const accept = (target = id, sent = invitation.sentAt) => scalar('public.parent_app_invitations($1,$2)',[target,sent])
    await assert.rejects(accept(other), /no longer available/)
    await assert.rejects(accept(id,'2000-01-01T00:00:00Z'), /no longer available/)
    await db.exec('reset role')
    for (const change of [
      'update parent_player_links set expires_at=now()', "update parent_player_links set link_type='family'",
      'update parent_player_links set invite_sent_at=null', "update parent_player_links set status='revoked'",
      "update parent_player_links set auth_user_id='" + other + "'", 'update players set archived_at=now()',
      'update clubs set archived_at=now()', 'update player_team_memberships set ended_at=now()',
    ]) {
      await db.exec('begin; ' + change)
      assert.deepEqual((await pending()).invitations, [], change)
      await assert.rejects(accept(), /no longer available/)
      await db.exec('rollback')
    }
    await db.exec("begin; update auth.users set email='changed@example.test'")
    await assert.rejects(pending(), /Verify your email/)
    await db.exec('rollback; set role authenticated')
    assert.deepEqual(await accept(), { acceptedId:id })
    assert.deepEqual(await pending(), { invitations:[] })
    await assert.rejects(accept(), /no longer available/)
  })
})
