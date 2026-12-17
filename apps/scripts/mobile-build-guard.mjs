import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertEasLogin } from './mobile-eas-auth.mjs'
import { coach160PublicRelease, mobile150PublicRelease, mobileApps } from './mobile-apps.mjs'
import { loadMobileLocalEnv } from './mobile-local-env.mjs'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const [appRole, profile, platform] = process.argv.slice(2)

const allowedBuilds = new Set([
  'internal:android',
  'store-test:android',
  'store-test:ios',
  'internal-live:android',
  'store-live:ios',
])
const productionBuilds = new Set(['internal-live:android', 'internal-live:ios', 'store-live:android', 'store-live:ios'])
const authorisedParentProductionReferences = new Set([
  'FP-MOBILE-500MB-LIVE-CLOCK-112-20261103',
  'FP-MOBILE-LIVE-MATCH-112-20261103',
  'FP-MOBILE-CALENDAR-BACKGROUND-ACTIONS-271026',
  'FP-MOBILE-PARENT-IOS-BLACK-SCREEN-AND-PLAY-CLOSED-TEST-28',
  'FP-MOBILE-PARENT-LIVE-ACCOUNT-QA-CORRECTIVE-29',
  'FP-MOBILE-COMMS-POLLS-PRIVACY-CORRECTIVE-36',
  'FP-MOBILE-LIVE-QA-CROSSPRODUCT-CORRECTIVE-MASTER-34',
  'FP-MOBILE-PARENT-ASSESSMENT-CALENDAR-CORRECTIVE-38',
  'FP-MOBILE-PARENT-COACH-FINAL-PUBLIC-RELEASE-MASTER-39',
  'FP-MOBILE-FORMATION-NOTIFICATIONS-47',
  'FP-MOBILE-SIMON-FEEDBACK-55',
  'FP-MOBILE-USABILITY-OFFLINE-57',
  'FP-MOBILE-CHAT-NOTIFY-PERF-58',
  'FP-MOBILE-POLLS-MATCH-SAVE-59',
  'FP-MOBILE-CHAT-SESSIONS-POLL-60',
  'FP-MOBILE-FEEDBACK-CORRECTIVE-61',
  'FP-MOBILE-FIXTURE-CALENDAR-TERMINOLOGY-62',
  'FP-MOBILE-COACH-FIXTURE-CREATE-CRASH-63',
  'FP-MOBILE-FEEDBACK-CORRECTIVE-64',
  'FP-MOBILE-COMPACTION-ATTENTION-65',
  'FP-MOBILE-NOTIFICATIONS-PROFILE-66',
  'FP-MOBILE-INVITES-PDF-SCROLL-67',
  'FP-PARENT-NOTIFICATION-CALENDAR-FORMATION-68',
  'FP-INVITES-NOTIFICATIONS-69',
  'FP-MOBILE-CORRECTIVE-70',
  'FP-MOBILE-CORRECTIVE-71',
  'FP-INVITES-NOTIFICATIONS-AUDIT-72',
  'FP-TRAINING-RSVP-CHAT-DND-73',
  'FP-PUBLIC-RELEASE-AUDIT-74',
  'FP-MOBILE-FEEDBACK-CALENDAR-STATS-132',
])
const authorisedCoachProductionReferences = new Set([
  'FP-MOBILE-500MB-LIVE-CLOCK-112-20261103',
  'FP-MOBILE-LIVE-MATCH-112-20261103',
  'FP-COACH-OFFLINE-15MB-20261102',
  'FP-MOBILE-CALENDAR-BACKGROUND-ACTIONS-271026',
  'FP-MOBILE-COACH-PRODUCTION-PROMOTION-MASTER-32',
  'FP-MOBILE-COACH-LIVE-QA-CORRECTIVE-35',
  'FP-MOBILE-COMMS-POLLS-PRIVACY-CORRECTIVE-36',
  'FP-MOBILE-PARENT-COACH-FINAL-PUBLIC-RELEASE-MASTER-39',
  'FP-MOBILE-COACH-DEVICE-CORRECTIVE-40',
  'FP-MOBILE-COACH-DEVICE-CORRECTIVE-41',
  'FP-MOBILE-FORMATION-NOTIFICATIONS-47',
  'FP-MOBILE-COACH-FORMATION-AUTOUPDATE-49',
  'FP-MOBILE-COACH-FORMATION-STEPPER-50',
  'FP-MOBILE-COACH-FORMATION-DRAG-51',
  'FP-MOBILE-COACH-RESOURCES-MATCH-LINK-CORRECTIVE-53',
  'FP-MOBILE-COACH-FORM-SELECTION-CORRECTIVE-54',
  'FP-MOBILE-SIMON-FEEDBACK-55',
  'FP-MOBILE-USABILITY-OFFLINE-57',
  'FP-MOBILE-CHAT-NOTIFY-PERF-58',
  'FP-MOBILE-POLLS-MATCH-SAVE-59',
  'FP-MOBILE-CHAT-SESSIONS-POLL-60',
  'FP-MOBILE-FEEDBACK-CORRECTIVE-61',
  'FP-MOBILE-FIXTURE-CALENDAR-TERMINOLOGY-62',
  'FP-MOBILE-COACH-FIXTURE-CREATE-CRASH-63',
  'FP-MOBILE-FEEDBACK-CORRECTIVE-64',
  'FP-MOBILE-COMPACTION-ATTENTION-65',
  'FP-MOBILE-NOTIFICATIONS-PROFILE-66',
  'FP-MOBILE-INVITES-PDF-SCROLL-67',
  'FP-PARENT-NOTIFICATION-CALENDAR-FORMATION-68',
  'FP-INVITES-NOTIFICATIONS-69',
  'FP-MOBILE-CORRECTIVE-70',
  'FP-MOBILE-CORRECTIVE-71',
  'FP-INVITES-NOTIFICATIONS-AUDIT-72',
  'FP-TRAINING-RSVP-CHAT-DND-73',
  'FP-PUBLIC-RELEASE-AUDIT-74',
])
const app = mobileApps.find((candidate) => candidate.appRole === appRole)
const buildConfirmed = (process.env.MOBILE_NATIVE_BUILD_CONFIRMED || '').trim().toLowerCase() === 'true'
const promotionReference = (process.env.MOBILE_PRODUCTION_PROMOTION_REFERENCE || '').trim()
const reportBeta = profile === 'report-beta' && appRole === 'coach' && ['ios','android'].includes(platform)
  && promotionReference === 'FP-COACH-REPORT-BETA-20261214'
  && createRequire(import.meta.url)(resolve(repoRoot, app.appConfig)).expo.version === mobile150PublicRelease.version
