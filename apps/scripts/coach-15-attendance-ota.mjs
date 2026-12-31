import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'

// Reconstruct Coach 1.5 group c09c5fd7-62d6-443d-a4dd-b8f689ac50d0.
// Retain its entire app and shared UI, including the appVersion runtime policy.
const public15 = 'cd95f77cc2853ffe0fb836e84ae6739b7b00378a'
const public16 = '14ccfb0a22471b6bb9838595a6ed6c68ab277266'
const attendanceHead = 'ec70c5f969d7f183c18e42660162ec338a478456'
// Last verified 1.5 production group 6c8d2140-4c05-4a4d-a0be-34d0b1571a8b.
const last15 = '257ef66eb22f4b73efe8434f3a840224d1f079a1'
const last16 = '55dd18fdabb49f6504d4beb0951c9c2112f51793'
// Coach 1.5 and 1.6 previously shipped the same assessment patch from PR 464.
const priorRelease = 'e482bac9eb6d74fc04e50e7c1eca7bb6b79b76ee'
const parentOnlyFiles = ['apps/mobile-core/src/data.js', 'src/lib/domain/polls.js', 'src/lib/parent-plan-access.js', 'src/pages/ParentPollsPage.jsx']
const newFiles = [
  'apps/coach-mobile/src/TeamAssessmentEditor.js',
  'apps/coach-mobile/src/TeamAssessmentWorkspace.js',
  'apps/coach-mobile/src/coachTeamAssessments.js',
]
const assessmentFiles = [
  'apps/coach-mobile/src/CoachDevelopmentTemplateBuilder.js',
  'apps/coach-mobile/src/CoachPhase31EScreens.js',
  'apps/coach-mobile/src/DevelopmentOfflineEditor.js',
  'apps/coach-mobile/src/coachOfflineStorageBudget.js',
  'apps/coach-mobile/src/developmentAutosaveQueue.js',
  'apps/coach-mobile/src/offline.js',
  'apps/mobile-core/src/coachVersionedOfflineStore.js',
  'apps/mobile-core/src/offlineStorageCore.js',
]
const fixtureHead = '56b2c10ecbc12cff1487cc2203f00320bf6573df'
const fixtureAndLinkFiles = [
  'apps/coach-mobile/App.js',
  'apps/coach-mobile/src/CoachFixtureForm.js',
  'apps/coach-mobile/src/CoachMatchDayScreen.js',
  'apps/coach-mobile/src/CoachMatchInviteTable.js',
  'apps/coach-mobile/src/CoachOperationalScreens.js',
  'apps/coach-mobile/src/CoachPhase31EScreens.js',
  'apps/mobile-core/src/NotificationCategorySettings.js',
  'apps/mobile-core/src/PinnedEventNotes.js',
  'apps/mobile-core/src/coachMatchDayData.js',
  'apps/mobile-core/src/coachMatchDayNormalization.js',
  'apps/mobile-core/src/notificationCategories.js',
  'apps/mobile-core/src/postedLinks.js',
]
const fixes = [
  'apps/coach-mobile/src/CoachPhase31EScreens.js',
  'apps/coach-mobile/src/offline.js',
  'apps/mobile-core/src/attendanceCommandData.js',
]

