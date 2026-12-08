export function createCoachHomeAccessToken(userId, getSession) {
  let pending
  const readSession = async () => getSession()
  const getPendingSession = () => {
    if (!pending) {
      pending = readSession()
      const clear = () => { pending = undefined }
      void pending.then(clear, clear)
    }
    return pending
  }
  // Queue the real SDK read before setting up the requests that share it.
  getPendingSession()
  return async () => {
    const { data, error } = await getPendingSession()
    if (error) throw error
    const session = data?.session
    if (!userId || session?.user?.id !== userId || !session.access_token) {
      throw new Error('The Coach sign-in changed while loading Home.')
    }
    return session.access_token
  }
}
