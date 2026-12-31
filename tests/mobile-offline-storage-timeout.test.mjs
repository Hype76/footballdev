import assert from 'node:assert/strict'
import test from 'node:test'
import { xchacha20poly1305 } from '../apps/coach-mobile/node_modules/@noble/ciphers/chacha.js'
import { openCoachArchive, sealCoachArchive } from '../apps/coach-mobile/src/coachArchiveCrypto.js'
import { base64ToBytes, bytesToBase64, createEncryptedOfflineStore } from '../apps/mobile-core/src/offlineStorageCore.js'
import { developmentSaveStatus } from '../apps/mobile-core/src/developmentSaveStatusCore.js'

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
function harness(ref, options = {}) {
  const values = new Map(), keys = new Map()
  const blockers = new Map(), calls = []
  let transformNextSeal
  let writeGate = null, readGate = null, pendingWrites = 0, maximumWrites = 0, mutations = 0
  async function nativeStep(stage) {
    calls.push(stage)
    const blocked = blockers.get(stage)
    if (!blocked) return
    if (blocked.skip > 0) { blocked.skip--; return }
    blockers.delete(stage)
    await blocked.gate.promise
  }
  const storage = {
    async getItem(key) { await nativeStep(key.endsWith('.active') ? 'pointer_read' : 'generation_read'); if (readGate) await readGate.promise; return values.get(key) || null },
    async setItem(key, value) {
      pendingWrites++; maximumWrites = Math.max(maximumWrites, pendingWrites)
      try { await nativeStep(key.endsWith('.active') ? 'pointer_write' : 'generation_write'); if (writeGate) await writeGate.promise; mutations++; values.set(key, value) } finally { pendingWrites-- }
    },
    async removeItem(key) { await nativeStep(key.endsWith('.active') ? 'pointer_remove' : 'generation_remove'); mutations++; values.delete(key) },
  }
  // A reversible encoding adapter isolates transaction ordering from encryption;
  // the existing real-cipher suites verify authentication and ciphertext privacy.
  const cryptoProvider = {
    async randomBytes(length) { await nativeStep('crypto_random'); return new Uint8Array(length).fill(1) },
    async seal({ plaintext }) {
      await nativeStep('crypto_encrypt')
      const transform = transformNextSeal
      transformNextSeal = undefined
      return new TextEncoder().encode(transform ? transform(plaintext) : plaintext)
    },
    async open({ ciphertext }) { await nativeStep('crypto_decrypt'); return new TextDecoder().decode(ciphertext) },
  }
  const create = () => createEncryptedOfflineStore({ appRole: 'coach', environment: 'test', projectRef: ref, storage,
    operationTimeoutMs: 30, cryptoProvider, keyStore: {
      async getItemAsync(key) { await nativeStep('key_read'); return keys.get(key) || null },
      async setItemAsync(key, value) { await nativeStep('key_write'); mutations++; keys.set(key, value) },
      async deleteItemAsync(key) { await nativeStep('key_remove'); mutations++; keys.delete(key) },
    }, ...options })
  const store = create()
  store.activate('coach')
  return { store, values, keys, calls, restart: create,
    blockNext(stage, skip = 0) { const gate = deferred(); blockers.set(stage, { gate, skip }); return gate },
    blockWrite() { writeGate = deferred(); return writeGate }, blockRead() { readGate = deferred(); return readGate },
    release() { readGate?.resolve(); writeGate?.resolve(); readGate = null; writeGate = null }, maximumWrites: () => maximumWrites,
    mutations: () => mutations, replaceNextPlaintext(transform) { transformNextSeal = transform } }
}

