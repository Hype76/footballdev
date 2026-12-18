import { supabaseAdmin } from './lib/_supabase.js'
import { deliverInviteReply } from './send-coach-mobile-push.js'

const table = 'coach_invite_reply_queue'
export async function processReplies(db, deliver = deliverInviteReply, now = Date.now()) {
  const expiry = new Date(now - 60 * 60 * 1000).toISOString()
  const expired = await db.from(table).delete().lt('created_at', expiry)
  if (expired.error) throw expired.error
  const due = await db.from(table).select('id,ready_at').lte('ready_at', new Date(now).toISOString()).order('ready_at').limit(30)
  if (due.error) throw due.error
  const retry = new Date(now + 120000).toISOString()
  let pending = 0
  for (let i = 0; i < due.data.length; i += 5) {
    await Promise.all(due.data.slice(i, i + 5).map(async item => {
      const claim = await db.from(table).update({ ready_at: retry }).eq('id', item.id).eq('ready_at', item.ready_at).select().maybeSingle()
      if (claim.error) throw claim.error
      if (!claim.data) return
      try { await deliver(claim.data, db) } catch { pending++; return }
      const removed = await db.from(table).delete().eq('id', item.id).eq('ready_at', retry)
      if (removed.error) throw removed.error
    }))
  }
  return { checked: due.data.length, pending }
}

export default async () => Response.json(await processReplies(supabaseAdmin))
export const config = { schedule: '* * * * *' }
