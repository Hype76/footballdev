// Preserve the exact URL, including query strings and fragments, for opening.
export function splitPostedLinks(text) {
  const value = String(text ?? '')
  const chunks = []
  let cursor = 0
  for (const match of value.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>"]+/gi)) {
    const raw = match[0].replace(/[.,!?;:'’”\]}]+$/u, '')
    let end = raw.length
    let extra = (raw.match(/\)/g)?.length || 0) - (raw.match(/\(/g)?.length || 0)
    while (extra-- > 0 && raw[end - 1] === ')') end--
    const shown = raw.slice(0, end)
    const url = /^www\./i.test(shown) ? 'https://' + shown : shown
    const host = /^https?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::\d{1,5})?(?=[/?#]|$)/i.exec(url)?.[1]
    if (!host || Array.from(url).some(char => char.charCodeAt(0) < 32) || /[\\\u202a-\u202e\u2066-\u2069]/i.test(url) || /[\w@/:.-]/.test(value[match.index - 1] || '')) continue
    if (match.index > cursor) chunks.push({ text: value.slice(cursor, match.index) })
    chunks.push({ url, text: shown.length > 48 ? 'Open ' + host.toLowerCase() : shown })
    cursor = match.index + shown.length
  }
  if (cursor < value.length) chunks.push({ text: value.slice(cursor) })
  return chunks
}
