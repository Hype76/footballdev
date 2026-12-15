import { pathToFileURL } from 'node:url'

const START = '<!-- fp-mobile-verification:start -->'
const END = '{{ end }}<!-- fp-mobile-verification:end -->'
const destinations = ['https://footballplayer.online/reset-password', 'https://footballplayer.online/welcome/coach']

// Keep the existing web confirmation and app download links intact. Refuse
// to edit an unfamiliar conditional or a template without a confirmation URL.
export function buildMobileConfirmationEmail(existing) {
  if (typeof existing !== 'string' || !existing.trim()) throw new Error('The existing confirmation template is required.')
  let html = existing
  if (existing.startsWith(START)) {
    const branch = existing.indexOf('{{ else }}')
    const prefix = existing.slice(0, branch)
    if (!existing.endsWith(END) || branch < 0 || !prefix.includes('{{ if eq $mode "app_code" }}') ||
        !prefix.includes('{{ .Token }}') || prefix.includes('.ConfirmationURL') || prefix.includes('{{ if ', prefix.indexOf('{{ if ') + 1)) {
      throw new Error('Unrecognised mobile confirmation template. No changes made.')
    }
    html = existing.slice(branch + '{{ else }}'.length, -END.length)
  }
  if (!html.includes('{{ .ConfirmationURL }}') || /\.Token\b|app_code|fp-mobile-verification/.test(html)) {
    throw new Error('A link-only confirmation template is required.')
  }
  return html
}

export function signupLinkChanges(current) {
  if (current.site_url !== 'https://footballplayer.online' || current.mailer_autoconfirm !== false ||
      typeof current.uri_allow_list !== 'string') throw new Error('Unexpected site or confirmation settings.')
  const html = buildMobileConfirmationEmail(current.mailer_templates_confirmation_content)
  const allowed = current.uri_allow_list.split(',').map(url => url.trim())
  const missing = destinations.filter(url => !allowed.includes(url))
  const changes = {}
  if (missing.length) changes.uri_allow_list = [current.uri_allow_list, ...missing].filter(Boolean).join(',')
  if (html !== current.mailer_templates_confirmation_content) changes.mailer_templates_confirmation_content = html
  return changes
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ref = process.argv[2]
  if (!/^[a-z]{20}$/.test(ref || '') || !process.env.SUPABASE_ACCESS_TOKEN) throw new Error('Provide the verified project reference and management access.')
  const endpoint = `https://api.supabase.com/v1/projects/${ref}/config/auth`
  const headers = { Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}`, 'Content-Type': 'application/json' }
  const read = async () => {
    const response = await fetch(endpoint, { headers })
    if (!response.ok) throw new Error(`Auth settings could not be read (${response.status}).`)
    return response.json()
  }
  const current = await read()
  const changes = signupLinkChanges(current)
  const apply = process.argv.includes('--apply')
  if (apply && Object.keys(changes).length) {
    const latest = await read()
    if (latest.mailer_templates_confirmation_content !== current.mailer_templates_confirmation_content ||
        latest.uri_allow_list !== current.uri_allow_list || latest.site_url !== current.site_url ||
        latest.mailer_autoconfirm !== current.mailer_autoconfirm) throw new Error('Auth settings changed during review.')
    const response = await fetch(endpoint, { method: 'PATCH', headers, body: JSON.stringify(changes) })
    if (!response.ok) throw new Error(`Confirmation update failed (${response.status}).`)
    const actual = await read()
    if (Object.keys(signupLinkChanges(actual)).length || Object.keys(changes).some(key => actual[key] !== changes[key]) ||
        actual.security_update_password_require_reauthentication !== current.security_update_password_require_reauthentication) {
      throw new Error('Confirmation settings readback did not match.')
    }
  }
  console.log(JSON.stringify({ projectRef: ref, fields: Object.keys(changes), linkOnly: apply || !Object.keys(changes).length, applied: apply && Boolean(Object.keys(changes).length) }))
}
