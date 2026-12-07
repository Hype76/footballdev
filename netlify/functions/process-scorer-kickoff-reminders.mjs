import { randomUUID } from 'node:crypto'
import { supabaseAdmin } from './lib/_supabase.js'
import { processScorerKickoffReminders } from './lib/_scorer-kickoff-reminders.js'
import { deliverMatchDayNotification } from './send-match-day-push.js'

export const config = { schedule: '* * * * *' }

export default async function processScorerKickoffRemindersOnSchedule() {
  const summary = await processScorerKickoffReminders({ client: supabaseAdmin, deliver: deliverMatchDayNotification, leaseId: randomUUID() })
  console.info('Scorer kick-off reminders processed', summary)
  return Response.json(summary)
}