test('encrypted storage reads existing base64 envelopes and rejects malformed alphabet and padding', () => {
  const input = Uint8Array.from({ length: 24577 }, (_, index) => (index * 43) % 256)
  for (const size of [1, 2, 3, 24, 32, 3071, 3072, 3073, 12289, 24577]) {
    const bytes = input.subarray(0, size)
    const encoded = Buffer.from(bytes).toString('base64')
    assert.equal(bytesToBase64(bytes), encoded)
    assert.deepEqual(base64ToBytes(encoded), bytes)
  }
  for (const bad of ['', 'abc', 'a===', '=bad', 'ab=c', 'ab\n=', 'ab?=', 'Z✓==']) {
    assert.throws(() => base64ToBytes(bad), { code: 'offline_storage_corrupt' })
  }
})

test('large Coach archives remain byte-compatible across updates and yield while opening and sealing', async () => {
  const textEncoder = new TextEncoder()
  const aad = 'coach|scoped archive|live'
  const key = Uint8Array.from({ length: 32 }, (_, index) => index + 1)
  const nonce = new Uint8Array(24).fill(15)
  const plaintext = `${'a'.repeat(131_071)}🌱${'é漢'.repeat(61_000)}`
  const reference = () => xchacha20poly1305(key, nonce, textEncoder.encode(aad))
  const existing = reference().encrypt(textEncoder.encode(plaintext))
  let yields = 0
  const checkAndYield = async () => { yields++; await new Promise(resolve => setImmediate(resolve)) }
  const options = { aad, key, nonce, checkAndYield }

  assert.equal(await openCoachArchive({ ...options, ciphertext: existing }), plaintext)
  const openYields = yields
  assert.ok(openYields >= 4)
  const saved = await sealCoachArchive({ ...options, plaintext })
  assert.deepEqual(saved, existing)
  assert.equal(new TextDecoder().decode(reference().decrypt(saved)), plaintext)
  assert.ok(yields > openYields)

  for (const size of [32_767, 32_768, 32_769, 65_535, 65_536, 65_537]) {
    const sample = 'a'.repeat(size)
    const ciphertext = reference().encrypt(textEncoder.encode(sample))
    assert.equal(await openCoachArchive({ ...options, ciphertext }), sample)
    assert.deepEqual(await sealCoachArchive({ ...options, plaintext: sample }), ciphertext)
  }

  const changed = existing.slice()
  changed[131_100] ^= 1
  yields = 0
  await assert.rejects(openCoachArchive({ ...options, ciphertext: changed }), /invalid tag/)
  assert.equal(yields * 2, openYields, 'An invalid archive stops after authentication')
  await assert.rejects(openCoachArchive({ ...options, aad: 'other account', ciphertext: existing }), /invalid tag/)
  await assert.rejects(openCoachArchive({ ...options, ciphertext: existing.subarray(0, -1) }), /invalid tag/)
  const firstSlice = deferred(), continueOpen = deferred()
  let completed = false
  const opening = openCoachArchive({ ...options, ciphertext: existing, checkAndYield: () => {
    firstSlice.resolve()
    return continueOpen.promise
  } }).then(value => { completed = true; return value })
  await firstSlice.promise
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(completed, false, 'Deferred work leaves the event loop free before returning plaintext')
  continueOpen.resolve()
  assert.equal(await opening, plaintext)
  const checkCancelled = () => { throw Object.assign(new Error('Scope invalidated'), { code: 'offline_scope_invalidated' }) }
  await assert.rejects(openCoachArchive({ ...options, checkAndYield: checkCancelled, ciphertext: existing }), { code: 'offline_scope_invalidated' })
})

test('large ciphertext encoding yields before writing and produces the existing envelope format', async () => {
  const entered = deferred()
  const continueEncoding = deferred()
  let batches = 0
  const f = harness('batchedencoding', { operationTimeoutMs: 5000, yieldDuringLargeWork: async () => {
    if (++batches === 2) { entered.resolve(); await continueEncoding.promise }
  } })
  await f.store.write('coach', { score: 4 })
  const before = f.mutations()
  const pending = f.store.write('coach', { score: 5, detail: 'é'.repeat(900_000) })
  await entered.promise
  assert.equal(f.mutations(), before)
  assert.equal((await f.store.readSnapshot('coach', doc => doc.score)).document, 4)
  continueEncoding.resolve()
  const saved = await pending
  assert.equal(saved.score, 5)
  assert.ok(batches >= 3)
  const generation = [...f.values.entries()].find(([key]) => /\.g\.[ab]$/.test(key))
  assert.equal(JSON.parse(generation[1]).ciphertext, Buffer.from(JSON.stringify(saved)).toString('base64'))
  assert.deepEqual((await f.restart().read('coach')).document, saved)
})

