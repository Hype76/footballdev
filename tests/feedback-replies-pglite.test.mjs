import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
const admin = '11111111-1111-4111-8111-111111111111'
const owner = '22222222-2222-4222-8222-222222222222'
const report = '33333333-3333-4333-8333-333333333333'
const reply = '44444444-4444-4444-8444-444444444444'
test('reply migration enforces server-only private storage, exact identity and idempotent audited replies', async () => {
  const db = new PGlite()
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key, email text);
      create table public.users(id uuid primary key, role text, status text);
      create table public.platform_admins(id uuid primary key, status text);
      create table public.tester_feedback_reports(id uuid primary key, submitted_by_user_id uuid, submitted_by_email text);
      create table public.audit_logs(actor_id uuid, action text, entity_type text, entity_id uuid, metadata jsonb);
      insert into auth.users values ('${admin}','admin@test.invalid'),('${owner}','person@test.invalid');
      insert into public.users values ('${admin}','super_admin','active'),('${owner}','parent_portal','active');
      insert into public.platform_admins values ('${admin}','active');
      insert into public.tester_feedback_reports values ('${report}','${owner}','person@test.invalid'),
        ('55555555-5555-4555-8555-555555555555',null,'person@test.invalid');`)
    await db.exec(await readFile('supabase/migrations/20261209073835_feedback_report_replies.sql', 'utf8'))
    const send = (message = 'Thank you', actor = admin) => db.query('select * from public.send_feedback_report_reply($1,$2,$3,$4)', [reply, report, actor, message])
    const first = await send()
    assert.equal(first.rows[0].recipient_auth_user_id, owner)
    assert.equal((await db.query("select submitted_by_auth_user_id from public.tester_feedback_reports where id='55555555-5555-4555-8555-555555555555'")).rows[0].submitted_by_auth_user_id, null)
    await assert.rejects(db.query('select * from public.send_feedback_report_reply($1,$2,$3,$4)', [reply, '55555555-5555-4555-8555-555555555555', admin, 'Thank you']), /no linked account/)
    await send()
    assert.equal((await db.query('select count(*)::int n from public.feedback_report_replies')).rows[0].n, 1)
    assert.equal((await db.query('select count(*)::int n from public.audit_logs')).rows[0].n, 1)
    await assert.rejects(send('Different text'), /already been used/)
    await assert.rejects(send('Thank you', owner), /Only active platform admins/)
    await assert.rejects(send(' '), /1 to 4,000/)
    await assert.rejects(send('x'.repeat(4001)), /1 to 4,000/)
    await db.exec('set role authenticated')
    await assert.rejects(db.query('select * from public.feedback_report_replies'), /permission denied/)
    await assert.rejects(send(), /permission denied/)
    await db.exec('reset role')
    await db.exec(`update public.platform_admins set status='suspended' where id='${admin}'`)
    await assert.rejects(send(), /Only active platform admins/)
  } finally { await db.close() }
})
