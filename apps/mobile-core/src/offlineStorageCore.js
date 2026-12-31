export const MOBILE_OFFLINE_STORAGE_SCHEMA_VERSION = 1
export const MOBILE_OFFLINE_KEY_BYTES = 32
export const MOBILE_OFFLINE_NONCE_BYTES = 24

const GENERATIONS = ['a', 'b']
const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
// Keep Base64 padding in the final batch by starting batches on three-byte boundaries.
const BASE64_WRITE_BATCH_BYTES = 768 * 1024
const BASE64_READ_BATCH_CHARS = 128 * 1024
const CRYPTO_WORK_SLICE_MS = 8
const BASE64_CODE = Uint8Array.from(BASE64_ALPHABET, char => char.charCodeAt(0))
const BASE64_VALUE = new Uint8Array(128)
for (let index = 0; index < BASE64_ALPHABET.length; index++) {
  BASE64_VALUE[BASE64_ALPHABET.charCodeAt(index)] = index
}
const queues = new Map()
const runningTransactions = new Map()
const scopes = new WeakMap()
const STORAGE_STEP_LABELS = {
  queued: 'Waiting for an earlier save', preparing: 'Preparing saved work',
  pointer_read: 'Reading saved work', generation_read: 'Reading saved work', key_read: 'Preparing a secure save',
  crypto_random: 'Preparing a secure save', crypto_encrypt: 'Preparing a secure save', crypto_decrypt: 'Opening saved work',
  ciphertext_encode: 'Preparing a secure save',
  key_write: 'Preparing a secure save', generation_write: 'Writing saved work', pointer_write: 'Writing saved work',
  pointer_remove: 'Clearing saved work', generation_remove: 'Clearing saved work', key_remove: 'Clearing saved work',
}

function normalize(value) {
  return String(value ?? '').trim()
}

function offlineError(code) {
  const error = new Error(code)
  error.code = code
  return error
}

export function bytesToBase64(bytes) {
  const blockSize = 3_072
  const fullLength = bytes.length - bytes.length % 3
  const codes = new Uint8Array(Math.min(blockSize, fullLength) / 3 * 4)
  const chunks = []
  for (let offset = 0; offset < fullLength; offset += blockSize) {
    const end = Math.min(offset + blockSize, fullLength)
    let at = 0
    for (let index = offset; index < end; index += 3) {
      const packed = (bytes[index] << 16) | (bytes[index + 1] << 8) | bytes[index + 2]
      codes[at++] = BASE64_CODE[(packed >> 18) & 63]
      codes[at++] = BASE64_CODE[(packed >> 12) & 63]
      codes[at++] = BASE64_CODE[(packed >> 6) & 63]
      codes[at++] = BASE64_CODE[packed & 63]
    }
    // Apply consumes the typed array directly. Spread builds an intermediate argument list.
    chunks.push(String.fromCharCode.apply(null, codes.subarray(0, at)))
  }
  const remaining = bytes.length - fullLength
  if (remaining) {
    const packed = (bytes[fullLength] << 16) | ((bytes[fullLength + 1] || 0) << 8)
    chunks.push(BASE64_ALPHABET[(packed >> 18) & 63] + BASE64_ALPHABET[(packed >> 12) & 63]
      + (remaining === 2 ? BASE64_ALPHABET[(packed >> 6) & 63] : '=') + '=')
  }
  return chunks.join('')
}

function prepareBase64Decode(value) {
  const input = normalize(value)
  if (!input || input.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(input)) {
    throw offlineError('offline_storage_corrupt')
  }

  // Padding is verified once and its lookup value is zero.
  const padding = input.endsWith('==') ? 2 : input.endsWith('=') ? 1 : 0
  if (input.slice(0, input.length - padding).includes('=')) throw offlineError('offline_storage_corrupt')
  return { input, output: new Uint8Array(input.length / 4 * 3 - padding) }
}

