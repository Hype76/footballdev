// Retain the newest input while one durable write finishes. Intermediate
// keystrokes must not each queue another whole encrypted-document transaction.
const activeDrains = new Map()

export function getPendingDevelopmentAutosave(scope) {
  return activeDrains.get(scope) || null
}

export function createDevelopmentAutosaveQueue(write, { scope = '', batchMs = 0, onRetry = () => {}, canRetry = () => true, onSaved = () => {}, onError = () => {} } = {}) {
  let pending = null
  let running = null
  let receipt = null, startBatch = null

  return {
    isSaving() { return running !== null },
    flush() { startBatch?.(); return running || Promise.resolve(receipt) },
    enqueue(input) {
      pending = input
      if (!running) {
        // Collect rapid taps and keystrokes for a short, bounded window.
        // Explicit Save and Cancel always drain immediately.
        const batch = batchMs && receipt ? new Promise(resolve => {
          const timer = setTimeout(() => startBatch(), batchMs)
          startBatch = () => { clearTimeout(timer); startBatch = null; resolve() }
        }) : Promise.resolve()
        running = batch.then(async () => {
          let retried = false
          while (pending) {
            const next = pending
            pending = null
            try {
              receipt = await write(next)
              retried = false
            } catch (error) {
              // A newer snapshot still needs an attempt. Only the failure of
              // the newest input can report that the visible work is unsaved.
              if (pending) { retried = false; continue }
              if (!retried && error.code === 'offline_storage_timeout' && canRetry()) {
                retried = true
                pending = next
                onRetry()
                continue
              }
              onError(error)
              throw error
            }
          }
          onSaved(receipt)
          return receipt
        }).finally(() => {
          if (scope && activeDrains.get(scope) === running) activeDrains.delete(scope)
          running = null
        })
        if (scope) activeDrains.set(scope, running)
      }
      return running
    },
  }
}