test('storage invalidation during a large encoding yield cancels it before writing a generation', async () => {
  const entered = deferred()
  const continueEncoding = deferred()
  let yields = 0
  const f = harness('invalidatedencoding', { operationTimeoutMs: 5000, yieldDuringLargeWork: () => {
    if (++yields !== 2) return
    entered.resolve()
    return continueEncoding.promise
  } })
  await f.store.write('coach', { score: 4 })
  const before = f.mutations()
  const pending = f.store.write('coach', { score: 5, detail: 'x'.repeat(900_000) })
  await entered.promise
  f.store.invalidate()
  continueEncoding.resolve()
  await assert.rejects(pending, { code: 'offline_scope_invalidated' })
  assert.equal(f.mutations(), before)
})

test('verified records return independent copies and reject different write-readback content', async () => {
  const f = harness('verifiedreadback')
  const saved = await f.store.write('coach', { values: { score: 4 } })
  saved.values.score = 9
  const read = await f.store.read('coach')
  assert.equal(read.document.values.score, 4)
  read.document.values.score = 11
  assert.equal((await f.store.read('coach')).document.values.score, 4)
  f.replaceNextPlaintext(value => {
    const different = JSON.parse(value)
    different.values.score = 15
    return JSON.stringify(different)
  })
  await assert.rejects(f.store.write('coach', { values: { score: 5 } }), { code: 'offline_storage_readback_failed' })
  assert.equal((await f.store.read('coach')).document.values.score, 4)
  await f.store.update('coach', doc => ({ ...doc, values: { score: 6 } }))
  assert.equal((await f.store.read('coach')).document.values.score, 6)
})

test('stalled native save releases callers without claiming success or overlapping later writes', async () => {
  const f = harness('assessmenttimeoutwrite')
  await f.store.write('coach', { values: { score: 4 } })
  const shown = f.store.peekSnapshot('coach', doc => doc.values)
  shown.score = 20
  assert.equal(f.store.peekSnapshot('other-coach', doc => doc.values), undefined)
  f.blockWrite()
  const first = f.store.update('coach', doc => ({ ...doc, values: { score: 5 } }))
  const second = f.store.update('coach', doc => ({ ...doc, values: { score: 6 } }))
  const results = await Promise.allSettled([first, second])
  assert.ok(results.every(result => result.status === 'rejected' && result.reason.code === 'offline_storage_timeout'))
  assert.equal(results[0].reason.storageStage, 'generation_write')
  assert.equal(results[1].reason.storageStage, 'queued')
  assert.equal(results[1].reason.storageBlockedStage, 'generation_write')
  assert.match(developmentSaveStatus({ ready: true, saving: 0, unsaved: true, error: results[0].reason.message }), /not been saved/)
  assert.equal((await f.store.readSnapshot('coach')).document.values.score, 4, 'Visible snapshot only exposes the last confirmed commit')
  assert.equal(f.store.peekSnapshot('coach', doc => doc.values.score), 4)
  assert.equal(f.maximumWrites(), 1, 'Retry must retain serialization while the native write remains pending')
  f.release()
  const saved = await f.store.read('coach')
  assert.equal(saved.document.values.score, 4, 'Expired transactions must not activate unconfirmed or queued stale writes')
  assert.equal(f.maximumWrites(), 1)
  await f.store.update('coach', doc => ({ ...doc, values: { score: 7 } }))
  assert.equal((await f.store.read('coach')).document.values.score, 7)
})