function decodeBase64Into(input, output, start, end) {
  let offset = start / 4 * 3
  for (let index = start; index < end; index += 4) {
    const a = BASE64_VALUE[input.charCodeAt(index)]
    const b = BASE64_VALUE[input.charCodeAt(index + 1)]
    const c = BASE64_VALUE[input.charCodeAt(index + 2)]
    const d = BASE64_VALUE[input.charCodeAt(index + 3)]
    const packed = (a << 18) | (b << 12) | (c << 6) | d
    output[offset++] = (packed >> 16) & 255
    if (offset < output.length) output[offset++] = (packed >> 8) & 255
    if (offset < output.length) output[offset++] = packed & 255
  }
}

export function base64ToBytes(value) {
  const { input, output } = prepareBase64Decode(value)
  decodeBase64Into(input, output, 0, input.length)
  return output
}

function parseJson(value) {
  try {
    return value ? JSON.parse(value) : null
  } catch {
    return null
  }
}

function enqueue(namespace, operation, timeoutMs, { kind, mustComplete = false }) {
  let timeoutError, timer, rejectCancellation
  const cancellation = new Promise((_, reject) => { rejectCancellation = reject })
  // A queued timeout may happen before a native wait subscribes to cancellation.
  cancellation.catch(() => {})
  const transaction = {
    stage: 'queued', mutating: false, guard: null,
    check() {
      if (timeoutError && !mustComplete) throw timeoutError
      this.guard?.()
    },
    async wait(stage, callback, mutating = false) {
      this.check()
      this.stage = stage
      this.mutating = mutating
      const pending = Promise.resolve().then(() => { this.check(); return callback() })
      try {
        // Only abandon read-only native waits. A dispatched mutation retains the
        // queue until it settles, even after its caller's deadline has expired.
        const result = await (mutating || mustComplete ? pending : Promise.race([pending, cancellation]))
        this.check()
        return result
      } finally { this.mutating = false }
    },
  }
  const previous = queues.get(namespace) || Promise.resolve()
  const current = previous.catch(() => {}).then(async () => {
    transaction.check()
    runningTransactions.set(namespace, transaction)
    try { return await operation(transaction) }
    finally { if (runningTransactions.get(namespace) === transaction) runningTransactions.delete(namespace) }
  })
  // A settled queue must not retain the last decrypted result for this record.
  const tail = current.then(() => undefined, () => undefined)
  queues.set(namespace, tail)
  void tail.then(() => {
    if (queues.get(namespace) === tail) queues.delete(namespace)
  })
  return Promise.race([current, new Promise((_, reject) => {
    timer = setTimeout(() => {
      timeoutError = offlineError('offline_storage_timeout')
      timeoutError.storageOperation = kind
      timeoutError.storageStage = transaction.stage
      if (transaction.stage === 'queued') timeoutError.storageBlockedStage = runningTransactions.get(namespace)?.stage || 'queued'
      timeoutError.message = `Phone storage is taking too long. Keep your entries open and retry saving. Do not clear app data. Step: ${STORAGE_STEP_LABELS[transaction.stage] || 'Saving work on this phone'}.`
      if (!transaction.mutating && !mustComplete) rejectCancellation(timeoutError)
      reject(timeoutError)
    }, timeoutMs)
  })]).finally(() => clearTimeout(timer))
}

function parsePointer(rawValue) {
  if (!rawValue) return { active: '', previous: '', valid: true }
  const pointer = parseJson(rawValue)
  const valid = pointer?.schemaVersion === MOBILE_OFFLINE_STORAGE_SCHEMA_VERSION
    && GENERATIONS.includes(pointer.active)
    && (!pointer.previous || GENERATIONS.includes(pointer.previous))
    && pointer.active !== pointer.previous
  return valid
    ? { active: pointer.active, previous: pointer.previous || '', valid: true,
      revision: typeof pointer.revision === 'string' && /^[A-Za-z0-9+/]{32}$/.test(pointer.revision) ? pointer.revision : '' }
    : { active: '', previous: '', valid: false }
}

