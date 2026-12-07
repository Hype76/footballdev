import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'

import { PGlite } from '@electric-sql/pglite'

const migrationUrl = new URL('../supabase/migrations/20260802130700_formation_board_foundation_25a.sql', import.meta.url)
const auditSourceRepairUrl = new URL('../supabase/migrations/20260802132311_formation_board_audit_source_25a.sql', import.meta.url)
const indexesMigrationUrl = new URL('../supabase/migrations/20260802133210_formation_board_indexes_25a.sql', import.meta.url)
const compositeIndexesMigrationUrl = new URL('../supabase/migrations/20260802133419_formation_board_composite_indexes_25a.sql', import.meta.url)
const editorSaveMigrationUrl = new URL('../supabase/migrations/20260802155000_formation_board_editor_save_25b.sql', import.meta.url)
const conflictErrorCodeMigrationUrl = new URL('../supabase/migrations/20260802161500_formation_board_conflict_error_code_25b.sql', import.meta.url)
const publishExportMigrationUrl = new URL('../supabase/migrations/20260802170000_formation_board_publish_export_25c.sql', import.meta.url)
const resourceMimeMigrationUrl = new URL('../supabase/migrations/20260802173000_formation_board_resource_mime_25c.sql', import.meta.url)
const thumbnailAccessMigrationUrl = new URL('../supabase/migrations/20260802174500_formation_board_thumbnail_access_25c.sql', import.meta.url)
const mobileSelectionPortraitMigrationUrl = new URL('../supabase/migrations/20260803045754_formation_board_mobile_selection_portrait_27.sql', import.meta.url)
const atomicMatchSaveMigrationUrl = new URL('../supabase/migrations/20260918093022_formation_board_atomic_match_save.sql', import.meta.url)

const IDS = Object.freeze({
  assistant: '20000000-0000-4000-8000-000000000004',
  clubA: '10000000-0000-4000-8000-000000000001',
  clubAdmin: '20000000-0000-4000-8000-000000000005',
  clubB: '10000000-0000-4000-8000-000000000002',
  coach: '20000000-0000-4000-8000-000000000003',
  coachB: '20000000-0000-4000-8000-000000000008',
  manager: '20000000-0000-4000-8000-000000000002',
  parent: '20000000-0000-4000-8000-000000000006',
  playerA1: '30000000-0000-4000-8000-000000000001',
  playerA2: '30000000-0000-4000-8000-000000000002',
  playerB1: '30000000-0000-4000-8000-000000000003',
  playerUser: '20000000-0000-4000-8000-000000000007',
  revokedCoach: '20000000-0000-4000-8000-000000000009',
  teamA: '40000000-0000-4000-8000-000000000001',
  teamA2: '40000000-0000-4000-8000-000000000002',
  teamAdmin: '20000000-0000-4000-8000-000000000001',
  teamB: '40000000-0000-4000-8000-000000000003',
})

let db
let sharedBoard

async function setActor(actorId) {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [actorId])
  await db.exec('set role authenticated')
}

async function resetActor() {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub', '', false)")
}

async function rpc(functionCall, parameters = []) {
  return db.query(`select ${functionCall} as result`, parameters)
}

function placement(playerId, x, y, number = '') {
  return {
    displayOrder: 0,
    displayedShirtNumber: number,
    playerId,
    positionGroup: 'outfield',
    slotId: '',
    x,
    y,
  }
}

