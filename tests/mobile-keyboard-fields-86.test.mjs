import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createCoachScrollBounds } from '../apps/coach-mobile/src/coachScrollBounds.js'

const coachApp = await readFile(new URL('../apps/coach-mobile/App.js', import.meta.url), 'utf8')

test('Coach uses the native Android keyboard resize and applies root keyboard padding on iOS', async () => {
  const config = await readFile(new URL('../apps/mobile-core/appConfig.cjs', import.meta.url), 'utf8')
  assert.match(config, /softwareKeyboardLayoutMode: 'resize'/)
  assert.match(coachApp, /import \{[^}]*\bKeyboardAvoidingView,[^}]*\} from 'react-native'/)
  assert.match(coachApp, /<KeyboardAvoidingView[\s\S]*behavior="padding"[\s\S]*enabled=\{Platform\.OS === 'ios'\}[\s\S]*style=\{styles\.keyboardShell\}/)
  assert.match(coachApp, /const renderContentViewport = [\s\S]*?<ScrollView[\s\S]*?\{content\}[\s\S]*?<\/ScrollView>/)
  assert.match(coachApp, /<CoachRoute[\s\S]*?renderMatchDayViewport=\{activeRoute === 'matchday' \? renderContentViewport : undefined\}/)
  assert.match(coachApp, /<KeyboardAvoidingView[\s\S]*?\{activeRoute === 'matchday' \? coachRoute : renderContentViewport\(coachRoute\)\}[\s\S]*?<PrimaryNavigation[\s\S]*?<CoachQuickActions[\s\S]*?<\/KeyboardAvoidingView>/)
  assert.match(coachApp, /automaticallyAdjustKeyboardInsets=\{false\}/)
  assert.match(coachApp, /keyboardDismissMode=\{Platform\.OS === 'ios' \? 'interactive' : 'on-drag'\}/)
  assert.match(coachApp, /keyboardShouldPersistTaps="handled"/)
  const dragBody = coachApp.match(/onScrollBeginDrag=\{\(event\) => \{([\s\S]*?)\n\s*\}\}/)?.[1]
  assert.match(dragBody, /scrollBounds\.handlers\.onScrollBeginDrag\(event\)\s*Keyboard\.dismiss\(\)/)
  assert.match(coachApp, /keyboardShell: \{ flex: 1, minHeight: 0, overflow: 'hidden' \}/)
  assert.match(coachApp, /!keyboardVisible \? <PrimaryNavigation/)
  assert.match(coachApp, /!keyboardVisible && !checkingConnection && quickActionVisibility\.ready/)
  assert.match(coachApp, /<CoachKeyboardFocusContext\.Provider value=\{keyboardViewport\.ensureFocusedField\}/)
  assert.match(coachApp, /onLayout=\{event => \{ scrollBounds\.handlers\.onLayout\(event\); [^\r\n]*keyboardViewport\.ensureFocusedField\(\) \}\}/)
})

test('starting a drag dismisses the keyboard and keeps native gesture ownership', () => {
  const match = coachApp.match(/onScrollBeginDrag=\{\(event\) => \{([\s\S]*?)\n\s*\}\}/)
  assert.ok(match, 'The shared Coach scroller handles drag dismissal')
  const corrections = [], pending = new Map(), cancelledFrames = []
  const pendingScrollRestoreRef = { current: 17 }
  let nextId = 0, dismissals = 0
  const bounds = createCoachScrollBounds(value => corrections.push(value), {
    setTimeout(callback) { pending.set(++nextId, callback); return nextId },
    clearTimeout(id) { pending.delete(id) },
  })
  const drag = new Function('scrollBounds', 'Keyboard', 'event', 'pendingScrollRestoreRef', 'cancelAnimationFrame', match[1])
  bounds.handlers.onLayout({ nativeEvent: { layout: { height: 480 } } })
  bounds.handlers.onContentSizeChange(390, 200)
  drag(bounds, { dismiss() { dismissals++ } }, { nativeEvent: {} }, pendingScrollRestoreRef, id => cancelledFrames.push(id))
  bounds.handlers.onScroll({ nativeEvent: { contentOffset: { y: 700 } } })
  for (const callback of pending.values()) callback()
  assert.equal(dismissals, 1)
  assert.deepEqual(cancelledFrames, [17], 'A pending route reset is cancelled before native drag ownership begins')
  assert.equal(pendingScrollRestoreRef.current, null)
  assert.deepEqual(corrections, [], 'Keyboard dismissal cannot force a scroll correction during a drag')
  bounds.dispose()
})

test('non-home Coach routes have no unrelated pull-to-refresh control', () => {
  assert.match(coachApp, /refreshControl=\{\(\s*activeRoute === 'home' \? \([\s\S]*?onRefresh=\{\(\) => loadHome\(\{ refresh: true \}\)\}[\s\S]*?\) : undefined\s*\)\}/)
  assert.match(coachApp, /alwaysBounceVertical=\{false\}/)
  assert.match(coachApp, /scrollToOverflowEnabled=\{false\}/)
})
