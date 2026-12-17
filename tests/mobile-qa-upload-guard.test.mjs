import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { assertQaUploadBuild, assertQaUploadProfile } from '../apps/scripts/mobile-qa-upload-core.mjs'

const expected = { appRole: 'parent', projectId: 'parent-project', head: 'a'.repeat(40), version: '1.1.0', platform: 'ios' }
const valid = () => ({ status: 'FINISHED', platform: 'IOS', app: { id: 'parent-project' }, appIdentifier: 'com.footballplayer.parents',
  distribution: 'STORE', buildProfile: 'store-live', updateChannel: { name: 'production' }, gitCommitHash: expected.head,
  appVersion: '1.1.0', runtime: { version: '1.1.0' }, isForIosSimulator: false })

test('internal QA requires the exact completed app, source, native version and production environment artifact', () => {
  assert.doesNotThrow(() => assertQaUploadBuild(valid(), expected))
  for (const values of [{ status: 'IN_PROGRESS' }, { platform: 'ANDROID' }, { app: { id: 'other-project' } },
    { appIdentifier: 'com.footballplayer.coach' }, { distribution: 'INTERNAL' }, { buildProfile: 'store-test' },
    { updateChannel: { name: 'preview' } }, { gitCommitHash: 'b'.repeat(40) }, { appVersion: '1.0.22' },
    { runtime: { version: '1.0.22' } }, { isForIosSimulator: true }]) {
    assert.throws(() => assertQaUploadBuild({ ...valid(), ...values }, expected))
  }
})

test('QA profile cannot target public production or another Apple app', () => {
  const profile = { android: { track: 'internal', releaseStatus: 'completed', changesNotSentForReview: false }, ios: { ascAppId: '6772061464' } }
  assert.doesNotThrow(() => assertQaUploadProfile(profile, 'parent'))
  assert.throws(() => assertQaUploadProfile({ ...profile, android: { ...profile.android, track: 'production' } }, 'parent'))
  assert.throws(() => assertQaUploadProfile({ ...profile, ios: { ascAppId: '6772059305' } }, 'parent'))
})

test('QA upload flag cannot unlock public release or skip explicit internal-upload confirmation', () => {
  for (const [profile, expectedMessage] of [['store-live', 'final external QA'], ['store-qa', 'MOBILE_QA_UPLOAD_CONFIRMED=true']]) {
    const result = spawnSync(process.execPath, ['apps/scripts/mobile-submit-guard.mjs', 'parent', 'ios', profile], {
      encoding: 'utf8', env: { ...process.env, MOBILE_SUBMISSION_CONFIRMED: 'false', MOBILE_QA_UPLOAD_CONFIRMED: profile === 'store-live' ? 'true' : 'false',
        MOBILE_PRODUCTION_PROMOTION_REFERENCE: 'FP-MOBILE-CALENDAR-BACKGROUND-ACTIONS-271026',
        MOBILE_SUBMISSION_BUILD_ID: '11111111-1111-4111-8111-111111111111' },
    })
    assert.equal(result.status, 1)
    assert.ok(`${result.stdout}${result.stderr}`.includes(expectedMessage))
  }
})

test('1.1.2 satellite parity authorises private builds and uploads without opening public submission', () => {
  const env = {
    ...process.env,
    MOBILE_PRODUCTION_PROMOTION_REFERENCE: 'FP-MOBILE-SATELLITE-PARITY-112-20261110',
    MOBILE_NATIVE_BUILD_CONFIRMED: 'false',
    MOBILE_SUBMISSION_CONFIRMED: 'true',
    MOBILE_QA_UPLOAD_CONFIRMED: 'false',
    MOBILE_SUBMISSION_BUILD_ID: '11111111-1111-4111-8111-111111111111',
  }
  for (const app of ['coach', 'parent']) {
    for (const platform of ['ios', 'android']) {
      const build = spawnSync(process.execPath, ['apps/scripts/mobile-build-guard.mjs', app, 'store-live', platform], { env, encoding: 'utf8' })
      assert.equal(build.status, 1)
      assert.match(build.stderr, /MOBILE_NATIVE_BUILD_CONFIRMED=true/)

      const upload = spawnSync(process.execPath, ['apps/scripts/mobile-submit-guard.mjs', app, platform, 'store-qa'], { env, encoding: 'utf8' })
      assert.equal(upload.status, 1)
      assert.match(upload.stderr, /MOBILE_QA_UPLOAD_CONFIRMED=true/)

      const publicSubmit = spawnSync(process.execPath, ['apps/scripts/mobile-submit-guard.mjs', app, platform, 'store-live'], { env, encoding: 'utf8' })
      assert.equal(publicSubmit.status, 1)
      assert.match(publicSubmit.stderr, /production_build_not_authorised/)
    }
  }
})

test('Coach 1.6 and Parent 1.5 preserve native build and public submission gates for both apps', () => {
  const env = {
    ...process.env,
    MOBILE_PRODUCTION_PROMOTION_REFERENCE: 'FP-MOBILE-PUBLIC-150-20261125',
    MOBILE_NATIVE_BUILD_CONFIRMED: 'false',
    MOBILE_SUBMISSION_CONFIRMED: 'false',
    MOBILE_QA_UPLOAD_CONFIRMED: 'false',
    MOBILE_SUBMISSION_BUILD_ID: '',
  }
  for (const app of ['coach', 'parent']) {
    env.MOBILE_PRODUCTION_PROMOTION_REFERENCE = app === 'coach' ? 'FP-COACH-PUBLIC-160-20261217' : 'FP-MOBILE-PUBLIC-150-20261125'
    for (const platform of ['ios', 'android']) {
      const build = spawnSync(process.execPath, ['apps/scripts/mobile-build-guard.mjs', app, 'store-live', platform], { env, encoding: 'utf8' })
      assert.equal(build.status, 1)
      assert.match(build.stderr, /MOBILE_NATIVE_BUILD_CONFIRMED=true/)

      const args = ['apps/scripts/mobile-submit-guard.mjs', app, platform, 'store-live']
      const noBuild = spawnSync(process.execPath, args, { env, encoding: 'utf8' })
      assert.equal(noBuild.status, 1)
      assert.match(noBuild.stderr, /production_submission_build_id_required/)

      const noQa = spawnSync(process.execPath, args, { env: { ...env, MOBILE_SUBMISSION_BUILD_ID: '11111111-1111-4111-8111-111111111111' }, encoding: 'utf8' })
      assert.equal(noQa.status, 1)
      assert.match(noQa.stderr, /final external QA/)
    }
  }
})
