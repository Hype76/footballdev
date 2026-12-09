export async function requestFeedbackReplies({ accessToken, apiBaseUrl = '', method = 'GET', body, reportId, signal }) {
  const base = apiBaseUrl.replace(/\/$/, '')
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal?.aborted) controller.abort()
  signal?.addEventListener('abort', abort)
  const timer = setTimeout(abort, 20000)
  try {
    const response = await fetch(`${base}/.netlify/functions/feedback-replies${reportId ? `?reportId=${encodeURIComponent(reportId)}` : ''}`, {
      method, signal: controller.signal,
      headers: { Authorization: `Bearer ${accessToken || ''}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok || !result.success) throw new Error(result.message || 'Feedback replies are unavailable. Please try again.')
    if (method === 'GET' && !Array.isArray(result.replies)) throw new Error('Feedback replies are unavailable. Please try again.')
    return result
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort) }
}
