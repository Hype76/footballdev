import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { parse } from '@babel/parser'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const source = await readFile('apps/coach-mobile/App.js', 'utf8')
const functions = parse(source, { sourceType: 'module', plugins: ['jsx'] }).program.body
const appContent = functions.find(node => node.id?.name === 'AppContent')
const home = functions.find(node => node.id?.name === 'CoachHome')
const launchReady = home.body.body.find(node => node.declarations?.[0]?.id.name === 'launchReady')
const readReadiness = new Function('state', `
  const { user, contextReady, contextOwnerUserId, startupAuthorityPending, verifyingSavedProfile,
    activeContext, contextAuthorityOffline, workspaceChecked, isProfileLoading, hasUsableHome = false,
    activeRoute = 'home', contextResolution = { allowed: true }, homeState = { loading: true } } = state
  ${source.slice(launchReady.start, launchReady.end)}
  return launchReady
`)
const state = { user: { id: 'coach' }, contextReady: true, contextOwnerUserId: 'coach',
  startupAuthorityPending: false, verifyingSavedProfile: false, activeContext: { id: 'team' },
  contextAuthorityOffline: false, workspaceChecked: false, isProfileLoading: false }
assert.equal(readReadiness(state), false, 'Workspace access alone must not expose a loading Home')
assert.equal(readReadiness({ ...state, hasUsableHome: true, homeState: { loading: false } }), true)
assert.equal(readReadiness({ ...state, homeState: { error: 'Overview unavailable', loading: false } }), true)
assert.equal(readReadiness({ ...state, contextResolution: { allowed: false } }), true)
assert.equal(readReadiness({ ...state, activeContext: null }), true)
assert.equal(readReadiness({ ...state, activeRoute: 'calendar' }), true)
assert.equal(readReadiness({ ...state, contextOwnerUserId: 'other-coach' }), false)
assert.equal(readReadiness({ ...state, startupAuthorityPending: true }), false)
assert.equal(readReadiness({ ...state, verifyingSavedProfile: true }), false)
const savedHome = { ...state, hasUsableHome: true, homeState: { hasSnapshot: true }, startupAuthorityPending: true }
assert.equal(readReadiness(savedHome), false, 'Saved rows do not signal that Home actions are ready')
assert.equal(readReadiness({ ...savedHome, startupAuthorityPending: false }), true)
assert.equal(readReadiness({ ...savedHome, startupAuthorityPending: false, verifyingSavedProfile: true }), false)
assert.equal(readReadiness({ ...savedHome, contextOwnerUserId: 'other-coach' }), false)
assert.equal(readReadiness({ ...state, contextAuthorityOffline: true }), false)
assert.equal(readReadiness({ ...state, contextAuthorityOffline: true, workspaceChecked: true }), false)
assert.equal(readReadiness({ ...state, user: { id: 'coach', isOfflineProfile: true }, contextAuthorityOffline: true }), false)
assert.equal(readReadiness({ ...savedHome, startupAuthorityPending: false, user: { id: 'coach', isOfflineProfile: true }, contextAuthorityOffline: true }), true)

