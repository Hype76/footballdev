import { Buffer } from 'node:buffer'
import process from 'node:process'
import { supabaseAdmin } from './lib/_supabase.js'
import { servePublication } from './lib/_coach-publication-service.js'
import { serveSocialTest } from './lib/_social-test-window.js'
import { renderPublication } from './lib/_publication-render.js'

const reply = (status, data = {}) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
export default async function handle(req) {
  const since = process.env.COACH_PUBLICATION_BETA_FROM
  if (req.method !== 'POST' || !(Date.parse(since) <= Date.now())) return reply(404)
  const token = /^Bearer (\S+)$/i.exec(req.headers.get('authorization'))?.[1]
  if (!token) return reply(401)
  try {
    const body = await req.text()
    if (Buffer.byteLength(body) > 65536) return reply(413)
    const input = JSON.parse(body)
    const { data, error } = await supabaseAdmin.auth.getUser(token)
    if (error || !data?.user) return reply(401)
    const result = await serveSocialTest(supabaseAdmin,data.user,input,{since,key:process.env.OPENAI_API_KEY},servePublication,'fixture')
    if (['png','pdf'].includes(input.action) && result.text && result.version === input.version) {
      const file = await renderPublication(result.text, input.action)
      return reply(200, { version: result.version, base64: Buffer.from(file).toString('base64') })
    }
    return reply(200, result)
  } catch (error) {
    return reply([400,403,409,503].includes(error.statusCode) ? error.statusCode : 500)
  }
}
