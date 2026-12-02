export function playerMatchAuthority(connection) {
  return JSON.stringify([connection.id, connection.club_id, connection.team_id, connection.player_id,
    connection.parent_link_id, connection.relationship_type, connection.status, connection.is_owner,
    connection.permissions, connection.plan_key, connection.planKey, connection.plan_status, connection.planStatus])
}

export function canSavePlayerMatches(connection) {
  return connection?.status === 'active' && !connection.is_owner
    && connection.relationship_type === 'player' && connection.permissions?.game_day === true
}

export function savedPlayerMatchContent(snapshot, connection, matchId = '', now = Date.now()) {
  if (!canSavePlayerMatches(connection) || snapshot?.authority !== playerMatchAuthority(connection)
    || !Number.isFinite(snapshot.savedAt) || now < snapshot.savedAt
    || !Array.isArray(snapshot.content?.matches)) return null
  if (!matchId) return snapshot.content
  const match = snapshot.content.matches.find(item => item.id === matchId)
  if (!match) return null
  return snapshot.details?.[matchId] || { ...snapshot.content, matches: [match], events: [] }
}

export function mergePlayerMatchSnapshot(previous, connection, view, content, now = Date.now()) {
  const valid = savedPlayerMatchContent(previous, connection, '', now) ? previous : null
  const matches = (Array.isArray(content.matches) ? content.matches : [])
    .filter(item => !view.matchId || item.id === view.matchId)
  const details = { ...valid?.details }
  if (view.matchId) {
    details[view.matchId] = { ...content, matches }
  } else {
    for (const id of Object.keys(details)) {
      const match = matches.find(item => item.id === id)
      if (!match || match.updated_at !== details[id].matches?.[0]?.updated_at) delete details[id]
      else details[id] = { ...details[id], matches: [match] }
    }
  }
  return {
    authority: playerMatchAuthority(connection), savedAt: now,
    content: {
      matches: view.matchId
        ? [...(valid?.content.matches || []).filter(item => item.id !== view.matchId), ...matches]
        : matches,
      clubKits: content.clubKits || valid?.content.clubKits || {},
    },
    details: Object.fromEntries(Object.entries(details).slice(-32)),
  }
}
