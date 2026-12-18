import { randomUUID } from 'node:crypto'
import { sendExpoPushMessages } from './lib/_expo-push.js'

export const config = { schedule: '* * * * *' }

async function deliver(client, job, send) {
  const { data: device, error } = await client.rpc('current_coach_kickoff', {
    job_value: job.id, lease_value: job.lease_id,
  })
  if (error) throw error
  const ttl = Math.min(1800, Math.floor((Date.parse(job.kickoff_at) - Date.now()) / 1000))
  let state = 'skipped'
  if (device?.token && ttl > 0) {
    const detailed = device.detail === 'detailed'
    const result = await send([{
      to: device.token, title: 'Match kick-off reminder',
      body: detailed
        ? `Kick-off${device.opponent ? ' against ' + device.opponent : ''} is at ${device.time}. Open Matchday.`
        : 'Your match starts soon. Open Matchday.',
      // Squad alerts use the Coach Availability & event updates preference.
      data: { app: 'coach', type: 'squad_kickoff_reminder', route: 'matchday', targetId: job.match_day_id, teamId: job.team_id },
      ttl, sound: 'default', priority: 'high',
      ...(device.platform === 'android' ? { channelId: 'coach-updates' } : {}),
    }], { client, expectedAuthUserId: job.auth_user_id })
    if (result.invalidTokens?.includes(device.token)) {
      const revoked = await client.from('coach_mobile_push_installations')
        .update({ enabled: false, status: 'revoked', expo_push_token: null })
        .eq('installation_id', job.installation_id).eq('auth_user_id', job.auth_user_id).eq('expo_push_token', device.token)
      if (revoked.error) throw revoked.error
    } else if (result.failed) return 'retry'
    else if (result.sent) state = 'sent'
  }
  const saved = await client.from('coach_kickoff_deliveries').update({ state })
    .eq('id', job.id).eq('lease_id', job.lease_id)
  if (saved.error) throw saved.error
  return state
}

export async function processCoachKickoffs(client, send = sendExpoPushMessages) {
  const { data, error } = await client.rpc('claim_coach_kickoffs', { lease_value: randomUUID() })
  if (error) throw error
  const summary = { sent: 0, skipped: 0, retry: 0 }
  for (let offset = 0; offset < data.length; offset += 10) {
    const batch = await Promise.allSettled(data.slice(offset, offset + 10).map(job => deliver(client, job, send)))
    for (const result of batch) summary[result.status === 'fulfilled' ? result.value : 'retry']++
  }
  return summary
}

export default async () => {
  const { supabaseAdmin } = await import('./lib/_supabase.js')
  return Response.json(await processCoachKickoffs(supabaseAdmin))
}
