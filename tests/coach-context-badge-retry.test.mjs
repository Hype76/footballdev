import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { resolveCoachBranding } from '../apps/coach-mobile/src/coachThemeCore.js'

const source = readFileSync('apps/coach-mobile/App.js', 'utf8')
const component = source.slice(source.indexOf('function ContextOptionBadge('), source.indexOf('\nfunction ContextSwitcher('))
const compiled = transformSync(component, { loader: 'jsx', jsxFactory: 'h' }).code

function mount(logoUrl) {
  let savedUri = logoUrl
  let failed = false, foreground, cleanup, effectInstalled = false
  const useState = () => [failed, value => { failed = typeof value === 'function' ? value(failed) : value }]
  const useEffect = callback => { if (!effectInstalled) { effectInstalled = true; cleanup = callback() } }
  const AppState = { addEventListener: (_name, callback) => { foreground = callback; return { remove() {} } } }
  const h = (_type, props) => props
  const badge = new Function('useState', 'useEffect', 'AppState', 'h', 'Image', 'require', 'useCoachSavedBadge', `${compiled}; return ContextOptionBadge`)(
    useState, useEffect, AppState, h, 'Image', () => 'fallback', () => savedUri,
  )
  return { render: () => badge({ logoUrl, styles: {} }), foreground: () => foreground('active'), resolveSaved: uri => { savedUri = uri }, unmount: () => cleanup() }
}

test('a saved picker badge replaces a failed remote image immediately', () => {
  const badge = mount('https://example.test/badge.png')
  badge.render().onError()
  assert.equal(badge.render().source, 'fallback')
  badge.resolveSaved('data:image/png;base64,saved')
  assert.equal(badge.render().source.uri, 'data:image/png;base64,saved')
})

test('a delayed error from the remote request cannot hide a saved picker badge', () => {
  const badge = mount('https://example.test/badge.png')
  const remote = badge.render()
  badge.resolveSaved('data:image/png;base64,saved')
  remote.onError()
  assert.equal(badge.render().source.uri, 'data:image/png;base64,saved')
})

test('picker badge retries an authorized image after foregrounding', () => {
  const url = 'https://example.test/badge.png'
  const badge = mount(url)
  assert.equal(badge.render().source.uri, url)
  badge.render().onError()
  assert.equal(badge.render().source, 'fallback')
  badge.foreground()
  assert.equal(badge.render().source.uri, url)
  assert.equal(typeof badge.render().onError, 'function')
  badge.unmount()
})

test('denied branding never triggers a remote image attempt on foreground', () => {
  const context = { teamId: 'team', clubId: 'club', clubLogoUrl: 'https://example.test/club.png', teamBrandingDisplay: {
    teamId: 'team', clubId: 'club', source: 'paid_club', logoAllowed: false, coloursAllowed: true, logoUrl: 'https://example.test/club.png',
  } }
  const badge = mount(resolveCoachBranding(context).logoUrl)
  assert.equal(badge.render().source, 'fallback')
  assert.equal(badge.render().onError, undefined)
  badge.foreground()
  assert.equal(badge.render().source, 'fallback')
  badge.unmount()
})

test('closing the picker unmounts its badges so reopening retries once', () => {
  assert.match(source.slice(source.indexOf('function ContextSwitcher('), source.indexOf('\nfunction ', source.indexOf('function ContextSwitcher(') + 1)), /\{open \? options : null\}/)
  const first = mount('https://example.test/badge.png')
  first.render().onError()
  assert.equal(first.render().source, 'fallback')
  first.unmount()
  assert.equal(mount('https://example.test/badge.png').render().source.uri, 'https://example.test/badge.png')
})


test('saved badge storage waits for offline mode and ignores a read when the connection returns', async () => {
  const hookSource = readFileSync('apps/coach-mobile/src/useCoachSavedBadge.js', 'utf8')
    .replace(/^import .*\n/gm, '')
    .replace('export function', 'function')
  let saved = null
  let effect
  let readCount = 0
  let resolveSaved
  const useState = initial => initial === null ? [saved, value => { saved = value }] : [0, () => {}]
  const useEffect = callback => { effect = callback }
  const AppState = { addEventListener: () => ({ remove() {} }) }
  const resolveCoachSavedBadge = () => {
    readCount += 1
    return new Promise(resolve => { resolveSaved = resolve })
  }
  const useBadge = new Function('useState', 'useEffect', 'AppState', 'getScopedTeamBranding', 'resolveCoachSavedBadge', `${hookSource}; return useCoachSavedBadge`)(
    useState, useEffect, AppState, context => context.teamBrandingDisplay, resolveCoachSavedBadge,
  )
  const remote = 'https://example.test/badge.png'
  const local = 'data:image/png;base64,saved'
  const user = { id: 'coach' }
  const team = { id: 'team', teamBrandingDisplay: { logoUrl: remote } }
  assert.equal(useBadge(user, team, remote, false), remote)
  const cleanOnline = effect()
  assert.equal(readCount, 0)
  cleanOnline()

  assert.equal(useBadge(user, team, remote, true), remote)
  const cleanOffline = effect()
  assert.equal(readCount, 1)
  resolveSaved(local)
  await Promise.resolve()
  assert.equal(useBadge(user, team, remote, true), local)
  assert.equal(useBadge(user, team, remote, false), remote)
  cleanOffline()
  const cleanReconnected = effect()
  cleanReconnected()

  const otherTeam = { ...team, id: 'other-team' }
  useBadge(user, otherTeam, remote, true)
  const cleanInterrupted = effect()
  cleanInterrupted()
  resolveSaved(local)
  await Promise.resolve()
  assert.equal(useBadge(user, otherTeam, remote, true), remote)
})
