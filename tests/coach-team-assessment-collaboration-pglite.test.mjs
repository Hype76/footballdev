import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const sql = await readFile(new URL('../supabase/migrations/20261231140055_coach_team_assessment_collaboration.sql', import.meta.url), 'utf8')
const id = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const owner = id(1), coach = id(2), parent = id(3), club = id(10), team = id(11), player = id(12), form = id(13), draft = id(14)
const fields = [{ id: 'score', parentVisible: true }, { id: 'private', staffPrivate: true }, { id: 'senior', minimumRoleRank: 70 }, { id: 'disabled', enabled: false, parentVisible: true }, { id: 'invalid', minimumRoleRank: 'bad' }, { id: 'legacy', visibility: 'staff_private' }]

async function setup() {
  const db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema app_private;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
    create function public.current_user_can_access_team(uuid,uuid) returns boolean language sql stable as $$select coalesce(current_setting('test.access',true),'')<>'denied'$$;
    create function public.can_use_plan_feature(uuid,text) returns boolean language sql stable as $$select coalesce(current_setting('test.plan',true),'')<>'denied'$$;
    create table auth.users(id uuid primary key,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz);
    create table public.users(id uuid primary key,club_id uuid,status text,role text,role_rank integer);
    create table public.clubs(id uuid primary key,status text,archived_at timestamptz);
    create table public.teams(id uuid primary key,club_id uuid,status text,archived_at timestamptz);
    create table public.team_staff(user_id uuid,team_id uuid,role_key text,role_rank integer);
    create table public.user_club_memberships(auth_user_id uuid,club_id uuid,role text,role_rank integer);
    create table public.players(id uuid primary key,club_id uuid,team_id uuid,status text,archived_at timestamptz);
    create table public.feedback_forms(id uuid primary key,club_id uuid,team_id uuid,status text,archived_at timestamptz,access_scope text,fields jsonb);
    create table public.feedback_form_starter_templates(template_key text,version integer,is_current boolean,fields jsonb);
    create table public.feedback_form_starter_preferences(club_id uuid,team_id uuid,template_key text,hidden boolean);
    create table public.evaluation_drafts(id uuid primary key,club_id uuid,team_id uuid,player_id uuid,created_by_user_id uuid,report_type text,status text,client_save_version bigint,draft_data jsonb,last_saved_at timestamptz,updated_at timestamptz);
    grant usage on schema auth to authenticated;
    grant select,insert,update on public.evaluation_drafts to authenticated;
    alter table public.evaluation_drafts enable row level security;
    create policy own_read on public.evaluation_drafts for select to authenticated using(created_by_user_id=auth.uid());
    create policy own_insert on public.evaluation_drafts for insert to authenticated with check(created_by_user_id=auth.uid() and status='draft');
    create policy own_update on public.evaluation_drafts for update to authenticated using(created_by_user_id=auth.uid() and status='draft') with check(created_by_user_id=auth.uid());
    insert into public.clubs values('${club}','active',null);
    insert into public.teams values('${team}','${club}','active',null);
    insert into public.players values('${player}','${club}','${team}','active',null);
    insert into public.feedback_forms values('${form}','${club}','${team}','active',null,'team','${JSON.stringify(fields)}');
    insert into public.evaluation_drafts values('${draft}','${club}','${team}','${player}','${owner}','development_record','draft',2,
      '{"responseValues":{"score":7,"private":"Owner secret","senior":9,"disabled":"Hidden","invalid":"Hidden","legacy":"Owner legacy secret","unknown":"Hidden"},"notes":"Team summary","selectedFeedbackFormId":"${form}","metadata":{"preserve":true}}',now(),now());
  `)
  for (const [actor, role, rank] of [[owner, 'coach', 30], [coach, 'assistant_coach', 20], [parent, 'parent_portal', 90]]) {
    await db.query('insert into auth.users values($1,now(),null,null)', [actor])
    await db.query("insert into public.users values($1,$2,'active',$3,$4)", [actor, club, role, rank])
    await db.query('insert into public.user_club_memberships values($1,$2,$3,$4)', [actor, club, role, rank])
    await db.query('insert into public.team_staff values($1,$2,$3,$4)', [actor, team, role, rank])
  }
  await db.exec(sql)
  await actor(db, owner)
  return db
}
async function actor(db, value) { await db.exec('reset role'); await db.query("select set_config('test.actor',$1,false)", [value]); await db.exec('set role authenticated') }
async function admin(db, query, args = []) { await db.exec('reset role'); await db.query(query, args); await db.exec('set role authenticated') }
async function rpc(db, name, args = []) {
  const types = { list: ['uuid', 'uuid'], open: ['uuid', 'uuid', 'uuid'], access: ['uuid', 'uuid', 'uuid', 'bigint', 'boolean'], save: ['uuid', 'uuid', 'uuid', 'bigint', 'jsonb', 'text'] }[name]
  return (await db.query(`select public.coach_team_assessment_${name}(${types.map((type, i) => `$${i + 1}::${type}`).join(',')}) as result`, [club, team, ...args])).rows[0].result
}
const share = db => rpc(db, 'access', [draft, 2, true])

test('default private; explicit owner opt-in shares one draft through minimal RPC projections only', async () => {
  const db = await setup()
  try {
    await actor(db, coach)
    assert.deepEqual(await rpc(db, 'list'), [])
    await assert.rejects(rpc(db, 'open', [draft]), /not_authorised/)
    await assert.rejects(rpc(db, 'access', [draft, 2, true]), /not_authorised/)
    await actor(db, owner)
    const shared = await share(db)
    assert.equal(shared.version, 3)
    assert.deepEqual(shared.values, { score: 7, private: 'Owner secret', legacy: 'Owner legacy secret' })
    await actor(db, coach)
    assert.equal((await db.query('select count(*)::int as n from public.evaluation_drafts')).rows[0].n, 0)
    const list = await rpc(db, 'list')
    assert.equal(list.length, 1)
    assert.deepEqual(Object.keys(list[0]).sort(), ['formId', 'id', 'ownerId', 'playerId', 'updatedAt', 'version'])
    const opened = await rpc(db, 'open', [draft])
    assert.deepEqual(opened.values, { score: 7 })
    assert.deepEqual(opened.allowedFieldIds, ['score'])
    assert.equal(opened.notes, 'Team summary')
    assert.equal(opened.ownerId, owner)
  } finally { await db.close() }
})

test('same-row save preserves creator, hidden values and metadata, recomputes visibility, rejects stale writes', async () => {
  const db = await setup()
  try {
    await share(db); await actor(db, coach)
    const saved = await rpc(db, 'save', [draft, 3, { score: 8 }, 'Shared summary'])
    assert.equal(saved.id, draft); assert.equal(saved.version, 4); assert.equal(saved.ownerId, owner)
    await assert.rejects(rpc(db, 'save', [draft, 3, { score: 9 }, 'Stale']), error => error.code === '40001')
    await actor(db, owner)
    await assert.rejects(rpc(db, 'access', [draft, 3, false]), /version_conflict/)
    const row = (await db.query('select * from public.evaluation_drafts')).rows[0]
    assert.equal(row.draft_data.responseValues.private, 'Owner secret')
    assert.deepEqual(row.draft_data.metadata, { preserve: true })
    assert.deepEqual(row.draft_data.visibility.parentShared, { score: 8 })
    assert.equal(row.draft_data.visibility.staffPrivate.private, 'Owner secret')
    assert.equal(row.created_by_user_id, owner)
  } finally { await db.close() }
})

test('shared direct content edits, finalisation and cancellation are blocked even for owner and forged settings', async () => {
  const db = await setup()
  try {
    await share(db)
    await db.exec("select set_config('app.team_assessment_write','true',false)")
    for (const update of ["draft_data='{}'", "status='submitted'", "status='discarded'", `team_id='${id(90)}'`]) {
      await assert.rejects(db.query(`update public.evaluation_drafts set ${update} where id=$1`, [draft]), /shared_use_rpc/)
    }
    await rpc(db, 'access', [draft, 3, false])
    await db.query("update public.evaluation_drafts set status='discarded' where id=$1", [draft])
    await actor(db, coach)
    await assert.rejects(rpc(db, 'open', [draft]), /not_authorised/)
  } finally { await db.close() }
})

test('disallowed fields, object payloads and oversized notes cannot be written', async () => {
  const db = await setup()
  try {
    await share(db); await actor(db, coach)
    for (const values of [{ private: 'Changed' }, { senior: 10 }, { disabled: 'Changed' }, { invalid: 'Changed' }, { unknown: 'Changed' }, { legacy: 'Changed' }, { score: { unsafe: true } }, { score: [{ unsafe: true }] }]) {
      await assert.rejects(rpc(db, 'save', [draft, 3, values, 'Notes']), /field_not_authorised/)
    }
    await assert.rejects(rpc(db, 'save', [draft, 3, {}, 'x'.repeat(20001)]), /invalid_values/)
    await assert.rejects(rpc(db, 'save', [draft, 3, [], 'Notes']), /invalid_values/)
  } finally { await db.close() }
})

test('unsharing then ordinary private sync preserves omitted answers without exposing them on re-share', async () => {
  const db = await setup()
  try {
    await share(db); await actor(db, coach)
    await rpc(db, 'save', [draft, 3, { score: 8 }, 'Team improvement'])
    await actor(db, owner)
    await assert.rejects(db.query("update public.evaluation_drafts set status='discarded' where id=$1", [draft]), /shared_use_rpc/)
    const privateCopy = await rpc(db, 'access', [draft, 4, false])
    assert.equal(privateCopy.version, 5)
    const staleClose = await db.query("update public.evaluation_drafts set status='discarded' where id=$1 and client_save_version=3 returning id", [draft])
    assert.equal(staleClose.rows.length, 0)
    const nextData = { selectedFeedbackFormId: form, responseValues: { ...privateCopy.values, score: 9 }, notes: 'Owner private save' }
    await db.query('update public.evaluation_drafts set draft_data=$1,client_save_version=6 where id=$2 and client_save_version=5', [JSON.stringify(nextData), draft])
    const stored = (await db.query('select draft_data from public.evaluation_drafts')).rows[0].draft_data
    assert.deepEqual(stored.responseValues, nextData.responseValues)
    assert.deepEqual(stored.archivedAssessmentAnswers, { senior: 9, disabled: 'Hidden', invalid: 'Hidden', unknown: 'Hidden' })
    // The finalisation RPC compares these JSON objects for exact equality.
    const finalisable = await db.query("select id from public.evaluation_drafts where draft_data->'responseValues' = $1::jsonb and client_save_version=6", [JSON.stringify(nextData.responseValues)])
    assert.equal(finalisable.rows[0].id, draft)
    await rpc(db, 'access', [draft, 6, true]); await actor(db, coach)
    assert.deepEqual((await rpc(db, 'open', [draft])).values, { score: 9 })
    assert.equal((await db.query('select count(*)::int as n from public.evaluation_drafts')).rows[0].n, 0)
  } finally { await db.close() }
})

test('inactive grants do not change other private drafts, changed scope or normal closure', async () => {
  const db = await setup()
  try {
    await share(db); await rpc(db, 'access', [draft, 3, false])
    const otherDraft = id(98)
    await db.query('insert into public.evaluation_drafts select $1,club_id,team_id,player_id,created_by_user_id,report_type,status,client_save_version,draft_data,last_saved_at,updated_at from public.evaluation_drafts where id=$2', [otherDraft, draft])
    const replacement = { selectedFeedbackFormId: form, responseValues: { score: 1 }, notes: 'Normal private replacement' }
    await db.query('update public.evaluation_drafts set draft_data=$1 where id=$2', [JSON.stringify(replacement), otherDraft])
    assert.deepEqual((await db.query('select draft_data from public.evaluation_drafts where id=$1', [otherDraft])).rows[0].draft_data.responseValues, { score: 1 })
    const changedScope = { ...replacement, selectedFeedbackFormId: id(97) }
    await db.query('update public.evaluation_drafts set draft_data=$1 where id=$2', [JSON.stringify(changedScope), draft])
    assert.deepEqual((await db.query('select draft_data from public.evaluation_drafts where id=$1', [draft])).rows[0].draft_data.responseValues, { score: 1 })
    await db.query("update public.evaluation_drafts set status='discarded' where id=$1 and client_save_version=4", [draft])
    assert.equal((await db.query('select status from public.evaluation_drafts where id=$1', [draft])).rows[0].status, 'discarded')
  } finally { await db.close() }
})

for (const [name, mutation] of [
  ['revoked assignment', 'delete from public.team_staff where user_id=$1'],
  ['inactive staff', "update public.users set status='inactive' where id=$1"],
  ['stale membership', 'update public.user_club_memberships set role_rank=50 where auth_user_id=$1'],
  ['banned identity', "update auth.users set banned_until=now()+interval '1 day' where id=$1"],
  ['deleted identity', 'update auth.users set deleted_at=now() where id=$1'],
  ['archived team', 'update public.teams set archived_at=now() where $1::uuid is not null'],
  ['archived club', 'update public.clubs set archived_at=now() where $1::uuid is not null'],
  ['moved player', `update public.players set team_id='${id(99)}' where $1::uuid is not null`],
  ['archived player', 'update public.players set archived_at=now() where $1::uuid is not null'],
  ['inactive player', "update public.players set status='inactive' where $1::uuid is not null"],
  ['private template', "update public.feedback_forms set access_scope='creator' where $1::uuid is not null"],
  ['archived template', "update public.feedback_forms set status='archived' where $1::uuid is not null"],
]) test(`${name} revokes shared access immediately`, async () => {
  const db = await setup()
  try {
    await share(db); await actor(db, coach); await admin(db, mutation, [coach])
    await assert.rejects(rpc(db, 'open', [draft]), /not_authorised/)
    await assert.rejects(rpc(db, 'save', [draft, 3, { score: 8 }, 'Notes']), /not_authorised/)
    try { assert.deepEqual(await rpc(db, 'list'), []) } catch (error) { assert.match(error.message, /not_authorised/) }
  } finally { await db.close() }
})

test('parent, wrong scope, inactive plan and anonymous role cannot use sharing RPCs or private internals', async () => {
  const db = await setup()
  try {
    await share(db); await actor(db, parent)
    await assert.rejects(rpc(db, 'open', [draft]), /not_authorised/)
    await actor(db, coach)
    await assert.rejects(db.query('select public.coach_team_assessment_open($1,$2,$3)', [club, id(99), draft]), /not_authorised/)
    await db.exec("select set_config('test.plan','denied',false)")
    await assert.rejects(rpc(db, 'list'), /not_authorised/)
    await assert.rejects(db.query('select * from app_private.coach_team_assessment_grants'), /permission denied/)
    await assert.rejects(db.query('insert into app_private.coach_team_assessment_writes values(txid_current(),pg_backend_pid(),$1)', [draft]), /permission denied/)
    await db.exec('reset role; set role anon')
    await assert.rejects(rpc(db, 'list'), /permission denied/)
  } finally { await db.close() }
})

test('creator can stop sharing after template becomes private; all other coaches immediately lose access', async () => {
  const db = await setup()
  try {
    await share(db)
    await admin(db, "update public.feedback_forms set access_scope='creator'")
    const unavailable = await rpc(db, 'list')
    assert.equal(unavailable.length, 1)
    assert.equal(unavailable[0].canOpen, false)
    assert.equal(unavailable[0].id, draft)
    assert.equal(unavailable[0].values, undefined)
    assert.equal(unavailable[0].notes, undefined)
    assert.equal((await rpc(db, 'access', [draft, 3, false])).version, 4)
    await db.query("update public.evaluation_drafts set status='submitted' where id=$1", [draft])
    await actor(db, coach)
    await assert.rejects(rpc(db, 'open', [draft]), /not_authorised/)
  } finally { await db.close() }
})

test('current platform starter forms support opt-in and hidden preferences revoke collaborator access', async () => {
  const db = await setup()
  try {
    const seededStarterFields = [{ key: 'score', type: 'score_1_10', label: 'Passing', parentVisible: true },
      { field_key: 'alias', type: 'text', label: 'Alias field' }, { type: 'text', label: 'Generated identifier' },
      { key: 'private', type: 'textarea', visibility: 'staff_private' }, { key: 'senior', minimumRoleRank: 70 }]
    await admin(db, 'insert into public.feedback_form_starter_templates values($1,1,true,$2)', ['starter', JSON.stringify(seededStarterFields)])
    await db.query("update public.evaluation_drafts set draft_data=jsonb_set(draft_data,'{selectedFeedbackFormId}','\"platform-starter:starter:1\"')")
    await share(db); await actor(db, coach)
    const opened = await rpc(db, 'open', [draft])
    assert.equal(opened.formId, 'platform-starter:starter:1')
    assert.deepEqual(opened.allowedFieldIds, ['score', 'alias', 'field-3'])
    assert.deepEqual(opened.values, { score: 7 })
    const saved = await rpc(db, 'save', [draft, 3, { score: 8, alias: 'Saved key', 'field-3': 'Saved fallback' }, 'Starter summary'])
    assert.equal(saved.version, 4)
    assert.deepEqual(saved.values, { score: 8, alias: 'Saved key', 'field-3': 'Saved fallback' })
    await admin(db, 'insert into public.feedback_form_starter_preferences values($1,$2,$3,true)', [club, team, 'starter'])
    await assert.rejects(rpc(db, 'open', [draft]), /not_authorised/)
    await actor(db, owner)
    await rpc(db, 'access', [draft, 4, false])
  } finally { await db.close() }
})
