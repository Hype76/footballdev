export async function checked(query) {
  const { data, error } = await query
  if (error) throw error
  return data
}

export async function parentAppAccess(client, user) {
  if (!user?.id || !user.email_confirmed_at || !user.email || user.deleted_at || Date.parse(user.banned_until) > Date.now()) {
    return { linked: false, installed: false }
  }

  const [links, installations] = await Promise.all([
    checked(client.from('parent_player_links').select('email')
      .eq('auth_user_id', user.id).eq('status', 'active').eq('link_type', 'parent')),
    checked(client.from('parent_mobile_app_installations').select('first_seen_at')
      .eq('auth_user_id', user.id).limit(1)),
  ])
  return {
    linked: links.some(link => link.email?.trim().toLowerCase() === user.email.trim().toLowerCase()),
    installed: installations.length > 0,
  }
}

export async function parentAppAction(client, user, action, now = new Date()) {
  const { linked, installed } = await parentAppAccess(client, user)
  if (!linked || installed) return { eligible: false }

  const table = () => client.from('parent_app_onboarding')
  const own = query => query.eq('auth_user_id', user.id)
  if (action !== 'status') {
    await checked(table().upsert({ auth_user_id: user.id }, { ignoreDuplicates: true }))
    if (action === 'store') {
      await checked(own(table().update({ first_store_click_at: now.toISOString() })).is('first_store_click_at', null))
    } else if (action === 'remind') {
      const due = new Date(now.getTime() + 24 * 60 * 60 * 1000)
      await checked(own(table().update({ reminder_due_at: due.toISOString() }))
        .is('reminder_due_at', null).is('dismissed_at', null))
    } else if (action === 'dismiss') {
      await checked(own(table().update({ dismissed_at: now.toISOString() })))
    } else if (action === 'cancel') {
      await checked(own(table().update({ reminder_result: 'cancelled' }))
        .not('reminder_due_at', 'is', null).is('reminder_result', null))
    }
  }
  const row = await checked(own(table().select('dismissed_at,reminder_due_at,reminder_result')).maybeSingle())
  return {
    eligible: !row?.dismissed_at,
    reminder: !row?.reminder_due_at ? 'available' : row.reminder_result ? 'closed' : 'pending',
  }
}
