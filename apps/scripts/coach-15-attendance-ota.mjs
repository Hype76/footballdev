import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Last published Coach 1.5 group 8c5f1711-3fca-49a6-8776-b5c40c685cbf.
// Retain its entire app and shared UI, including the appVersion runtime policy.
const public15 = 'cd95f77cc2853ffe0fb836e84ae6739b7b00378a'
const public16 = '14ccfb0a22471b6bb9838595a6ed6c68ab277266'
const fixes = [
  'apps/coach-mobile/src/CoachPhase31EScreens.js',
  'apps/coach-mobile/src/offline.js',
  'apps/mobile-core/src/attendanceCommandData.js',
]

export function withCoach15Attendance(root, head, env, publish) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  assert.equal(git('rev-parse', 'HEAD'), head)
  assert.equal(git('status', '--porcelain'), '')
  assert.equal(git('rev-parse', head + '^'), '5e7b7243abb825c6692386a95270a2ba6cbb1c2b')
  assert.equal(git('diff', '--name-only', public15, public16, '--', ...fixes), '')
  const inputs = ['apps/coach-mobile', 'apps/mobile-core', 'src']
  const tooling = ['apps/coach-mobile/package-lock.json', 'apps/coach-mobile/package.json']
  assert.deepEqual(git('diff', '--name-only', public16, head, '--', ...inputs).split('\n'), [...tooling, ...fixes])
  const previous = JSON.parse(git('show', public16 + ':' + tooling[1]))
  previous.overrides.glob = '15.0.7'
  previous.overrides.minimatch = '11.0.15'
  assert.deepEqual(JSON.parse(git('show', head + ':' + tooling[1])), previous)
  const scratch = resolve(root, '.security-artifacts')
  mkdirSync(scratch, { recursive: true })
  const stage = mkdtempSync(resolve(scratch, 'ota15-'))
  try {
    const archive = resolve(stage, 'source.tar')
    execFileSync('git', ['archive', '--format=tar', '-o', archive, public15, ...inputs], { cwd: root })
    execFileSync('tar', ['-xf', archive, '-C', stage])
    for (const file of fixes) {
      writeFileSync(resolve(stage, file), execFileSync('git', ['show', head + ':' + file], { cwd: root, maxBuffer: 4194304 }))
    }
    const app = resolve(stage, 'apps/coach-mobile')
    // Use the dependencies that passed the current release gate, including
    // patched tooling. Native modules are unchanged between the two releases.
    cpSync(resolve(root, 'apps/coach-mobile/node_modules'), resolve(app, 'node_modules'), { recursive: true, dereference: true })
    const config = JSON.parse(execFileSync(process.execPath, ['-p', "JSON.stringify(require('./app.config.js').expo)"], {
      cwd: app, env, encoding: 'utf8',
    }))
    assert.equal(config.version, '1.5.0')
    assert.deepEqual(config.runtimeVersion, { policy: 'appVersion' })
    assert.equal(config.ios.bundleIdentifier, 'com.footballplayer.coach')
    assert.equal(config.android.package, 'com.footballplayer.coach')
    assert.equal(config.extra.eas.projectId, '347965b1-f32f-47b1-8c86-7aa910fe2cb5')
    publish(app)
  } finally {
    rmSync(stage, { recursive: true, force: true, maxRetries: 3 })
  }
}