export function withCoach15Attendance(root, head, env, publish) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  assert.equal(git('rev-parse', 'HEAD'), head)
  assert.equal(git('status', '--porcelain'), '')
  assert.equal(git('rev-parse', head + '^'), priorRelease)
  assert.equal(git('rev-parse', priorRelease + '^'), last16)
  assert.deepEqual(git('diff', '--name-only', priorRelease, head, '--', 'apps/coach-mobile', 'apps/mobile-core', 'src').split('\n'),
    [...parentOnlyFiles, ...newFiles, 'apps/coach-mobile/src/CoachPhase31EScreens.js', 'apps/coach-mobile/src/CoachDevelopmentTemplateBuilder.js', 'apps/coach-mobile/src/DevelopmentOfflineEditor.js', 'apps/coach-mobile/src/offline.js'].sort())
  const tooling = ['apps/coach-mobile/package-lock.json', 'apps/coach-mobile/package.json']
  assert.deepEqual(git('diff', '--name-only', last16, head, '--', 'apps/coach-mobile', 'apps/mobile-core', 'src').split('\n'), [...tooling, ...assessmentFiles, ...newFiles, ...parentOnlyFiles].sort())
  assert.equal(git('rev-parse', last15 + '^'), fixtureHead)
  assert.deepEqual(git('diff', '--name-only', fixtureHead, last15, '--', 'apps/coach-mobile', 'apps/mobile-core').split('\n'), [
    'apps/coach-mobile/src/CoachFixtureForm.js', 'apps/mobile-core/src/coachMatchDayData.js', 'apps/mobile-core/src/coachMatchDayNormalization.js',
  ])
  assert.equal(git('diff', '--name-only', public15, public16, '--', ...fixes), '')
  const inputs = ['apps/coach-mobile', 'apps/mobile-core', 'src']
  assert.deepEqual(git('diff', '--name-only', public16, attendanceHead, '--', ...inputs).split('\n'), [...tooling, ...fixes])
  const previous = JSON.parse(git('show', public16 + ':' + tooling[1]))
  previous.overrides.glob = '15.0.9'
  previous.overrides.minimatch = '11.0.20'
  previous.overrides.tar = '8.1.12'
  assert.deepEqual(JSON.parse(git('show', last16 + ':' + tooling[1])), previous)
  // The release gate verifies the exact transitive overrides and lock graph.
  const current = JSON.parse(git('show', head + ':' + tooling[1]))
  assert.deepEqual({ ...current, overrides: previous.overrides }, previous)
  const approved = JSON.parse(git('show', head + ':security/reviewed-source-remediations.json'))
  for (const file of tooling) {
    assert.equal(createHash('sha256').update(execFileSync('git', ['show', head + ':' + file])).digest('hex'),
      approved.dependencyRemediation.changedSourceHashes[file])
  }
  const scratch = resolve(root, '.security-artifacts')
  mkdirSync(scratch, { recursive: true })
  const stage = mkdtempSync(resolve(scratch, 'ota15-'))
  try {
    const archive = resolve(stage, 'source.tar')
    execFileSync('git', ['archive', '--format=tar', '-o', archive, public15, ...inputs], { cwd: root })
    execFileSync('tar', ['-xf', archive, '-C', stage])
    for (const file of fixes) {
      writeFileSync(resolve(stage, file), execFileSync('git', ['show', attendanceHead + ':' + file], { cwd: root, maxBuffer: 4194304 }))
    }
    // Apply only this release's diff. Copying whole screens would import
    // unrelated 1.6 UI and change the 1.5 social report configuration.
    assert.deepEqual(git('diff', '--name-only', attendanceHead, last15, '--', ...inputs.slice(0, 2)).split('\n'), [...tooling, ...fixtureAndLinkFiles].sort())
    const patch = execFileSync('git', ['diff', '--no-ext-diff', '--no-renames', attendanceHead, last15, '--', ...fixtureAndLinkFiles], { cwd: root })
    execFileSync('git', ['apply', '--no-index', '--directory=.security-artifacts/' + basename(stage), '-'], { cwd: root, input: patch })
    // Refuse to replace a file if the reconstructed 1.5 baseline differs.
    for (const file of assessmentFiles) {
      assert.equal(git('hash-object', resolve(stage, file)), git('rev-parse', last16 + ':' + file))
      writeFileSync(resolve(stage, file), execFileSync('git', ['show', head + ':' + file], { cwd: root }))
    }
    for (const file of newFiles) {
      assert.equal(git('diff', '--name-status', last16, head, '--', file), 'A\t' + file)
      writeFileSync(resolve(stage, file), execFileSync('git', ['show', head + ':' + file]), { flag: 'wx' })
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
