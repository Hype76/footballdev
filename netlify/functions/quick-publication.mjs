import { Buffer } from 'node:buffer'
import process from 'node:process'
import { supabaseAdmin } from './lib/_supabase.js'
import { getAuthenticatedPlanProfile, assertPlanFeature } from './lib/_plan-gate.js'
import { serveQuickPublication } from './lib/_quick-publication-service.js'
import { serveSocialTest } from './lib/_social-test-window.js'
import { renderPublication } from './lib/_publication-render.js'

const reply = (status, data = {}) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
export default async function handle(req) {
  const since = process.env.QUICK_PUBLICATION_BETA_FROM || process.env.COACH_PUBLICATION_BETA_FROM
  if (req.method !== 'POST' || !(Date.parse(since) <= Date.now())) return reply(404)
  const authorization = req.headers.get('authorization')
  if (!/^Bearer \S+$/i.test(authorization)) return reply(401)
  try {
    const body = await req.text()
    if (Buffer.byteLength(body) > 65536) return reply(413)
    const input = JSON.parse(body)
    if (typeof input?.teamId !== 'string') return reply(400)
    const profile = await getAuthenticatedPlanProfile({ headers: { authorization } }, { teamId: input.teamId })
    assertPlanFeature(profile, 'matchDay')
    const result = await serveSocialTest(supabaseAdmin,profile,input,{since,key:process.env.OPENAI_API_KEY},serveQuickPublication,'quick')
    if (['pdf','png'].includes(input.action) && result.text && result.version === input.version) {
      const file = await renderPublication(result.text, input.action)
      return reply(200, { version: result.version, base64: Buffer.from(file).toString('base64') })
    }
    return reply(200, result)
  } catch (error) {
    return reply([400,401,403,409,503].includes(error.statusCode) ? error.statusCode : error instanceof SyntaxError ? 400 : 500)
  }
}
