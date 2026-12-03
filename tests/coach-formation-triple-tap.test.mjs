import assert from 'node:assert/strict'
import test from 'node:test'
import { isFormationMarkerTap } from '../apps/coach-mobile/src/formationMarkerTapCore.js'

test('released marker taps select immediately while drag and scroll gestures do not', () => {
  const tap = { dx: 2, dy: 3 }
  assert.equal(isFormationMarkerTap(tap, { dragging: false, movedBeforeHold: false }), true)
  assert.equal(isFormationMarkerTap(tap, { dragging: true, movedBeforeHold: false }), false)
  assert.equal(isFormationMarkerTap(tap, { dragging: false, movedBeforeHold: true }), false)
  assert.equal(isFormationMarkerTap({ dx: 8, dy: 8 }, { dragging: false, movedBeforeHold: false }), false)
})