for (const stage of ['pointer_read', 'key_read', 'generation_read', 'crypto_decrypt', 'crypto_random', 'crypto_encrypt']) {
  test(`retry recovers from permanently stalled ${stage} without releasing its original response`, async () => {
    const f = harness(`recover${stage.replaceAll('_', '')}`)
    await f.store.write('coach', { values: { score: 4 }, notes: 'Private assessment marker' })
    const store = f.restart()
    const held = f.blockNext(stage)
    const before = [...f.values.entries()]
    let failure
    await assert.rejects(store.update('coach', doc => ({ ...doc, values: { score: 5 } })), error => {
      failure = error
      return error.code === 'offline_storage_timeout' && error.storageStage === stage
    })
    assert.equal(failure.storageOperation, 'update')
    assert.match(failure.message, /Step: [A-Z]/)
    assert.equal(failure.message.includes(stage), false, 'Internal stage names stay out of app copy')
    assert.equal(JSON.stringify(failure).includes('Private assessment marker'), false)
    assert.equal(JSON.stringify(failure).includes('fp.mobile'), false)
    assert.deepEqual([...f.values.entries()], before, 'A timeout must not be treated as ciphertext corruption or delete the retained record')
    await store.update('coach', doc => ({ ...doc, values: { score: 7 } }))
    assert.equal((await store.read('coach')).document.values.score, 7)
    const writes = f.mutations()
    held.resolve()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(f.mutations(), writes, 'Late original response must never resume a stale transaction into writes')
    assert.equal((await store.read('coach')).document.values.score, 7)
  })
}

test('stalled encrypted generation readback releases safely and cannot activate stale ciphertext later', async () => {
  const f = harness('readbacktimeout')
  await f.store.write('coach', { values: { score: 4 } })
  const held = f.blockNext('generation_read', 1)
  await assert.rejects(f.store.update('coach', doc => ({ ...doc, values: { score: 5 } })), error => error.storageStage === 'generation_read')
  assert.equal((await f.store.read('coach')).document.values.score, 4)
  await f.store.update('coach', doc => ({ ...doc, values: { score: 7 } }))
  const writes = f.mutations()
  held.resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.mutations(), writes)
  assert.equal((await f.store.read('coach')).document.values.score, 7)
})

test('a stalled new key readback retains the written key and a retry verifies it without key replacement', async () => {
  const f = harness('keyreadbacktimeout')
  const held = f.blockNext('key_read', 1)
  await assert.rejects(f.store.write('coach', { values: { score: 5 } }), error => error.storageStage === 'key_read')
  const originalKey = [...f.keys.entries()]
  assert.equal(originalKey.length, 1)
  assert.equal(f.values.size, 0)
  await f.store.write('coach', { values: { score: 7 } })
  assert.deepEqual([...f.keys.entries()], originalKey)
  const writes = f.mutations()
  held.resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.mutations(), writes)
  assert.equal((await f.store.read('coach')).document.values.score, 7)
})

test('explicit clear still finishes all ciphertext and key removal after its caller times out', async () => {
  const f = harness('cleartimeout')
  await f.store.write('coach', { values: { score: 4 } })
  const held = f.blockNext('pointer_remove')
  await assert.rejects(f.store.clear(), error => error.storageStage === 'pointer_remove')
  assert.equal((await f.store.readSnapshot('coach')).document, null)
  held.resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.values.size, 0)
  assert.equal(f.keys.size, 0)
  assert.equal((await f.store.read('coach')).document, null)
})