export function deriveOfflineStorageNamespace({ appRole, environment, projectRef }) {
  const app = normalize(appRole).toLowerCase()
  const environmentName = normalize(environment).toLowerCase()
  const ref = normalize(projectRef).toLowerCase()
  if (!['coach', 'parent'].includes(app)) throw offlineError('offline_storage_app_mismatch')
  if (!['test', 'live'].includes(environmentName)) throw offlineError('offline_storage_environment_mismatch')
  if (!/^[a-z0-9]+$/.test(ref)) throw offlineError('offline_storage_project_mismatch')
  return `fp.mobile.offline.v${MOBILE_OFFLINE_STORAGE_SCHEMA_VERSION}.${app}.${environmentName}.${ref}`
}

export function createEncryptedOfflineStore({
  appRole,
  cryptoProvider,
  environment,
  keyStore,
  keyStoreOptions = {},
  projectRef,
  storage,
  operationTimeoutMs = 8000,
  namespaceSuffix = '',
  preserveOnFailure = false,
  trackRevision = false,
  observeDecrypt = operation => operation(),
  yieldDuringLargeWork,
}) {
  if (namespaceSuffix && (!['coach', 'parent'].includes(appRole) || !new RegExp(`^${appRole}2\\.[A-Za-z0-9_-]{1,180}$`).test(namespaceSuffix))) throw offlineError('offline_storage_namespace_invalid')
  const namespace = deriveOfflineStorageNamespace({ appRole, environment, projectRef }) + (namespaceSuffix ? `.${namespaceSuffix}` : '')
  const aad = `${namespace}.authenticated-envelope`
  const keyName = `${namespace}.key`
  const pointerName = `${namespace}.active`
  const verifiedGenerations = new Map()
  let snapshot = null
  const copy = value => value == null ? value : JSON.parse(JSON.stringify(value))
  const timeoutMs = Number.isFinite(operationTimeoutMs) && operationTimeoutMs > 0 ? operationTimeoutMs : 8000
  const transact = (kind, operation, mustComplete = false) => enqueue(namespace, operation, timeoutMs, { kind, mustComplete })

  function remember(result, userScope, epoch) {
    checkScope(userScope, epoch)
    snapshot = result.document ? { document: copy(result.document), userScope: normalize(userScope), epoch } : null
    return result
  }

  if (!storage?.getItem || !storage?.setItem || !storage?.removeItem) throw offlineError('offline_storage_unavailable')
  if (!keyStore?.getItemAsync || !keyStore?.setItemAsync || !keyStore?.deleteItemAsync) throw offlineError('offline_key_store_unavailable')
  if (!cryptoProvider?.randomBytes || !cryptoProvider?.seal || !cryptoProvider?.open) throw offlineError('offline_crypto_unavailable')

  function generationName(generation) {
    return `${namespace}.g.${generation}`
  }

  function yieldForLargeValue(length, transaction, stage) {
    if (yieldDuringLargeWork && length > BASE64_WRITE_BATCH_BYTES) {
      return transaction.wait(stage, yieldDuringLargeWork)
    }
  }

  async function decodeCiphertext(ciphertext, transaction) {
    if (!yieldDuringLargeWork || typeof ciphertext !== 'string' || ciphertext.length <= BASE64_READ_BATCH_CHARS) return base64ToBytes(ciphertext)
    const { input, output } = prepareBase64Decode(ciphertext)
    for (let start = 0; start < input.length; start += BASE64_READ_BATCH_CHARS) {
      await transaction.wait('generation_read', yieldDuringLargeWork)
      decodeBase64Into(input, output, start, Math.min(start + BASE64_READ_BATCH_CHARS, input.length))
    }
    return output
  }

  function cryptoYield(transaction) {
    if (!yieldDuringLargeWork) return undefined
    const now = () => globalThis.performance?.now() ?? Date.now()
    let nextYieldAt = 0
    return async () => {
      if (now() >= nextYieldAt) {
        await yieldDuringLargeWork()
        nextYieldAt = now() + CRYPTO_WORK_SLICE_MS
      }
      transaction.check()
    }
  }

  function encodeCiphertext(ciphertext, transaction) {
    if (!yieldDuringLargeWork || ciphertext.length <= BASE64_WRITE_BATCH_BYTES) return bytesToBase64(ciphertext)
    return transaction.wait('ciphertext_encode', async () => {
      const batches = []
      for (let offset = 0; offset < ciphertext.length; offset += BASE64_WRITE_BATCH_BYTES) {
        await yieldDuringLargeWork()
        transaction.check()
        batches.push(bytesToBase64(ciphertext.subarray(offset, offset + BASE64_WRITE_BATCH_BYTES)))
      }
      return batches.join('')
    })
  }

  async function clearCiphertext(transaction) {
    snapshot = null
    verifiedGenerations.clear()
    await transaction.wait('pointer_remove', () => storage.removeItem(pointerName), true)
    for (const generation of GENERATIONS) await transaction.wait('generation_remove', () => storage.removeItem(generationName(generation)), true)
  }

  async function readKey(transaction) {
    const encoded = await transaction.wait('key_read', () => keyStore.getItemAsync(keyName, keyStoreOptions))
    if (!encoded) return null
    try {
      const key = base64ToBytes(encoded)
      return key.length === MOBILE_OFFLINE_KEY_BYTES ? key : null
    } catch {
      return null
    }
  }

  async function getOrCreateKey(transaction) {
    const existing = await readKey(transaction)
    if (existing) return existing
    const key = await transaction.wait('crypto_random', () => cryptoProvider.randomBytes(MOBILE_OFFLINE_KEY_BYTES))
    if (!(key instanceof Uint8Array) || key.length !== MOBILE_OFFLINE_KEY_BYTES) {
      throw offlineError('offline_crypto_unavailable')
    }
    await transaction.wait('key_write', () => keyStore.setItemAsync(keyName, bytesToBase64(key), keyStoreOptions), true)
    const verified = await readKey(transaction)
    if (!verified) throw offlineError('offline_key_readback_failed')
    return verified
  }

  function validateDocument(document, userScope) {
    return document
      && typeof document === 'object'
      && !Array.isArray(document)
      && document.schemaVersion === MOBILE_OFFLINE_STORAGE_SCHEMA_VERSION
      && document.appRole === normalize(appRole).toLowerCase()
      && document.environment === normalize(environment).toLowerCase()
      && document.projectRef === normalize(projectRef).toLowerCase()
      && normalize(document.userScope) === normalize(userScope)
  }

  async function readGeneration(generation, key, userScope, transaction, expectedPlaintext) {
    const raw = await transaction.wait('generation_read', () => storage.getItem(generationName(generation)))
    const cached = verifiedGenerations.get(generation)
    const keyFingerprint = bytesToBase64(key)
    const scope = normalize(userScope)
    const invalid = { document: null, status: 'corrupt', valid: false }
    // Native storage and the key must still match before reusing authenticated plaintext.
    if (cached && cached.raw === raw && cached.key === keyFingerprint && cached.scope === scope) {
      if (expectedPlaintext !== undefined && cached.plaintext !== expectedPlaintext) return invalid
      await yieldForLargeValue(cached.plaintext.length, transaction, 'generation_read')
      return { document: JSON.parse(cached.plaintext), status: 'ready', valid: true }
    }
    verifiedGenerations.delete(generation)
    await yieldForLargeValue(raw?.length, transaction, 'generation_read')
    const envelope = parseJson(raw)
    if (
      envelope?.schemaVersion !== MOBILE_OFFLINE_STORAGE_SCHEMA_VERSION
      || envelope?.generation !== generation
      || normalize(envelope?.algorithm) !== 'xchacha20-poly1305'
    ) {
      return { document: null, status: 'corrupt', valid: false }
    }

    try {
      const nonce = base64ToBytes(envelope.nonce)
      const ciphertext = await decodeCiphertext(envelope.ciphertext, transaction)
      if (nonce.length !== MOBILE_OFFLINE_NONCE_BYTES || ciphertext.length < 17) throw offlineError('offline_storage_corrupt')
      await yieldForLargeValue(ciphertext.length, transaction, 'crypto_decrypt')
      const plaintext = await transaction.wait('crypto_decrypt', () =>
        observeDecrypt(() => cryptoProvider.open({ aad, ciphertext, key, nonce, checkAndYield: cryptoYield(transaction) })))
      if (expectedPlaintext !== undefined && plaintext !== expectedPlaintext) return invalid
      await yieldForLargeValue(plaintext.length, transaction, 'generation_read')
      const document = JSON.parse(plaintext)
      if (!validateDocument(document, scope)) {
        return { document: null, status: 'scope_mismatch', valid: false }
      }
      verifiedGenerations.set(generation, { raw, key: keyFingerprint, scope, plaintext })
      return { document, status: 'ready', valid: true }
    } catch (error) {
      if (['offline_storage_timeout', 'offline_scope_invalidated'].includes(error.code)) throw error
      return { document: null, status: 'corrupt', valid: false }
    }
  }

  async function readInternal(userScope, transaction, { qualifyRevision = true } = {}) {
    const scope = normalize(userScope)
    if (!scope) return { document: null, status: 'missing' }
    const pointer = parsePointer(await transaction.wait('pointer_read', () => storage.getItem(pointerName)))
    if (!pointer.valid) {
      if (!preserveOnFailure) await clearCiphertext(transaction)
      return { document: null, status: 'corrupt' }
    }
    if (!pointer.active) return { document: null, status: 'missing' }
    const key = await readKey(transaction)
    if (!key) {
      if (!preserveOnFailure) await clearCiphertext(transaction)
      return { document: null, status: 'corrupt' }
    }

    const active = await readGeneration(pointer.active, key, scope, transaction)
    if (active.valid) {
      if (trackRevision && qualifyRevision && !pointer.previous && !pointer.revision) {
        const revision = bytesToBase64(await transaction.wait('crypto_random', () => cryptoProvider.randomBytes(MOBILE_OFFLINE_NONCE_BYTES)))
        await transaction.wait('pointer_write', () => storage.setItem(pointerName, JSON.stringify({
          active: pointer.active, previous: '', schemaVersion: MOBILE_OFFLINE_STORAGE_SCHEMA_VERSION, revision,
        })), true)
      }
      return active
    }
    if (active.status === 'scope_mismatch') {
      if (!preserveOnFailure) await clearCiphertext(transaction)
      return active
    }

    if (pointer.previous) {
      const previous = await readGeneration(pointer.previous, key, scope, transaction)
      if (previous.valid) {
        if (preserveOnFailure) return { document: null, status: 'recovery_required' }
        await transaction.wait('pointer_write', () => storage.setItem(pointerName, JSON.stringify({
          active: pointer.previous,
          previous: '',
          schemaVersion: MOBILE_OFFLINE_STORAGE_SCHEMA_VERSION,
        })), true)
        await transaction.wait('generation_remove', () => storage.removeItem(generationName(pointer.active)), true)
        return previous
      }
    }

    if (!preserveOnFailure) await clearCiphertext(transaction)
    return { document: null, status: 'corrupt' }
  }

  function scopeState() {
    if (!scopes.has(storage)) scopes.set(storage, new Map())
    const states = scopes.get(storage)
    if (!states.has(namespace)) states.set(namespace, { epoch: 0, userScope: '', blocked: false })
    return states.get(namespace)
  }

  function checkScope(userScope, epoch) {
    const state = scopeState()
    if (state.blocked || state.epoch !== epoch || (state.userScope && state.userScope !== normalize(userScope))) {
      throw offlineError('offline_scope_invalidated')
    }
  }

  async function writeInternal(userScope, value, epoch, transaction) {
    checkScope(userScope, epoch)
    const scope = normalize(userScope)
    const document = {
      ...value,
      appRole: normalize(appRole).toLowerCase(),
      environment: normalize(environment).toLowerCase(),
      projectRef: normalize(projectRef).toLowerCase(),
      schemaVersion: MOBILE_OFFLINE_STORAGE_SCHEMA_VERSION,
      userScope: scope,
    }
    if (!validateDocument(document, scope)) throw offlineError('offline_document_invalid')

    if (preserveOnFailure) {
      const existing = await readInternal(scope, transaction)
      if (!['ready', 'missing'].includes(existing.status)) throw offlineError('offline_storage_recovery_required')
    }
    const pointer = parsePointer(await transaction.wait('pointer_read', () => storage.getItem(pointerName)))
    if (!pointer.valid) throw offlineError('offline_storage_corrupt')
    const target = pointer.active === 'a' ? 'b' : 'a'
    const key = await getOrCreateKey(transaction)
    const nonce = await transaction.wait('crypto_random', () => cryptoProvider.randomBytes(MOBILE_OFFLINE_NONCE_BYTES))
    const plaintext = JSON.stringify(document)
    await yieldForLargeValue(plaintext.length, transaction, 'crypto_encrypt')
    const ciphertext = await transaction.wait('crypto_encrypt', () => cryptoProvider.seal({
      aad, key, nonce, plaintext, checkAndYield: cryptoYield(transaction),
    }))
    const encodedCiphertext = await encodeCiphertext(ciphertext, transaction)
    await yieldForLargeValue(encodedCiphertext.length, transaction, 'ciphertext_encode')
    const envelope = JSON.stringify({
      algorithm: 'xchacha20-poly1305',
      ciphertext: encodedCiphertext,
      generation: target,
      nonce: bytesToBase64(nonce),
      schemaVersion: MOBILE_OFFLINE_STORAGE_SCHEMA_VERSION,
    })

    await transaction.wait('generation_write', () => storage.setItem(generationName(target), envelope), true)
    const verified = await readGeneration(target, key, scope, transaction, plaintext)
    if (!verified.valid) {
      await transaction.wait('generation_remove', () => storage.removeItem(generationName(target)), true)
      throw offlineError('offline_storage_readback_failed')
    }

    checkScope(userScope, epoch)
    await transaction.wait('pointer_write', () => storage.setItem(pointerName, JSON.stringify({
      active: target,
      previous: pointer.active || '',
      schemaVersion: MOBILE_OFFLINE_STORAGE_SCHEMA_VERSION,
    })), true)
    const activated = await readInternal(scope, transaction, { qualifyRevision: false })
    if (!activated.document) throw offlineError('offline_storage_readback_failed')
    checkScope(userScope, epoch)
    await transaction.wait('pointer_write', () => storage.setItem(pointerName, JSON.stringify({
      active: target,
      previous: '',
      schemaVersion: MOBILE_OFFLINE_STORAGE_SCHEMA_VERSION,
      ...(trackRevision ? { revision: bytesToBase64(nonce) } : {}),
    })), true)
    if (pointer.active) {
      await transaction.wait('generation_remove', () => storage.removeItem(generationName(pointer.active)), true)
      verifiedGenerations.delete(pointer.active)
    }
    remember(activated, scope, epoch)
    return activated.document
  }

  return {
    // Stop all captured and queued operations without deleting recoverable data.
    invalidate() {
      const state = scopeState()
      state.epoch += 1
      state.blocked = true
      snapshot = null
      verifiedGenerations.clear()
    },
    // Capture before a live request so its delayed response cannot recreate
    // storage after sign-out, account replacement or an explicit local clear.
    captureScopeGuard(userScope) {
      const epoch = scopeState().epoch
      checkScope(userScope, epoch)
      return () => checkScope(userScope, epoch)
    },
    async readCommittedRevision(userScope) {
      if (!trackRevision) return null
      const epoch = scopeState().epoch
      checkScope(userScope, epoch)
      const pointer = parsePointer(await storage.getItem(pointerName))
      checkScope(userScope, epoch)
      return pointer.valid && !pointer.previous ? pointer.revision || null : null
    },
    activate(userScope) {
      const state = scopeState()
      const scope = normalize(userScope)
      if (!scope) throw offlineError('offline_profile_scope_mismatch')
      if (state.blocked || state.userScope !== scope) {
        snapshot = null
        verifiedGenerations.clear()
        state.epoch += 1
        state.userScope = scope
        state.blocked = false
      }
    },
    async update(userScope, updater, { updateTimeoutMs } = {}) {
      const epoch = scopeState().epoch
      const limit = updateTimeoutMs > 0 ? Math.min(timeoutMs, updateTimeoutMs) : timeoutMs
      return enqueue(namespace, async transaction => {
        transaction.guard = () => checkScope(userScope, epoch)
        transaction.check()
        const stored = await readInternal(userScope, transaction)
        if (preserveOnFailure && !['ready', 'missing'].includes(stored.status)) throw offlineError('offline_storage_recovery_required')
        const current = stored.document
        const next = await transaction.wait('preparing', () => updater(current))
        checkScope(userScope, epoch)
        if (!next || next === current) return current
        return writeInternal(userScope, next, epoch, transaction)
      }, limit, { kind: 'update' })
    },
    async clear() {
      const state = scopeState()
      state.epoch += 1
      state.blocked = true
      snapshot = null
      verifiedGenerations.clear()

      return transact('clear', async transaction => {
        await clearCiphertext(transaction)
        await transaction.wait('key_remove', () => keyStore.deleteItemAsync(keyName, keyStoreOptions), true)
      }, true)
    },

    // Metadata-only probe for an interrupted first migration. It never repairs or deletes data.
    async inspectArtifacts(userScope) {
      const epoch = scopeState().epoch
      return transact('inspect', async transaction => {
        transaction.guard = () => checkScope(userScope, epoch)
        const pointer = await transaction.wait('pointer_read', () => storage.getItem(pointerName))
        const first = await transaction.wait('generation_read', () => storage.getItem(generationName('a')))
        const second = await transaction.wait('generation_read', () => storage.getItem(generationName('b')))
        return { hasPointer: Boolean(pointer), hasGeneration: Boolean(first || second) }
      })
    },

    async inspect(userScope) {
      const epoch = scopeState().epoch
      return transact('inspect', async transaction => {
        const state = scopeState()
        transaction.guard = () => checkScope(userScope, epoch)
        const result = state.blocked || (state.userScope && state.userScope !== normalize(userScope))
          ? { document: null, status: 'scope_mismatch' } : await readInternal(userScope, transaction)
        return {
          appRole: normalize(appRole).toLowerCase(),
          environment: normalize(environment).toLowerCase(),
          hasDocument: Boolean(result.document),
          schemaVersion: MOBILE_OFFLINE_STORAGE_SCHEMA_VERSION,
          status: result.status,
        }
      })
    },

    async read(userScope) {
      const epoch = scopeState().epoch
      return transact('read', async transaction => {
        const state = scopeState()
        if (state.blocked || (state.userScope && state.userScope !== normalize(userScope))) {
          return { document: null, status: 'scope_mismatch' }
        }
        transaction.guard = () => checkScope(userScope, epoch)
        return remember(await readInternal(userScope, transaction), userScope, epoch)
      })
    },

    // Display the last committed snapshot without waiting for a background
    // write. Commands and reconciliation continue to use read/update above.
    peekSnapshot(userScope, select, { requireIdle = false } = {}) {
      if (requireIdle && queues.has(namespace)) return undefined
      const state = scopeState()
      if (state.blocked || snapshot?.epoch !== state.epoch || snapshot.userScope !== normalize(userScope)) return undefined
      return copy(select(snapshot.document))
    },

    async readSnapshot(userScope, select) {
      const state = scopeState()
      if (state.blocked || (state.userScope && state.userScope !== normalize(userScope))) return { document: null, status: 'scope_mismatch' }
      if (snapshot?.epoch === state.epoch && snapshot.userScope === normalize(userScope)) {
        return { document: copy(select ? select(snapshot.document) : snapshot.document), status: 'ready' }
      }
      const result = await this.read(userScope)
      return select && result.document ? { ...result, document: select(result.document) } : result
    },

    async write(userScope, value) {
      const epoch = scopeState().epoch
      return transact('write', transaction => {
        transaction.guard = () => checkScope(userScope, epoch)
        return writeInternal(userScope, value, epoch, transaction)
      })
    },
  }
}