const modules = path.resolve('apps/coach-mobile/node_modules')
const entry = `
  import React, { useCallback, useLayoutEffect, useState } from 'react'
  import { createRoot } from 'react-dom/client'
  import { View } from 'react-native'
  import { MOBILE_STARTUP_STATES } from './apps/mobile-core/src/startupStateCore.js'
  import { CoachStartupReveal } from './apps/coach-mobile/src/CoachStartupReveal.js'
  const useMobileAuth = () => window.auth
  const useCoachStartupScreen = () => {}
  const LoadingScreen = () => <p>Ordinary loader</p>
  const LoginScreen = () => <p>Sign in</p>
  const LockedScreen = () => <p>Unlock Coach</p>
  const StartupRecoveryScreen = () => <p>Recovery</p>
  function CoachHome({ onStartupReady }) {
    useLayoutEffect(() => { onStartupReady(Boolean(window.workspaceReady)) })
    return <p>{window.workspaceReady ? 'Coach Home' : 'Loading Home'}</p>
  }
  ${source.slice(appContent.start, appContent.end).replace('./assets/football-player-logo.png', './apps/coach-mobile/assets/football-player-logo.png')}
  const root = createRoot(document.getElementById('root'))
  window.render = () => root.render(<AppContent />)
  window.render()
`
const result = await build({
  stdin: { contents: entry, resolveDir: process.cwd(), loader: 'jsx' },
  bundle: true, write: false, jsx: 'automatic',
  loader: { '.js': 'jsx', '.jpg': 'dataurl', '.png': 'dataurl' },
  alias: {
    react: path.join(modules, 'react'), 'react-dom': path.join(modules, 'react-dom'),
    'react-native': path.join(modules, 'react-native-web'),
  },
  define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'globalThis' },
})
const markup = '<style>html,body,#root{width:100%;height:100%;margin:0}#root{display:flex}</style><div id="root"></div>'
const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setContent(markup)
  await page.evaluate(() => { window.auth = { startupState: 'BOOTING' } })
  await page.addScriptTag({ content: result.outputFiles[0].text })
  const reveal = page.getByTestId('coach-startup-reveal')
  await reveal.getByText('Checking connection…').waitFor()
  const logo = page.getByTestId('coach-startup-logo')
  await logo.waitFor({ state: 'visible' })
  assert.equal(await logo.evaluate(node => getComputedStyle(node).opacity), '1')
  assert.equal(await page.getByTestId('coach-startup-arcs').count(), 0, 'Reduce Motion shows only the finished mark')
  assert.equal(await page.getByTestId('coach-startup-crest').count(), 0)
  await page.evaluate(() => {
    window.auth = { startupState: 'READY_SIGNED_IN', session: { user: { id: 'coach' } } }
    window.render()
  })
  const homeText = page.getByText('Coach Home')
  const loadingHome = page.getByText('Loading Home', { exact: true })
  await loadingHome.waitFor({ state: 'attached' })
  assert.equal(await loadingHome.locator('xpath=..').getAttribute('aria-hidden'), 'true')
  assert.equal(await reveal.count(), 1)
  await page.evaluate(() => {
    window.workspaceReady = true
    window.render()
  })
  await reveal.waitFor({ state: 'detached', timeout: 500 })
  assert.notEqual(await homeText.locator('xpath=..').getAttribute('aria-hidden'), 'true')
  await page.evaluate(() => { window.auth = { startupState: 'BOOTING' }; window.render() })
  await page.getByText('Ordinary loader').waitFor()
  assert.equal(await reveal.count(), 0)
  assert.deepEqual(errors, [])

  for (const [auth, destination] of [
    [{ startupState: 'READY_SIGNED_OUT' }, 'Sign in'],
    [{ startupState: 'READY_SIGNED_IN', session: { user: { id: 'coach' } }, isLocked: true }, 'Unlock Coach'],
    [{ startupState: 'RECOVERABLE_ERROR' }, 'Recovery'],
  ]) {
    await page.reload()
    await page.setContent(markup)
    await page.evaluate(() => { window.auth = { startupState: 'BOOTING' } })
    await page.addScriptTag({ content: result.outputFiles[0].text })
    await reveal.waitFor()
    await page.evaluate(value => { window.auth = value; window.render() }, auth)
    await page.getByText(destination).waitFor()
    assert.equal(await reveal.count(), 0)
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.reload()
  await page.setContent(markup)
  await page.evaluate(() => { window.auth = { startupState: 'BOOTING' } })
  await page.addScriptTag({ content: result.outputFiles[0].text })
  await page.evaluate(() => {
    window.auth = { startupState: 'READY_SIGNED_IN', session: { user: { id: 'coach' } } }
    window.render()
  })
  const crest = page.getByTestId('coach-startup-crest')
  await crest.waitFor({ state: 'attached', timeout: 2000 })
  const animation = await crest.evaluate(node => new Promise(resolve => {
    const finale = document.querySelector('[data-testid="coach-startup-logo"]')
    const transforms = new Set()
    const fades = new Set()
    const start = performance.now()
    const sample = () => {
      const style = getComputedStyle(node)
      const opacity = Number(style.opacity)
      if (opacity > 0 && opacity < 1) fades.add(style.opacity)
      if (opacity > 0.05) transforms.add(style.transform)
      if (Number(getComputedStyle(finale).opacity) === 1 || performance.now() - start > 3100) {
        resolve({ poses: transforms.size, fades: fades.size, finalOpacity: getComputedStyle(finale).opacity })
        return
      }
      requestAnimationFrame(sample)
    }
    sample()
  }))
  assert.ok(animation.poses > 8, 'The crest moves continuously through the reveal')
  assert.ok(animation.fades > 8, 'The artwork fades through intermediate opacity values')
  assert.equal(animation.finalOpacity, '1')
  assert.equal(await reveal.count(), 1, 'A completed reveal covers Home until there is useful data')
  assert.equal(await loadingHome.locator('xpath=..').getAttribute('aria-hidden'), 'true')
  await page.evaluate(() => { window.workspaceReady = true; window.render() })
  await reveal.waitFor({ state: 'detached', timeout: 500 })
  await homeText.waitFor()

  await page.reload()
  await page.setContent(markup)
  await page.evaluate(() => {
    window.auth = { startupState: 'READY_SIGNED_IN', session: { user: { id: 'coach' } } }
    window.workspaceReady = true
  })
  const fastStart = Date.now()
  await page.addScriptTag({ content: result.outputFiles[0].text })
  await reveal.waitFor()
  await homeText.waitFor({ state: 'attached' })
  assert.equal(await homeText.locator('xpath=..').getAttribute('aria-hidden'), 'true')
  await reveal.waitFor({ state: 'detached', timeout: 3000 })
  await homeText.waitFor()
  assert.ok(Date.now() - fastStart >= 950, 'A fast cached Home lets the cold-start reveal finish')
  assert.deepEqual(errors, [])
  console.log('PASS: cold-start motion stays visible on a fast Home, covers a slow Home, honors Reduce Motion, and yields to sign-in, unlock and recovery.')
} finally {
  await browser.close()
}
