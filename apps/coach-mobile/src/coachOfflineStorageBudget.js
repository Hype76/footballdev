let tail = Promise.resolve()

// Records and media share one disk budget. Serialising commits prevents two
// independent downloads from both spending the same remaining space.
export function withCoachOfflineStorageLock(operation, waitMs = 0) {
  let expired = false, timer
  const pending = tail.then(() => {
    clearTimeout(timer)
    if (!expired) return operation()
  })
  // An expired waiter must never run later. Once admitted, only the
  // encrypted transaction can time out a write and fence native mutations.
  tail = pending.then(() => {}, () => {})
  if (!waitMs) return pending
  return Promise.race([pending, new Promise((_, reject) => {
    timer = setTimeout(() => {
      expired = true
      const error = new Error('Phone storage is busy. Keep this assessment open and try again.')
      error.code = 'offline_storage_timeout'
      reject(error)
    }, waitMs)
  })])
}
