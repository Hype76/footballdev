import { Buffer } from 'node:buffer'
import process from 'node:process'
import { supabaseAdmin } from './lib/_supabase.js'
import { getAuthenticatedPlanProfile, assertPlanFeature } from './lib/_plan-gate.js'
import { serveQuickMatch } from './lib/_quick-match-service.js'
import { sendQuickMatchPush } from './lib/_quick-match-push.js'

const reply = (status, data = {}) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
export default async function handle(req) {
  if (req.method !== 'POST' || !(Date.parse(process.env.COACH_PUBLICATION_BETA_FROM) <= Date.now())) return reply(404)
  const authorization = req.headers.get('authorization')
  if (!/^Bearer \S+$/i.test(authorization)) return reply(401)
  try {
    const body = await req.text()
    if (Buffer.byteLength(body) > 32768) return reply(413)
    const input = JSON.parse(body)
    if (typeof input?.teamId !== 'string') return reply(400)
    const profile = await getAuthenticatedPlanProfile({ headers: { authorization } }, { teamId: input.teamId })
    assertPlanFeature(profile, 'matchDay')
    return reply(200, await serveQuickMatch(supabaseAdmin, profile, input, sendQuickMatchPush))
  } catch (error) {
    return reply([400,401,403,409,503].includes(error.statusCode) ? error.statusCode : 500)
  }
}
