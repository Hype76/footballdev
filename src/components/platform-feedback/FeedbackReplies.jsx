import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../lib/auth.js'
import { requestFeedbackReplies } from '../../lib/feedback-replies.js'
import { formatUkDateTime } from '../../lib/date-format.js'

function useReplies() {
  const { session, user } = useAuth()
  const [state, setState] = useState({ owner: '', replies: [], error: '' })
  const token = session?.access_token || ''
  const owner = user?.id || ''
  const load = useCallback(async (signal) => {
    if (!owner || !token) return
    try {
      const result = await requestFeedbackReplies({ accessToken: token, signal })
      if (!signal?.aborted) setState({ owner, replies: result.replies, error: '' })
    } catch (error) { if (!signal?.aborted) setState(value => ({ owner, replies: value.owner === owner ? value.replies : [], error: error.message })) }
  }, [owner, token])
  useEffect(() => {
    const controller = new AbortController()
    const refresh = () => { if (document.visibilityState !== 'hidden') void load(controller.signal) }
    refresh()
    const timer = setInterval(refresh, 60000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('feedback-reply-read', refresh)
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', refresh); window.removeEventListener('feedback-reply-read', refresh) }
  }, [load])
  return { replies: state.owner === owner ? state.replies : [], error: state.owner === owner ? state.error : '', load, token }
}

export function FeedbackReplyAlert() {
  const { replies } = useReplies()
  const unread = replies.filter(reply => !reply.read_at).length
  if (!unread) return null
  return <aside role="status" className="fixed inset-x-0 bottom-0 z-50 border-t border-emerald-700 bg-emerald-950 px-4 py-2 text-center text-white">
    <a href="/feedback/send?replies=1" className="inline-flex min-h-11 items-center font-bold">You received {unread === 1 ? 'a reply' : `${unread} replies`} to your feedback. View replies</a>
  </aside>
}

export function FeedbackReplyHistory() {
  const { replies, error, load, token } = useReplies()
  const [expanded, setExpanded] = useState('')
  const [readError, setReadError] = useState('')
  async function open(reply) {
    setReadError('')
    setExpanded(reply.id === expanded ? '' : reply.id)
    if (reply.id === expanded || reply.read_at) return
    try {
      await requestFeedbackReplies({ accessToken: token, method: 'PATCH', body: { replyId: reply.id } })
      window.dispatchEvent(new Event('feedback-reply-read'))
    } catch (failure) { setReadError(failure.message) }
  }
  return <section aria-label="Your feedback replies" className="space-y-2 border-t border-slate-400 pt-4">
    <h2 className="text-xl font-bold">Your feedback replies</h2>
    <button type="button" className="min-h-11 underline" onClick={() => void load()}>Refresh replies</button>
    {error || readError ? <p role="alert">{error || readError}</p> : null}
    {!replies.length && !error ? <p>No replies yet.</p> : null}
    {replies.map(reply => <article key={reply.id} className="border-b border-slate-400 py-3">
      <button type="button" aria-expanded={expanded === reply.id} onClick={() => void open(reply)} className="min-h-12 w-full text-left font-bold">{!reply.read_at ? 'Unread reply: ' : ''}{reply.tester_feedback_reports?.title || 'Your feedback'}<span className="block text-sm font-normal">{formatUkDateTime(reply.created_at)}</span></button>
      {expanded === reply.id ? <div className="space-y-2 py-2"><p className="whitespace-pre-wrap break-words">{reply.message}</p><p className="text-sm">From Football Player support</p><p className="whitespace-pre-wrap text-sm">Your feedback: {reply.tester_feedback_reports?.summary}</p></div> : null}
    </article>)}
  </section>
}
