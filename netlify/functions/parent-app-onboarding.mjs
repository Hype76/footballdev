import { supabaseAdmin } from './lib/_supabase.js'
import { parentAppAction } from './lib/_parent-app-onboarding.js'

function reply(status, body = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

export default async function parentAppOnboarding(request) {
  if (request.method !== 'POST') return reply(405)
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return reply(401)
  const body = await request.json().catch(() => null)
  if (!['status', 'store', 'remind', 'cancel', 'dismiss'].includes(body?.action) || Object.keys(body).length !== 1) return reply(400)
  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token)
    if (error || !data?.user) return reply(401)
    return reply(200, await parentAppAction(supabaseAdmin, data.user, body.action))
  } catch {
    return reply(503)
  }
}
