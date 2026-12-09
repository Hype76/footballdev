import { useRef, useState } from 'react'
import { useAuth } from '../../lib/auth.js'
import { requestFeedbackReplies } from '../../lib/feedback-replies.js'
import { formatUkDateTime } from '../../lib/date-format.js'

export function FeedbackReportReply({ reportId }) {
  const { session } = useAuth()
  const [open, setOpen] = useState(false)
  const [replies, setReplies] = useState([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const requestId = useRef('')
  const submitting = useRef(false)
  const accessToken = session?.access_token || ''
  async function load() {
    setError('')
    try { setReplies((await requestFeedbackReplies({ accessToken, reportId })).replies) }
    catch (failure) { setError(failure.message) }
  }
  async function send(event) {
    event.preventDefault()
    if (submitting.current || !message.trim()) return
    submitting.current = true
    setBusy(true); setError(''); setNotice('')
    try {
      requestId.current ||= crypto.randomUUID()
      const result = await requestFeedbackReplies({ accessToken, method: 'POST', body: { reportId, replyId: requestId.current, message } })
      setReplies(current => [result.reply, ...current.filter(reply => reply.id !== result.reply.id)])
      setMessage(''); requestId.current = ''
      setNotice(result.notificationWarning || 'Reply sent. The sender will see an unread reply alert in the app.')
    } catch (failure) { setError(failure.message) }
    finally { submitting.current = false; setBusy(false) }
  }
  return <div className="mt-4 border-t border-[#345b48] pt-3 text-[#f4fff8]">
    <button type="button" aria-expanded={open} className="min-h-11 font-bold underline underline-offset-4" onClick={() => { setOpen(!open); if (!open) void load() }}>Reply to sender</button>
    {open ? <div className="space-y-3">
      <p className="text-sm text-[#c7f7d8]">Private replies are visible only to the sender and platform admins. Internal notes are kept separate.</p>
      {replies.map(reply => <div key={reply.id} className="border-b border-[#345b48] py-3">
        <p className="whitespace-pre-wrap break-words">{reply.message}</p>
        <p className="mt-1 text-xs text-[#c7f7d8]">Platform admin · {formatUkDateTime(reply.created_at)} · {reply.read_at ? 'Read' : 'Unread'}</p>
      </div>)}
      <form onSubmit={send} className="space-y-3">
        <label className="block font-bold">Reply<textarea aria-label="Reply" required rows={3} maxLength={4000} disabled={busy} value={message}
          onChange={event => { setMessage(event.target.value); requestId.current = '' }}
          className="mt-2 block min-h-24 w-full border-b border-[var(--border-color)] bg-[var(--panel-alt)] p-3 text-[var(--text-primary)]" /></label>
        <button disabled={busy || !message.trim()} className="min-h-11 bg-[#047857] px-4 font-bold text-white disabled:opacity-50">{busy ? 'Sending...' : 'Send reply'}</button>
      </form>
      {notice ? <p role="status" className="text-sm text-[#c7f7d8]">{notice}</p> : null}
      {error ? <p role="alert" className="text-sm text-[#fda29b]">{error} <button type="button" className="min-h-11 underline" onClick={() => void load()}>Refresh replies</button></p> : null}
    </div> : null}
  </div>
}
