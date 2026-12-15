import { execSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mobileApps } from './mobile-apps.mjs'
import {
  expoPushCallerPaths,
  expoPushHelperPath,
  validateExpoPushHelperContract,
} from './mobile-push-helper-contract.mjs'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

const apps = mobileApps

const forbiddenSourcePatterns = [
  /\bstripe\b/i,
  /\bcheckout\b/i,
  /\bbilling\b/i,
  /\bsubscription management\b/i,
  /\bsubscribe\b/i,
]

const forbiddenBrandPatterns = [
  /Player Feedback/i,
  /playerfeedback/i,
]

const forbiddenMobileDiagnosticPatterns = [
  /Supabase:\s*\{/,
  /API:\s*\{/,
]

const forbiddenMobileDependencyPatterns = [
  /analytics/i,
  /amplitude/i,
  /appsflyer/i,
  /facebook/i,
  /firebase/i,
  /mixpanel/i,
  /segment/i,
  /sentry/i,
]

const failures = []
const sharedPrivacyPath = 'apps/MOBILE_PRIVACY_QUESTIONNAIRE.md'
const environmentRunbookPath = 'apps/MOBILE_ENVIRONMENT_RUNBOOK.md'
const easSetupChecklistPath = 'apps/MOBILE_EAS_SETUP_CHECKLIST.md'
const notificationRunbookPath = 'apps/MOBILE_NOTIFICATION_RUNBOOK.md'
const preStoreQaPath = 'apps/MOBILE_PRE_STORE_QA.md'
const reviewerHandoffPath = 'apps/MOBILE_REVIEWER_HANDOFF.md'
const screenshotPlanPath = 'apps/MOBILE_SCREENSHOT_PLAN.md'
const storeAccountSetupPath = 'apps/MOBILE_STORE_ACCOUNT_SETUP.md'
const storeRecordChecklistPath = 'apps/MOBILE_STORE_RECORD_CHECKLIST.md'
const nativeIdentityChecklistPath = 'apps/MOBILE_NATIVE_IDENTITY_CHECKLIST.md'
const versioningPath = 'apps/MOBILE_VERSIONING.md'
const releaseStatusPath = 'apps/MOBILE_RELEASE_STATUS.md'
const releasePhasesPath = 'apps/MOBILE_RELEASE_PHASES.md'
const externalEvidencePath = 'apps/MOBILE_EXTERNAL_RELEASE_EVIDENCE.md'
const rootPackagePath = 'package.json'
const rootGitignorePath = '.gitignore'
const sharedAppConfigPath = 'apps/mobile-core/appConfig.cjs'
const mobileAppsRegistryPath = 'apps/scripts/mobile-apps.mjs'
const mobileConfigCheckPath = 'apps/scripts/mobile-config-check.mjs'
const mobileBuildGuardPath = 'apps/scripts/mobile-build-guard.mjs'
const mobileUpdateGuardPath = 'apps/scripts/mobile-update-guard.mjs'
const mobileBuildPreflightPath = 'apps/scripts/mobile-build-preflight.mjs'
const mobilePreflightPath = 'apps/scripts/mobile-preflight.mjs'
const mobileReviewerPreflightPath = 'apps/scripts/mobile-reviewer-preflight.mjs'
const mobileScreenshotPreflightPath = 'apps/scripts/mobile-screenshot-preflight.mjs'
const mobileSubmitGuardPath = 'apps/scripts/mobile-submit-guard.mjs'
const mobileSubmitPreflightPath = 'apps/scripts/mobile-submit-preflight.mjs'
const mobileStorePreflightPath = 'apps/scripts/mobile-store-preflight.mjs'
const mobileReleaseNextPath = 'apps/scripts/mobile-release-next.mjs'
const mobileEasInitGuardPath = 'apps/scripts/mobile-eas-init-guard.mjs'
const mobileEasEnvListGuardPath = 'apps/scripts/mobile-eas-env-list-guard.mjs'
const mobileEasAuthPath = 'apps/scripts/mobile-eas-auth.mjs'
const mobileEasAuthCheckPath = 'apps/scripts/mobile-eas-auth-check.mjs'
const mobileLocalEnvPath = 'apps/scripts/mobile-local-env.mjs'
const mobileEvidenceInitPath = 'apps/scripts/mobile-evidence-init.mjs'

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), 'utf8').replace(/\r\n/g, '\n')
}

function assertFile(relativePath, label) {
  if (!existsSync(join(repoRoot, relativePath))) {
    failures.push(`${label} is missing: ${relativePath}`)
  }
}

function assertIncludes(content, expected, label) {
  if (!content.includes(expected)) {
    failures.push(`${label} must include ${expected}`)
  }
}

function assertNotIncludes(content, unexpected, label) {
  if (content.includes(unexpected)) {
    failures.push(`${label} must not include ${unexpected}`)
  }
}

function assertNotIncludesInsensitive(content, unexpected, label) {
  if (content.toLowerCase().includes(unexpected.toLowerCase())) {
    failures.push(`${label} must not include ${unexpected}`)
  }
}

function assertNoReviewerCredentialValues(content, label) {
  content.split(/\r?\n/).forEach((line, index) => {
    const normalizedLine = line.trim().replace(/^-+\s*/, '')

    if (/^Email:/i.test(normalizedLine) && normalizedLine !== 'Email: add in store console only') {
      failures.push(`${label} line ${index + 1} must not contain a reviewer email value`)
    }

    if (/^Password:/i.test(normalizedLine) && normalizedLine !== 'Password: add in store console only') {
      failures.push(`${label} line ${index + 1} must not contain a reviewer password value`)
    }
  })
}

function assertNoTrackedMobilePrivateFiles() {
  const trackedFiles = execSync('git ls-files apps', {
    cwd: repoRoot,
    encoding: 'utf8',
  })
    .split(/\r?\n/)
    .filter(Boolean)

  const forbiddenTrackedFilePatterns = [
    /(^|\/)\.env$/,
    /\.(apk|aab|ipa|p8|mobileprovision|keystore|jks)$/i,
    /(^|\/)GoogleService-Info\.plist$/i,
    /(^|\/)google-services\.json$/i,
    /(^|\/)credentials\.json$/i,
  ]

  trackedFiles.forEach((trackedFile) => {
    forbiddenTrackedFilePatterns.forEach((pattern) => {
      if (pattern.test(trackedFile)) {
        failures.push(`Tracked mobile private file must be removed from git: ${trackedFile}`)
      }
    })
  })
}

function scanSource(relativePath, appName) {
  const fullPath = join(repoRoot, relativePath)

  if (!existsSync(fullPath)) {
    return
  }

  const stat = statSync(fullPath)

  if (stat.isDirectory()) {
    readdirSync(fullPath)
      .filter((entry) => /\.(js|jsx|ts|tsx)$/.test(entry))
      .forEach((entry) => scanSource(join(relativePath, entry), appName))
    return
  }

  const content = readFileSync(fullPath, 'utf8')

  forbiddenSourcePatterns.forEach((pattern) => {
    if (pattern.test(content)) {
      failures.push(`${appName} mobile source contains forbidden store-policy term ${pattern}: ${relativePath}`)
    }
  })

  forbiddenBrandPatterns.forEach((pattern) => {
    if (pattern.test(content)) {
      failures.push(`${appName} mobile source contains old brand term ${pattern}: ${relativePath}`)
    }
  })

  forbiddenMobileDiagnosticPatterns.forEach((pattern) => {
    if (pattern.test(content)) {
      failures.push(`${appName} mobile source contains store-facing environment diagnostics ${pattern}: ${relativePath}`)
    }
  })
}

function scanPackageDependencies(packageJson, appName) {
  const dependencies = {
    ...(packageJson.dependencies || {}),
    ...(packageJson.devDependencies || {}),
    ...(packageJson.optionalDependencies || {}),
  }

  Object.keys(dependencies).forEach((dependencyName) => {
    forbiddenMobileDependencyPatterns.forEach((pattern) => {
      if (pattern.test(dependencyName)) {
        failures.push(`${appName} package contains privacy-sensitive dependency ${dependencyName}. Revise the mobile privacy questionnaire before allowing it.`)
      }
    })
  })
}