const environmentProfile = reportBeta ? 'store-live' : profile
const easEnvironment = reportBeta || productionBuilds.has(`${profile}:${platform}`) ? 'production' : profile === 'development' ? 'development' : 'preview'
const masterStoreAndroid = `${profile}:${platform}` === 'store-live:android'
  && ['FP-MOBILE-PARENT-COACH-FINAL-PUBLIC-RELEASE-MASTER-39', 'FP-PUBLIC-RELEASE-AUDIT-74', 'FP-MOBILE-FEEDBACK-CALENDAR-STATS-132', 'FP-MOBILE-CALENDAR-BACKGROUND-ACTIONS-271026'].includes(promotionReference)
const currentInternalIos = `${profile}:${platform}` === 'internal-live:ios'
  && ['FP-MOBILE-FORMATION-NOTIFICATIONS-47', 'FP-MOBILE-COACH-FORMATION-STEPPER-50', 'FP-MOBILE-COACH-FORMATION-DRAG-51', 'FP-MOBILE-COACH-RESOURCES-MATCH-LINK-CORRECTIVE-53', 'FP-MOBILE-COACH-FORM-SELECTION-CORRECTIVE-54', 'FP-MOBILE-CHAT-NOTIFY-PERF-58', 'FP-MOBILE-CHAT-SESSIONS-POLL-60', 'FP-MOBILE-FEEDBACK-CORRECTIVE-61', 'FP-MOBILE-FIXTURE-CALENDAR-TERMINOLOGY-62', 'FP-MOBILE-COACH-FIXTURE-CREATE-CRASH-63', 'FP-MOBILE-NOTIFICATIONS-PROFILE-66', 'FP-MOBILE-INVITES-PDF-SCROLL-67', 'FP-INVITES-NOTIFICATIONS-AUDIT-72', 'FP-TRAINING-RSVP-CHAT-DND-73'].includes(promotionReference)
