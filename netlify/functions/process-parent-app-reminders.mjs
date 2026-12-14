import { supabaseAdmin } from './lib/_supabase.js'
import { createFromAddress, sendEmail } from './lib/_email-provider.js'
import { authorizeNativeScheduledRequest } from './lib/_processor-auth.js'
import { checked, parentAppAccess } from './lib/_parent-app-onboarding.js'

export const config = { schedule: '*/15 * * * *' }

export async function processParentAppReminders(client, send = sendEmail, now = new Date()) {
  const table = () => client.from('parent_app_onboarding')
  const cutoff = new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString()
  const retryBefore = new Date(now.getTime() - 10 * 60 * 1000).toISOString()
  const counts = { sent: 0, skipped: 0, failed: 0 }
  const due = await checked(table().select('auth_user_id,reminder_due_at,reminder_attempted_at')
    .is('reminder_result', null).lte('reminder_due_at', now.toISOString())
    .or(`reminder_attempted_at.is.null,reminder_attempted_at.lt.${retryBefore}`)
    .order('reminder_due_at').limit(20))

  for (const row of due) {
    const id = row.auth_user_id
    const pending = query => query.eq('auth_user_id', id).is('reminder_result', null)
    const claim = pending(table().update({ reminder_attempted_at: now.toISOString() }))
    const locked = await checked((row.reminder_attempted_at
      ? claim.eq('reminder_attempted_at', row.reminder_attempted_at)
      : claim.is('reminder_attempted_at', null)).select('dismissed_at').maybeSingle())
    if (!locked) continue

    let result = 'skipped'
    try {
      if (!locked.dismissed_at && Date.parse(row.reminder_due_at) >= Date.parse(cutoff)) {
        const { user } = await checked(client.auth.admin.getUserById(id))
        const { linked, installed } = await parentAppAccess(client, user)
        // A parent can cancel or dismiss while delivery checks are running, including between retries.
        const stillRequested = linked && !installed && await checked(pending(table().select('reminder_due_at'))
          .is('dismissed_at', null).eq('reminder_attempted_at', now.toISOString()).maybeSingle())
        if (stillRequested) {
          await send({
            emailAppRole: 'parent',
            from: createFromAddress('Football Player'),
            to: [user.email],
            subject: 'Your reminder to get the Football Player Parent app',
            text: 'You asked us to remind you once. Download the free Parent app below and sign in with the email and password you used on the website. Your player is already linked. Allow notifications to hear about fixture changes, team messages and live match updates.',
          }, {
            idempotencyKey: `parent-app-reminder-${id}`,
            context: { emailType: 'parent_app_reminder' },
          })
          result = 'sent'
        }
      }
    } catch {
      counts.failed += 1
      // Retry under the same provider key for a bounded window, never send stale reminders.
      if (Date.parse(row.reminder_due_at) + 11 * 60 * 60 * 1000 > now.getTime()) continue
      result = 'failed'
    }
    await checked(pending(table().update({ reminder_result: result })))
    if (result !== 'failed') counts[result] += 1
  }
  return counts
}

export default async function scheduledHandler(request) {
  const authorization = await authorizeNativeScheduledRequest(request)
  if (!authorization.ok) return authorization.response
  return Response.json(await processParentAppReminders(supabaseAdmin))
}