for (const app of apps) {
  assertFile(app.appConfig, `${app.name} app config`)
  assertFile(app.appIcon, `${app.name} app icon`)
  assertFile(app.adaptiveIcon, `${app.name} adaptive icon`)
  assertFile(app.envExample, `${app.name} env example`)
  assertFile(app.gitignore, `${app.name} gitignore`)
  assertFile(app.notificationIcon, `${app.name} notification icon`)
  assertFile(app.splashIcon, `${app.name} splash icon`)
  assertFile(app.easConfig, `${app.name} EAS config`)
  assertFile(app.metadata, `${app.name} store metadata`)
  assertFile(app.metroConfig, `${app.name} Metro config`)
  assertFile(app.packageJson, `${app.name} package`)
  assertFile(app.readme, `${app.name} README`)
  assertFile(app.submissionChecklist, `${app.name} store submission checklist`)

  if (existsSync(join(repoRoot, app.appConfig))) {
    const appConfig = read(app.appConfig)
    const appPackageForVersion = existsSync(join(repoRoot, app.packageJson)) ? JSON.parse(read(app.packageJson)) : null

    assertNotIncludes(appConfig, 'projectId:', `${app.name} app config`)
    assertNotIncludes(appConfig, 'EXPO_PUBLIC_EAS_PROJECT_ID=', `${app.name} app config`)
    assertIncludes(appConfig, `name: '${app.expectedName}'`, `${app.name} app identity`)
    assertIncludes(appConfig, `slug: '${app.slug}'`, `${app.name} app identity`)
    assertIncludes(appConfig, `scheme: '${app.scheme}'`, `${app.name} app identity`)
    assertIncludes(appConfig, `bundleIdentifier: '${app.bundleIdentifier}'`, `${app.name} iOS identity`)
    assertIncludes(appConfig, `packageName: '${app.packageName}'`, `${app.name} Android identity`)
    assertIncludes(appConfig, `appRole: '${app.appRole}'`, `${app.name} app role`)
    if (appPackageForVersion?.version) {
      assertIncludes(appConfig, `version: '${appPackageForVersion.version}'`, `${app.name} app version`)
    }
    assertIncludes(appConfig, 'createMobileExpoConfig', `${app.name} shared app config`)
  }

  if (existsSync(join(repoRoot, app.envExample))) {
    const envExample = read(app.envExample)
    assertIncludes(envExample, 'EXPO_PUBLIC_SUPABASE_ENV=test', `${app.name} env example`)
    assertIncludes(envExample, 'EXPO_PUBLIC_ALLOW_LIVE_SUPABASE=false', `${app.name} env example`)
    assertIncludes(envExample, 'EXPO_PUBLIC_SUPABASE_URL=', `${app.name} env example`)
    assertIncludes(envExample, 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=', `${app.name} env example`)
    assertIncludes(envExample, 'EXPO_PUBLIC_EAS_PROJECT_ID=', `${app.name} env example`)
    assertNotIncludes(envExample, 'EXPO_PUBLIC_SUPABASE_ENV=live', `${app.name} env example`)
    assertNotIncludes(envExample, 'EXPO_PUBLIC_ALLOW_LIVE_SUPABASE=true', `${app.name} env example`)
  }

  if (existsSync(join(repoRoot, app.gitignore))) {
    const appGitignore = read(app.gitignore)
    ;[
      '.expo/',
      'dist-web-check/',
      '.env',
      '*.apk',
      '*.aab',
      '*.ipa',
      '*.p8',
      '*.mobileprovision',
      '*.keystore',
      '*.jks',
      'GoogleService-Info.plist',
      'google-services.json',
      'credentials.json',
    ].forEach((pattern) => {
      assertIncludes(appGitignore, pattern, `${app.name} gitignore`)
    })
  }

  if (existsSync(join(repoRoot, app.easConfig))) {
    const easConfig = read(app.easConfig)
    assertIncludes(easConfig, '"EXPO_PUBLIC_SUPABASE_ENV": "test"', `${app.name} EAS config`)
    assertIncludes(easConfig, '"EXPO_PUBLIC_ALLOW_LIVE_SUPABASE": "false"', `${app.name} EAS config`)
    assertIncludes(easConfig, '"appVersionSource": "remote"', `${app.name} EAS config`)
    assertIncludes(easConfig, '"environment": "development"', `${app.name} EAS development environment`)
    assertIncludes(easConfig, '"developmentClient": true', `${app.name} EAS development profile`)
    assertIncludes(easConfig, '"environment": "preview"', `${app.name} EAS internal environment`)
    assertIncludes(easConfig, '"distribution": "internal"', `${app.name} EAS internal profile`)
    assertIncludes(easConfig, '"buildType": "apk"', `${app.name} EAS Android internal profile`)
    assertIncludes(easConfig, '"EXPO_PUBLIC_BUILD_PROFILE": "store-test"', `${app.name} EAS store-test profile binding`)
    assertIncludes(easConfig, '"distribution": "store"', `${app.name} EAS store-test profile`)
    assertIncludes(easConfig, '"autoIncrement": true', `${app.name} EAS config`)
    assertNotIncludes(easConfig, '"EXPO_PUBLIC_SUPABASE_ENV": "live"', `${app.name} EAS tester configuration`)
    assertIncludes(easConfig, '"internal-live"', `${app.name} authorised live internal profile`)
    assertIncludes(easConfig, '"store-live"', `${app.name} authorised live store profile`)
    assertIncludes(easConfig, '"environment": "production"', `${app.name} production environment`)
    assertIncludes(easConfig, '"EXPO_PUBLIC_SUPABASE_ENV": "production"', `${app.name} production classification`)
    assertIncludes(easConfig, '"EXPO_PUBLIC_ALLOW_LIVE_SUPABASE": "true"', `${app.name} production access`)
  }

  if (existsSync(join(repoRoot, app.packageJson))) {
    const appPackage = JSON.parse(read(app.packageJson))
    scanPackageDependencies(appPackage, app.name)

    if (appPackage.scripts?.doctor !== 'npx expo-doctor') {
      failures.push(`${app.name} package must run Expo Doctor through npx`)
    }
    if (appPackage.scripts?.['build:android:internal'] !== `node ../scripts/mobile-build-guard.mjs ${app.appRole} internal android`) {
      failures.push(`${app.name} package must include guarded Android internal build script`)
    }
    if (appPackage.scripts?.['build:android:internal-live'] !== `node ../scripts/mobile-build-guard.mjs ${app.appRole} internal-live android`) {
      failures.push(`${app.name} package must include guarded Android production internal build script`)
    }
    if (appPackage.scripts?.['build:android:store-test'] !== `node ../scripts/mobile-build-guard.mjs ${app.appRole} store-test android`) {
      failures.push(`${app.name} package must include guarded Android store-test build script`)
    }
    if (appPackage.scripts?.['build:ios:store-test'] !== `node ../scripts/mobile-build-guard.mjs ${app.appRole} store-test ios`) {
      failures.push(`${app.name} package must include guarded iOS store-test build script`)
    }
    if (appPackage.scripts?.['export:web'] !== 'expo export --platform web --output-dir dist-web-check') {
      failures.push(`${app.name} package must include mobile web export script`)
    }
    if (appPackage.scripts?.['submit:android:store-test'] !== `node ../scripts/mobile-submit-guard.mjs ${app.appRole} android`) {
      failures.push(`${app.name} package must include guarded Android store-test submit script`)
    }
    if (appPackage.scripts?.['submit:ios:store-test'] !== `node ../scripts/mobile-submit-guard.mjs ${app.appRole} ios`) {
      failures.push(`${app.name} package must include guarded iOS store-test submit script`)
    }
    if (appPackage.dependencies?.['@expo/metro-config'] || appPackage.devDependencies?.['@expo/metro-config']) {
      failures.push(`${app.name} package must not install @expo/metro-config directly`)
    }
  }

  if (existsSync(join(repoRoot, app.metroConfig))) {
    const metroConfig = read(app.metroConfig)
    assertIncludes(metroConfig, "require('expo/metro-config')", `${app.name} Metro config`)
    assertNotIncludes(metroConfig, "require('@expo/metro-config')", `${app.name} Metro config`)
  }

  if (existsSync(join(repoRoot, app.metadata))) {
    const metadata = read(app.metadata)
    assertIncludes(metadata, `## App name\n\n${app.expectedName}`, `${app.name} metadata`)
    assertIncludes(metadata, '## Category\n\nSports', `${app.name} metadata`)
    assertIncludes(metadata, 'Copyright 2026 Football Player. Powered by pulseslabs.online.', `${app.name} metadata`)
    assertIncludes(metadata, 'Payments are handled outside the mobile app', `${app.name} metadata`)
    assertIncludes(metadata, 'This review build uses the test database', `${app.name} metadata`)
    assertIncludes(metadata, 'https://footballplayer.online/gdpr', `${app.name} metadata`)
    assertIncludes(metadata, 'https://footballplayer.online/terms', `${app.name} metadata`)
    assertIncludes(metadata, 'Support: `https://footballplayer.online/`', `${app.name} metadata`)
    assertNotIncludes(metadata, 'Confirm final support URL', `${app.name} metadata`)
  }

  if (existsSync(join(repoRoot, app.submissionChecklist))) {
    const checklist = read(app.submissionChecklist)
    assertIncludes(checklist, '../MOBILE_ENVIRONMENT_RUNBOOK.md', `${app.name} store submission checklist`)
    assertIncludes(checklist, '../MOBILE_NOTIFICATION_RUNBOOK.md', `${app.name} store submission checklist`)
    assertIncludes(checklist, '../MOBILE_SCREENSHOT_PLAN.md', `${app.name} store submission checklist`)
    assertIncludes(checklist, '../MOBILE_VERSIONING.md', `${app.name} store submission checklist`)
    assertIncludes(checklist, '../MOBILE_RELEASE_PHASES.md', `${app.name} store submission checklist`)
    assertIncludes(checklist, '../MOBILE_EXTERNAL_RELEASE_EVIDENCE.md', `${app.name} store submission checklist`)
    assertIncludes(checklist, 'Verify `STORE_METADATA.md` matches the current app name, restricted-login access model, support URL, privacy URL, and terms URL.', `${app.name} store submission checklist`)
    assertIncludes(checklist, 'Verify `../MOBILE_PRIVACY_QUESTIONNAIRE.md` matches the current app permissions, notification behaviour, no-purchase model, and test-data review build.', `${app.name} store submission checklist`)
    assertIncludes(checklist, 'Confirm app icons and splash assets match the current Football Player brand for review builds.', `${app.name} store submission checklist`)
    assertIncludes(checklist, 'EXPO_PUBLIC_SUPABASE_ENV=test', `${app.name} store submission checklist`)
    assertIncludes(checklist, 'EXPO_PUBLIC_ALLOW_LIVE_SUPABASE=false', `${app.name} store submission checklist`)
    assertIncludes(checklist, 'Keep reviewer email and password out of git. Add them only inside App Store Connect and Google Play Console.', `${app.name} store submission checklist`)
    assertIncludes(checklist, 'Do not paste reviewer credentials into repo files.', `${app.name} store submission checklist`)
    assertIncludes(checklist, 'Record build IDs and device results in `../MOBILE_EXTERNAL_RELEASE_EVIDENCE.md`.', `${app.name} store submission checklist`)
    assertIncludes(checklist, '../mobile-release-evidence/', `${app.name} store submission checklist`)
    assertIncludes(checklist, 'The guarded build commands require `MOBILE_NATIVE_BUILD_CONFIRMED=true`.', `${app.name} store submission checklist`)
    assertIncludes(checklist, `npm run mobile:build:${app.appRole}:android:internal`, `${app.name} store submission checklist`)
    assertIncludes(checklist, `npm run mobile:build:${app.appRole}:ios:store-test`, `${app.name} store submission checklist`)
    assertIncludes(checklist, `npm run mobile:build:${app.appRole}:android:store-test`, `${app.name} store submission checklist`)
    assertIncludes(checklist, `npm run mobile:submit:${app.appRole}:ios:store-test`, `${app.name} store submission checklist`)
    assertIncludes(checklist, `npm run mobile:submit:${app.appRole}:android:store-test`, `${app.name} store submission checklist`)
    assertIncludes(checklist, 'Run only after store records, reviewer credentials, screenshots, reviewer notes, device QA, notification QA, and private release evidence are complete.', `${app.name} store submission checklist`)
    assertIncludes(checklist, 'The guarded submit commands require `MOBILE_SUBMISSION_CONFIRMED=true`.', `${app.name} store submission checklist`)
    assertNotIncludes(checklist, 'npx eas-cli build --profile internal --platform android', `${app.name} store submission checklist`)
    assertNotIncludes(checklist, 'npx eas-cli build --profile store-test --platform ios', `${app.name} store submission checklist`)
    assertNotIncludes(checklist, 'npx eas-cli build --profile store-test --platform android', `${app.name} store submission checklist`)
    assertNotIncludesInsensitive(checklist, 'confirm final public copy', `${app.name} store submission checklist`)
    assertNotIncludesInsensitive(checklist, 'confirm final privacy answers', `${app.name} store submission checklist`)
    assertNotIncludesInsensitive(checklist, 'final enough', `${app.name} store submission checklist`)
  }

  if (existsSync(join(repoRoot, app.readme))) {
    const readme = read(app.readme)
    assertIncludes(readme, '../MOBILE_ENVIRONMENT_RUNBOOK.md', `${app.name} README`)
    assertIncludes(readme, '../MOBILE_NOTIFICATION_RUNBOOK.md', `${app.name} README`)
    assertIncludes(readme, '../MOBILE_SCREENSHOT_PLAN.md', `${app.name} README`)
    assertIncludes(readme, '../MOBILE_VERSIONING.md', `${app.name} README`)
    assertIncludes(readme, '../MOBILE_REVIEWER_HANDOFF.md', `${app.name} README`)
    assertIncludes(readme, 'npm run mobile:config', `${app.name} README`)
    assertIncludes(readme, `npm run mobile:build:${app.appRole}:android:internal`, `${app.name} README`)
    assertIncludes(readme, `npm run mobile:build:${app.appRole}:ios:store-test`, `${app.name} README`)
    assertIncludes(readme, `npm run mobile:submit:${app.appRole}:ios:store-test`, `${app.name} README`)
    assertIncludes(readme, `npm run mobile:submit:${app.appRole}:android:store-test`, `${app.name} README`)
    assertIncludes(readme, 'EXPO_PUBLIC_SUPABASE_ENV=test', `${app.name} README`)
    assertIncludes(readme, 'EXPO_PUBLIC_ALLOW_LIVE_SUPABASE=false', `${app.name} README`)
    assertIncludes(readme, '## Submit', `${app.name} README`)
    assertIncludes(readme, 'Run only after the store records, reviewer credentials, screenshots, reviewer notes, physical device QA, and `STORE_SUBMISSION_CHECKLIST.md` are complete.', `${app.name} README`)
    assertNotIncludes(readme, 'npm run submit:ios:store-test', `${app.name} README`)
    assertNotIncludes(readme, 'npm run submit:android:store-test', `${app.name} README`)
  }

  app.sourceRoots.forEach((sourceRoot) => scanSource(sourceRoot, app.name))
}

assertFile(sharedPrivacyPath, 'Mobile privacy questionnaire')
assertFile(environmentRunbookPath, 'Mobile environment runbook')
assertFile(easSetupChecklistPath, 'Mobile EAS setup checklist')
assertFile(notificationRunbookPath, 'Mobile notification runbook')
assertFile(preStoreQaPath, 'Mobile pre-store QA')
assertFile(reviewerHandoffPath, 'Mobile reviewer handoff')
assertFile(screenshotPlanPath, 'Mobile screenshot plan')
assertFile(storeAccountSetupPath, 'Mobile store account setup')
assertFile(storeRecordChecklistPath, 'Mobile store record checklist')
assertFile(versioningPath, 'Mobile versioning guide')
assertFile(releaseStatusPath, 'Mobile release status')
assertFile(releasePhasesPath, 'Mobile release phases')
assertFile(externalEvidencePath, 'Mobile external release evidence template')
assertFile(nativeIdentityChecklistPath, 'Mobile native identity checklist')
assertFile(rootPackagePath, 'Root package')
assertFile(rootGitignorePath, 'Root gitignore')
assertFile(sharedAppConfigPath, 'Mobile shared app config')
assertFile(mobileAppsRegistryPath, 'Mobile app registry')
assertFile(mobileConfigCheckPath, 'Mobile config check')
assertFile(mobileBuildGuardPath, 'Mobile build guard')
assertFile(mobileUpdateGuardPath, 'Mobile update guard')
assertFile(mobileBuildPreflightPath, 'Mobile build preflight helper')
assertFile(mobilePreflightPath, 'Mobile release preflight helper')
assertFile(mobileReviewerPreflightPath, 'Mobile reviewer preflight helper')
assertFile(mobileScreenshotPreflightPath, 'Mobile screenshot preflight helper')
assertFile(mobileSubmitGuardPath, 'Mobile submit guard')
assertFile(mobileSubmitPreflightPath, 'Mobile submit preflight helper')
assertFile(mobileStorePreflightPath, 'Mobile store record preflight helper')
assertFile(mobileReleaseNextPath, 'Mobile release next helper')
assertFile(mobileEasInitGuardPath, 'Mobile EAS init guard')
assertFile(mobileEasEnvListGuardPath, 'Mobile EAS env list guard')
assertFile(mobileEasAuthPath, 'Mobile EAS auth helper')
assertFile(mobileEasAuthCheckPath, 'Mobile EAS auth check')
assertFile(mobileLocalEnvPath, 'Mobile local env loader')
assertFile(mobileEvidenceInitPath, 'Mobile release evidence initializer')
assertNoTrackedMobilePrivateFiles()

const rootGitignore = existsSync(join(repoRoot, rootGitignorePath)) ? read(rootGitignorePath) : ''
const mobileAppsRegistry = existsSync(join(repoRoot, mobileAppsRegistryPath)) ? read(mobileAppsRegistryPath) : ''
const mobileConfigCheck = existsSync(join(repoRoot, mobileConfigCheckPath)) ? read(mobileConfigCheckPath) : ''
const mobileBuildGuard = existsSync(join(repoRoot, mobileBuildGuardPath)) ? read(mobileBuildGuardPath) : ''
const mobileUpdateGuard = existsSync(join(repoRoot, mobileUpdateGuardPath)) ? read(mobileUpdateGuardPath) : ''
const mobileBuildPreflight = existsSync(join(repoRoot, mobileBuildPreflightPath)) ? read(mobileBuildPreflightPath) : ''
const mobilePreflight = existsSync(join(repoRoot, mobilePreflightPath)) ? read(mobilePreflightPath) : ''
const mobileReviewerPreflight = existsSync(join(repoRoot, mobileReviewerPreflightPath)) ? read(mobileReviewerPreflightPath) : ''
const mobileScreenshotPreflight = existsSync(join(repoRoot, mobileScreenshotPreflightPath)) ? read(mobileScreenshotPreflightPath) : ''
const mobileSubmitGuard = existsSync(join(repoRoot, mobileSubmitGuardPath)) ? read(mobileSubmitGuardPath) : ''
const mobileSubmitPreflight = existsSync(join(repoRoot, mobileSubmitPreflightPath)) ? read(mobileSubmitPreflightPath) : ''
const mobileStorePreflight = existsSync(join(repoRoot, mobileStorePreflightPath)) ? read(mobileStorePreflightPath) : ''
const mobileReleaseNext = existsSync(join(repoRoot, mobileReleaseNextPath)) ? read(mobileReleaseNextPath) : ''
const mobileEasInitGuard = existsSync(join(repoRoot, mobileEasInitGuardPath)) ? read(mobileEasInitGuardPath) : ''
const mobileEasEnvListGuard = existsSync(join(repoRoot, mobileEasEnvListGuardPath)) ? read(mobileEasEnvListGuardPath) : ''
const mobileEasAuth = existsSync(join(repoRoot, mobileEasAuthPath)) ? read(mobileEasAuthPath) : ''
const mobileEasAuthCheck = existsSync(join(repoRoot, mobileEasAuthCheckPath)) ? read(mobileEasAuthCheckPath) : ''
const mobileLocalEnv = existsSync(join(repoRoot, mobileLocalEnvPath)) ? read(mobileLocalEnvPath) : ''
const mobileEvidenceInit = existsSync(join(repoRoot, mobileEvidenceInitPath)) ? read(mobileEvidenceInitPath) : ''

assertIncludes(rootGitignore, 'apps/mobile-release-evidence/', 'Root gitignore')
assertIncludes(rootGitignore, 'apps/*release-evidence-private*', 'Root gitignore')
assertIncludes(rootGitignore, 'apps/*store-review-private*', 'Root gitignore')
assertIncludes(mobileAppsRegistry, 'export const mobileApps', 'Mobile app registry')
assertIncludes(mobileAppsRegistry, "path: 'apps/coach-mobile'", 'Mobile app registry')
assertIncludes(mobileAppsRegistry, "path: 'apps/parent-mobile'", 'Mobile app registry')
assertIncludes(mobileConfigCheck, 'assertStoreSafeApiBaseUrl', 'Mobile config check')
assertIncludes(mobileConfigCheck, 'must use https for release checks when set', 'Mobile config check')
assertIncludes(mobileConfigCheck, 'must not point at a local development host', 'Mobile config check')
assertIncludes(mobileBuildGuard, "execFileSync('npm', ['run', 'mobile:release-check']", 'Mobile build guard')
assertIncludes(mobileBuildGuard, 'MOBILE_NATIVE_BUILD_CONFIRMED', 'Mobile build guard')
assertIncludes(mobileBuildGuard, 'EAS setup and the selected environment values are confirmed', 'Mobile build guard')
assertIncludes(mobileBuildGuard, 'assertEasLogin()', 'Mobile build guard')
assertIncludes(mobileBuildGuard, 'loadMobileLocalEnv(repoRoot, app.path)', 'Mobile build guard')
assertIncludes(mobileBuildGuard, "'build'", 'Mobile build guard')
assertIncludes(mobileBuildGuard, "'--profile', profile", 'Mobile build guard')
assertIncludes(mobileBuildGuard, "'--platform', platform", 'Mobile build guard')
assertIncludes(mobileBuildGuard, "'--non-interactive'", 'Mobile build guard')
assertIncludes(mobileBuildGuard, "'--no-wait'", 'Mobile build guard')
assertIncludes(mobileBuildPreflight, 'Football Player Mobile Build Preflight', 'Mobile build preflight helper')
assertIncludes(mobileBuildPreflight, 'This command does not call EAS, Netlify, Supabase, Apple, Google, or any live service.', 'Mobile build preflight helper')
assertIncludes(mobileBuildPreflight, 'MOBILE_NATIVE_BUILD_CONFIRMED=true', 'Mobile build preflight helper')
assertIncludes(mobileBuildPreflight, 'EXPO_PUBLIC_SUPABASE_ENV=test', 'Mobile build preflight helper')
assertIncludes(mobileBuildPreflight, 'EXPO_PUBLIC_ALLOW_LIVE_SUPABASE=false', 'Mobile build preflight helper')
assertIncludes(mobilePreflight, 'Football Player Mobile Release Preflight', 'Mobile release preflight helper')
assertIncludes(mobilePreflight, 'This command does not call EAS, Apple, Google, Netlify, Supabase, or any live service.', 'Mobile release preflight helper')
assertIncludes(mobilePreflight, "['npm', ['run', 'mobile:next']]", 'Mobile release preflight helper')
assertIncludes(mobilePreflight, "['npm', ['run', 'mobile:build:preflight']]", 'Mobile release preflight helper')
assertIncludes(mobilePreflight, "['npm', ['run', 'mobile:reviewer:preflight']]", 'Mobile release preflight helper')
assertIncludes(mobilePreflight, "['npm', ['run', 'mobile:store:preflight']]", 'Mobile release preflight helper')
assertIncludes(mobilePreflight, "['npm', ['run', 'mobile:screenshot:preflight']]", 'Mobile release preflight helper')
assertIncludes(mobilePreflight, "['npm', ['run', 'mobile:submit:preflight']]", 'Mobile release preflight helper')
assertIncludes(mobileReviewerPreflight, 'Football Player Mobile Reviewer Preflight', 'Mobile reviewer preflight helper')
assertIncludes(mobileReviewerPreflight, 'This command does not call Apple, Google, EAS, Netlify, Supabase, or any live service.', 'Mobile reviewer preflight helper')
assertIncludes(mobileReviewerPreflight, 'Enter reviewer credentials only in App Store Connect and Google Play Console.', 'Mobile reviewer preflight helper')
assertIncludes(mobileReviewerPreflight, 'Parent account blocked from Coach app verified on a real build.', 'Mobile reviewer preflight helper')
assertIncludes(mobileReviewerPreflight, 'Coach-only account blocked from Parents app verified on a real build.', 'Mobile reviewer preflight helper')
assertIncludes(mobileScreenshotPreflight, 'Football Player Mobile Screenshot Preflight', 'Mobile screenshot preflight helper')
assertIncludes(mobileScreenshotPreflight, 'This command does not call Apple, Google, EAS, Netlify, Supabase, or any live service.', 'Mobile screenshot preflight helper')
assertIncludes(mobileScreenshotPreflight, 'coach-ios-final', 'Mobile screenshot preflight helper')
assertIncludes(mobileScreenshotPreflight, 'parents-android-final', 'Mobile screenshot preflight helper')
assertIncludes(mobileScreenshotPreflight, 'Use test database data only.', 'Mobile screenshot preflight helper')
assertIncludes(mobileSubmitGuard, "execFileSync('npm', ['run', 'mobile:release-check']", 'Mobile submit guard')
assertIncludes(mobileSubmitGuard, 'MOBILE_SUBMISSION_CONFIRMED', 'Mobile submit guard')
assertIncludes(mobileSubmitGuard, 'final external QA is confirmed', 'Mobile submit guard')
assertIncludes(mobileSubmitGuard, 'assertEasLogin()', 'Mobile submit guard')
assertIncludes(mobileSubmitGuard, 'loadMobileLocalEnv(repoRoot, app.path)', 'Mobile submit guard')
assertIncludes(mobileSubmitGuard, "'submit'", 'Mobile submit guard')
assertIncludes(mobileSubmitGuard, "'--profile', profile", 'Mobile submit guard')
assertIncludes(mobileSubmitGuard, "'--platform', platform", 'Mobile submit guard')
assertIncludes(mobileSubmitPreflight, 'Football Player Mobile Submit Preflight', 'Mobile submit preflight helper')
assertIncludes(mobileSubmitPreflight, 'This command does not call EAS, Apple, Google, Netlify, Supabase, or any live service.', 'Mobile submit preflight helper')
assertIncludes(mobileSubmitPreflight, 'MOBILE_SUBMISSION_CONFIRMED=true', 'Mobile submit preflight helper')
assertIncludes(mobileSubmitPreflight, 'EXPO_PUBLIC_SUPABASE_ENV=test', 'Mobile submit preflight helper')
assertIncludes(mobileSubmitPreflight, 'EXPO_PUBLIC_ALLOW_LIVE_SUPABASE=false', 'Mobile submit preflight helper')
assertIncludes(mobileStorePreflight, 'Football Player Mobile Store Record Preflight', 'Mobile store record preflight helper')
assertIncludes(mobileStorePreflight, 'This command does not call Apple, Google, EAS, Netlify, Supabase, or any live service.', 'Mobile store record preflight helper')
assertIncludes(mobileStorePreflight, 'Apple App Store Connect', 'Mobile store record preflight helper')
assertIncludes(mobileStorePreflight, 'Google Play Console', 'Mobile store record preflight helper')
assertIncludes(mobileStorePreflight, 'Pricing: Free.', 'Mobile store record preflight helper')
assertIncludes(mobileReleaseNext, 'Phase 3: Apple And Google Store Records', 'Mobile release next helper')
assertIncludes(mobileReleaseNext, 'Local readiness snapshot:', 'Mobile release next helper')
assertIncludes(mobileReleaseNext, 'No Netlify deploy is required for mobile EAS or store setup.', 'Mobile release next helper')
assertIncludes(mobileReleaseNext, 'EAS setup is complete:', 'Mobile release next helper')
assertIncludes(mobileReleaseNext, 'Both apps have development, preview, and production EAS values set.', 'Mobile release next helper')
assertIncludes(mobileReleaseNext, 'Run npm run mobile:store:preflight before creating or editing store records.', 'Mobile release next helper')
assertIncludes(mobileReleaseNext, 'Store records to create:', 'Mobile release next helper')
assertIncludes(mobileReleaseNext, 'Apple App Store Connect', 'Mobile release next helper')
assertIncludes(mobileReleaseNext, 'Google Play Console', 'Mobile release next helper')
assertIncludes(mobileReleaseNext, 'npm run mobile:eas:env:coach', 'Mobile release next helper')
assertIncludes(mobileReleaseNext, 'npm run mobile:eas:env:parent', 'Mobile release next helper')
assertIncludes(mobileEasInitGuard, "execFileSync('npm', ['run', 'mobile:release-check']", 'Mobile EAS init guard')
assertIncludes(mobileEasInitGuard, 'assertEasLogin()', 'Mobile EAS init guard')
assertIncludes(mobileEasInitGuard, 'loadMobileLocalEnv(repoRoot, app.path)', 'Mobile EAS init guard')
assertIncludes(mobileEasInitGuard, "'project:init'", 'Mobile EAS init guard')
assertIncludes(mobileEasInitGuard, "'--force'", 'Mobile EAS init guard')
assertIncludes(mobileEasInitGuard, 'Cannot automatically write to dynamic config', 'Mobile EAS init guard')
assertIncludes(mobileEasInitGuard, 'Dynamic app config is expected to read EXPO_PUBLIC_EAS_PROJECT_ID from EAS environment values.', 'Mobile EAS init guard')
assertIncludes(mobileEasInitGuard, 'EXPO_PUBLIC_EAS_PROJECT_ID in EAS only', 'Mobile EAS init guard')
assertIncludes(mobileEasInitGuard, "git', ['status', '--short', '--', app.appConfig]", 'Mobile EAS init guard')
assertIncludes(mobileEasInitGuard, 'app config changed during EAS project setup', 'Mobile EAS init guard')
assertIncludes(mobileEasEnvListGuard, "execFileSync('npm', ['run', 'mobile:release-check']", 'Mobile EAS env list guard')
assertIncludes(mobileEasEnvListGuard, 'assertEasLogin()', 'Mobile EAS env list guard')
assertIncludes(mobileEasEnvListGuard, 'loadMobileLocalEnv(repoRoot, app.path)', 'Mobile EAS env list guard')
assertIncludes(mobileEasEnvListGuard, "'env:list'", 'Mobile EAS env list guard')
assertIncludes(mobileEasEnvListGuard, "['development', 'preview', 'production']", 'Mobile EAS env list guard')
assertIncludes(mobileEasEnvListGuard, "'--scope', 'project'", 'Mobile EAS env list guard')
assertIncludes(mobileEasEnvListGuard, 'This command does not request sensitive values.', 'Mobile EAS env list guard')
assertIncludes(mobileEasEnvListGuard, 'Required profile values before native builds:', 'Mobile EAS env list guard')
assertIncludes(mobileEasEnvListGuard, 'Do not set MOBILE_NATIVE_BUILD_CONFIRMED=true until the selected test or production profile matches every required value.', 'Mobile EAS env list guard')
assertIncludes(mobileEasAuth, 'Expo EAS login is required before this mobile external command can run.', 'Mobile EAS auth helper')
assertIncludes(mobileEasAuth, 'npx eas-cli login', 'Mobile EAS auth helper')
assertIncludes(mobileEasAuthCheck, 'Expo EAS login check passed.', 'Mobile EAS auth check')
assertIncludes(mobileLocalEnv, 'loadMobileLocalEnv', 'Mobile local env loader')
assertIncludes(mobileLocalEnv, ".env.local", 'Mobile local env loader')
assertIncludes(mobileEvidenceInit, "process.argv.includes('--check')", 'Mobile release evidence initializer')
assertIncludes(mobileEvidenceInit, 'apps/mobile-release-evidence', 'Mobile release evidence initializer')
assertIncludes(mobileEvidenceInit, 'MOBILE_EXTERNAL_RELEASE_EVIDENCE.md', 'Mobile release evidence initializer')
assertIncludes(mobileEvidenceInit, 'Do not commit completed evidence', 'Mobile release evidence initializer')

const sharedAppConfig = existsSync(join(repoRoot, sharedAppConfigPath)) ? read(sharedAppConfigPath) : ''

assertIncludes(sharedAppConfig, "policy: 'appVersion'", 'Mobile shared app config')
assertIncludes(sharedAppConfig, "buildNumber: '1'", 'Mobile shared app config')
assertIncludes(sharedAppConfig, 'versionCode: 1', 'Mobile shared app config')
assertIncludes(sharedAppConfig, "supabaseEnvironment: process.env.EXPO_PUBLIC_SUPABASE_ENV || ''", 'Mobile shared app config')
assertIncludes(sharedAppConfig, "allowLiveSupabase: process.env.EXPO_PUBLIC_ALLOW_LIVE_SUPABASE || ''", 'Mobile shared app config')
assertIncludes(sharedAppConfig, "buildProfile: process.env.EXPO_PUBLIC_BUILD_PROFILE || ''", 'Mobile shared app config')
assertIncludes(sharedAppConfig, 'ITSAppUsesNonExemptEncryption: false', 'Mobile shared app config')
assertIncludes(sharedAppConfig, "icon: './assets/notification-icon.png'", 'Mobile shared app config')
assertIncludes(sharedAppConfig, 'blockedPermissions', 'Mobile shared Android permissions')
assertIncludes(sharedAppConfig, 'android.permission.ACCESS_COARSE_LOCATION', 'Mobile shared Android blocked permissions')
assertIncludes(sharedAppConfig, 'android.permission.ACCESS_FINE_LOCATION', 'Mobile shared Android blocked permissions')
assertIncludes(sharedAppConfig, 'android.permission.BLUETOOTH', 'Mobile shared Android blocked permissions')
assertIncludes(sharedAppConfig, 'android.permission.CAMERA', 'Mobile shared Android blocked permissions')
assertIncludes(sharedAppConfig, 'android.permission.READ_CONTACTS', 'Mobile shared Android blocked permissions')
assertIncludes(sharedAppConfig, 'android.permission.READ_MEDIA_IMAGES', 'Mobile shared Android blocked permissions')
assertIncludes(sharedAppConfig, 'android.permission.READ_MEDIA_VIDEO', 'Mobile shared Android blocked permissions')
assertIncludes(sharedAppConfig, 'android.permission.RECORD_AUDIO', 'Mobile shared Android blocked permissions')
assertIncludes(sharedAppConfig, "'POST_NOTIFICATIONS'", 'Mobile shared Android allowed permissions')
assertIncludes(sharedAppConfig, "'USE_BIOMETRIC'", 'Mobile shared Android allowed permissions')
assertIncludes(sharedAppConfig, "'USE_FINGERPRINT'", 'Mobile shared Android allowed permissions')

const mobileConfig = read('apps/mobile-core/src/config.js')
const mobileEnvironmentBoundary = read('apps/mobile-core/src/environmentBoundary.js')
const mobileActions = read('apps/mobile-core/src/actions.js')
const mobileAuth = read('apps/mobile-core/src/auth.js')
const mobileAssessment = read('apps/mobile-core/src/assessment.js')
const mobileData = read('apps/mobile-core/src/data.js')
const coachMatchDayCore = read('apps/mobile-core/src/coachMatchDayCore.js')
const coachMatchDayData = read('apps/mobile-core/src/coachMatchDayData.js')
const coachMatchDayScreen = read('apps/coach-mobile/src/CoachMatchDayScreen.js')
const mobileDeviceControls = read('apps/mobile-core/src/deviceControls.js')
const mobileExportWebCheck = read('apps/scripts/mobile-export-web-check.mjs')
const mobileHttp = read('apps/mobile-core/src/http.js')
const mobileNotifications = read('apps/mobile-core/src/notifications.js')
const mobileParentLinks = read('apps/mobile-core/src/parentLinks.js')
const mobileProfile = read('apps/mobile-core/src/profile.js')
const mobileRoutes = read('apps/mobile-core/src/routes.js')
const mobileSupabase = read('apps/mobile-core/src/supabase.js')
const mobileSessionStorage = read('apps/mobile-core/src/sessionStorage.js')
const mobileSecureSessionStorageCore = read('apps/mobile-core/src/secureSessionStorageCore.js')
const mobileUi = read('apps/mobile-core/src/ui.js')
assertFile(expoPushHelperPath, 'Expo push helper')
const expoPushFunction = existsSync(join(repoRoot, expoPushHelperPath)) ? read(expoPushHelperPath) : ''
const expoPushCallerSources = Object.fromEntries(
  expoPushCallerPaths.map((callerPath) => [callerPath, read(callerPath)]),
)
const sendCoachMobilePushFunction = expoPushCallerSources['netlify/functions/send-coach-mobile-push.js']
const sendMatchDayPushFunction = expoPushCallerSources['netlify/functions/send-match-day-push.js']
const sendParentMobilePushFunction = expoPushCallerSources['netlify/functions/send-parent-mobile-push.js']
failures.push(...validateExpoPushHelperContract({
  helperSource: expoPushFunction,
  callerSources: expoPushCallerSources,
}))
assertIncludes(mobileConfig, 'isUsable: boundary.pass', 'Mobile runtime config')
assertIncludes(mobileConfig, 'validateResolvedMobileEnvironment', 'Mobile runtime config')
assertIncludes(mobileConfig, 'EXPO_PUBLIC_BUILD_PROFILE', 'Mobile runtime config')
assertIncludes(mobileConfig, 'This app build is not ready for access yet.', 'Mobile runtime config')
assertNotIncludes(mobileConfig, 'Live Supabase is blocked', 'Mobile runtime config')
assertNotIncludes(mobileConfig, 'environment variables are missing', 'Mobile runtime config')
assertIncludes(mobileEnvironmentBoundary, 'production_build_not_authorised', 'Mobile environment boundary')
assertIncludes(mobileEnvironmentBoundary, 'forbidden_live_supabase', 'Mobile environment boundary')
assertIncludes(mobileEnvironmentBoundary, 'forbidden_retired_supabase', 'Mobile environment boundary')
assertIncludes(mobileEnvironmentBoundary, 'mismatched_supabase_key', 'Mobile environment boundary')
assertIncludes(mobileActions, 'export function useMobileActionRunner', 'Mobile action runner')
assertIncludes(mobileActions, "setActiveActionId('')", 'Mobile action runner')
assertIncludes(mobileAuth, 'This app build is missing its connection setup.', 'Mobile auth')
assertIncludes(mobileAuth, "import { AppState } from 'react-native'", 'Mobile biometric app lock')
assertIncludes(mobileAuth, "import { revokeNativePushDevice } from './notifications'", 'Mobile sign out cleanup')
assertIncludes(mobileAuth, 'clearMobileSessionStorage', 'Mobile secure sign out cleanup')
assertIncludes(mobileAuth, "nextState !== 'background'", 'Mobile biometric app lock')
assertIncludes(mobileAuth, 'setIsLocked(true)', 'Mobile biometric app lock')
assertIncludes(mobileAuth, 'await revokeNativePushDevice({', 'Mobile sign out cleanup')
assertIncludes(mobileAuth, 'await setBiometricEnabled(false)', 'Mobile sign out cleanup')
assertIncludes(mobileAuth, 'await clearMobileSessionStorage()', 'Mobile secure sign out cleanup')
assertIncludes(mobileSupabase, 'storage: mobileSessionStorage', 'Mobile secure Supabase storage')
assertIncludes(mobileSupabase, "storageKey: mobileSupabaseAuthStorageKey || 'blocked-mobile-auth-token'", 'Mobile environment-scoped secure Supabase storage')
assertNotIncludes(mobileSupabase, 'storage: AsyncStorage', 'Mobile plaintext Supabase storage')
assertIncludes(mobileSessionStorage, 'AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY', 'Mobile secure session accessibility')
assertIncludes(mobileSessionStorage, 'requireAuthentication: false', 'Mobile background Auth refresh')
assertIncludes(mobileSecureSessionStorageCore, 'MOBILE_SESSION_CHUNK_BYTES = 1500', 'Mobile secure session chunking')
assertIncludes(mobileSecureSessionStorageCore, 'MOBILE_SESSION_STORAGE_SCHEMA_VERSION = 1', 'Mobile secure session schema')
assertNotIncludes(mobileAuth, 'environment variables are missing', 'Mobile auth')
assertIncludes(mobileAssessment, 'export function createAssessmentFieldValues', 'Mobile assessment field defaults')
assertIncludes(mobileAssessment, 'export function resetAssessmentFieldValues', 'Mobile assessment field reset')
assertIncludes(mobileParentLinks, 'export function getParentPortalLinks', 'Mobile parent link selection')
assertIncludes(mobileParentLinks, 'export function getSelectedParentLink', 'Mobile parent link selection')
assertIncludes(mobileParentLinks, 'export function withSelectedParentLink', 'Mobile parent link selection')
assertIncludes(mobileData, "import { getParentPortalLinks, getSelectedParentLink } from './parentLinks'", 'Mobile parent link selection')
assertIncludes(coachMatchDayCore, 'validateCoachMatchDayEventForm', 'Coach Match Day event validation')
assertIncludes(coachMatchDayCore, "number < 0 || number > 999", 'Coach Match Day minute validation')
assertIncludes(coachMatchDayCore, 'getParentScorerTimerActions', 'Coach Match Day canonical lifecycle')
assertIncludes(coachMatchDayData, "rpc('start_match_day'", 'Coach Match Day start authority')
assertIncludes(coachMatchDayData, "rpc('set_match_day_timer_state'", 'Coach Match Day timer authority')
assertIncludes(coachMatchDayData, "rpc('set_match_day_extended_state'", 'Coach Match Day extended-time authority')
assertIncludes(coachMatchDayData, "rpc('record_match_day_goal_v4'", 'Coach Match Day linked goal authority')
assertIncludes(coachMatchDayData, 'scorer_player_id_value:', 'Coach Match Day scorer identity persistence')
assertIncludes(coachMatchDayData, 'assist_player_id_value:', 'Coach Match Day assist identity persistence')
assertIncludes(coachMatchDayData, 'is_own_goal_value: event.isOwnGoal === true', 'Coach own-goal persistence')
assertIncludes(coachMatchDayData, 'stoppage_minute_value:', 'Coach added-time persistence')
assertIncludes(coachMatchDayData, "rpc('record_match_day_score_correction_v2'", 'Coach Match Day score correction authority')
assertIncludes(coachMatchDayData, "rpc('record_match_day_scorer_event_v2'", 'Coach Match Day linked event authority')
assertIncludes(coachMatchDayData, "rpc('correct_coach_match_day_goal_v2'", 'Coach Match Day linked correction authority')
assertIncludes(coachMatchDayData, "rpc('void_coach_match_day_event_v1'", 'Coach Match Day scoped undo authority')
assertIncludes(coachMatchDayData, 'Crypto.randomUUID()', 'Coach Match Day idempotency')
assertIncludes(coachMatchDayScreen, 'Recording on this device', 'Coach Match Day offline recording state')
assertIncludes(coachMatchDayScreen, 'Parents receive updates after your connection returns and the actions sync.', 'Coach Match Day offline delivery explanation')
assertIncludes(coachMatchDayData, "rpc(command.payload?.participantRosterVersion === 1 ? 'apply_coach_match_day_command_v2' : 'apply_coach_match_day_command'", 'Coach Match Day versioned and legacy queued command authority')
assertIncludes(read('apps/coach-mobile/src/offline.js'), 'updateCoachMatchDayOutbox', 'Coach Match Day encrypted saved actions')
assertNotIncludes(mobileData, 'updateCoachMatchStatus', 'Coach Match Day retired direct status write')
assertNotIncludes(mobileData, 'addCoachMatchGoal', 'Coach Match Day retired direct goal write')
assertNotIncludes(mobileData, 'undoCoachLastMatchGoal', 'Coach Match Day retired direct undo write')
assertNotIncludes(coachMatchDayData, ".from('match_day_events').insert", 'Coach Match Day direct event write')
assertNotIncludes(coachMatchDayData, ".from('match_days').update", 'Coach Match Day direct status write')
assertIncludes(mobileData, "throw new Error('Choose a message before marking it as read.')", 'Mobile parent message validation')
const coachPhase31EValidationSource = read('apps/mobile-core/src/coachPhase31ECore.js')
assertIncludes(coachPhase31EValidationSource, 'errors.push(`${field.label} is required.`)', 'Mobile Development required-field validation')
assertIncludes(coachPhase31EValidationSource, 'errors.push(`${field.label} must be a number.`)', 'Mobile Development numeric validation')
assertIncludes(coachPhase31EValidationSource, 'value < 0 || value > max', 'Mobile Development canonical score-range validation')
const parentPollVoteSource = mobileData.slice(
  mobileData.indexOf('export async function submitParentPollVote'),
  mobileData.indexOf('export async function volunteerAsMatchScorer'),
)
assertIncludes(parentPollVoteSource, "supabase.rpc('submit_parent_portal_poll_vote'", 'Mobile parent poll authority')
assertNotIncludes(parentPollVoteSource, ".from('polls')", 'Mobile parent poll authority')
assertIncludes(mobileProfile, "import { getSelectedParentLink } from './parentLinks'", 'Mobile parent profile link selection')
assertIncludes(mobileRoutes, 'export function getTabForNotificationRoute', 'Mobile notification route handling')
assertIncludes(mobileRoutes, '.trim().toLowerCase()', 'Mobile notification route handling')
assertIncludes(mobileRoutes, "'parent-message'", 'Mobile notification route handling')
assertIncludes(mobileRoutes, "'parent-poll'", 'Mobile notification route handling')
assertIncludes(mobileRoutes, "normalizedRoute === 'parent-portal' || normalizedRoute === 'matchday'", 'Mobile notification route handling')
assertIncludes(mobileDeviceControls, 'export function useMobileDeviceControls', 'Mobile device controls')
assertIncludes(mobileDeviceControls, 'initializeMobileNotifications', 'Mobile device controls')
assertIncludes(mobileDeviceControls, 'registerNativePushDevice', 'Mobile device controls')
assertIncludes(mobileDeviceControls, 'revokeNativePushDevice', 'Mobile device controls')
assertIncludes(mobileDeviceControls, 'setBiometricEnabled', 'Mobile device controls')
assertIncludes(mobileDeviceControls, 'getAccessToken', 'Mobile device controls')
assertIncludes(mobileDeviceControls, 'initializeMobileNotifications().catch', 'Mobile device controls')
assertIncludes(mobileDeviceControls, 'await refreshNotificationState()', 'Mobile device controls')
assertIncludes(mobileDeviceControls, 'refreshBiometricState', 'Mobile biometric state loading')
assertIncludes(mobileDeviceControls, 'biometricStateStatus', 'Mobile biometric state loading')
assertIncludes(mobileDeviceControls, 'getNativeNotificationDeviceState({', 'Mobile device controls')
assertIncludes(mobileDeviceControls, 'parentLinkId,', 'Mobile device notification context')
assertIncludes(mobileDeviceControls, 'teamId,', 'Mobile device notification context')
assertIncludes(mobileUpdateGuard, 'MOBILE_OTA_UPDATE_CONFIRMED', 'Mobile production update guard')
assertIncludes(mobileUpdateGuard, 'EXPO_PUBLIC_BUILD_PROFILE: productionProfile', 'Mobile production update profile')
assertIncludes(mobileUpdateGuard, "'--channel',", 'Mobile production update channel')
assertIncludes(mobileUpdateGuard, "'--environment',", 'Mobile production update environment')
assertIncludes(mobileUpdateGuard, "new Set(['all', 'ios', 'android'])", 'Mobile production update platforms')
assertIncludes(mobileUpdateGuard, "'--platform',", 'Mobile production update platform')
assertIncludes(mobileExportWebCheck, "assertExportFile(app, 'index.html')", 'Mobile web export check')
assertIncludes(mobileExportWebCheck, "assertExportFile(app, 'metadata.json')", 'Mobile web export check')
assertIncludes(mobileExportWebCheck, "assertExportDirectoryHasFiles(app, '_expo')", 'Mobile web export check')
assertIncludes(mobileExportWebCheck, "assertExportDirectoryHasFiles(app, 'assets')", 'Mobile web export check')
assertIncludes(mobileHttp, 'fetchJsonWithTimeout', 'Mobile HTTP helper')
assertIncludes(mobileHttp, 'The request timed out. Check your connection and try again.', 'Mobile HTTP helper')
assertNotIncludes(mobileHttp, 'test API URL', 'Mobile HTTP helper')
assertIncludes(mobileNotifications, "const MATCHDAY_CHANNEL_ID = 'matchday'", 'Mobile notifications')
assertIncludes(mobileNotifications, 'register-mobile-push-device', 'Mobile notifications')
assertNotIncludes(mobileNotifications, 'Notifications.setBadgeCountAsync(0)', 'Mobile notifications')
assertIncludes(mobileNotifications, 'Notifications are not ready for this build.', 'Mobile notifications')
assertIncludes(mobileNotifications, 'Notifications could not be prepared on this device.', 'Mobile notifications')
assertIncludes(mobileNotifications, 'export function getMobilePushStorageKeys', 'Mobile notification app ownership')
assertIncludes(mobileNotifications, '`fp.mobile.push.v1.${app}.context`', 'Mobile notification context')
assertIncludes(mobileNotifications, '`fp.mobile.push.v1.${app}.token`', 'Mobile notification token')
assertIncludes(mobileNotifications, 'requiresContextRefresh', 'Mobile notification context')
assertIncludes(mobileNotifications, 'Refresh notifications for the selected context.', 'Mobile notification context')
assertIncludes(mobileNotifications, 'setStoredDeviceContext({', 'Mobile notification context')
assertNotIncludes(mobileNotifications, 'mobile API base URL', 'Mobile notifications')
assertNotIncludes(mobileNotifications, 'Expo push token could not be created', 'Mobile notifications')
assertNotIncludes(mobileNotifications, 'Mobile notifications could not be', 'Mobile notifications')
assertIncludes(sendCoachMobilePushFunction, 'revokeMobileDeviceTokens', 'Coach mobile push function')
assertIncludes(sendCoachMobilePushFunction, "status: 'revoked'", 'Coach mobile push function')
assertIncludes(sendMatchDayPushFunction, 'revokeMobileDeviceTokens', 'Matchday mobile push function')
assertIncludes(sendMatchDayPushFunction, "status: 'revoked'", 'Matchday mobile push function')
assertIncludes(sendParentMobilePushFunction, 'revokeMobileDeviceTokens', 'Parent mobile push function')
assertIncludes(sendParentMobilePushFunction, "status: 'revoked'", 'Parent mobile push function')
assertIncludes(mobileProfile, 'This login is not linked to a coach account.', 'Mobile profile access')
assertIncludes(mobileProfile, 'hasParentAccess: Boolean(selectedLink?.id)', 'Mobile no-child state')
assertNotIncludes(mobileProfile, "throw new Error('This login is not linked to a parent account.')", 'Mobile no-child state')
assertNotIncludes(mobileProfile, 'staff mobile account', 'Mobile profile access')
assertNotIncludes(mobileProfile, 'parent portal link', 'Mobile profile access')
assertIncludes(mobileSupabase, 'config.isUsable ? config.supabaseUrl', 'Mobile Supabase client')
assertIncludes(mobileUi, 'Powered by pulseslabs.online', 'Mobile legal footer')
assertIncludes(mobileUi, 'Copyright 2026 Football Player.', 'Mobile legal footer')
assertIncludes(mobileUi, 'visibleOptions', 'Mobile poll option access')
assertIncludes(mobileUi, 'Show all ${poll.options.length} options', 'Mobile poll option access')
assertIncludes(mobileUi, 'Poll closed', 'Mobile parent poll UI')
assertIncludes(mobileUi, 'Answer sent', 'Mobile parent poll UI')
assertIncludes(mobileUi, 'No answers available', 'Mobile parent poll UI')
assertIncludes(mobileUi, 'const canVote = isOpen && !hasAnswer && hasOptions', 'Mobile parent poll UI')
assertIncludes(mobileUi, "const canVolunteerScorer = ['scheduled', 'scorer_request', 'live'].includes(match.status)", 'Mobile parent scorer UI')
assertIncludes(mobileUi, 'export function OverviewPanel', 'Mobile shared overview')
assertIncludes(mobileUi, 'styles.statGrid', 'Mobile shared overview')
assertIncludes(mobileUi, 'export function TabRail', 'Mobile shared tab rail')
assertIncludes(mobileUi, 'tabBasis', 'Mobile shared tab rail')
assertIncludes(mobileUi, 'export function MobileSettingsPanel', 'Mobile shared settings')
assertIncludes(mobileUi, 'Refresh notifications', 'Mobile shared settings')
assertIncludes(mobileUi, 'Biometric unlock', 'Mobile shared settings')
assertIncludes(mobileUi, 'Updated {formatLastUpdated(lastUpdatedAt)}', 'Mobile shared settings')
assertIncludes(mobileUi, 'Connection ready', 'Mobile shared settings')
assertIncludes(mobileUi, 'Connection needs setup', 'Mobile shared settings')
assertIncludes(mobileUi, 'Enable notifications', 'Mobile shared settings')
assertIncludes(mobileUi, 'Disable notifications', 'Mobile shared settings')
assertIncludes(mobileUi, 'export function LoadingScreen', 'Mobile shared fallback screens')
assertIncludes(mobileUi, 'export function AccessScreen', 'Mobile shared fallback screens')
assertIncludes(mobileUi, 'export function LockedScreen', 'Mobile shared fallback screens')
assertIncludes(mobileUi, 'Sign out', 'Mobile shared fallback screens')
assertIncludes(mobileUi, 'Unlock failed.', 'Mobile shared fallback screens')
assertIncludes(mobileUi, 'export function MobileLoginScreen', 'Mobile shared login')
assertIncludes(mobileUi, 'keyboardType="email-address"', 'Mobile shared login')
assertIncludes(mobileUi, 'autoComplete="current-password"', 'Mobile shared login')
assertIncludes(mobileUi, 'disabled={!canSubmit}', 'Mobile shared login')
assertIncludes(mobileUi, 'Log in', 'Mobile shared login')
assertIncludes(mobileUi, 'export function MobileScreen', 'Mobile shared screen chrome')
assertIncludes(mobileUi, 'export function ScreenHeader', 'Mobile shared screen chrome')
assertIncludes(mobileUi, 'export function LoadingRow', 'Mobile shared screen chrome')
assertIncludes(mobileUi, 'export function EmptyState', 'Mobile shared empty state')
assertIncludes(mobileUi, 'export function ChoiceGroup', 'Mobile shared choice controls')
assertIncludes(mobileUi, 'styles.choiceButton', 'Mobile shared choice controls')
assertIncludes(mobileUi, 'export function SegmentedControl', 'Mobile shared segmented controls')
assertIncludes(mobileUi, 'styles.segmentButton', 'Mobile shared segmented controls')
assertIncludes(mobileUi, 'export function Panel', 'Mobile shared layout primitives')
assertIncludes(mobileUi, 'export function ListStack', 'Mobile shared layout primitives')
assertIncludes(mobileUi, 'export function HintText', 'Mobile shared layout primitives')

apps.forEach((app) => {
  const appSource = read(app.sourceRoots[0])

  if (app.appRole === 'parent') {
    assertIncludes(appSource, 'SafeAreaProvider', 'Parents safe-area shell')
    assertIncludes(appSource, 'BottomTabs', 'Parents mobile tab shell')
    assertIncludes(appSource, 'LoadingPanel', 'Parents loading state')
    assertIncludes(appSource, 'EmptyPanel', 'Parents empty state')
    assertIncludes(appSource, 'ResourceError', 'Parents error state')
    assertIncludes(appSource, 'AppHeader', 'Parents child context shell')
    assertIncludes(appSource, 'getParentHomeModel', 'Parents progressive overview')
    assertIncludes(appSource, 'SummaryButton', 'Parents progressive overview')
    assertIncludes(appSource, 'Only your verified account can accept your team invitation.', 'Parents login copy')
    assertIncludes(appSource, 'SignInOptions={config.isProduction ? ParentSignInOptions : undefined}', 'Parent production sign-in scope')
    const parentOptions = read('apps/parent-mobile/src/ParentSignInOptions.js')
    assertIncludes(parentOptions, 'Continue with browser', 'Parent browser sign-in choice')
    assertNotIncludes(parentOptions, 'Email me a code', 'Parent email code sign-in is retired')
    assertNotIncludes(parentOptions, 'requestParentCode', 'Parent sign-in cannot request email codes')
    assertIncludes(parentOptions, 'Or sign in with your password', 'Parent password fallback')
    assertIncludes(read('apps/parent-mobile/src/parentSignin.js'), 'FP-PARENT-APP-SIGNIN-20261214', 'Reviewed Parent sign-in boundary')
  } else {
    assertIncludes(appSource, 'SafeAreaProvider', `${app.name} safe-area provider`)
    assertIncludes(appSource, "from 'react-native-safe-area-context'", `${app.name} native safe-area dependency`)
    assertIncludes(appSource, 'useSafeAreaInsets', `${app.name} measured safe-area insets`)
    assertIncludes(appSource, "edges={['top', 'right', 'left']}", `${app.name} top and side safe-area edges`)
    assertIncludes(appSource, 'getCoachBottomNavigationPadding', `${app.name} explicit bottom navigation inset`)
    assertIncludes(appSource, 'bottomInset={safeAreaInsets.bottom}', `${app.name} bottom navigation measurement`)
    assertIncludes(appSource, 'SafeAreaView', `${app.name} safe-area shell`)
    assertIncludes(appSource, 'PrimaryNavigation', `${app.name} role-aware navigation`)
    assertIncludes(appSource, 'ContextSwitcher', `${app.name} canonical context shell`)
    assertIncludes(appSource, 'LoadingPanel', `${app.name} shared loading state`)
    assertIncludes(appSource, 'EmptyPanel', `${app.name} shared empty state`)
    assertIncludes(appSource, 'StatePanel', `${app.name} shared error and access states`)
    assertIncludes(appSource, 'getCoachNavigationModel', `${app.name} navigation authority`)
    assertIncludes(appSource, 'resolveCoachStaffContext', `${app.name} staff context authority`)
    assertIncludes(appSource, 'CoachRootErrorBoundary', `${app.name} startup recovery`)
    assertIncludes(appSource, 'contextOwnedByCurrentUser', `${app.name} cross-user isolation`)
    assertIncludes(appSource, app.restrictedAccessCopy, `${app.name} login copy`)
  }

  assertIncludes(appSource, 'RefreshControl', `${app.name} pull-to-refresh`)
  assertIncludes(appSource, 'refreshControl={(', `${app.name} pull-to-refresh`)
  assertIncludes(appSource, app.appRole === 'parent' ? 'onRefresh={handleRefresh}' : 'onRefresh={() => loadHome({ refresh: true })}', `${app.name} pull-to-refresh`)
  assertIncludes(appSource, 'tintColor="transparent"', `${app.name} branded pull-to-refresh`)
  assertIncludes(appSource, "colors={['transparent']}", `${app.name} branded pull-to-refresh`)
  assertIncludes(appSource, 'progressBackgroundColor="transparent"', `${app.name} branded pull-to-refresh`)
  assertIncludes(appSource, 'BrandLoader', `${app.name} branded loading indicator`)
  assertIncludes(appSource, 'MobileActivityProvider', `${app.name} shared header loading owner`)
  assertIncludes(appSource, 'active={isRefreshing ||', `${app.name} visible header pull-to-refresh state`)
  assertIncludes(appSource, '<MobileHeaderActivity', `${app.name} visible fixed header loading indicator`)
  assertIncludes(appSource, 'refreshing={isRefreshing}', `${app.name} native pull-to-refresh state`)
  assertNotIncludes(appSource, app.appRole === 'parent' ? 'isRefreshing ? <LoadingLine label="Refreshing"' : 'isRefreshing ? <View style={{ alignItems: \'center\', paddingVertical: 8 }}><BrandLoader accessibilityLabel="Refreshing"', `${app.name} loading must not add a content row`)
  assertIncludes(appSource, 'AppState.addEventListener', `${app.name} foreground refresh`)
  assertIncludes(appSource, "nextState === 'active'", `${app.name} foreground refresh`)
  assertIncludes(appSource, 'lastUpdatedAt', `${app.name} freshness indicator`)
  assertIncludes(appSource, 'MobileLoginScreen', `${app.name} shared login`)
  assertNotIncludes(appSource, 'Test environment only.', `${app.name} login copy`)
  assertNotIncludes(appSource, 'Log In', `${app.name} button copy`)
  assertNotIncludes(appSource, 'Sign Out', `${app.name} button copy`)
  assertNotIncludes(appSource, 'Enable Notifications', `${app.name} notification copy`)
  assertNotIncludes(appSource, 'Disable Notifications', `${app.name} notification copy`)
  assertNotIncludes(appSource, 'Biometric Unlock', `${app.name} biometric copy`)
  assertNotIncludes(appSource, 'native alerts', `${app.name} notification copy`)
  assertNotIncludes(appSource, 'mobile coach access', `${app.name} access copy`)
  assertNotIncludes(appSource, 'parent portal login', `${app.name} login copy`)
  assertNotIncludes(appSource, 'Supabase:', `${app.name} settings status`)
  assertNotIncludes(appSource, 'API:', `${app.name} settings status`)
})

const coachAppSource = read('apps/coach-mobile/App.js')
assertIncludes(coachAppSource, 'createCoachContextTransition', 'Coach context switch reset')
assertIncludes(coachAppSource, 'requestIdRef.current += 1', 'Coach stale request isolation')
assertIncludes(coachAppSource, "activeContext.paymentAccess.state === 'payment_required'", 'Coach payment-required state')
assertIncludes(coachAppSource, 'resolveCoachNotificationOpen', 'Coach authority-aware notification deep links')
assertIncludes(coachAppSource, "BackHandler.addEventListener('hardwareBackPress'", 'Coach Android back handling')
assertNotIncludes(coachAppSource, 'updateCoachMatchStatus', 'Coach Phase 31B removes pilot Match Day direct writes')
assertNotIncludes(coachAppSource, 'addCoachMatchGoal', 'Coach Phase 31B removes pilot goal direct writes')
assertNotIncludes(coachAppSource, 'submitCoachAssessment', 'Coach Phase 31B removes pilot assessment direct writes')
const coachPhase31ECoreSource = read('apps/mobile-core/src/coachPhase31ECore.js')
const coachPhase31EDataSource = read('apps/mobile-core/src/coachPhase31EData.js')
const coachPhase31EScreenSource = read('apps/coach-mobile/src/CoachPhase31EScreens.js')
assertIncludes(coachAppSource, 'CoachPhase31EScreen', 'Coach Phase 31E native routes')
assertIncludes(coachPhase31ECoreSource, "communications: 'disabled'", 'Coach Phase 31E communication boundary')
assertIncludes(coachPhase31ECoreSource, "mutations: 'online_required'", 'Coach Phase 31E offline mutation boundary')
assertIncludes(coachPhase31EDataSource, "!['test', 'production'].includes(config.supabaseEnvironment)", 'Coach Phase 31E approved mutation environments')
assertIncludes(coachPhase31EDataSource, "rpc('create_team_poll'", 'Coach Phase 31E canonical Poll creation')
assertIncludes(coachPhase31EDataSource, "rpc('get_coach_parent_chat_rooms'", 'Coach Phase 31E team-scoped Parent Chat authority')
assertIncludes(coachPhase31EDataSource, "rpc('get_coach_parent_chat_unread'", 'Coach Home team-scoped Parent Chat unread authority')
assertIncludes(coachPhase31EDataSource, "rpc('create_external_resource_library_item'", 'Coach Phase 31E canonical Resource authority')
assertIncludes(coachPhase31EDataSource, "from('evaluation_drafts')", 'Coach Phase 31E canonical private Development drafts')
assertIncludes(coachPhase31EScreenSource, 'Send to FP TEST channel', 'Coach Phase 31E synthetic communication UI')
assertNotIncludes(coachPhase31EDataSource, 'sendParentMobilePushNotification', 'Coach Phase 31E blocks external Poll push')
assertNotIncludes(coachPhase31EDataSource, 'sendEmail', 'Coach Phase 31E blocks real email delivery')
const coachPhase31FCoreSource = read('apps/mobile-core/src/coachPhase31FCore.js')
const coachNotificationCoreSource = read('apps/mobile-core/src/coachNotificationsCore.js')
const coachNotificationClientSource = read('apps/coach-mobile/src/notifications.js')
const coachNotificationApiSource = read('mobile-test-api/netlify/functions/coach-push-installation.mjs')
assertIncludes(coachPhase31FCoreSource, "replay: 'disabled'", 'Coach Phase 31F unsafe replay disabled')
assertIncludes(coachPhase31FCoreSource, 'COACH_PHASE_31F_MAX_CACHE_BYTES', 'Coach Phase 31F bounded encrypted cache')
assertIncludes(coachNotificationCoreSource, 'notification_target_stale', 'Coach Phase 31F stale deep-link rejection')
assertIncludes(coachNotificationClientSource, 'coach_notification_environment_boundary_required', 'Coach notification environment boundary')
assertIncludes(coachNotificationClientSource, 'Notifications.addPushTokenListener', 'Coach Phase 31F token rotation')
assertIncludes(coachNotificationApiSource, 'requireAuthenticatedFixture', 'Coach Phase 31F authenticated installation API')
assertNotIncludes(coachNotificationApiSource, 'exp.host/--/api/v2/push/send', 'Coach Phase 31F sends no real push')
const coachPhase31GCoreSource = read('apps/mobile-core/src/coachPhase31GCore.js')
const coachPhase31GDataSource = read('apps/mobile-core/src/coachPhase31GData.js')
const coachPhase31GParitySource = read('apps/coach-mobile/src/coachPhase31GParity.js')
assertIncludes(coachPhase31GDataSource, 'Promise.allSettled', 'Coach Phase 31G resilient Home aggregation')
assertIncludes(coachPhase31GCoreSource, 'COACH_PHASE_31G_BACKEND_INVENTORY', 'Coach Phase 31G production promotion inventory')
assertIncludes(coachPhase31GParitySource, 'COACH_PHASE_31G_PARITY_MATRIX', 'Coach Phase 31G final parity matrix')
assertIncludes(coachAppSource, 'Operational attention', 'Coach Phase 31G final Home')
assertIncludes(coachAppSource, 'Saved securely on this device', 'Coach Settings offline information')
assertIncludes(coachAppSource, '<NotificationCategorySettings', 'Coach notification category controls')
assertIncludes(read('apps/parent-mobile/App.js'), '<NotificationCategorySettings', 'Parent notification category controls')
assertNotIncludes(coachAppSource, 'Full feature parity is completed in the next domain phase', 'Coach Phase 31G removes active placeholder routes')

if (existsSync(join(repoRoot, rootPackagePath))) {
  const rootPackage = JSON.parse(read(rootPackagePath))
  if (rootPackage.scripts?.['mobile:config'] !== 'node apps/scripts/mobile-config-check.mjs') {
    failures.push('Root package must include mobile:config script')
  }
  if (rootPackage.scripts?.['mobile:doctor'] !== 'node apps/scripts/mobile-doctor-check.mjs') {
    failures.push('Root package must include mobile:doctor script')
  }
  if (rootPackage.scripts?.['mobile:export:web'] !== 'node apps/scripts/mobile-export-web-check.mjs') {
    failures.push('Root package must include mobile:export:web script')
  }
  if (rootPackage.scripts?.['mobile:preflight'] !== 'node apps/scripts/mobile-preflight.mjs') {
    failures.push('Root package must include mobile:preflight script')
  }
  if (rootPackage.scripts?.['mobile:release-check'] !== 'node apps/scripts/mobile-release-check.mjs') {
    failures.push('Root package must include mobile:release-check script')
  }
  if (rootPackage.scripts?.['mobile:next'] !== 'node apps/scripts/mobile-release-next.mjs') {
    failures.push('Root package must include mobile:next script')
  }
  if (rootPackage.scripts?.['mobile:build:preflight'] !== 'node apps/scripts/mobile-build-preflight.mjs') {
    failures.push('Root package must include mobile:build:preflight script')
  }
  if (rootPackage.scripts?.['mobile:reviewer:preflight'] !== 'node apps/scripts/mobile-reviewer-preflight.mjs') {
    failures.push('Root package must include mobile:reviewer:preflight script')
  }
  if (rootPackage.scripts?.['mobile:screenshot:preflight'] !== 'node apps/scripts/mobile-screenshot-preflight.mjs') {
    failures.push('Root package must include mobile:screenshot:preflight script')
  }
  if (rootPackage.scripts?.['mobile:submit:preflight'] !== 'node apps/scripts/mobile-submit-preflight.mjs') {
    failures.push('Root package must include mobile:submit:preflight script')
  }
  if (rootPackage.scripts?.['mobile:store:preflight'] !== 'node apps/scripts/mobile-store-preflight.mjs') {
    failures.push('Root package must include mobile:store:preflight script')
  }
  if (rootPackage.scripts?.['mobile:evidence:init'] !== 'node apps/scripts/mobile-evidence-init.mjs') {
    failures.push('Root package must include mobile:evidence:init script')
  }
  if (rootPackage.scripts?.['mobile:evidence:check'] !== 'node apps/scripts/mobile-evidence-init.mjs --check') {
    failures.push('Root package must include mobile:evidence:check script')
  }
  if (rootPackage.scripts?.['mobile:eas:init:coach'] !== 'node apps/scripts/mobile-eas-init-guard.mjs coach') {
    failures.push('Root package must include guarded Coach EAS init script')
  }
  if (rootPackage.scripts?.['mobile:eas:init:parent'] !== 'node apps/scripts/mobile-eas-init-guard.mjs parent') {
    failures.push('Root package must include guarded Parents EAS init script')
  }
  if (rootPackage.scripts?.['mobile:eas:whoami'] !== 'node apps/scripts/mobile-eas-auth-check.mjs') {
    failures.push('Root package must include EAS auth check script')
  }
  if (rootPackage.scripts?.['mobile:eas:env:coach'] !== 'node apps/scripts/mobile-eas-env-list-guard.mjs coach') {
    failures.push('Root package must include guarded Coach EAS env list script')
  }
  if (rootPackage.scripts?.['mobile:eas:env:parent'] !== 'node apps/scripts/mobile-eas-env-list-guard.mjs parent') {
    failures.push('Root package must include guarded Parents EAS env list script')
  }
  if (rootPackage.scripts?.['mobile:update:coach:production'] !== 'node apps/scripts/mobile-update-guard.mjs coach') {
    failures.push('Root package must include guarded Coach production update script')
  }
  if (rootPackage.scripts?.['mobile:update:parent:production'] !== 'node apps/scripts/mobile-update-guard.mjs parent') {
    failures.push('Root package must include guarded Parents production update script')
  }

  apps.forEach((app) => {
    const role = app.appRole

    if (rootPackage.scripts?.[`mobile:build:${role}:android:internal`] !== `npm --prefix ${app.path} run build:android:internal`) {
      failures.push(`Root package must include guarded ${app.name} Android internal build wrapper`)
    }
    if (rootPackage.scripts?.[`mobile:build:${role}:android:store-test`] !== `npm --prefix ${app.path} run build:android:store-test`) {
      failures.push(`Root package must include guarded ${app.name} Android store-test build wrapper`)
    }
    if (rootPackage.scripts?.[`mobile:build:${role}:ios:store-test`] !== `npm --prefix ${app.path} run build:ios:store-test`) {
      failures.push(`Root package must include guarded ${app.name} iOS store-test build wrapper`)
    }
    if (rootPackage.scripts?.[`mobile:submit:${role}:android:store-test`] !== `npm --prefix ${app.path} run submit:android:store-test`) {
      failures.push(`Root package must include guarded ${app.name} Android store-test submit wrapper`)
    }
    if (rootPackage.scripts?.[`mobile:submit:${role}:ios:store-test`] !== `npm --prefix ${app.path} run submit:ios:store-test`) {
      failures.push(`Root package must include guarded ${app.name} iOS store-test submit wrapper`)
    }
  })
}

if (existsSync(join(repoRoot, sharedPrivacyPath))) {
  const privacyQuestionnaire = read(sharedPrivacyPath)
  assertIncludes(privacyQuestionnaire, '# Football Player Mobile Privacy Questionnaire', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'This is a technical implementation summary, not legal advice.', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'Record final store privacy answers in a private evidence copy under `apps/mobile-release-evidence/`, not in tracked docs.', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'Apps do not include in-app purchases.', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'Apps do not collect precise location.', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'Android builds explicitly block location, camera, microphone, contacts, media, and Bluetooth permissions.', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'Android builds request only notification and biometric unlock permissions.', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'Apps use Expo push notification services', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'https://footballplayer.online/gdpr', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'https://footballplayer.online/terms', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'Website and support URL: `https://footballplayer.online/`', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, '## Native Permission Map', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, '`POST_NOTIFICATIONS`', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, '`USE_BIOMETRIC`', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, '`USE_FINGERPRINT`', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, '`android.permission.ACCESS_FINE_LOCATION`', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, '`android.permission.CAMERA`', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, '`android.permission.RECORD_AUDIO`', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'Face ID is used only to unlock a saved session when biometric login is enabled.', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'Mobile pre-store checks block common analytics and advertising SDK packages unless the privacy questionnaire is deliberately revised.', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, '## Store Console Answer Checklist', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'Payment data collected in the mobile apps: no.', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'Reviewer build database: test Supabase only.', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'Partner analytics are first-party only.', 'Mobile privacy questionnaire')
  assertIncludes(privacyQuestionnaire, 'No user-level data is shared with partners', 'Mobile privacy questionnaire')
  assertNotIncludes(privacyQuestionnaire, 'Privacy Questionnaire Draft', 'Mobile privacy questionnaire')
  assertNotIncludes(privacyQuestionnaire, 'Use this draft', 'Mobile privacy questionnaire')
  assertNotIncludes(privacyQuestionnaire, 'Apple privacy labels draft', 'Mobile privacy questionnaire')
  assertNotIncludes(privacyQuestionnaire, 'Google Play Data Safety draft', 'Mobile privacy questionnaire')
  assertNotIncludes(privacyQuestionnaire, 'provisional support URL', 'Mobile privacy questionnaire')
}

if (existsSync(join(repoRoot, environmentRunbookPath))) {
  const environmentRunbook = read(environmentRunbookPath)
  assertIncludes(environmentRunbook, 'Do not commit real Supabase keys', 'Mobile environment runbook')
  assertIncludes(environmentRunbook, 'Both mobile app `.gitignore` files must ignore native build artifacts and private credential files', 'Mobile environment runbook')
  assertIncludes(environmentRunbook, '`npm run mobile:prestore` fails if a mobile `.env` file, native build artifact, or private store credential file is tracked by git.', 'Mobile environment runbook')
  assertIncludes(environmentRunbook, 'Do not commit EAS project IDs into `app.config.js`.', 'Mobile environment runbook')
  assertIncludes(environmentRunbook, 'EXPO_PUBLIC_SUPABASE_ENV=test', 'Mobile environment runbook')
  assertIncludes(environmentRunbook, 'EXPO_PUBLIC_ALLOW_LIVE_SUPABASE=false', 'Mobile environment runbook')
  assertIncludes(environmentRunbook, 'For TestFlight and Google internal builds, `EXPO_PUBLIC_API_BASE_URL` must point at the test API host, not localhost.', 'Mobile environment runbook')
  assertIncludes(environmentRunbook, 'npm run mobile:eas:env:coach', 'Mobile environment runbook')
  assertIncludes(environmentRunbook, 'npm run mobile:eas:env:parent', 'Mobile environment runbook')
  assertIncludes(environmentRunbook, 'The guarded env list commands print the expected profile values before listing remote EAS values.', 'Mobile environment runbook')
  assertIncludes(environmentRunbook, '`internal` must use the HTTPS test API host.', 'Mobile environment runbook')
  assertIncludes(environmentRunbook, '`store-test` must use the HTTPS test API host.', 'Mobile environment runbook')
  assertIncludes(environmentRunbook, 'Run `npm run mobile:build:preflight` and confirm the working tree is clean.', 'Mobile environment runbook')
  assertIncludes(environmentRunbook, 'Set `MOBILE_NATIVE_BUILD_CONFIRMED=true` only for the build command after the EAS project values have been verified.', 'Mobile environment runbook')
  assertIncludes(environmentRunbook, 'Do not set live Supabase values for either mobile app until live release approval is explicitly given.', 'Mobile environment runbook')
}

if (existsSync(join(repoRoot, easSetupChecklistPath))) {
  const easSetupChecklist = read(easSetupChecklistPath)
  assertIncludes(easSetupChecklist, '# Football Player Mobile EAS Setup Checklist', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'Football Player Coach', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'Football Player Parents', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'Run `npm run mobile:next` and confirm the working tree is clean before external setup.', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'Verify Expo login with `npm run mobile:eas:whoami`.', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'com.footballplayer.coach', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'com.footballplayer.parents', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'EXPO_PUBLIC_EAS_PROJECT_ID', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'npm run mobile:eas:init:coach', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'npm run mobile:eas:init:parent', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'The guarded setup command fails if `app.config.js` is changed during EAS project setup.', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'npm run mobile:eas:env:coach', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'npm run mobile:eas:env:parent', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'The guarded env list commands print the required `development`, `internal`, and `store-test` profile values before listing EAS values.', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'EXPO_PUBLIC_SUPABASE_ENV=test', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'EXPO_PUBLIC_ALLOW_LIVE_SUPABASE=false', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'EXPO_PUBLIC_API_BASE_URL` must be HTTPS for TestFlight and Google internal builds.', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, '## Profile Verification', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, '| store-test | `test` | `false` | HTTPS test URL | set in EAS only |', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'Do not create TestFlight or Google internal builds until `internal` and `store-test` both use the HTTPS test API URL.', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, '`MOBILE_NATIVE_BUILD_CONFIRMED=true` is set only for the build command after EAS values are verified.', 'Mobile EAS setup checklist')
  assertIncludes(easSetupChecklist, 'Do not set live Supabase values for either mobile app until live release approval is explicitly given.', 'Mobile EAS setup checklist')
  assertNotIncludes(easSetupChecklist, 'EXPO_PUBLIC_SUPABASE_ENV=live', 'Mobile EAS setup checklist')
  assertNotIncludes(easSetupChecklist, 'EXPO_PUBLIC_ALLOW_LIVE_SUPABASE=true', 'Mobile EAS setup checklist')
}

if (existsSync(join(repoRoot, notificationRunbookPath))) {
  const notificationRunbook = read(notificationRunbookPath)
  assertIncludes(notificationRunbook, 'Native push must be tested on real iOS and Android devices.', 'Mobile notification runbook')
  assertIncludes(notificationRunbook, 'Record these results in a private evidence copy under `apps/mobile-release-evidence/`.', 'Mobile notification runbook')
  assertIncludes(notificationRunbook, 'Android uses the `matchday` notification channel.', 'Mobile notification runbook')
  assertIncludes(notificationRunbook, 'register-mobile-push-device', 'Mobile notification runbook')
  assertIncludes(notificationRunbook, 'send-match-day-push', 'Mobile notification runbook')
  assertIncludes(notificationRunbook, 'send-coach-mobile-push', 'Mobile notification runbook')
  assertIncludes(notificationRunbook, 'send-parent-mobile-push', 'Mobile notification runbook')
  assertIncludes(notificationRunbook, 'mobile_push_devices', 'Mobile notification runbook')
  assertIncludes(notificationRunbook, 'notification_events', 'Mobile notification runbook')
  assertIncludes(notificationRunbook, 'DeviceNotRegistered', 'Mobile notification runbook')
  assertIncludes(notificationRunbook, 'Stale or uninstalled-device tokens are marked revoked in `mobile_push_devices` after Expo reports `DeviceNotRegistered`.', 'Mobile notification runbook')
  assertIncludes(notificationRunbook, 'Notification tap routes are checked for matchday, parent messages, parent polls, and scorer volunteer flows.', 'Mobile notification runbook')
  assertIncludes(notificationRunbook, 'Any failed `notification_events` rows are reviewed before submission.', 'Mobile notification runbook')
}

if (existsSync(join(repoRoot, 'apps/MOBILE_DEVICE_TESTING.md'))) {
  const deviceTesting = read('apps/MOBILE_DEVICE_TESTING.md')
  assertIncludes(deviceTesting, '## Evidence log', 'Mobile device testing')
  assertIncludes(deviceTesting, 'Confirm this branch has passed `npm run mobile:release-check`.', 'Mobile device testing')
  assertIncludes(deviceTesting, 'Create or update the private release evidence file with `npm run mobile:evidence:init`.', 'Mobile device testing')
  assertIncludes(deviceTesting, 'Confirm EAS project setup matches `MOBILE_EAS_SETUP_CHECKLIST.md`.', 'Mobile device testing')
  assertIncludes(deviceTesting, 'Run `npm run mobile:build:preflight` before setting `MOBILE_NATIVE_BUILD_CONFIRMED=true`.', 'Mobile device testing')
  assertIncludes(deviceTesting, 'Set `MOBILE_NATIVE_BUILD_CONFIRMED=true` only after EAS values and the HTTPS test API are verified.', 'Mobile device testing')
  assertIncludes(deviceTesting, 'The guarded build commands require `MOBILE_NATIVE_BUILD_CONFIRMED=true`.', 'Mobile device testing')
  assertIncludes(deviceTesting, 'Record this in a private evidence copy under `apps/mobile-release-evidence/` for each test run.', 'Mobile device testing')
  assertIncludes(deviceTesting, 'Build IDs for Coach iOS, Coach Android, Parents iOS, and Parents Android.', 'Mobile device testing')
  assertIncludes(deviceTesting, 'EAS remote build numbers and version codes for every tested build.', 'Mobile device testing')
  assertIncludes(deviceTesting, 'Role restriction evidence for parent account blocked from Coach and coach-only account blocked from Parents.', 'Mobile device testing')
  assertIncludes(deviceTesting, 'Notification tap result for matchday, message, and poll routes.', 'Mobile device testing')
  assertIncludes(deviceTesting, 'npm run mobile:build:coach:android:internal', 'Mobile device testing')
  assertIncludes(deviceTesting, 'npm run mobile:build:parent:ios:store-test', 'Mobile device testing')
  assertIncludes(deviceTesting, '`mobile_push_devices` rows created or revoked during the run.', 'Mobile device testing')
  assertIncludes(deviceTesting, '`notification_events` rows for each push test, including failed outcomes.', 'Mobile device testing')
  assertIncludes(deviceTesting, 'Evidence log is complete for the tested builds.', 'Mobile device testing')
}

if (existsSync(join(repoRoot, preStoreQaPath))) {
  const preStoreQa = read(preStoreQaPath)
  assertIncludes(preStoreQa, 'Football Player Coach', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'com.footballplayer.coach', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Football Player Parents', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'com.footballplayer.parents', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Store record checklist: `MOBILE_STORE_RECORD_CHECKLIST.md`', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Native identity checklist: `MOBILE_NATIVE_IDENTITY_CHECKLIST.md`', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Verify each store listing uses the current icons from the app assets.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'EAS setup: `MOBILE_EAS_SETUP_CHECKLIST.md`', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Complete `MOBILE_EAS_SETUP_CHECKLIST.md` before creating EAS builds.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Complete `MOBILE_STORE_RECORD_CHECKLIST.md`.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Complete `MOBILE_NATIVE_IDENTITY_CHECKLIST.md`.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Run `npm run mobile:store:preflight` before creating or editing Apple and Google store records.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Run `npm run mobile:build:preflight` before setting `MOBILE_NATIVE_BUILD_CONFIRMED=true`.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Release phases: `MOBILE_RELEASE_PHASES.md`', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'External evidence template: `MOBILE_EXTERNAL_RELEASE_EVIDENCE.md`', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'The guarded build commands require `MOBILE_NATIVE_BUILD_CONFIRMED=true` after EAS setup and test environment verification are complete.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Record external QA evidence using `MOBILE_EXTERNAL_RELEASE_EVIDENCE.md`.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Set `MOBILE_NATIVE_BUILD_CONFIRMED=true` only for the build command after EAS values are verified.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Set `MOBILE_SUBMISSION_CONFIRMED=true` only for the final submit command after all private release evidence is complete.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Run `npm run mobile:submit:preflight` before setting `MOBILE_SUBMISSION_CONFIRMED=true`.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Verify privacy wording matches `MOBILE_PRIVACY_QUESTIONNAIRE.md`.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Verify the public support route `https://footballplayer.online/` is monitored before submission.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Confirm screenshot files meet the current Apple and Google size and format rules in `MOBILE_SCREENSHOT_PLAN.md`.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Run `npm run mobile:screenshot:preflight` before final screenshot capture or upload.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Run `npm run mobile:reviewer:preflight` before entering credentials in Apple or Google.', 'Mobile pre-store QA')
  assertNotIncludes(preStoreQa, 'Privacy questionnaire draft', 'Mobile pre-store QA')
  assertNotIncludes(preStoreQa, 'Reviewer handoff draft', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'npm run mobile:config', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'npm run mobile:preflight', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'npm run mobile:build:coach:android:internal', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'npm run mobile:build:coach:ios:store-test', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'npm run mobile:build:parent:android:internal', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'npm run mobile:build:parent:ios:store-test', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Shared mobile UI renders consistently across both apps for login, headers, tabs, overview, cards, lists, settings, choice controls, and segmented controls.', 'Mobile pre-store QA')
  assertIncludes(preStoreQa, 'Shared mobile device controls behave consistently across both apps for notifications and biometric unlock.', 'Mobile pre-store QA')
  assertNotIncludes(preStoreQa, 'npx eas-cli build --profile internal --platform android', 'Mobile pre-store QA')
  assertNotIncludes(preStoreQa, 'npx eas-cli build --profile store-test --platform ios', 'Mobile pre-store QA')
  assertNotIncludes(preStoreQa, 'npx eas-cli build --profile store-test --platform android', 'Mobile pre-store QA')
  assertNotIncludes(preStoreQa, 'Confirm final app names', 'Mobile pre-store QA')
  assertNotIncludes(preStoreQa, 'support URLs', 'Mobile pre-store QA')
}

if (existsSync(join(repoRoot, reviewerHandoffPath))) {
  const reviewerHandoff = read(reviewerHandoffPath)
  assertIncludes(reviewerHandoff, 'Do not commit real passwords', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'npm run mobile:reviewer:preflight', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'Do not paste reviewer email addresses, passwords, one-time codes, or private account notes into this file.', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'MOBILE_STORE_ACCOUNT_SETUP.md', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'MOBILE_STORE_RECORD_CHECKLIST.md', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'MOBILE_SCREENSHOT_PLAN.md', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'apps/mobile-release-evidence/', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'Payments are handled outside the mobile app', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'This review build uses the test database.', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'App access instructions', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'This app is restricted to authorised club staff.', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'This app is restricted to linked parents and guardians.', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'The app has no in-app signup, purchase, subscription, or billing flow.', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, '## Apple Review Notes', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, '## Google Play Review Notes', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'Football Player Coach requires login because it is used by authorised football club staff connected to an existing Football Player workspace.', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'Football Player Parents requires login because it is used by parents and guardians linked to an existing Football Player workspace.', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'App access: restricted staff login. Use the supplied test coach account.', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'App access: restricted parent login. Use the supplied test parent account.', 'Mobile reviewer handoff')
  assertNotIncludes(reviewerHandoff, 'Apple review notes draft', 'Mobile reviewer handoff')
  assertNotIncludes(reviewerHandoff, 'Google Play review notes draft', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'Screenshot checklist', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'Confirm reviewer credentials are entered only in App Store Connect and Google Play Console.', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'Run `npm run mobile:reviewer:preflight` before entering credentials in Apple or Google.', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'Confirm final screenshot folder paths are recorded in a private evidence copy under `apps/mobile-release-evidence/`.', 'Mobile reviewer handoff')
  assertIncludes(reviewerHandoff, 'Confirm store record links and reviewer credential locations are recorded only in the private evidence folder.', 'Mobile reviewer handoff')
  assertNoReviewerCredentialValues(reviewerHandoff, 'Mobile reviewer handoff')
}

if (existsSync(join(repoRoot, screenshotPlanPath))) {
  const screenshotPlan = read(screenshotPlanPath)
  assertIncludes(screenshotPlan, 'Screenshots must come from real store builds, TestFlight builds, or Google internal builds.', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'npm run mobile:screenshot:preflight', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'Use test database data only.', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'Keep each uploaded screenshot under 10 MB.', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'Keep each screenshot between 320 px and 3840 px on each side.', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'Use PNG or JPEG files only.', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'Coach App Shots', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'Parents App Shots', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'coach-ios-07-settings.png', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'coach-android-07-settings.png', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'parents-ios-07-settings.png', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'parents-android-07-settings.png', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'Keep all rejected or alternate screenshots outside the final upload folder so the wrong app or platform image is not selected during submission.', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, '## Screenshot Evidence Folders', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'Record final screenshot folder paths in a private evidence copy under `apps/mobile-release-evidence/`, not in tracked docs.', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'coach-ios-final', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'parents-android-final', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'Screenshot folders are recorded in a private evidence copy under `apps/mobile-release-evidence/`.', 'Mobile screenshot plan')
  assertIncludes(screenshotPlan, 'No billing, checkout, subscription, Stripe, or bulk email screens are shown.', 'Mobile screenshot plan')
}

if (existsSync(join(repoRoot, versioningPath))) {
  const versioning = read(versioningPath)
  assertIncludes(versioning, 'cli.appVersionSource` is `remote`', 'Mobile versioning guide')
  assertIncludes(versioning, 'The `store-test` profile has `autoIncrement` enabled.', 'Mobile versioning guide')
  assertIncludes(versioning, '`npm run mobile:config` checks the resolved Expo config for app identity, native version values, test Supabase defaults, notification setup, biometric permissions, and blocked Android permissions.', 'Mobile versioning guide')
  assertIncludes(versioning, '`npm run mobile:prestore` checks that each app config version matches its package version.', 'Mobile versioning guide')
  assertIncludes(versioning, '`npm run mobile:prestore` checks that the initial native build numbers remain at `1` while EAS remote versioning handles store-test increments.', 'Mobile versioning guide')
  assertIncludes(versioning, '`npm run mobile:prestore` checks that EAS development, internal, and store-test profiles keep the expected distribution settings.', 'Mobile versioning guide')
  assertIncludes(versioning, '`npm run mobile:prestore` checks that shared native config stays in `apps/mobile-core/appConfig.cjs`.', 'Mobile versioning guide')
  assertIncludes(versioning, 'Record remote EAS build numbers, App Store Connect build numbers, and Google Play version codes in a private evidence copy under `apps/mobile-release-evidence/`, not in tracked docs.', 'Mobile versioning guide')
  assertIncludes(versioning, 'Keep both apps on `EXPO_PUBLIC_SUPABASE_ENV=test` until live release approval is explicit.', 'Mobile versioning guide')
  assertIncludes(versioning, 'Keep native permission, notification, biometric, runtime version, and test database defaults in `apps/mobile-core/appConfig.cjs`.', 'Mobile versioning guide')
  assertIncludes(versioning, 'Let EAS auto-increment store-test builds.', 'Mobile versioning guide')
  assertIncludes(versioning, 'npm run mobile:build:coach:ios:store-test', 'Mobile versioning guide')
  assertIncludes(versioning, 'npm run mobile:build:parent:android:store-test', 'Mobile versioning guide')
  assertIncludes(versioning, 'EAS remote build number and version code evidence has been recorded in the private evidence file.', 'Mobile versioning guide')
}

if (existsSync(join(repoRoot, storeAccountSetupPath))) {
  const storeSetup = read(storeAccountSetupPath)
  assertIncludes(storeSetup, 'MOBILE_RELEASE_STATUS.md', 'Mobile store account setup')
  assertIncludes(storeSetup, 'MOBILE_EAS_SETUP_CHECKLIST.md', 'Mobile store account setup')
  assertIncludes(storeSetup, 'MOBILE_ENVIRONMENT_RUNBOOK.md', 'Mobile store account setup')
  assertIncludes(storeSetup, 'MOBILE_NOTIFICATION_RUNBOOK.md', 'Mobile store account setup')
  assertIncludes(storeSetup, 'MOBILE_SCREENSHOT_PLAN.md', 'Mobile store account setup')
  assertIncludes(storeSetup, 'MOBILE_STORE_RECORD_CHECKLIST.md', 'Mobile store account setup')
  assertIncludes(storeSetup, 'MOBILE_NATIVE_IDENTITY_CHECKLIST.md', 'Mobile store account setup')
  assertIncludes(storeSetup, 'MOBILE_EXTERNAL_RELEASE_EVIDENCE.md', 'Mobile store account setup')
  assertIncludes(storeSetup, 'Run `npm run mobile:store:preflight` before creating or editing Apple and Google store records.', 'Mobile store account setup')
  assertIncludes(storeSetup, 'apps/mobile-release-evidence/', 'Mobile store account setup')
  assertIncludes(storeSetup, 'MOBILE_VERSIONING.md', 'Mobile store account setup')
  assertIncludes(storeSetup, 'com.footballplayer.coach', 'Mobile store account setup')
  assertIncludes(storeSetup, 'com.footballplayer.parents', 'Mobile store account setup')
  assertIncludes(storeSetup, 'If `eas project:init` offers to write a project ID into `app.config.js`, keep the app config env-driven and put the value in EAS as `EXPO_PUBLIC_EAS_PROJECT_ID` instead.', 'Mobile store account setup')
  assertIncludes(storeSetup, 'The guarded EAS setup commands fail if `app.config.js` is changed during project setup.', 'Mobile store account setup')
  assertIncludes(storeSetup, 'npm run mobile:eas:init:coach', 'Mobile store account setup')
  assertIncludes(storeSetup, 'npm run mobile:eas:init:parent', 'Mobile store account setup')
  assertIncludes(storeSetup, 'EXPO_PUBLIC_SUPABASE_ENV=test', 'Mobile store account setup')
  assertIncludes(storeSetup, 'EXPO_PUBLIC_ALLOW_LIVE_SUPABASE=false', 'Mobile store account setup')
  assertIncludes(storeSetup, 'Do not put real Supabase keys, EAS project IDs, or production API URLs in `.env.example`.', 'Mobile store account setup')
  assertIncludes(storeSetup, 'The guarded build commands require `MOBILE_NATIVE_BUILD_CONFIRMED=true` after EAS setup and test environment verification are complete.', 'Mobile store account setup')
  assertIncludes(storeSetup, 'npm run mobile:build:coach:android:internal', 'Mobile store account setup')
  assertIncludes(storeSetup, 'npm run mobile:build:parent:android:internal', 'Mobile store account setup')
  assertIncludes(storeSetup, 'npm run mobile:submit:coach:ios:store-test', 'Mobile store account setup')
  assertIncludes(storeSetup, 'npm run mobile:submit:parent:android:store-test', 'Mobile store account setup')
  assertIncludes(storeSetup, 'The guarded submit commands require `MOBILE_SUBMISSION_CONFIRMED=true`.', 'Mobile store account setup')
  assertIncludes(storeSetup, 'npm run mobile:submit:preflight', 'Mobile store account setup')
  assertIncludes(storeSetup, '`MOBILE_SUBMISSION_CONFIRMED=true` is set only for the final submit command after the evidence log is complete.', 'Mobile store account setup')
  assertIncludes(storeSetup, 'Do not commit private keys', 'Mobile store account setup')
}

if (existsSync(join(repoRoot, storeRecordChecklistPath))) {
  const storeRecordChecklist = read(storeRecordChecklistPath)
  assertIncludes(storeRecordChecklist, '# Football Player Mobile Store Record Checklist', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'npm run mobile:evidence:init', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'npm run mobile:store:preflight', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'Apple App Store Connect: Football Player Coach', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'Apple App Store Connect: Football Player Parents', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'Google Play Console: Football Player Coach', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'Google Play Console: Football Player Parents', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'com.footballplayer.coach', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'com.footballplayer.parents', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'Pricing: Free.', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'In-app purchases: None.', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'Reviewer credentials: enter only in Apple and Google consoles.', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'MOBILE_PRIVACY_QUESTIONNAIRE.md', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'MOBILE_REVIEWER_HANDOFF.md', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'MOBILE_SCREENSHOT_PLAN.md', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'MOBILE_NATIVE_IDENTITY_CHECKLIST.md', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'apps/coach-mobile/STORE_METADATA.md', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'apps/parent-mobile/STORE_METADATA.md', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'old Player Feedback naming', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'Icons, splash assets, notification icons, schemes, support URL, privacy URL, and terms URL match `MOBILE_NATIVE_IDENTITY_CHECKLIST.md`.', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'Reviewer credential locations are recorded only in the private evidence folder.', 'Mobile store record checklist')
  assertIncludes(storeRecordChecklist, 'Store record links are recorded in a private evidence file under `apps/mobile-release-evidence/`.', 'Mobile store record checklist')
}

if (existsSync(join(repoRoot, nativeIdentityChecklistPath))) {
  const nativeIdentityChecklist = read(nativeIdentityChecklistPath)
  assertIncludes(nativeIdentityChecklist, '# Football Player Mobile Native Identity Checklist', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'Football Player Coach', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'football-player-coach', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'footballplayercoach', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'com.footballplayer.coach', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'Football Player Parents', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'football-player-parents', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'footballplayerparents', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'com.footballplayer.parents', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'apps/coach-mobile/assets/icon.png', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'apps/coach-mobile/assets/adaptive-icon.png', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'apps/coach-mobile/assets/splash-icon.png', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'apps/coach-mobile/assets/notification-icon.png', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'apps/parent-mobile/assets/icon.png', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'apps/parent-mobile/assets/adaptive-icon.png', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'apps/parent-mobile/assets/splash-icon.png', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'apps/parent-mobile/assets/notification-icon.png', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'https://footballplayer.online/', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'https://footballplayer.online/gdpr', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'https://footballplayer.online/terms', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'Do not use old Player Feedback naming', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'Keep both apps on `EXPO_PUBLIC_SUPABASE_ENV=test`.', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'Keep both apps on `EXPO_PUBLIC_ALLOW_LIVE_SUPABASE=false`.', 'Mobile native identity checklist')
  assertIncludes(nativeIdentityChecklist, 'apps/mobile-release-evidence/', 'Mobile native identity checklist')
}

if (existsSync(join(repoRoot, releaseStatusPath))) {
  const releaseStatus = read(releaseStatusPath)
  assertIncludes(releaseStatus, 'npm run mobile:release-check', 'Mobile release status')
  assertIncludes(releaseStatus, '`npm run mobile:preflight` is available for local read-only release readiness checks.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Run `npm run mobile:preflight` before external EAS, Apple, or Google work.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Run `npm run mobile:eas:whoami` and sign in with `npx eas-cli login` if it reports that Expo EAS is not logged in.', 'Mobile release status')
  assertIncludes(releaseStatus, 'For phase ownership and remaining external work, use `MOBILE_RELEASE_PHASES.md`.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Focused EAS setup checklist is present at `MOBILE_EAS_SETUP_CHECKLIST.md`.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Focused Apple and Google store record checklist is present at `MOBILE_STORE_RECORD_CHECKLIST.md`.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Focused native identity checklist is present at `MOBILE_NATIVE_IDENTITY_CHECKLIST.md`.', 'Mobile release status')
  assertIncludes(releaseStatus, 'External release evidence template is present at `MOBILE_EXTERNAL_RELEASE_EVIDENCE.md`.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Mobile release phase tracker is present at `MOBILE_RELEASE_PHASES.md`.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Resolved Expo app config is checked by `npm run mobile:config`.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Both apps are locked to test Supabase by default.', 'Mobile release status')
  assertIncludes(releaseStatus, 'MOBILE_ENVIRONMENT_RUNBOOK.md', 'Mobile release status')
  assertIncludes(releaseStatus, 'MOBILE_NOTIFICATION_RUNBOOK.md', 'Mobile release status')
  assertIncludes(releaseStatus, 'Expo EAS projects exist for both apps.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Development, preview, and production EAS environments are set for both apps with test Supabase and live Supabase disabled.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Keep Expo EAS project IDs in EAS and ignored local app `.env.local` files only, not in git.', 'Mobile release status')
  assertIncludes(releaseStatus, 'EAS projects and test-only EAS values are in place for both apps.', 'Mobile release status')
  assertIncludes(releaseStatus, 'EAS remote app versioning and store-test auto-increment are configured for both apps.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Record EAS remote build numbers and version codes in the private evidence file.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Shared Expo native app config exists at `apps/mobile-core/appConfig.cjs`.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Shared mobile UI now covers login, fallback screens, screen chrome, overview, tab rail, settings, layout panels, lists, choice controls, and segmented controls.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Shared mobile device controls now cover push notification registration, push notification opt out, device notification state, and biometric setting changes.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Shared Expo config now owns native permissions, notification plugin setup, biometric permission text, runtime version policy, and test database defaults for both apps.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Verify push notifications on real Android and iOS devices using `MOBILE_NOTIFICATION_RUNBOOK.md`.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Run `npm run mobile:reviewer:preflight` before entering credentials in Apple or Google.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Build real Android internal builds with the root mobile build commands.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Set `MOBILE_NATIVE_BUILD_CONFIRMED=true` only for native build commands after EAS values are verified.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Run `npm run mobile:build:preflight` before setting `MOBILE_NATIVE_BUILD_CONFIRMED=true`.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Submit with the root mobile submit commands only after device QA, notification QA, screenshots, reviewer notes, store records, reviewer credentials, and private release evidence are complete.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Set `MOBILE_SUBMISSION_CONFIRMED=true` only for the final submit command.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Run `npm run mobile:submit:preflight` before setting `MOBILE_SUBMISSION_CONFIRMED=true`.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Record external QA and submission evidence using `MOBILE_EXTERNAL_RELEASE_EVIDENCE.md`.', 'Mobile release status')
  assertIncludes(releaseStatus, 'apps/mobile-release-evidence/', 'Mobile release status')
  assertIncludes(releaseStatus, 'MOBILE_SCREENSHOT_PLAN.md', 'Mobile release status')
  assertIncludes(releaseStatus, 'Run `npm run mobile:screenshot:preflight` before final screenshot capture or upload.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Use `MOBILE_NATIVE_IDENTITY_CHECKLIST.md` while checking app names, bundle IDs, package names, schemes, icons, splash assets, notification icons, and public URLs.', 'Mobile release status')
  assertIncludes(releaseStatus, '## Next external action checklist', 'Mobile release status')
  assertIncludes(releaseStatus, 'Run `npm run mobile:next` and confirm the local readiness snapshot is clean before external setup.', 'Mobile release status')
  assertIncludes(releaseStatus, 'npm run mobile:eas:env:coach', 'Mobile release status')
  assertIncludes(releaseStatus, 'npm run mobile:eas:env:parent', 'Mobile release status')
  assertIncludes(releaseStatus, 'including the printed profile matrix', 'Mobile release status')
  assertIncludes(releaseStatus, 'Run `npm run mobile:store:preflight` before creating or editing Apple and Google store records.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Create the four store records: Coach iOS, Coach Android, Parents iOS, and Parents Android.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Use `MOBILE_STORE_RECORD_CHECKLIST.md` while creating the four store records.', 'Mobile release status')
  assertIncludes(releaseStatus, 'Do not switch either mobile app to live Supabase until live release approval is explicitly given.', 'Mobile release status')
  assertNotIncludes(releaseStatus, 'Confirm final support URL', 'Mobile release status')
}

if (existsSync(join(repoRoot, releasePhasesPath))) {
  const releasePhases = read(releasePhasesPath)
  assertIncludes(releasePhases, '## Phase 1: Local Repo Readiness', 'Mobile release phases')
  assertIncludes(releasePhases, 'Status: complete in this branch.', 'Mobile release phases')
  assertIncludes(releasePhases, '`npm run mobile:preflight` runs the local next-step, build, store, and submit preflights without external service calls.', 'Mobile release phases')
  assertIncludes(releasePhases, '## Phase 2: Expo EAS Setup', 'Mobile release phases')
  assertIncludes(releasePhases, 'Status: complete externally on May 21 2026.', 'Mobile release phases')
  assertIncludes(releasePhases, 'Exit criteria: both app projects exist in Expo', 'Mobile release phases')
  assertIncludes(releasePhases, 'Use `MOBILE_EAS_SETUP_CHECKLIST.md` for the app-by-app EAS setup steps.', 'Mobile release phases')
  assertIncludes(releasePhases, 'Use `npm run mobile:preflight` before starting external setup.', 'Mobile release phases')
  assertIncludes(releasePhases, 'Use `npm run mobile:next` to print the current external step, local readiness snapshot, and no-deploy reminder.', 'Mobile release phases')
  assertIncludes(releasePhases, '## Phase 3: Apple And Google Store Records', 'Mobile release phases')
  assertIncludes(releasePhases, 'Status: active external step.', 'Mobile release phases')
  assertIncludes(releasePhases, 'Exit criteria: four store records exist', 'Mobile release phases')
  assertIncludes(releasePhases, 'Run `npm run mobile:preflight` before creating or editing store records.', 'Mobile release phases')
  assertIncludes(releasePhases, '## Phase 4: Native Builds', 'Mobile release phases')
  assertIncludes(releasePhases, 'Exit criteria: Coach and Parents each have one Android internal build and one iOS TestFlight build', 'Mobile release phases')
  assertIncludes(releasePhases, 'Run `npm run mobile:preflight` before setting `MOBILE_NATIVE_BUILD_CONFIRMED=true`.', 'Mobile release phases')
  assertIncludes(releasePhases, 'npm run mobile:build:coach:android:internal', 'Mobile release phases')
  assertIncludes(releasePhases, 'npm run mobile:build:parent:ios:store-test', 'Mobile release phases')
  assertIncludes(releasePhases, '## Phase 5: Real Device QA', 'Mobile release phases')
  assertIncludes(releasePhases, 'Exit criteria: both apps pass Android and iOS device testing', 'Mobile release phases')
  assertIncludes(releasePhases, 'Record release evidence using `MOBILE_EXTERNAL_RELEASE_EVIDENCE.md`.', 'Mobile release phases')
  assertIncludes(releasePhases, '## Phase 6: Screenshots And Final Store Submission', 'Mobile release phases')
  assertIncludes(releasePhases, 'Exit criteria: screenshots are captured from real builds with test data only', 'Mobile release phases')
  assertIncludes(releasePhases, 'Run `npm run mobile:preflight` before setting `MOBILE_SUBMISSION_CONFIRMED=true`.', 'Mobile release phases')
  assertIncludes(releasePhases, 'npm run mobile:submit:coach:ios:store-test', 'Mobile release phases')
  assertIncludes(releasePhases, 'npm run mobile:submit:parent:android:store-test', 'Mobile release phases')
  assertIncludes(releasePhases, 'Do not switch either app to live Supabase until live release approval is explicitly given.', 'Mobile release phases')
}

if (existsSync(join(repoRoot, externalEvidencePath))) {
  const externalEvidence = read(externalEvidencePath)
  assertIncludes(externalEvidence, '# Football Player Mobile External Release Evidence', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, 'Use this template outside git', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, 'Do not commit a completed copy of this file', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, '`npm run mobile:reviewer:preflight` result:', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, 'Reviewer credential locations recorded only in private evidence:', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, 'apps/mobile-release-evidence/', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, '## EAS Projects', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, '## Native Builds', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, 'Android internal version code', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, 'iOS TestFlight build number', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, '## Device QA', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, '## Notification Evidence', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, '## Screenshot Evidence', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, '## Store Submission Evidence', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, 'Live Supabase disabled', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, 'Parent account blocked from Coach', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, 'Coach-only account blocked from Parents', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, 'Matchday notification tap route', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, 'Parent message notification tap route', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, 'Parent poll notification tap route', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, 'Scorer volunteer notification tap route', 'Mobile external release evidence template')
  assertIncludes(externalEvidence, 'EXPO_PUBLIC_ALLOW_LIVE_SUPABASE=false', 'Mobile external release evidence template')
  assertNotIncludes(externalEvidence, 'Password:', 'Mobile external release evidence template')
  assertNotIncludes(externalEvidence, 'Email:', 'Mobile external release evidence template')
}

if (failures.length > 0) {
  console.error('Mobile pre-store check failed:')
  failures.forEach((failure) => console.error(`- ${failure}`))
  process.exit(1)
}

console.log('Mobile pre-store check passed.')
