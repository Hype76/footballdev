const tokenPattern = /^[a-f0-9]{64}$/

export function createCoachFormationDraftStore({ index, createRecord, digest, registry, registryPrefix }) {
  let writes = Promise.resolve()

  function serialize(operation) {
    const next = writes.then(operation)
    writes = next.catch(() => {})
    return next
  }

  async function readIndex(userId, scope, select, guard) {
    guard()
    index.activate(userId)
    const result = await index.readSnapshot(userId, document => select(document?.workspaces?.[scope] || {}))
    guard()
    if (!['ready', 'missing'].includes(result.status)) throw new Error('The saved Formation Board draft index could not be opened.')
    return result.document
  }

  function validateRecord(document, scope, key) {
    if (document?.scope !== scope || document.key !== key || !Number.isSafeInteger(document.revision)
      || document.revision < 1 || !Object.hasOwn(document, 'entry')) {
      throw new Error('A saved Formation Board draft could not be verified.')
    }
  }

  function validateSlot(slot) {
    if (!tokenPattern.test(slot?.token || '') || typeof slot.committed !== 'boolean') {
      throw new Error('A saved Formation Board draft could not be located.')
    }
  }

  async function readRecord(userId, scope, key, slot, guard) {
    validateSlot(slot)
    guard()
    const store = createRecord(slot.token)
    store.activate(userId)
    const result = await store.readSnapshot(userId)
    guard()
    if (result.status === 'missing' && !slot.committed) return null
    if (result.status !== 'ready') throw new Error('A saved Formation Board draft could not be opened.')
    validateRecord(result.document, scope, key)
    return result.document
  }

  async function read(userId, scope, guard, exactKey) {
    const slots = await readIndex(userId, scope, entries => {
      if (!exactKey) return entries
      return Object.hasOwn(entries, exactKey) ? { [exactKey]: entries[exactKey] } : {}
    }, guard)
    const records = []
    for (const [key, slot] of Object.entries(slots || {})) {
      const document = await readRecord(userId, scope, key, slot, guard)
      if (document) records.push([key, document])
    }
    return Object.fromEntries(records)
  }

  async function setSlot(userId, scope, key, slot, guard) {
    guard()
    await index.update(userId, document => {
      guard()
      const workspaces = document?.workspaces || {}
      return { ...document, workspaces: { ...workspaces, [scope]: { ...workspaces[scope], [key]: slot } } }
    })
    guard()
  }

  async function write(userId, scope, key, entry, guard, hasLegacyDraft) {
    let slot = await readIndex(userId, scope, entries => Object.hasOwn(entries, key) ? entries[key] : null, guard)
    if (!slot) {
      if (entry === null && !await hasLegacyDraft()) return
      const token = await digest(JSON.stringify([userId, scope, key]))
      slot = { token, committed: false }
      validateSlot(slot)
      guard()
      // Register before creating storage, so interrupted writes can still be cleared on sign-out.
      await registry.setItem(registryPrefix + token, '1')
      await setSlot(userId, scope, key, slot, guard)
    }
    validateSlot(slot)
    const store = createRecord(slot.token)
    guard()
    store.activate(userId)
    const committed = await store.update(userId, previous => {
      guard()
      if (previous) validateRecord(previous, scope, key)
      else if (slot.committed) throw new Error('A previously saved Formation Board draft is missing.')
      if (previous?.entry === null && entry === null) return previous
      return { scope, key, revision: (previous?.revision || 0) + 1, entry }
    })
    guard()
    validateRecord(committed, scope, key)
    if (!slot.committed) await setSlot(userId, scope, key, { ...slot, committed: true }, guard)
  }

  async function clear() {
    const keys = await registry.getAllKeys()
    const failures = []
    for (const key of keys) {
      if (!key.startsWith(registryPrefix)) continue
      const token = key.slice(registryPrefix.length)
      if (!tokenPattern.test(token)) continue
      try {
        await createRecord(token).clear()
        await registry.removeItem(key)
      } catch (error) { failures.push(error) }
    }
    if (failures.length) throw failures[0]
    await index.clear()
  }

  return { read, write, serialize, clear }
}