before(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema app_private;
    create schema storage;

    create function auth.uid()
    returns uuid
    language sql
    stable
    as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;

    create table public.clubs (
      id uuid primary key,
      name text not null,
      logo_url text,
      theme_accent text,
      status text not null default 'active'
    );

    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text not null,
      name text not null,
      unique (bucket_id, name)
    );

    create table public.teams (
      id uuid primary key,
      club_id uuid not null references public.clubs(id),
      name text not null,
      status text not null default 'active'
    );

    create table public.users (
      id uuid primary key,
      club_id uuid references public.clubs(id),
      email text not null,
      name text,
      role text not null,
      role_label text,
      role_rank integer not null default 0,
      status text not null default 'active'
    );

    create table public.user_club_memberships (
      id uuid primary key default gen_random_uuid(),
      auth_user_id uuid not null references public.users(id),
      club_id uuid not null references public.clubs(id),
      email text not null,
      role text not null,
      role_label text,
      role_rank integer not null
    );

    create table public.team_staff (
      team_id uuid not null references public.teams(id) on delete cascade,
      user_id uuid not null references public.users(id),
      role_key text not null,
      role_label text not null,
      role_rank integer not null,
      primary key (team_id, user_id)
    );

    create table public.players (
      id uuid primary key,
      club_id uuid not null references public.clubs(id),
      team_id uuid not null references public.teams(id) on delete cascade,
      player_name text,
      preferred_name text,
      first_name text,
      last_name text,
      shirt_number text,
      status text not null default 'active'
    );

    create table public.resource_library_items (
      id uuid primary key default gen_random_uuid(),
      club_id uuid not null references public.clubs(id),
      team_id uuid not null references public.teams(id) on delete cascade,
      title text not null,
      description text not null default '',
      category text not null default 'general',
      storage_bucket text not null default 'resource-library',
      storage_path text not null,
      original_filename text not null,
      mime_type text not null,
      file_size_bytes integer not null,
      uploaded_by_profile_id uuid not null references public.users(id),
      uploaded_by_name text not null default '',
      uploaded_by_email text not null default '',
      archived_at timestamptz,
      archived_by_profile_id uuid references public.users(id),
      archived_by_name text not null default '',
      archived_by_email text not null default '',
      created_at timestamptz not null default timezone('utc', now()),
      updated_at timestamptz not null default timezone('utc', now()),
      constraint resource_library_items_mime_check check (
        mime_type in (
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          'text/csv',
          'text/plain',
          'image/png',
          'image/jpeg',
          'image/webp'
        )
      ),
      unique (id, club_id),
      unique (storage_bucket, storage_path)
    );

    create table public.resource_library_external_links (
      resource_id uuid primary key,
      club_id uuid not null,
      team_id uuid not null references public.teams(id) on delete cascade,
      external_url text not null,
      created_by_profile_id uuid references public.users(id),
      created_at timestamptz not null default timezone('utc', now()),
      updated_at timestamptz not null default timezone('utc', now()),
      foreign key (resource_id, club_id) references public.resource_library_items(id, club_id) on delete cascade
    );

    create table public.resource_library_links (
      id uuid primary key default gen_random_uuid(),
      resource_id uuid not null references public.resource_library_items(id) on delete cascade,
      club_id uuid not null references public.clubs(id),
      team_id uuid not null references public.teams(id) on delete cascade,
      linked_type text not null,
      linked_id uuid not null,
      assigned_by_profile_id uuid not null references public.users(id),
      parent_visible boolean not null default false,
      removed_at timestamptz
    );

    create table public.audit_logs (
      id uuid primary key default gen_random_uuid(),
      club_id uuid references public.clubs(id),
      actor_id uuid references public.users(id),
      action text not null,
      entity_type text not null,
      entity_id uuid,
      metadata jsonb not null default '{}'::jsonb,
      actor_name text,
      actor_email text,
      actor_role_label text,
      actor_role_rank integer,
      event_category text not null default 'operational',
      severity text not null default 'info',
      outcome text not null default 'success',
      source text not null default 'application' check (source in ('application', 'database', 'netlify_function', 'scheduled_monitor')),
      created_at timestamptz not null default timezone('utc', now())
    );

    create table public.match_days (
      id uuid primary key,
      club_id uuid not null references public.clubs(id),
      team_id uuid not null references public.teams(id),
      status text not null default 'scheduled',
      deleted_at timestamptz
    );

    create table public.parent_player_links (
      id uuid primary key,
      club_id uuid not null references public.clubs(id),
      team_id uuid references public.teams(id),
      player_id uuid,
      auth_user_id uuid,
      status text not null default 'active'
    );

    grant usage on schema public to anon, authenticated, service_role;
  `)

  const migration = await readFile(migrationUrl, 'utf8')
  await db.exec(migration)
  const auditSourceRepair = await readFile(auditSourceRepairUrl, 'utf8')
  await db.exec(auditSourceRepair)
  const indexesMigration = await readFile(indexesMigrationUrl, 'utf8')
  await db.exec(indexesMigration)
  const compositeIndexesMigration = await readFile(compositeIndexesMigrationUrl, 'utf8')
  await db.exec(compositeIndexesMigration)
  const editorSaveMigration = await readFile(editorSaveMigrationUrl, 'utf8')
  await db.exec(editorSaveMigration)
  const conflictErrorCodeMigration = await readFile(conflictErrorCodeMigrationUrl, 'utf8')
  await db.exec(conflictErrorCodeMigration)
  const publishExportMigration = await readFile(publishExportMigrationUrl, 'utf8')
  await db.exec(publishExportMigration)
  const resourceMimeMigration = await readFile(resourceMimeMigrationUrl, 'utf8')
  await db.exec(resourceMimeMigration)
  await db.exec(`
    create function public.current_user_can_view_resource_library(uuid, uuid)
    returns boolean
    language sql
    stable
    as $$ select false $$;
  `)
  const thumbnailAccessMigration = await readFile(thumbnailAccessMigrationUrl, 'utf8')
  await db.exec(thumbnailAccessMigration)
  const mobileSelectionPortraitMigration = await readFile(mobileSelectionPortraitMigrationUrl, 'utf8')
  await db.exec(mobileSelectionPortraitMigration)

  await db.exec('alter table public.formation_boards add column linked_match_day_id uuid references public.match_days(id) on delete set null')
  await db.exec('alter table public.users add column display_name text; alter table public.users add column username text')
  await db.exec(await readFile(new URL('../supabase/migrations/20261130135352_formation_board_creator_names.sql', import.meta.url), 'utf8'))
  const workflowSource = await readFile(new URL('../supabase/migrations/20260811164422_formation_polls_web_workflow_42.sql', import.meta.url), 'utf8')
  const workflowStart = workflowSource.indexOf('create table public.formation_board_match_publications')
  const workflowEnd = workflowSource.indexOf('create function public.get_parent_portal_match_formation_plans')
  assert.ok(workflowStart >= 0 && workflowEnd > workflowStart)
  await db.exec(workflowSource.slice(workflowStart, workflowEnd))
  await db.exec(`
    create function public.current_user_has_active_authority()
    returns boolean language sql stable as $$ select true $$;
    create function public.current_user_role()
    returns text language sql stable as $$ select coalesce((select role from public.users where id = auth.uid()), '') $$;
    create function public.get_parent_portal_match_days(parent_link_id_value uuid)
    returns table(id uuid) language sql stable as $$ select id from public.match_days $$;
  `)
  const atomicMatchSaveMigration = await readFile(atomicMatchSaveMigrationUrl, 'utf8')
  await db.exec(atomicMatchSaveMigration)

  await db.exec(`
    insert into public.clubs (id, name) values
      ('${IDS.clubA}', 'Club A'),
      ('${IDS.clubB}', 'Club B');

    insert into public.teams (id, club_id, name) values
      ('${IDS.teamA}', '${IDS.clubA}', 'Team A'),
      ('${IDS.teamA2}', '${IDS.clubA}', 'Team A2'),
      ('${IDS.teamB}', '${IDS.clubB}', 'Team B');

    insert into public.match_days (id, club_id, team_id, status) values
      ('50000000-0000-4000-8000-000000000001', '${IDS.clubA}', '${IDS.teamA}', 'scheduled'),
      ('50000000-0000-4000-8000-000000000002', '${IDS.clubA}', '${IDS.teamA}', 'scheduled'),
      ('50000000-0000-4000-8000-000000000003', '${IDS.clubB}', '${IDS.teamB}', 'scheduled');

    insert into public.users (id, club_id, email, name, role, role_label, role_rank, status) values
      ('${IDS.teamAdmin}', '${IDS.clubA}', 'team-admin@example.test', 'Team Admin', 'head_manager', 'Team Admin', 70, 'active'),
      ('${IDS.manager}', '${IDS.clubA}', 'manager@example.test', 'Manager', 'manager', 'Manager', 50, 'active'),
      ('${IDS.coach}', '${IDS.clubA}', 'coach@example.test', 'Coach', 'coach', 'Coach', 30, 'active'),
      ('${IDS.assistant}', '${IDS.clubA}', 'assistant@example.test', 'Assistant Coach', 'assistant_coach', 'Assistant Coach', 20, 'active'),
      ('${IDS.clubAdmin}', '${IDS.clubA}', 'club-admin@example.test', 'Club Admin', 'admin', 'Club Admin', 90, 'active'),
      ('${IDS.parent}', '${IDS.clubA}', 'parent@example.test', 'Parent', 'parent_portal', 'Parent', 10, 'active'),
      ('${IDS.playerUser}', '${IDS.clubA}', 'player@example.test', 'Player', 'player', 'Player', 5, 'active'),
      ('${IDS.coachB}', '${IDS.clubB}', 'coach-b@example.test', 'Coach B', 'coach', 'Coach', 30, 'active'),
      ('${IDS.revokedCoach}', '${IDS.clubA}', 'revoked@example.test', 'Revoked Coach', 'coach', 'Coach', 30, 'inactive');

    insert into public.user_club_memberships (auth_user_id, club_id, email, role, role_label, role_rank)
    values ('${IDS.clubAdmin}', '${IDS.clubA}', 'club-admin@example.test', 'admin', 'Club Admin', 90);

    insert into public.team_staff (team_id, user_id, role_key, role_label, role_rank) values
      ('${IDS.teamA}', '${IDS.teamAdmin}', 'head_manager', 'Team Admin', 70),
      ('${IDS.teamA}', '${IDS.manager}', 'manager', 'Manager', 50),
      ('${IDS.teamA}', '${IDS.coach}', 'coach', 'Coach', 30),
      ('${IDS.teamA}', '${IDS.assistant}', 'assistant_coach', 'Assistant Coach', 20),
      ('${IDS.teamA}', '${IDS.coachB}', 'coach', 'Coach', 30),
      ('${IDS.teamB}', '${IDS.coachB}', 'coach', 'Coach', 30),
      ('${IDS.teamA}', '${IDS.revokedCoach}', 'coach', 'Coach', 30);

    insert into public.players (id, club_id, team_id, player_name, preferred_name, first_name, last_name, shirt_number) values
      ('${IDS.playerA1}', '${IDS.clubA}', '${IDS.teamA}', 'Alex One', 'Alex', 'Alex', 'One', '7'),
      ('${IDS.playerA2}', '${IDS.clubA}', '${IDS.teamA}', 'Bailey Two', '', 'Bailey', 'Two', '9'),
      ('${IDS.playerB1}', '${IDS.clubB}', '${IDS.teamB}', 'Casey Three', 'Casey', 'Casey', 'Three', '11');
  `)
})

after(async () => {
  await db?.close()
})

test('preset registry contains every required game format and named shape', async () => {
  const rows = await db.query(`
    select game_format, count(*)::integer as preset_count
    from public.formation_board_presets
    group by game_format
    order by game_format
  `)

  assert.deepEqual(rows.rows, [
    { game_format: '11v11', preset_count: 10 },
    { game_format: '5v5', preset_count: 3 },
    { game_format: '7v7', preset_count: 4 },
    { game_format: '9v9', preset_count: 4 },
  ])
})

test('Manager, Coach, and Team Admin can create Team-scoped boards', async () => {
  for (const actorId of [IDS.manager, IDS.coach, IDS.teamAdmin]) {
    await setActor(actorId)
    const result = await rpc(
      'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)',
      [IDS.teamA, `Board ${actorId.slice(-1)}`, '', '5v5', '5v5-1-2-1', 'portrait', JSON.stringify([]), JSON.stringify([]), '', 'shared', 1],
    )
    assert.equal(result.rows[0].result.board.team_id, IDS.teamA)
    assert.equal(result.rows[0].result.currentVersion.version_number, 1)
    if (actorId === IDS.manager) sharedBoard = result.rows[0].result
  }
})

test('Assistant Coach, Parent, Player, revoked staff, and unrelated staff cannot create', async () => {
  for (const actorId of [IDS.assistant, IDS.parent, IDS.playerUser, IDS.coachB]) {
    await setActor(actorId)
    await assert.rejects(
      rpc(
        'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)',
        [IDS.teamA, 'Denied', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'shared', 1],
      ),
      /formation_board_create_forbidden/,
    )
  }

  await setActor(IDS.revokedCoach)
  await assert.rejects(
    rpc(
      'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)',
      [IDS.teamA, 'Denied', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'shared', 1],
    ),
    /formation_board_auth_required/,
  )
})

test('Assistant Coach can view a shared board but cannot edit it', async () => {
  for (const actorId of [IDS.assistant]) {
    await setActor(actorId)
    const readResult = await rpc('public.get_formation_board($1)', [sharedBoard.board.id])
    assert.equal(readResult.rows[0].result.board.id, sharedBoard.board.id)
    const listed = (await rpc('public.list_formation_boards($1)', [IDS.teamA])).rows[0].result
    assert.equal(listed.find(item => item.board.id === sharedBoard.board.id).createdByName, 'Manager')
    await assert.rejects(
      rpc(
        'public.save_formation_board_version($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11)',
        [sharedBoard.board.id, 1, '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'shared', 'denied edit', 1],
      ),
      /formation_board_edit_forbidden/,
    )
  }
})

test('Club Admin inherits formation authority only for an active team in their club', async () => {
  await resetActor()
  await db.exec(`
    alter table public.teams add column archived_at timestamptz;
    create function public.current_user_has_club_wide_authority(uuid) returns boolean language sql as $$
      select exists (
        select 1 from public.user_club_memberships membership
        join public.users actor on actor.id=membership.auth_user_id and actor.club_id=membership.club_id
        where membership.auth_user_id=auth.uid() and membership.club_id=$1
          and membership.role='admin' and actor.role='admin' and actor.status='active'
      )
    $$;
    create function public.current_user_can_access_team(uuid,uuid) returns boolean language sql as $$
      select exists (select 1 from public.teams team where team.id=$2 and team.club_id=$1 and team.status='active')
    $$;
  `)
  const migration = await readFile(new URL('../supabase/migrations/20261113085415_prioritise_current_live_match_updates.sql', import.meta.url), 'utf8')
  await db.exec(migration.slice(migration.indexOf('create or replace function app_private.formation_board_team_role_rank('), migration.indexOf('-- Optional address')))
  await setActor(IDS.clubAdmin)
  const rpcName = 'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)'
  const args = [IDS.teamA, 'Club Admin board', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'shared', 1]
  const created = await rpc(rpcName, args)
  assert.equal(created.rows[0].result.board.created_by_profile_id, IDS.clubAdmin)
  await assert.rejects(rpc(rpcName, [IDS.teamB, ...args.slice(1)]), /forbidden/)
  await resetActor()
})

test('Parent, Player, cross-team, and cross-club reads fail closed', async () => {
  for (const actorId of [IDS.parent, IDS.playerUser, IDS.coachB]) {
    await setActor(actorId)
    await assert.rejects(rpc('public.get_formation_board($1)', [sharedBoard.board.id]), /formation_board_forbidden/)
    await assert.rejects(rpc('public.list_formation_boards($1)', [IDS.teamA]), /formation_board_forbidden/)
  }

  await setActor(IDS.coach)
  await assert.rejects(
    rpc(
      'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)',
      [IDS.teamA2, 'Other Team', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'shared', 1],
    ),
    /formation_board_create_forbidden/,
  )
})

test('snapshot validation rejects duplicate Players, bad coordinates, bad presets, and another Team Player', async () => {
  await setActor(IDS.manager)
  const base = [IDS.teamA, 'Validation', '', '5v5', '5v5-custom', 'portrait']

  await assert.rejects(
    rpc(
      'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)',
      [...base, JSON.stringify([placement(IDS.playerA1, 0.2, 0.2), placement(IDS.playerA1, 0.4, 0.4)]), '[]', '', 'draft', 1],
    ),
    /formation_board_player_duplicate/,
  )

  await assert.rejects(
    rpc(
      'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)',
      [...base, JSON.stringify([placement(IDS.playerA1, -0.1, 0.2)]), '[]', '', 'draft', 1],
    ),
    /formation_board_placement_invalid/,
  )

  await assert.rejects(
    rpc(
      'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)',
      [IDS.teamA, 'Invalid preset', '', '5v5', '11v11-4-4-2', 'portrait', '[]', '[]', '', 'draft', 1],
    ),
    /formation_board_preset_invalid/,
  )

  await assert.rejects(
    rpc(
      'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)',
      [...base, JSON.stringify([placement(IDS.playerB1, 0.2, 0.2)]), '[]', '', 'draft', 1],
    ),
    /formation_board_player_out_of_scope/,
  )
})

test('Unplaced roster state persists, remains unique, and rejects unsupported states', async () => {
  await setActor(IDS.manager)
  const roster = [
    { playerId: IDS.playerA1, displayedShirtNumber: '17', state: 'unplaced' },
    { playerId: IDS.playerA2, displayedShirtNumber: '19', state: 'bench' },
  ]
  const created = await rpc(
    'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)',
    [IDS.teamA, 'Unplaced state', '', '5v5', '5v5-custom', 'landscape', '[]', JSON.stringify(roster), '', 'draft', 1],
  )

  assert.equal(created.rows[0].result.currentVersion.pitch_orientation, 'portrait')
  assert.deepEqual(created.rows[0].result.currentVersion.bench.map((item) => item.state), ['unplaced', 'bench'])
  assert.deepEqual(created.rows[0].result.currentVersion.bench.map((item) => item.shirtNumber), ['17', '19'])

  await assert.rejects(
    rpc(
      'public.save_formation_board_version($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11)',
      [created.rows[0].result.board.id, 1, '5v5', '5v5-custom', 'portrait', '[]', JSON.stringify([{ playerId: IDS.playerA1, state: 'reserve' }]), '', 'draft', 'invalid state', 1],
    ),
    /formation_board_roster_state_invalid/,
  )

  await assert.rejects(
    rpc(
      'public.save_formation_board_version($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11)',
      [created.rows[0].result.board.id, 1, '5v5', '5v5-custom', 'portrait', JSON.stringify([placement(IDS.playerA1, 0.5, 0.5)]), JSON.stringify([{ playerId: IDS.playerA1, state: 'unplaced' }]), '', 'draft', 'duplicate state', 1],
    ),
    /formation_board_player_duplicate/,
  )

  const duplicated = await rpc('public.duplicate_formation_board($1, $2)', [created.rows[0].result.board.id, 'Unplaced state copy'])
  assert.equal(duplicated.rows[0].result.currentVersion.pitch_orientation, 'portrait')
  assert.deepEqual(duplicated.rows[0].result.currentVersion.bench.map((item) => item.state), ['unplaced', 'bench'])

  await rpc('public.delete_formation_board($1, $2)', [duplicated.rows[0].result.board.id, 'Unplaced state copy'])
  await rpc('public.delete_formation_board($1, $2)', [created.rows[0].result.board.id, 'Unplaced state'])
})

test('save creates immutable versions and optimistic conflicts fail visibly', async () => {
  await setActor(IDS.manager)
  const saved = await rpc(
    'public.save_formation_board_version($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11)',
    [sharedBoard.board.id, 1, '5v5', '5v5-custom', 'landscape', JSON.stringify([placement(IDS.playerA1, 0.2, 0.3, '17')]), JSON.stringify([placement(IDS.playerA2, 0, 0, '19')]), 'Press high', 'shared', 'shape change', 1],
  )
  assert.equal(saved.rows[0].result.board.current_version_number, 2)
  assert.equal(saved.rows[0].result.currentVersion.placements[0].shirtNumber, '17')
  assert.equal(saved.rows[0].result.currentVersion.placements[0].displayName, 'Alex')
  assert.equal(saved.rows[0].result.currentVersion.pitch_orientation, 'portrait')
  assert.match(saved.rows[0].result.currentVersion.version_reason, /portrait adaptation/)

  await assert.rejects(
    rpc(
      'public.save_formation_board_version($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11)',
      [sharedBoard.board.id, 1, '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'shared', 'stale', 1],
    ),
    /formation_board_version_conflict/,
  )

  await resetActor()
  await assert.rejects(
    db.query('update public.formation_board_versions set notes = $1 where board_id = $2', ['rewrite', sharedBoard.board.id]),
    /formation_board_snapshot_immutable/,
  )
})

test('editor save commits metadata and one immutable version atomically', async () => {
  await setActor(IDS.manager)
  const created = await rpc(
    'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)',
    [IDS.teamA, 'Atomic starting title', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'shared', 1],
  )
  const atomicBoardId = created.rows[0].result.board.id
  const beforeVersion = created.rows[0].result.board.current_version_number
  const saved = await rpc(
    'public.save_formation_board_editor($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12, $13)',
    [
      atomicBoardId,
      beforeVersion,
      'Atomic editor title',
      'Atomic editor description',
      '5v5',
      '5v5-custom',
      'portrait',
      JSON.stringify([placement(IDS.playerA1, 0.4, 0.4, '7')]),
      JSON.stringify([placement(IDS.playerA2, 0, 0, '9')]),
      'Atomic notes',
      'shared',
      'editor save',
      1,
    ],
  )

  assert.equal(saved.rows[0].result.board.title, 'Atomic editor title')
  assert.equal(saved.rows[0].result.board.description, 'Atomic editor description')
  assert.equal(saved.rows[0].result.board.current_version_number, beforeVersion + 1)
  assert.equal(saved.rows[0].result.currentVersion.notes, 'Atomic notes')

  await assert.rejects(
    rpc(
      'public.save_formation_board_editor($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12, $13)',
      [atomicBoardId, beforeVersion, 'Stale title', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'shared', 'stale editor save', 1],
    ),
    (error) => {
      assert.equal(error.code, 'P0001')
      assert.match(error.message, /formation_board_version_conflict/)
      return true
    },
  )

  const afterConflict = await db.query(
    'select title, current_version_number from public.formation_boards where id = $1',
    [atomicBoardId],
  )
  assert.deepEqual(afterConflict.rows[0], {
    current_version_number: beforeVersion + 1,
    title: 'Atomic editor title',
  })

  await assert.rejects(
    rpc(
      'public.save_formation_board_editor($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12, $13)',
      [atomicBoardId, beforeVersion + 1, '', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'shared', 'invalid title rollback', 1],
    ),
    /formation_board_title_invalid/,
  )

  const afterInvalidTitle = await db.query(
    'select title, current_version_number from public.formation_boards where id = $1',
    [atomicBoardId],
  )
  assert.deepEqual(afterInvalidTitle.rows[0], afterConflict.rows[0])

  await rpc('public.delete_formation_board($1, $2)', [atomicBoardId, 'Atomic editor title'])
})

test('duplicate, archive, restore, and restore version preserve immutable history', async () => {
  await setActor(IDS.coach)
  const duplicate = await rpc('public.duplicate_formation_board($1, $2)', [sharedBoard.board.id, 'Coach copy'])
  const duplicateId = duplicate.rows[0].result.board.id
  assert.equal(duplicate.rows[0].result.board.current_version_number, 1)
  assert.equal(duplicate.rows[0].result.currentVersion.pitch_orientation, 'portrait')

  const archived = await rpc('public.archive_formation_board($1)', [duplicateId])
  assert.ok(archived.rows[0].result.board.archived_at)
  const restored = await rpc('public.restore_formation_board($1)', [duplicateId])
  assert.equal(restored.rows[0].result.board.archived_at, null)

  await setActor(IDS.manager)
  const versionOne = await db.query('select id from public.formation_board_versions where board_id = $1 and version_number = 1', [sharedBoard.board.id])
  const versionRestored = await rpc('public.restore_formation_board_version($1, $2, $3)', [sharedBoard.board.id, versionOne.rows[0].id, 2])
  assert.equal(versionRestored.rows[0].result.board.current_version_number, 3)
  assert.equal(versionRestored.rows[0].result.currentVersion.source_version_id, versionOne.rows[0].id)
})

test('publication uses fixed categories, immutable versions, linked Resource history, and no communication side effects', async () => {
  await setActor(IDS.manager)
  const board = (await rpc('public.get_formation_board($1)', [sharedBoard.board.id])).rows[0].result
  const firstVersion = await db.query('select id from public.formation_board_versions where board_id = $1 and version_number = 1', [sharedBoard.board.id])
  const firstPublish = await rpc('public.publish_formation_board_version($1, $2, $3, $4, $5, $6, $7)', [sharedBoard.board.id, firstVersion.rows[0].id, 'training', 'new_resource', null, null, true])
  const resourceId = firstPublish.rows[0].result.resource.id
  assert.equal(firstPublish.rows[0].result.publication.board_version_id, firstVersion.rows[0].id)
  assert.match(firstPublish.rows[0].result.protectedUrl, /^https:\/\/footballplayer\.online\/resources\/formation-boards\?board=/)
  assert.equal(firstPublish.rows[0].result.publication.publication_state, 'export_failed')
  assert.equal(firstPublish.rows[0].result.publication.board_title_snapshot, sharedBoard.board.title)
  assert.equal(firstPublish.rows[0].result.publication.published_by_name, 'Manager')

  await rpc('public.rename_formation_board($1, $2, $3, $4)', [sharedBoard.board.id, board.board.current_version_number, 'Renamed after publication', 'New working description'])
  const oldExport = await rpc('public.request_formation_board_export($1, $2, $3)', [sharedBoard.board.id, firstVersion.rows[0].id, 'png'])
  const oldPayload = await rpc('public.get_formation_board_export_payload($1)', [oldExport.rows[0].result.request.id])
  assert.equal(oldPayload.rows[0].result.board.title, sharedBoard.board.title)
  assert.equal(oldPayload.rows[0].result.board.description, sharedBoard.board.description)

  await assert.rejects(
    rpc('public.publish_formation_board_version($1, $2, $3, $4, $5, $6, $7)', [sharedBoard.board.id, firstVersion.rows[0].id, 'training', 'new_resource', null, null, true]),
    /formation_board_duplicate_publication/,
  )
  await assert.rejects(
    rpc('public.publish_formation_board_version($1, $2, $3, $4, $5, $6, $7)', [sharedBoard.board.id, board.currentVersion.id, 'another_team', 'new_resource', null, null, true]),
    /formation_board_resource_category_invalid/,
  )

  const secondPublish = await rpc('public.publish_formation_board_version($1, $2, $3, $4, $5, $6, $7)', [sharedBoard.board.id, board.currentVersion.id, 'match_day', 'update_resource', resourceId, null, true])
  assert.equal(secondPublish.rows[0].result.publication.resource_id, resourceId)
  assert.equal(secondPublish.rows[0].result.publication.previous_publication_id, firstPublish.rows[0].result.publication.id)

  const history = await db.query('select board_version_id, publication_number from public.formation_board_publications where board_id = $1 order by publication_number', [sharedBoard.board.id])
  assert.deepEqual(history.rows, [
    { board_version_id: firstVersion.rows[0].id, publication_number: 1 },
    { board_version_id: board.currentVersion.id, publication_number: 2 },
  ])

  await resetActor()
  await assert.rejects(
    db.query(
      "insert into public.resource_library_links (resource_id, club_id, team_id, linked_type, linked_id, assigned_by_profile_id, parent_visible) values ($1, $2, $3, 'player', $4, $5, true)",
      [resourceId, IDS.clubA, IDS.teamA, IDS.playerA1, IDS.manager],
    ),
    /formation_board_resource_assignment_forbidden/,
  )
  await assert.rejects(
    db.query("update public.formation_board_publications set resource_category = 'general' where id = $1", [firstPublish.rows[0].result.publication.id]),
    /formation_board_snapshot_immutable/,
  )
  const audit = await db.query("select metadata from public.audit_logs where action = 'formation_board_published' order by created_at desc limit 1")
  assert.equal(audit.rows[0].metadata.notificationSent, false)
  assert.equal(audit.rows[0].metadata.emailSent, false)
  assert.equal(audit.rows[0].metadata.parentVisible, false)
})

test('published boards cannot be deleted while unshared boards require exact confirmation', async () => {
  await setActor(IDS.manager)
  const currentPublishedBoard = (await rpc('public.get_formation_board($1)', [sharedBoard.board.id])).rows[0].result
  await assert.rejects(
    rpc('public.delete_formation_board($1, $2)', [sharedBoard.board.id, currentPublishedBoard.board.title]),
    /formation_board_published_delete_forbidden/,
  )

  const created = await rpc(
    'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)',
    [IDS.teamA, 'Delete me', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'draft', 1],
  )
  const boardId = created.rows[0].result.board.id
  await assert.rejects(rpc('public.delete_formation_board($1, $2)', [boardId, 'wrong']), /formation_board_delete_confirmation_failed/)
  const deleted = await rpc('public.delete_formation_board($1, $2)', [boardId, 'Delete me'])
  assert.equal(deleted.rows[0].result.deleted, true)
})

test('publication accepts only the deterministic private thumbnail for the exact board version', async () => {
  await setActor(IDS.manager)
  const created = await rpc(
    'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)',
    [IDS.teamA, 'Thumbnail board', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'shared', 1],
  )
  const board = created.rows[0].result.board
  const version = created.rows[0].result.currentVersion
  const thumbnailPath = `${IDS.clubA}/${IDS.teamA}/formation-boards/${board.id}/versions/${version.id}/thumbnail.png`

  await resetActor()
  await db.query('insert into storage.objects (bucket_id, name) values ($1, $2)', ['resource-library', thumbnailPath])
  await setActor(IDS.manager)

  const published = await rpc(
    'public.publish_formation_board_version($1, $2, $3, $4, $5, $6, $7)',
    [board.id, version.id, 'training', 'new_resource', null, thumbnailPath, false],
  )
  assert.equal(published.rows[0].result.publication.publication_state, 'published')
  assert.equal(published.rows[0].result.publication.thumbnail_path, thumbnailPath)
  assert.equal((await rpc('public.current_user_can_read_resource_file($1)', [thumbnailPath])).rows[0].result, true)
  assert.equal((await rpc('public.current_user_can_read_resource_file($1)', [`${IDS.clubA}/${IDS.teamA}/formation-boards/not-linked/thumbnail.png`])).rows[0].result, false)

  await setActor(IDS.parent)
  assert.equal((await rpc('public.current_user_can_read_resource_file($1)', [thumbnailPath])).rows[0].result, false)
  await setActor(IDS.coachB)
  assert.equal((await rpc('public.current_user_can_read_resource_file($1)', [thumbnailPath])).rows[0].result, false)
  await setActor(IDS.manager)

  const secondCreated = await rpc(
    'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)',
    [IDS.teamA, 'Wrong thumbnail board', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'shared', 1],
  )
  await assert.rejects(
    rpc(
      'public.publish_formation_board_version($1, $2, $3, $4, $5, $6, $7)',
      [secondCreated.rows[0].result.board.id, secondCreated.rows[0].result.currentVersion.id, 'general', 'new_resource', null, thumbnailPath, false],
    ),
    /formation_board_thumbnail_invalid/,
  )
})

test('export request evidence is Team scoped and Assistant Coach is denied', async () => {
  await setActor(IDS.manager)
  const current = (await rpc('public.get_formation_board($1)', [sharedBoard.board.id])).rows[0].result
  const request = await rpc('public.request_formation_board_export($1, $2, $3)', [sharedBoard.board.id, current.currentVersion.id, 'pdf'])
  assert.equal(request.rows[0].result.request.export_state, 'pending')
  assert.equal(request.rows[0].result.snapshot.id, current.currentVersion.id)
  const payload = await rpc('public.get_formation_board_export_payload($1)', [request.rows[0].result.request.id])
  assert.equal(payload.rows[0].result.board.id, sharedBoard.board.id)
  assert.equal(payload.rows[0].result.version.id, current.currentVersion.id)
  assert.equal(payload.rows[0].result.team.id, IDS.teamA)
  assert.equal(payload.rows[0].result.club.id, IDS.clubA)

  await setActor(IDS.assistant)
  await assert.rejects(
    rpc('public.request_formation_board_export($1, $2, $3)', [sharedBoard.board.id, current.currentVersion.id, 'png']),
    /formation_board_export_forbidden/,
  )
  await assert.rejects(
    rpc('public.get_formation_board_export_payload($1)', [request.rows[0].result.request.id]),
    /formation_board_export_forbidden/,
  )
})

test('RLS and grants expose only authorised rows and deny direct mutation', async () => {
  await setActor(IDS.parent)
  const parentRows = await db.query('select id from public.formation_boards')
  assert.equal(parentRows.rows.length, 0)

  await setActor(IDS.assistant)
  const assistantRows = await db.query('select id from public.formation_boards where id = $1', [sharedBoard.board.id])
  assert.equal(assistantRows.rows.length, 1)
  await assert.rejects(
    db.query("update public.formation_boards set title = 'Bypass' where id = $1", [sharedBoard.board.id]),
    /permission denied/,
  )

  await setActor(IDS.coachB)
  const crossClubRows = await db.query('select id from public.formation_boards where id = $1', [sharedBoard.board.id])
  assert.equal(crossClubRows.rows.length, 0)
})

test('foreign keys have covering indexes and export RLS caches the actor lookup', async () => {
  await resetActor()
  const indexes = await db.query(`
    select indexname
    from pg_indexes
    where schemaname = 'public'
      and indexname in (
        'formation_board_exports_requester_idx',
        'formation_board_exports_version_idx',
        'formation_board_publications_previous_idx',
        'formation_board_publications_publisher_idx',
        'formation_board_publications_version_idx',
        'formation_board_versions_board_scope_idx',
        'formation_board_versions_creator_idx',
        'formation_board_versions_preset_idx',
        'formation_board_versions_source_idx',
        'formation_boards_archived_by_idx',
        'formation_boards_club_idx',
        'formation_boards_current_publication_idx',
        'formation_boards_current_version_idx',
        'formation_boards_deleted_by_idx',
        'formation_boards_preset_idx'
      )
  `)
  assert.equal(indexes.rows.length, 15)

  const compositeIndexes = await db.query(`
    select indexname, indexdef
    from pg_indexes
    where schemaname = 'public'
      and indexname in (
        'formation_board_exports_version_idx',
        'formation_board_publications_version_idx',
        'formation_boards_current_version_idx'
      )
    order by indexname
  `)
  assert.equal(compositeIndexes.rows.length, 3)
  for (const index of compositeIndexes.rows) {
    assert.match(index.indexdef, /club_id, team_id\)/)
  }

  const policy = await db.query(`
    select qual
    from pg_policies
    where schemaname = 'public'
      and tablename = 'formation_board_export_requests'
      and policyname = 'formation_board_export_requests_select_authorised'
  `)
  assert.match(policy.rows[0].qual, /SELECT auth\.uid\(\)/i)
})

test('audit history records every successful action class', async () => {
  await resetActor()
  const rows = await db.query(`
    select distinct action
    from public.audit_logs
    where entity_type = 'formation_board'
  `)
  const actions = new Set(rows.rows.map((row) => row.action))

  for (const action of [
    'formation_board_archived',
    'formation_board_created',
    'formation_board_duplicated',
    'formation_board_export_requested',
    'formation_board_published',
    'formation_board_read',
    'formation_board_restored',
    'formation_board_version_restored',
    'formation_board_version_saved',
  ]) {
    assert.equal(actions.has(action), true, `${action} must be audited`)
  }

  const sources = await db.query(`
    select distinct source
    from public.audit_logs
    where entity_type = 'formation_board'
  `)
  assert.deepEqual(sources.rows, [{ source: 'application' }])
})

test('Team deletion can cascade a published Formation Board graph without weakening direct immutability', async () => {
  const teamId = '40000000-0000-4000-8000-000000000099'
  const playerId = '30000000-0000-4000-8000-000000000099'

  await resetActor()
  await db.exec(`
    insert into public.teams (id, club_id, name) values ('${teamId}', '${IDS.clubA}', 'Delete lifecycle Team');
    insert into public.team_staff (team_id, user_id, role_key, role_label, role_rank)
    values ('${teamId}', '${IDS.manager}', 'manager', 'Manager', 50);
    insert into public.players (id, club_id, team_id, player_name, preferred_name, first_name, last_name, shirt_number)
    values ('${playerId}', '${IDS.clubA}', '${teamId}', 'Lifecycle Player', 'Lifecycle', 'Lifecycle', 'Player', '10');
  `)

  await setActor(IDS.manager)
  const created = await rpc(
    'public.create_formation_board($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)',
    [teamId, 'Lifecycle board', '', '5v5', '5v5-custom', 'portrait', JSON.stringify([placement(playerId, 0.5, 0.5)]), '[]', '', 'shared', 1],
  )
  const boardId = created.rows[0].result.board.id
  const versionId = created.rows[0].result.currentVersion.id
  const published = await rpc(
    'public.publish_formation_board_version($1, $2, $3, $4, $5, $6, $7)',
    [boardId, versionId, 'general', 'new_resource', null, null, true],
  )
  const resourceId = published.rows[0].result.resource.id

  await resetActor()
  await db.query('delete from public.teams where id = $1', [teamId])

  for (const [tableName, id] of [
    ['formation_boards', boardId],
    ['formation_board_versions', versionId],
    ['formation_board_publications', published.rows[0].result.publication.id],
    ['resource_library_items', resourceId],
  ]) {
    const remaining = await db.query(`select count(*)::integer as count from public.${tableName} where id = $1`, [id])
    assert.equal(remaining.rows[0].count, 0, `${tableName} must not block Team deletion`)
  }
})

test('atomic Coach Match Formation save rolls back on invalid match and version conflict', async () => {
  await setActor(IDS.manager)
  const created = await rpc(
    'public.save_coach_match_formation($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)',
    ['Atomic A', 'Match A', '5v5', '5v5-custom', 'portrait', '[]', '[]', 'before', 1, '50000000-0000-4000-8000-000000000001', null, null, false, 'atomic_create'],
  )
  const boardId = created.rows[0].result.board.id
  const before = await db.query('select title, current_version_number, linked_match_day_id from public.formation_boards where id = $1', [boardId])

  await resetActor()
  await db.exec(`
    create function public.test_fail_match_formation_publication()
    returns trigger language plpgsql as $$ begin raise exception using errcode = 'P0001', message = 'test_publication_failure'; end; $$;
    create trigger test_fail_match_formation_publication
    before insert on public.formation_board_match_publications
    for each row execute function public.test_fail_match_formation_publication();
  `)
  await setActor(IDS.manager)
  await assert.rejects(
    rpc(
      'public.save_coach_match_formation($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)',
      ['Shared failure', 'Must roll back', '5v5', '5v5-custom', 'portrait', '[]', '[]', 'after', 1, '50000000-0000-4000-8000-000000000001', boardId, 1, true, 'publication_failure'],
    ),
    /test_publication_failure/,
  )
  const afterPublicationFailure = await db.query('select title, current_version_number, linked_match_day_id from public.formation_boards where id = $1', [boardId])
  assert.deepEqual(afterPublicationFailure.rows, before.rows)
  await resetActor()
  const publicationCount = await db.query('select count(*)::integer as count from public.formation_board_match_publications where board_id = $1', [boardId])
  assert.equal(publicationCount.rows[0].count, 0)
  await db.exec('drop trigger test_fail_match_formation_publication on public.formation_board_match_publications; drop function public.test_fail_match_formation_publication()')
  await setActor(IDS.manager)

  await assert.rejects(
    rpc(
      'public.save_coach_match_formation($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)',
      ['Changed', 'Changed', '5v5', '5v5-custom', 'portrait', '[]', '[]', 'after', 1, '50000000-0000-4000-8000-000000000002', boardId, 1, false, 'wrong_match'],
    ),
    /formation_board_match_already_linked/,
  )
  const afterWrongMatch = await db.query('select title, current_version_number, linked_match_day_id from public.formation_boards where id = $1', [boardId])
  assert.deepEqual(afterWrongMatch.rows, before.rows)

  await assert.rejects(
    rpc(
      'public.save_coach_match_formation($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)',
      ['Changed', 'Changed', '5v5', '5v5-custom', 'portrait', '[]', '[]', 'after', 1, '50000000-0000-4000-8000-000000000003', boardId, 1, false, 'wrong_team'],
    ),
    /formation_board_match_invalid/,
  )
  const afterWrongTeam = await db.query('select title, current_version_number, linked_match_day_id from public.formation_boards where id = $1', [boardId])
  assert.deepEqual(afterWrongTeam.rows, before.rows)

  await assert.rejects(
    rpc(
      'public.save_coach_match_formation($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)',
      ['Changed', 'Changed', '5v5', '5v5-custom', 'portrait', '[]', '[]', 'after', 1, '50000000-0000-4000-8000-000000000001', boardId, 0, false, 'stale'],
    ),
    /formation_board_version_conflict/,
  )
  const afterConflict = await db.query('select title, current_version_number, linked_match_day_id from public.formation_boards where id = $1', [boardId])
  assert.deepEqual(afterConflict.rows, before.rows)
})

test('two named boards publish for one Match and withdrawing one never resurfaces an older publication', async () => {
  await setActor(IDS.manager)
  const args = (title, shared) => [title, 'Multiple boards', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 1, '50000000-0000-4000-8000-000000000002', null, null, shared, 'multiple_board']
  const first = await rpc('public.save_coach_match_formation($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)', args('Press', true))
  const second = await rpc('public.save_coach_match_formation($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)', args('Build', true))
  const firstId = first.rows[0].result.board.id
  const secondId = second.rows[0].result.board.id
  await resetActor()
  await db.exec(`insert into public.parent_player_links(id, club_id, team_id, auth_user_id, status) values ('60000000-0000-4000-8000-000000000001', '${IDS.clubA}', '${IDS.teamA}', '${IDS.parent}', 'active')`)

  await setActor(IDS.parent)
  const visibleBefore = await db.query('select * from public.get_parent_portal_match_formation_plans($1)', ['60000000-0000-4000-8000-000000000001'])
  assert.deepEqual(visibleBefore.rows.map((item) => item.board_id).sort(), [firstId, secondId].sort())

  await setActor(IDS.manager)
  const firstBoard = (await rpc('public.get_formation_board($1)', [firstId])).rows[0].result
  await rpc('public.save_coach_match_formation($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)', [
    'Press', 'Multiple boards', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 1, '50000000-0000-4000-8000-000000000002', firstId, firstBoard.board.current_version_number, false, 'withdraw_one',
  ])
  await setActor(IDS.parent)
  const visibleAfter = await db.query('select * from public.get_parent_portal_match_formation_plans($1)', ['60000000-0000-4000-8000-000000000001'])
  assert.deepEqual(visibleAfter.rows.map((item) => item.board_id), [secondId])
})

test('saved boards gain authorised versions while deletion stays restricted', async () => {
  await resetActor()
  await db.exec(await readFile(new URL('../supabase/migrations/20260918173753_formation_saved_snapshot_lock.sql', import.meta.url), 'utf8'))
  await db.exec(await readFile(new URL('../supabase/migrations/20260929052747_formation_saved_board_versioned_edits.sql', import.meta.url), 'utf8'))
  await setActor(IDS.coach)
  const create = async (title, visibility = 'shared') => (await rpc(
    'public.create_formation_board($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11)',
    [IDS.teamA, title, '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', visibility, 1],
  )).rows[0].result
  const saved = await create('Editable shared')
  const privateBoard = await create('Private board', 'draft')
  assert.equal(saved.isLocked, false)
  assert.equal(saved.canEdit, true)
  assert.equal(saved.canDelete, true)
  const resourcePublication = (await rpc('public.publish_formation_board_version($1,$2,$3,$4,$5,$6,$7)',
    [saved.board.id, saved.currentVersion.id, 'training', 'new_resource', null, null, true])).rows[0].result
  let versionNumber = 1
  for (const actor of [IDS.coach, IDS.manager, IDS.teamAdmin]) {
    await setActor(actor)
    const edited = (await rpc('public.save_formation_board_editor($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12,$13)',
      [saved.board.id, versionNumber, 'Changed', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'shared', 'edit', 1])).rows[0].result
    versionNumber += 1
    assert.equal(edited.board.id, saved.board.id)
    assert.equal(edited.board.current_version_number, versionNumber)
  }
  const original = await db.query('select version_number from public.formation_board_versions where id = $1', [saved.currentVersion.id])
  assert.equal(original.rows[0].version_number, 1)
  await assert.rejects(rpc('public.save_formation_board_editor($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12,$13)',
    [saved.board.id, 1, 'Stale', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'shared', 'edit', 1]), /formation_board_version_conflict/)
  for (const actor of [IDS.parent, IDS.playerUser, IDS.assistant, IDS.coachB, IDS.revokedCoach]) {
    await setActor(actor)
    if (actor === IDS.assistant) {
      const readOnly = (await rpc('public.get_formation_board($1)', [saved.board.id])).rows[0].result
      assert.equal(readOnly.canEdit, false)
    }
    await assert.rejects(rpc('public.save_formation_board_editor($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12,$13)',
      [saved.board.id, versionNumber, 'Denied', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 'shared', 'edit', 1]), /formation_board_edit_forbidden|formation_board_auth_required/)
    await assert.rejects(rpc('public.delete_formation_board($1,$2)', [saved.board.id, saved.board.title]), /formation_board_delete_forbidden/)
  }
  await setActor(IDS.manager)
  await assert.rejects(rpc('public.delete_formation_board($1,$2)', [privateBoard.board.id, privateBoard.board.title]), /formation_board_delete_forbidden/)
  await rpc('public.delete_formation_board($1,$2)', [saved.board.id, 'Changed'])
  await resetActor()
  const archivedResource = await db.query('select archived_at from public.resource_library_items where id = $1', [resourcePublication.resource.id])
  assert.ok(archivedResource.rows[0].archived_at, 'Deleting a board removes its shared resource too')
  await setActor(IDS.coach)
  await rpc('public.delete_formation_board($1,$2)', [privateBoard.board.id, privateBoard.board.title])
  const matchSaved = (await rpc('public.save_coach_match_formation($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',
    ['Saved match', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 1, '50000000-0000-4000-8000-000000000002', null, null, true, 'new_board'])).rows[0].result
  assert.equal(matchSaved.isLocked, false)
  const matchEdited = (await rpc('public.save_coach_match_formation($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',
    ['Changed', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '', 1, '50000000-0000-4000-8000-000000000002', matchSaved.board.id, 1, true, 'edit_board'])).rows[0].result
  assert.equal(matchEdited.board.id, matchSaved.board.id)
  assert.equal(matchEdited.board.current_version_number, 2)
  await rpc('public.delete_formation_board($1,$2)', [matchSaved.board.id, 'Changed'])
  await setActor(IDS.parent)
  const visible = await db.query('select * from public.get_parent_portal_match_formation_plans($1)', ['60000000-0000-4000-8000-000000000001'])
  assert.ok(visible.rows.every(row => row.board_id !== matchSaved.board.id))
})

test('optional starting squad saves the pitch snapshot, rejects other teams and locks at kickoff', async () => {
  await resetActor()
  await db.exec(`
    alter table public.match_days add column timer_status text not null default 'not_started';
    create function public.can_manage_match_day(uuid) returns boolean language sql stable security definer as $$
      select exists (select 1 from public.teams team where team.id = $1
        and app_private.formation_board_team_role_rank(auth.uid(), team.id, team.club_id) >= 20)
    $$;
  `)
  await db.exec(await readFile(new URL('../supabase/migrations/20261104152209_optional_match_starting_squad_playtime.sql', import.meta.url), 'utf8'))
  await setActor(IDS.coach)
  const created = (await rpc('public.create_formation_board($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11)', [
    IDS.teamA, 'Saturday starters', '', '5v5', '5v5-custom', 'portrait',
    JSON.stringify([placement(IDS.playerA1, 0.4, 0.5)]), '[]', '', 'shared', 1,
  ])).rows[0].result
  const matchId = '50000000-0000-4000-8000-000000000001'
  await rpc('public.link_formation_board_to_match($1,$2)', [created.board.id, matchId])
  const submitted = (await rpc('public.submit_match_day_starting_squad($1,$2,$3)', [matchId, created.board.id, created.board.current_version_id])).rows[0].result
  assert.deepEqual(submitted.playerIds, [IDS.playerA1])
  const changed = (await rpc('public.save_formation_board_version($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11)', [
    created.board.id, 1, '5v5', '5v5-custom', 'portrait', JSON.stringify([placement(IDS.playerA2, 0.4, 0.5)]), '[]', '', 'shared', 'new lineup', 1,
  ])).rows[0].result
  await assert.rejects(rpc('public.submit_match_day_starting_squad($1,$2,$3)', [matchId, created.board.id, created.board.current_version_id]), /starting_squad_version_changed/)
  const replacement = (await rpc('public.submit_match_day_starting_squad($1,$2,$3)', [matchId, created.board.id, changed.board.current_version_id])).rows[0].result
  assert.deepEqual(replacement.playerIds, [IDS.playerA2])
  const coachRows = await db.query('select * from public.match_day_starting_squads')
  assert.equal(coachRows.rows.length, 1)
  assert.deepEqual(coachRows.rows[0].player_ids, [IDS.playerA2])
  await setActor(IDS.parent)
  assert.equal((await db.query('select * from public.match_day_starting_squads')).rows.length, 0)
  await assert.rejects(rpc('public.submit_match_day_starting_squad($1,$2,$3)', [matchId, created.board.id, changed.board.current_version_id]), /starting_squad_board_forbidden/)
  await setActor(IDS.coachB)
  assert.equal((await db.query('select * from public.match_day_starting_squads')).rows.length, 0)
  await setActor(IDS.coach)
  await resetActor()
  await db.query("update public.match_days set timer_status='running',status='live' where id=$1", [matchId])
  await setActor(IDS.coach)
  await assert.rejects(rpc('public.submit_match_day_starting_squad($1,$2,$3)', [matchId, created.board.id, changed.board.current_version_id]), /starting_squad_match_already_started/)
})

test('staff can correct a completed lineup with version checks and strict team or fixture scope', async () => {
  await resetActor()
  await db.exec(`
    alter table public.players add column archived_at timestamptz;
    create function public.can_use_plan_feature(uuid, text) returns boolean language sql stable as $$ select true $$;
    create table public.match_day_player_squad_decisions(match_day_id uuid, player_id uuid, status text);
    create table public.match_day_events(match_day_id uuid, team_side text, event_type text, is_own_goal boolean, voided_at timestamptz, event_status text, scorer_player_id uuid, assist_player_id uuid);
  `)
  await db.exec(await readFile(new URL('../supabase/migrations/20261207131500_match_day_lineup_corrections.sql', import.meta.url), 'utf8'))
  const matchId = '50000000-0000-4000-8000-000000000001'
  const original = (await db.query('select player_ids, board_id, submitted_at::text from public.match_day_starting_squads where match_day_id=$1', [matchId])).rows[0]
  await db.query("update public.match_days set timer_status='full_time',status='full_time' where id=$1", [matchId])

  const save = (ids, revision = original.submitted_at) => rpc('public.save_match_day_starting_lineup($1,$2,$3)', [matchId, ids, revision])
  for (const blocked of [IDS.parent, IDS.coachB, IDS.revokedCoach]) {
    await setActor(blocked)
    await assert.rejects(save([IDS.playerA1]), /starting_squad_match_forbidden/)
    assert.equal((await db.query('select * from public.match_day_starting_squads')).rows.length, 0)
  }

  await setActor(IDS.coach)
  await assert.rejects(save([IDS.playerB1]), /starting_squad_player_forbidden/)
  await assert.rejects(save([IDS.playerA1, IDS.playerA1]), /starting_squad_selection_invalid/)
  await assert.rejects(save([null]), /starting_squad_selection_invalid/)
  const updated = (await save([IDS.playerA1])).rows[0].result
  assert.deepEqual(updated.player_ids, [IDS.playerA1])
  await assert.rejects(save([IDS.playerA2]), /starting_squad_lineup_changed/)
  const corrected = (await save([IDS.playerA1, IDS.playerA2], updated.submitted_at)).rows[0].result
  assert.deepEqual(corrected.player_ids, [IDS.playerA1, IDS.playerA2])

  await resetActor()
  const stored = (await db.query('select board_id,board_version_id from public.match_day_starting_squads where match_day_id=$1', [matchId])).rows[0]
  assert.deepEqual(stored, { board_id: null, board_version_id: null })
  const originalBoard = (await db.query('select current_version_id from public.formation_boards where id=$1', [original.board_id])).rows[0]
  await setActor(IDS.coach)
  await assert.rejects(rpc('public.submit_match_day_starting_squad($1,$2,$3)', [
    matchId, original.board_id, originalBoard.current_version_id,
  ]), /starting_squad_match_already_started/)
  const finalLineup = (await db.query('select player_ids from public.match_day_starting_squads where match_day_id=$1', [matchId])).rows[0]
  assert.deepEqual(finalLineup.player_ids, [IDS.playerA1, IDS.playerA2])
  await resetActor()
  await db.query("update public.match_days set timer_status='running',status='live' where id=$1", [matchId])
})

test('club shirts follow saved versions, duplicate and restore, exports and authorised Parent plans', async () => {
  await resetActor()
  const kitSchema = await readFile(new URL('../supabase/migrations/20260910103719_club_kit_artwork.sql', import.meta.url), 'utf8')
  await db.exec(`
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit integer, allowed_mime_types text[]);
    create function storage.foldername(name text) returns text[] language sql immutable as $$
      select (string_to_array(name, '/'))[1:cardinality(string_to_array(name, '/'))-1]
    $$;
    create function public.current_user_club_id() returns uuid language sql stable security definer as $$
      select club_id from public.users where id = auth.uid()
    $$;
    alter function public.current_user_role() security definer;
    grant usage on schema storage to authenticated;
    grant select, insert, delete on storage.objects to authenticated;
    alter table storage.objects enable row level security;
  `)
  await db.exec(kitSchema)
  await db.exec("create function public.get_team_carpool_default(uuid) returns boolean language sql as 'select false'")
  await db.exec(await readFile(new URL('../supabase/migrations/20261018162711_fix_carpool_read_and_5v5_label.sql', import.meta.url), 'utf8'))

  const authority = await readFile(new URL('../supabase/migrations/20260727044834_restore_parent_link_authority.sql', import.meta.url), 'utf8')
  const linkStart = authority.indexOf('create or replace function public.current_user_can_access_parent_link(')
  const linkEnd = authority.indexOf('create or replace function public.current_user_can_access_parent_club(', linkStart)
  await db.exec(authority.slice(linkStart, linkEnd))
  await db.exec(await readFile(new URL('../supabase/migrations/20261112094705_formation_board_club_shirts.sql', import.meta.url), 'utf8'))

  const home = { type: 'home', colour: '#112233', imagePath: IDS.clubA + '/home/shirt.png' }
  const away = { type: 'away', colour: '#778899', imagePath: null }
  await db.query('insert into public.club_kits values ($1,$2,$3,$4), ($1,$5,$6,null), ($7,$5,$8,null)', [
    IDS.clubA, home.type, home.colour, home.imagePath, away.type, away.colour, IDS.clubB, '#abcdef',
  ])
  const parentLinkId = '60000000-0000-4000-8000-000000000001'
  await db.query('update public.parent_player_links set player_id = $1 where id = $2', [IDS.playerA1, parentLinkId])
  const replacementPath = IDS.clubA + '/home/replacement.png'
  const unusedPath = IDS.clubA + '/home/unused.png'
  await db.query("insert into storage.objects (bucket_id, name) values ('club-kits', $1), ('club-kits', $2), ('club-kits', $3)", [
    home.imagePath, replacementPath, unusedPath,
  ])

  const standaloneArgs = [IDS.teamA, 'Shirt example', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '[]', '', 'shared', 1]
  const create = 'public.create_formation_board_v2($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)'
  await setActor(IDS.assistant)
  await assert.rejects(rpc(create, [...standaloneArgs, 'home']), /formation_board_create_forbidden/)

  await setActor(IDS.coach)
  await assert.rejects(rpc(create, [...standaloneArgs, 'third']), /formation_board_shirt_kit_invalid/)
  const created = (await rpc(create, [...standaloneArgs, 'home'])).rows[0].result
  assert.deepEqual(created.currentVersion.shirt_kit, home)
  const boardId = created.board.id

  await resetActor()
  await db.query("update public.club_kits set colour = '#335577', image_path = $2 where club_id = $1 and kit_type = 'home'", [IDS.clubA, replacementPath])
  await setActor(IDS.clubAdmin)
  assert.equal((await db.query("delete from storage.objects where name = $1 returning name", [home.imagePath])).rows.length, 0)
  assert.equal((await db.query("delete from storage.objects where name = $1 returning name", [replacementPath])).rows.length, 0)
  assert.deepEqual((await db.query("delete from storage.objects where name = $1 returning name", [unusedPath])).rows, [{ name: unusedPath }])
  await setActor(IDS.coach)
  const saveArgs = [boardId, 1, 'Edited', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '[]', '', 'shared', 'kit_test', 1]
  const legacySave = (await rpc('public.save_formation_board_editor_v2($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)', saveArgs)).rows[0].result
  assert.deepEqual(legacySave.currentVersion.shirt_kit, home, 'Legacy callers preserve the original saved design')

  const matchId = '50000000-0000-4000-8000-000000000002'
  const atomic = 'public.save_coach_match_formation_v2($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)'
  const matchArgs = ['Shirts for Saturday', '', '5v5', '5v5-custom', 'portrait', '[]', '[]', '[]', '', 1, matchId, boardId, 2, true, 'kit_test', 'away']
  const published = (await rpc(atomic, matchArgs)).rows[0].result
  assert.deepEqual(published.currentVersion.shirt_kit, away)
  await assert.rejects(rpc(atomic, matchArgs), /formation_board_version_conflict/)
  const publication = (await db.query('select * from public.list_formation_board_match_publications($1)', [boardId])).rows[0]
  assert.deepEqual(publication.list_formation_board_match_publications.shirt_kit, away)

  const copy = (await rpc('public.duplicate_formation_board($1,$2)', [boardId, 'Shirt copy'])).rows[0].result
  assert.deepEqual(copy.currentVersion.shirt_kit, away)
  const restored = (await rpc('public.restore_formation_board_version($1,$2,$3)', [boardId, created.currentVersion.id, 3])).rows[0].result
  assert.deepEqual(restored.currentVersion.shirt_kit, home)
  const exportRequest = (await rpc('public.request_formation_board_export($1,$2,$3)', [boardId, restored.currentVersion.id, 'pdf'])).rows[0].result.request
  const exported = (await rpc('public.get_formation_board_export_payload($1)', [exportRequest.id])).rows[0].result
  assert.deepEqual(exported.version.shirt_kit, home)

  await setActor(IDS.parent)
  const parentPlans = await db.query('select board_id, shirt_kit from public.get_parent_portal_match_formation_plans($1)', [parentLinkId])
  assert.deepEqual(parentPlans.rows.find(row => row.board_id === boardId)?.shirt_kit, away, 'Parents see the published version, not a later private edit')
  await setActor(IDS.coachB)
  assert.equal((await db.query('select * from public.get_parent_portal_match_formation_plans($1)', [parentLinkId])).rows.length, 0)
  await assert.rejects(rpc(create, [IDS.teamB, ...standaloneArgs.slice(1), 'home']), /formation_board_shirt_kit_unavailable/)
  await resetActor()
  await db.exec('set role anon')
  await assert.rejects(rpc(create, [...standaloneArgs, 'home']), /permission denied/)
  await resetActor()
})
