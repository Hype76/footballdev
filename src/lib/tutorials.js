import { tutorials } from './tutorial-catalogue.js'

export const tutorialRoles = {
  coach: 'Coach',
  club: 'Club',
  parent: 'Parent',
  player: 'Player',
  fan: 'Fan',
}

export function tutorialsFor(role, includeBeta = false) {
  return tutorials.filter(item => item.roles.includes(role) && (!item.beta || includeBeta))
}

export function coachTutorialRole(context) {
  if (context?.teamId) return 'coach'
  if (context?.type === 'club' && context.role === 'admin') return 'club'
  return ''
}

export function familyTutorialRole(connection) {
  if (connection?.relationship_type === 'player') return 'player'
  return connection ? 'fan' : ''
}

export function tutorialLink(role, id, includeBeta = false) {
  if (!tutorialsFor(role, includeBeta).some(item => item.id === id)) return ''
  const section = role === 'coach' && includeBeta ? 'coach-beta' : role
  return 'https://footballplayer.online/how-to/' + section + '/?guide=' + id
}