for (const stage of ['key_write', 'generation_write', 'pointer_write']) {
  test(`uncertain ${stage} stays serialized and expired queued updates never run`, async () => {
    const f = harness(`uncertain${stage.replaceAll('_', '')}`)
    if (stage !== 'key_write') await f.store.write('coach', { values: { score: 4 } })
    const held = f.blockNext(stage)
    let queuedUpdaterCalls = 0
    const first = f.store.write('coach', { values: { score: 5 } })
    const queued = f.store.update('coach', doc => { queuedUpdaterCalls++; return { ...doc, values: { score: 6 } } })
    const results = await Promise.allSettled([first, queued])
    assert.ok(results.every(result => result.status === 'rejected'))
    assert.equal(results[0].reason.storageStage, stage)
    assert.equal(results[1].reason.storageStage, 'queued')
    assert.equal(results[1].reason.storageBlockedStage, stage)
    assert.match(results[1].reason.message, /Waiting for an earlier save/)
    assert.equal(queuedUpdaterCalls, 0)
    const nativeCalls = f.calls.length
    await assert.rejects(f.store.read('coach'), error => error.storageStage === 'queued')
    assert.equal(f.calls.length, nativeCalls, 'No later native operation starts while the uncertain mutation is pending')
    const mutationsBeforeCompletion = f.mutations()
    held.resolve()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(f.mutations(), mutationsBeforeCompletion + 1, 'Only the already dispatched mutation may finish late')
    assert.equal(queuedUpdaterCalls, 0)
    await f.store.write('coach', { values: { score: 7 } })
    assert.equal((await f.store.read('coach')).document.values.score, 7)
    assert.equal(f.maximumWrites(), 1)
  })
}

test('clear supersedes a timed-out native mutation and removes its late ciphertext before new account work', async () => {
  const f = harness('clearlatemutation')
  await f.store.write('coach', { values: { score: 4 } })
  const held = f.blockNext('generation_write')
  await assert.rejects(f.store.write('coach', { values: { score: 5 } }), error => error.storageStage === 'generation_write')
  await assert.rejects(f.store.clear(), error => error.storageStage === 'queued')
  f.store.activate('new-coach')
  held.resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.values.size, 0)
  assert.equal(f.keys.size, 0)
  await f.store.write('new-coach', { values: { score: 9 } })
  assert.equal((await f.store.read('new-coach')).document.values.score, 9)
  assert.equal((await f.store.read('coach')).document, null)
})

test('stalled read is bounded and a later account switch rejects the old pending save', async () => {
  const f = harness('assessmenttimeoutscope')
  await f.store.write('coach', { values: { score: 4 } })
  f.blockRead()
  const pending = f.store.update('coach', doc => ({ ...doc, values: { score: 5 } }))
  await assert.rejects(pending, error => error.code === 'offline_storage_timeout')
  f.store.activate('other-coach')
  f.release()
  await new Promise(resolve => setImmediate(resolve))
  const result = await f.store.read('other-coach')
  assert.equal(result.document, null)
  assert.equal(f.values.size, 0, 'Old account ciphertext must not survive the new scope')
})

test('scoped snapshots select before copying and preserve account boundaries', async () => {
  const { store, restart } = harness('offlinesnapshotselector')
  await store.write('coach', { values: { home: { score: 4 }, otherTeam: Array.from({ length: 200 }, () => 'history') } })
  const select = document => document.values.home
  const selected = await store.readSnapshot('coach', select)
  assert.deepEqual(selected.document, { score: 4 })
  selected.document.score = 99
  assert.equal((await store.readSnapshot('coach', select)).document.score, 4)
  assert.equal((await store.readSnapshot('other-coach', select)).document, null)
  const cold = restart()
  cold.activate('coach')
  assert.deepEqual((await cold.readSnapshot('coach', select)).document, { score: 4 })
})

test('an assessment can bound a stalled read independently of the longer archive timeout', async () => {
  const f = harness('draftdeadline', { operationTimeoutMs: 60000 })
  await f.store.write('coach', { notes: 'old' })
  const store = f.restart()
  const held = f.blockNext('pointer_read')
  await assert.rejects(store.update('coach', () => ({ notes: 'expired' }), { updateTimeoutMs: 30 }),
    { code: 'offline_storage_timeout', storageStage: 'pointer_read' })
  await store.update('coach', doc => ({ ...doc, notes: 'latest' }))
  held.resolve()
  assert.equal((await store.read('coach')).document.notes, 'latest')
})
