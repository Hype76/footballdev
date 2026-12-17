import { execFileSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { assertQaUploadBuild, assertQaUploadProfile } from './mobile-qa-upload-core.mjs'
import { assertEasLogin } from './mobile-eas-auth.mjs'
import { coach160PublicRelease, mobile150PublicRelease, mobileApps } from './mobile-apps.mjs'
import { loadMobileLocalEnv } from './mobile-local-env.mjs'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const [appRole, platform, profile = 'store-test'] = process.argv.slice(2)

const allowedPlatforms = new Set(['android', 'ios'])
const allowedProfiles = new Set(['store-test', 'store-live', 'store-qa'])
const qaUpload = profile === 'store-qa'
const authorisedParentProductionReferences = new Set([
  'FP-MOBILE-PARENT-IOS-BLACK-SCREEN-AND-PLAY-CLOSED-TEST-28',
  'FP-MOBILE-LIVE-QA-CROSSPRODUCT-CORRECTIVE-MASTER-34',
])
const app = mobileApps.find((candidate) => candidate.appRole === appRole)
const submissionConfirmed = (process.env.MOBILE_SUBMISSION_CONFIRMED || '').trim().toLowerCase() === 'true'
const iosInternalTestersConfirmed = (process.env.MOBILE_IOS_INTERNAL_TESTERS_CONFIRMED || '').trim().toLowerCase() === 'true'
const promotionReference = (process.env.MOBILE_PRODUCTION_PROMOTION_REFERENCE || '').trim()
const submissionBuildId = (process.env.MOBILE_SUBMISSION_BUILD_ID || '').trim()
const qaUploadConfirmed = (process.env.MOBILE_QA_UPLOAD_CONFIRMED || '').trim().toLowerCase() === 'true'

if (!app) {
  console.error('Unknown mobile app role. Expected coach or parent.')
  process.exit(1)
}

if (!allowedPlatforms.has(platform)) {
  console.error('Unknown submit platform. Expected android or ios.')
  process.exit(1)
}

if (!allowedProfiles.has(profile)) {
  console.error('Unknown submit profile. Expected store-test, store-live or store-qa.')
  process.exit(1)
}

const release = appRole === 'coach' ? coach160PublicRelease : mobile150PublicRelease
const publicSubmission = (profile === 'store-live' || qaUpload)
  && promotionReference === release.reference
  && createRequire(import.meta.url)(resolve(repoRoot, app.appConfig)).expo.version === release.version

const authorisedProductionSubmission = publicSubmission || (
  promotionReference === 'FP-MOBILE-CALENDAR-BACKGROUND-ACTIONS-271026'
  || promotionReference === 'FP-MOBILE-PARENT-COACH-FINAL-PUBLIC-RELEASE-MASTER-39'
  || promotionReference === 'FP-MOBILE-SIMON-FEEDBACK-55'
  || promotionReference === 'FP-MOBILE-USABILITY-OFFLINE-57'
  || promotionReference === 'FP-MOBILE-CHAT-NOTIFY-PERF-58'
  || promotionReference === 'FP-MOBILE-POLLS-MATCH-SAVE-59'
  || promotionReference === 'FP-MOBILE-CHAT-SESSIONS-POLL-60'
  || promotionReference === 'FP-MOBILE-FEEDBACK-CORRECTIVE-61'
  || promotionReference === 'FP-MOBILE-FIXTURE-CALENDAR-TERMINOLOGY-62'
  || promotionReference === 'FP-MOBILE-COACH-FIXTURE-CREATE-CRASH-63'
  || promotionReference === 'FP-MOBILE-FEEDBACK-CORRECTIVE-64'
  || promotionReference === 'FP-MOBILE-COMPACTION-ATTENTION-65'
  || promotionReference === 'FP-MOBILE-NOTIFICATIONS-PROFILE-66'
  || promotionReference === 'FP-MOBILE-INVITES-PDF-SCROLL-67'
  || promotionReference === 'FP-PARENT-NOTIFICATION-CALENDAR-FORMATION-68'
  || promotionReference === 'FP-INVITES-NOTIFICATIONS-69'
  || promotionReference === 'FP-MOBILE-CORRECTIVE-70'
  || promotionReference === 'FP-MOBILE-CORRECTIVE-71'
  || promotionReference === 'FP-INVITES-NOTIFICATIONS-AUDIT-72'
  || promotionReference === 'FP-TRAINING-RSVP-CHAT-DND-73'
  || promotionReference === 'FP-PUBLIC-RELEASE-AUDIT-74'
  || (appRole === 'parent' && promotionReference === 'FP-MOBILE-FEEDBACK-CALENDAR-STATS-132')
  || (platform === 'ios' && appRole === 'parent' && authorisedParentProductionReferences.has(promotionReference))
  || (appRole === 'coach' && promotionReference === 'FP-MOBILE-COACH-FORMATION-AUTOUPDATE-49')
  || (appRole === 'coach' && promotionReference === 'FP-MOBILE-COACH-FORMATION-STEPPER-50')
  || (appRole === 'coach' && promotionReference === 'FP-MOBILE-COACH-FORMATION-DRAG-51')
  || (appRole === 'coach' && promotionReference === 'FP-MOBILE-COACH-RESOURCES-MATCH-LINK-CORRECTIVE-53')
  || (appRole === 'coach' && promotionReference === 'FP-MOBILE-COACH-FORM-SELECTION-CORRECTIVE-54')
  || (platform === 'ios' && appRole === 'coach' && [
    'FP-MOBILE-COACH-PRODUCTION-PROMOTION-MASTER-32',
    'FP-MOBILE-COACH-LIVE-QA-CORRECTIVE-35',
    'FP-MOBILE-COACH-DEVICE-CORRECTIVE-40',
    'FP-MOBILE-COACH-DEVICE-CORRECTIVE-41',
  ].includes(promotionReference))
)

const reportBeta = qaUpload && appRole === 'coach' && promotionReference === 'FP-COACH-REPORT-BETA-20261214'
  && createRequire(import.meta.url)(resolve(repoRoot, app.appConfig)).expo.version === mobile150PublicRelease.version
if ((profile === 'store-live' && !authorisedProductionSubmission)
  || (qaUpload && !reportBeta && !publicSubmission && promotionReference !== 'FP-MOBILE-CALENDAR-BACKGROUND-ACTIONS-271026'
    && promotionReference !== 'FP-MOBILE-LIVE-MATCH-112-20261103'
    && promotionReference !== 'FP-MOBILE-500MB-LIVE-CLOCK-112-20261103'
    && promotionReference !== 'FP-MOBILE-SATELLITE-PARITY-112-20261110'
    && !(appRole === 'coach' && promotionReference === 'FP-COACH-OFFLINE-15MB-20261102'))) {
  console.error(platform === 'ios'
    ? 'Production iOS submission not authorised for this app and reference.'
    : 'Production Android submission not authorised for this app and reference.')
  console.error('Reason: production_build_not_authorised')
  process.exit(1)
}

if ((profile === 'store-live' || qaUpload) && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(submissionBuildId)) {
  console.error('Production store submission requires the exact completed EAS build ID in MOBILE_SUBMISSION_BUILD_ID.')
  console.error('Reason: production_submission_build_id_required')
  process.exit(1)
}

if (qaUpload && !qaUploadConfirmed) {
  console.error('Internal QA upload requires MOBILE_QA_UPLOAD_CONFIRMED=true, the exact completed build ID, and verified tester access.')
  process.exit(1)
}

if (!qaUpload && !submissionConfirmed) {
  console.error('Mobile store submission is blocked until final external QA is confirmed.')
  console.error('Complete store records, reviewer credentials, screenshots, reviewer notes, physical device QA, notification QA, and private release evidence first.')
  console.error('Then rerun with MOBILE_SUBMISSION_CONFIRMED=true.')
  process.exit(1)
}

if (platform === 'ios' && !iosInternalTestersConfirmed) {
  console.error('iOS submission is blocked until Steve and Simon are confirmed as active Internal Testers for both Coach and Parents.')
  console.error('Confirm both users have App Store Connect access to both apps and belong to each app Internal Testers group.')
  console.error('Then rerun with MOBILE_IOS_INTERNAL_TESTERS_CONFIRMED=true.')
  console.error('Reason: ios_internal_testers_not_confirmed')
  process.exit(1)
}

assertEasLogin()

if (qaUpload || publicSubmission) {
  const require = createRequire(import.meta.url)
  const config = require(resolve(repoRoot, app.appConfig)).expo
  const easConfig = require(resolve(repoRoot, app.easConfig))
  if (qaUpload) assertQaUploadProfile(easConfig.submit['store-qa'], appRole)
  const build = JSON.parse(execFileSync('npx', ['eas-cli', 'build:view', submissionBuildId, '--json'], {
    cwd: resolve(repoRoot, app.path), encoding: 'utf8', shell: process.platform === 'win32',
  }))
  assertQaUploadBuild(build, { appRole, platform, reportBeta, projectId: config.extra.eas.projectId,
    version: reportBeta && platform === 'ios' ? '1.5.1' : config.version,
    head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim() })
  if (qaUpload) console.log('Internal QA upload only. Physical-device acceptance and public store release remain pending.')
}

const resolvedBuildProfile = qaUpload ? 'store-live' : profile
const easEnvironment = resolvedBuildProfile === 'store-live' ? 'production' : 'preview'
console.log(`Validating the resolved ${appRole} ${profile} EAS environment without printing values.`)
const resolvedEnvironmentCommand = `node ../scripts/mobile-resolved-environment-check.mjs ${appRole} ${resolvedBuildProfile}`
const resolvedEnvironmentArgument = process.platform === 'win32' ? `"${resolvedEnvironmentCommand}"` : resolvedEnvironmentCommand
execFileSync('npx', ['eas-cli', 'env:exec', easEnvironment, resolvedEnvironmentArgument, '--non-interactive'], {
  cwd: resolve(repoRoot, app.path),
  env: {
    ...process.env,
    ...loadMobileLocalEnv(repoRoot, app.path),
    EXPO_PUBLIC_BUILD_PROFILE: resolvedBuildProfile,
  },
  stdio: 'inherit',
  shell: process.platform === 'win32',
})

console.log(`Running mobile release gate before ${app.expectedName} ${profile} ${platform} submit.`)
execFileSync('npm', ['run', 'mobile:release-check'], {
  cwd: repoRoot,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})

console.log(`Release gate passed. Starting EAS submit for ${app.expectedName} ${profile} ${platform}.`)
const submitArgs = ['eas-cli', 'submit', '--profile', profile, '--platform', platform]
if (platform === 'ios') submitArgs.push('--groups', 'Internal Testers')
if (profile === 'store-live' || qaUpload) {
  submitArgs.push('--id', submissionBuildId)
  submitArgs.push('--non-interactive', '--no-wait')
}
const shellSubmitArgs = process.platform === 'win32'
  ? submitArgs.map((arg) => arg === 'Internal Testers' ? '"Internal Testers"' : arg)
  : submitArgs
execFileSync('npx', shellSubmitArgs, {
  cwd: resolve(repoRoot, app.path),
  env: {
    ...process.env,
    ...loadMobileLocalEnv(repoRoot, app.path),
  },
  stdio: 'inherit',
  shell: process.platform === 'win32',
})
