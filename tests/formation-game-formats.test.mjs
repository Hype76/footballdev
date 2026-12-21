import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { getMobileFormationCapacity, getMobileFormationPresetSlots, MOBILE_FORMATION_GAME_FORMATS } from '../apps/mobile-core/src/coachFormationBoardCore.js'

test('custom pitches have one keeper and unique movable positions, from two to fifteen', () => {
  assert.deepEqual(MOBILE_FORMATION_GAME_FORMATS.map(item => item.playerCount), [5, 6, 7, 9, 11])
  for (let size = 2; size <= 15; size++) {
    const gameFormat = size + 'v' + size
    const slots = getMobileFormationPresetSlots({ gameFormat, key: gameFormat + '-custom' })
    assert.equal(getMobileFormationCapacity(gameFormat), size)
    assert.equal(new Set(slots.map(slot => slot.id)).size, size)
    assert.equal(slots.filter(slot => slot.group === 'goalkeeper').length, 1)
    assert.equal(new Set(slots.map(slot => [slot.x, slot.y].join(','))).size, size)
  }
  for (const invalid of ['1v1', '16v16', '5v6']) assert.equal(getMobileFormationCapacity(invalid), 0)
})

test('registry migration accepts fifteen saved positions and keeps the existing presets', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  const original = readFileSync('supabase/migrations/20260802130700_formation_board_foundation_25a.sql', 'utf8')
  await db.exec(original.split('create table public.formation_boards (')[0])
  await db.exec(`create schema app_private;
    create role anon;
    create role authenticated;
    create table public.formation_boards (game_format text constraint formation_boards_game_format_check check (true));
    create table public.formation_board_versions (game_format text constraint formation_board_versions_game_format_check check (true),
      custom_slots jsonb constraint formation_board_versions_custom_slots_check check (true));`)
  await db.exec(readFileSync('supabase/migrations/20261221103400_formation_game_formats.sql', 'utf8'))
  const { rows } = await db.query('select * from formation_board_presets')
  assert.equal(rows.filter(row => row.game_format === '6v6').length, 3)
  assert.equal(rows.filter(row => row.display_name === 'Custom').length, 14)
  const save = count => db.query('insert into formation_board_versions values ($1, app_private.formation_board_normalize_custom_slots($2))',
    [count + 'v' + count, JSON.stringify(Array.from({ length: count }, (_, i) => ({ id: 'custom-' + (i + 1), x: 0.5, y: 0.6 })))])
  await save(15)
  await assert.rejects(save(16), /formation_board_custom_slots_invalid/)
})
