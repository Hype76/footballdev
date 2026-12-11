export function createCoachAttendanceJournal({ storage, capture, authorize, readLegacy, createDocument, checkSize, marker }) {
  let queue = Promise.resolve()
  let qualifiedUser = ''
  const serialize = operation => {
    const result = queue.then(operation)
    queue = result.catch(() => {})
    return result
  }
  const recoveryRequired = () => new Error('Saved attendance needs recovery before changing a response.')
  function commandsOf(document) {
    if (!Array.isArray(document?.attendanceCommands)) throw new Error('Saved attendance could not be read on this phone.')
    return document.attendanceCommands
  }

  async function prepare(userId, context, captured) {
    captured()
    const authorised = await authorize(userId, context)
    const guard = () => { captured(); authorised() }
    guard()
    storage.activate(userId)
    const saved = await storage.readSnapshot(userId, commandsOf)
    guard()
    if (saved.status === 'ready' && qualifiedUser === userId) return { commands: saved.document, guard }
    const copying = `${userId}:copying`
    const active = `${userId}:active`
    const phase = await marker.read()
    guard()
    if (saved.status === 'ready' && [copying, active].includes(phase)) {
      if (phase === copying) { await marker.write(active); guard() }
      qualifiedUser = userId
      return { commands: saved.document, guard }
    }
    if (saved.status !== 'missing' || (phase && phase !== copying)) throw recoveryRequired()

    // Bootstrap once from the old archive. Keep its original copy recoverable.
    const { hasPointer, hasGeneration } = await storage.inspectArtifacts(userId)
    guard()
    if (hasPointer || (hasGeneration && phase !== copying)) throw recoveryRequired()
    const legacy = await readLegacy(userId, context)
    guard()
    if (phase !== copying) { await marker.write(copying); guard() }
    const document = await storage.update(userId, current => {
      guard()
      if (current) return current
      const initialized = { ...createDocument(userId), attendanceCommands: legacy }
      checkSize(initialized)
      return initialized
    })
    guard()
    await marker.write(active)
    guard()
    qualifiedUser = userId
    return { commands: commandsOf(document), guard }
  }

  return {
    async read(userId, context) {
      const captured = capture(userId)
      return serialize(async () => (await prepare(userId, context, captured)).commands)
    },
    async update(userId, context, change) {
      const captured = capture(userId)
      return serialize(async () => {
        const { guard } = await prepare(userId, context, captured)
        const document = await storage.update(userId, current => {
          guard()
          const before = commandsOf(current)
          const next = change(before)
          if (next === before) return current
          const updated = { ...current, attendanceCommands: next }
          checkSize(updated)
          return updated
        })
        guard()
        return commandsOf(document)
      })
    },
    clear: () => serialize(async () => {
      qualifiedUser = ''
      await storage.clear()
      await marker.clear()
    }),
  }
}