const currentCoachStoreAndroid = appRole === 'coach'
  && `${profile}:${platform}` === 'store-live:android'
  && ['FP-COACH-OFFLINE-15MB-20261102', 'FP-MOBILE-COACH-FORMATION-AUTOUPDATE-49', 'FP-MOBILE-COACH-FORMATION-STEPPER-50', 'FP-MOBILE-COACH-FORMATION-DRAG-51', 'FP-MOBILE-COACH-RESOURCES-MATCH-LINK-CORRECTIVE-53', 'FP-MOBILE-COACH-FORM-SELECTION-CORRECTIVE-54'].includes(promotionReference)
const currentFeedbackStoreAndroid = `${profile}:${platform}` === 'store-live:android'
  && promotionReference === 'FP-MOBILE-SIMON-FEEDBACK-55'
const currentLiveMatchStoreAndroid = `${profile}:${platform}` === 'store-live:android'
  && ['FP-MOBILE-LIVE-MATCH-112-20261103', 'FP-MOBILE-500MB-LIVE-CLOCK-112-20261103'].includes(promotionReference)
const satelliteParityPrivateBuild = profile === 'store-live'
  && ['android', 'ios'].includes(platform)
  && promotionReference === 'FP-MOBILE-SATELLITE-PARITY-112-20261110'

if (!app) {
  console.error('Unknown mobile app role. Expected coach or parent.')
  process.exit(1)
}

const release = appRole === 'coach' ? coach160PublicRelease : mobile150PublicRelease
const publicBuild = profile === 'store-live'
  && ['android', 'ios'].includes(platform)
  && promotionReference === release.reference
  && createRequire(import.meta.url)(resolve(repoRoot, app.appConfig)).expo.version === release.version

if (!reportBeta && !allowedBuilds.has(`${profile}:${platform}`) && !masterStoreAndroid && !currentInternalIos && !currentCoachStoreAndroid && !currentFeedbackStoreAndroid && !currentLiveMatchStoreAndroid && !satelliteParityPrivateBuild && !publicBuild) {
  console.error('Unknown mobile build profile and platform combination.')
  process.exit(1)
}

const productionReferenceAuthorised = publicBuild || satelliteParityPrivateBuild || (appRole === 'parent'
  ? authorisedParentProductionReferences.has(promotionReference)
  : authorisedCoachProductionReferences.has(promotionReference))

if (productionBuilds.has(`${profile}:${platform}`) && !productionReferenceAuthorised) {
  console.error('Production mobile build not authorised for this app and reference.')
  console.error('Reason: production_build_not_authorised')
  process.exit(1)
}

if (!buildConfirmed) {
  console.error('Mobile native build is blocked until EAS setup and the selected environment values are confirmed.')
  console.error('Complete the EAS project, guarded Supabase values, HTTPS API values, and EAS environment verification first.')
  console.error('Then rerun with MOBILE_NATIVE_BUILD_CONFIRMED=true.')
  process.exit(1)
}

assertEasLogin()

console.log(`Validating the resolved ${appRole} ${profile} EAS environment without printing values.`)
const resolvedEnvironmentCommand = `node ../scripts/mobile-resolved-environment-check.mjs ${appRole} ${environmentProfile}`
const resolvedEnvironmentArgument = process.platform === 'win32' ? `"${resolvedEnvironmentCommand}"` : resolvedEnvironmentCommand
execFileSync('npx', ['eas-cli', 'env:exec', easEnvironment, resolvedEnvironmentArgument, '--non-interactive'], {
  cwd: resolve(repoRoot, app.path),
  env: {
    ...process.env,
    ...loadMobileLocalEnv(repoRoot, app.path),
    EXPO_PUBLIC_BUILD_PROFILE: environmentProfile,
  },
  stdio: 'inherit',
  shell: process.platform === 'win32',
})

console.log(`Running mobile release gate before ${app.expectedName} ${profile} ${platform} build.`)
execFileSync('npm', ['run', 'mobile:release-check'], {
  cwd: repoRoot,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})

console.log(`Release gate passed. Starting EAS build for ${app.expectedName} ${profile} ${platform}.`)
execFileSync('npx', ['eas-cli', 'build', '--profile', profile, '--platform', platform, '--non-interactive', '--no-wait'], {
  cwd: resolve(repoRoot, app.path),
  env: {
    ...process.env,
    ...loadMobileLocalEnv(repoRoot, app.path),
    MOBILE_EAS_REMOTE_BUILD: 'true',
  },
  stdio: 'inherit',
  shell: process.platform === 'win32',
})
