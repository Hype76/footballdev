import assert from 'node:assert/strict'
import test from 'node:test'
import { createDevelopmentAutosaveQueue, getPendingDevelopmentAutosave } from '../apps/coach-mobile/src/developmentAutosaveQueue.js'

test('a rapid burst writes only the in-flight and newest pending snapshots', async () => {
  let release
  const gate = new Promise(resolve => { release = resolve })
  const writes = [], receipts = []
  const queue = createDevelopmentAutosaveQueue(async input => {
    writes.push(input)
    if (writes.length === 1) await gate
    return { ...input, revision: writes.length }
  }, { scope: 'burst', onSaved: saved => receipts.push(saved) })
  const first = queue.enqueue({ notes: 'a' })
  await Promise.resolve()
  for (let edit = 2; edit <= 16; edit++) queue.enqueue({ notes: 'a'.repeat(edit) })
  const saved = queue.flush()
  assert.equal(getPendingDevelopmentAutosave('burst'), saved)
  assert.equal(queue.isSaving(), true)
  release()
  const result = await saved
  assert.equal(await first, result)
  assert.deepEqual(writes, [{ notes: 'a' }, { notes: 'a'.repeat(16) }])
  assert.equal(result.revision, 2)
  assert.deepEqual(receipts, [result], 'Only the newest durable snapshot receives completion')
  assert.equal(getPendingDevelopmentAutosave('burst'), null)
  assert.equal(queue.isSaving(), false)
})

test('a failed superseded write cannot lose newer input or publish an old failure', async () => {
  let reject
  const gate = new Promise((_resolve, fail) => { reject = fail })
  const failures = [], writes = []
  const queue = createDevelopmentAutosaveQueue(async input => {
    writes.push(input)
    if (writes.length === 1) await gate
    return input
  }, { onError: failure => failures.push(failure) })
  const initial = queue.enqueue({ notes: 'old' })
  await Promise.resolve()
  queue.enqueue({ notes: 'new' })
  reject(new Error('Superseded write failed'))
  assert.deepEqual(await initial, { notes: 'new' })
  assert.deepEqual(failures, [])
})

test('the newest failed write stays retryable and never reports a durable receipt', async () => {
  const failures = [], receipts = []
  let fail = true
  const queue = createDevelopmentAutosaveQueue(async input => {
    if (fail) throw new Error('Disk unavailable')
    return input
  }, { onSaved: saved => receipts.push(saved), onError: failure => failures.push(failure.message) })
  await assert.rejects(queue.enqueue({ notes: 'kept visible' }), /Disk unavailable/)
  assert.equal(queue.isSaving(), false)
  assert.deepEqual(receipts, [])
  assert.deepEqual(failures, ['Disk unavailable'])
  fail = false
  assert.deepEqual(await queue.enqueue({ notes: 'kept visible' }), { notes: 'kept visible' })
  assert.equal(receipts.length, 1)
})

test('pending work outlives the UI but rejects a revoked captured authority', async () => {
  let release
  const gate = new Promise(resolve => { release = resolve })
  let authorised = true
  const writes = []
  const queue = createDevelopmentAutosaveQueue(async input => {
    if (writes.length) assert.ok(authorised, 'Captured authority changed')
    writes.push(input)
    if (writes.length === 1) await gate
    return input
  }, { scope: 'old-player' })
  const result = queue.enqueue({ playerId: 'one', notes: 'first' })
  await Promise.resolve()
  queue.enqueue({ playerId: 'one', notes: 'latest' })
  const hydrationWait = getPendingDevelopmentAutosave('old-player')
  authorised = false
  release()
  await assert.rejects(result, /Captured authority changed/)
  await assert.rejects(hydrationWait, /Captured authority changed/)
  assert.deepEqual(writes, [{ playerId: 'one', notes: 'first' }])
  assert.equal(getPendingDevelopmentAutosave('old-player'), null)
})

test('a transient storage timeout retries once and only reports the confirmed draft', async () => {
  let calls = 0, retries = 0
  const saved = []
  const queue = createDevelopmentAutosaveQueue(async input => {
    if (!calls++) throw Object.assign(new Error('busy'), { code: 'offline_storage_timeout' })
    return input
  }, { onRetry: () => retries++, onSaved: value => saved.push(value) })
  await queue.enqueue({ notes: 'keep' })
  assert.deepEqual(saved, [{ notes: 'keep' }])
  assert.equal(retries, 1)
  assert.equal(calls, 2)
})

test('persistent storage timeout stops, and cancellation prevents an automatic retry', async () => {
  for (const cancelling of [false, true]) {
    let calls = 0
    const queue = createDevelopmentAutosaveQueue(async () => {
      calls++
      throw Object.assign(new Error('busy'), { code: 'offline_storage_timeout' })
    }, { canRetry: () => !cancelling })
    await assert.rejects(queue.enqueue({ notes: 'keep visible' }), /busy/)
    assert.equal(calls, cancelling ? 1 : 2)
    assert.equal(queue.isSaving(), false)
  }
})

test('first edit saves immediately, manual Save flushes the newest batched edits', async () => {
  const writes = []
  const queue = createDevelopmentAutosaveQueue(async input => { writes.push(input); return input }, { batchMs: 60000 })
  await queue.enqueue('first')
  queue.enqueue('intermediate')
  queue.enqueue('latest')
  assert.equal(await queue.flush(), 'latest')
  assert.deepEqual(writes, ['first', 'latest'])
})

test('expired draft wait cannot write after cancellation or bypass another storage operation', async () => {
  const { withCoachOfflineStorageLock } = await import('../apps/coach-mobile/src/coachOfflineStorageBudget.js')
  let release
  const gate = new Promise(resolve => { release = resolve })
  const events = []
  const held = withCoachOfflineStorageLock(() => gate)
  await assert.rejects(withCoachOfflineStorageLock(() => events.push('stale'), 15), { code: 'offline_storage_timeout' })
  const retry = withCoachOfflineStorageLock(() => events.push('latest'), 1000)
  assert.deepEqual(events, [])
  release()
  await Promise.all([held, retry])
  assert.deepEqual(events, ['latest'])
})
