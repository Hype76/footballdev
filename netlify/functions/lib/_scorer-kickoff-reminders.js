import { buildParentMatchDayNotificationCopy } from './_match-day-notification-copy.js'

const notificationType = 'scorer_kickoff_reminder'

export async function processScorerKickoffReminders({ client, deliver, leaseId }) {
  if (!leaseId) throw new Error('A scorer reminder lease is required.')
  const claimed = await client.rpc('claim_match_day_scorer_kickoff_deliveries', { lease_id_value: leaseId })
  if (claimed.error) throw claimed.error

  const results = await Promise.allSettled((claimed.data || []).map(async row => {
    const lock = { delivery_id_value: row.id, lease_id_value: leaseId }
    const current = await client.rpc('get_current_scorer_kickoff_fixture', lock)
    if (current.error) throw current.error
    const update = async state => {
      const result = await client.from('match_day_scorer_kickoff_deliveries').update({ state }).eq('id', row.id).eq('lease_id', leaseId)
      if (result.error) throw result.error
    }
    const remainingSeconds = Math.ceil((Date.parse(row.kickoff_at) - Date.now()) / 1000)
    if (!current.data || remainingSeconds <= 0) {
      await update('skipped')
      return 'skipped'
    }

    const match = current.data
    const title = 'Match kick-off reminder'
    const ttl = Math.min(900, remainingSeconds)
    const copy = buildParentMatchDayNotificationCopy({ match, type: 'scorer_selected' })
    const body = 'You are the scorer. Open Matchday to start the match at kick-off.'
    const checkpoint = {
      has: key => row.delivered_targets?.[key] === true,
      save: async key => {
        const result = await client.rpc('checkpoint_match_day_scorer_kickoff', { ...lock, target_value: key })
        if (result.error) throw result.error
      },
    }
    const result = await deliver({
      match, type: notificationType, notificationId: row.id, targetParentLinkIds: [row.parent_link_id], checkpoint,
      notificationCopy: {
        ...copy, notificationType, title, matchTitle: title,
        detailedBody: `${copy.matchTitle}. ${body}`, minimalBody: body, ttl,
      },
    })
    if (result.mobileFailed || result.webFailed) return 'retry'
    await update('sent')
    return 'sent'
  }))
  return results.reduce((summary, result) => {
    summary[result.status === 'rejected' ? 'retry' : result.value] += 1
    return summary
  }, { sent: 0, skipped: 0, retry: 0 })
}
