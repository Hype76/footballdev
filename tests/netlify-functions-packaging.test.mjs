import { readFileSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'

const functionsDir = join(process.cwd(), 'netlify', 'functions')
const netlifyConfig = readFileSync(join(process.cwd(), 'netlify.toml'), 'utf8')
const topLevelFunctions = readdirSync(functionsDir, { withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
  .map((entry) => basename(entry.name, '.js'))
  .sort()

test('owner cancellation endpoint is a deployable modern Netlify function', () => {
  const source = readFileSync(join(functionsDir, 'create-billing-portal-session.mts'), 'utf8')
  assert.match(source, /export default createBillingPortalHandler\(\)/)
  assert.match(source, /new Response\(/)
  assert.doesNotMatch(source, /export async function handler\(event\)/)
})

test('Report Issue feedback endpoints remain deployable top-level Netlify functions', () => {
  assert.ok(topLevelFunctions.includes('submit-tester-feedback'))
  assert.ok(topLevelFunctions.includes('_t-tester-feedback'))
  assert.ok(topLevelFunctions.includes('platform-feedback-reports'))
  assert.ok(topLevelFunctions.includes('platform-feedback-report-update'))
  assert.ok(topLevelFunctions.includes('platform-feedback-attachment-url'))
  assert.ok(topLevelFunctions.includes('feedback-replies'))
  assert.ok(topLevelFunctions.includes('send-event-player-invitation'))
})

test('shared Netlify helpers do not consume deployable function slots', () => {
  assert.equal(topLevelFunctions.includes('_supabase'), false)
  assert.equal(topLevelFunctions.includes('_stripe-billing'), false)
  assert.equal(topLevelFunctions.includes('_email-provider'), false)
  assert.equal(topLevelFunctions.includes('_plan-gate'), false)
  assert.ok(topLevelFunctions.includes('manage-club-logo'))
  assert.ok(topLevelFunctions.includes('security-audit-monitor'))
  assert.ok(topLevelFunctions.includes('parent-development-history'))
  assert.ok(topLevelFunctions.includes('parent-mobile-push-installation'))
  assert.ok(topLevelFunctions.includes('coach-mobile-push-installation'))
  assert.ok(topLevelFunctions.includes('resend-webhook'))
  assert.ok(topLevelFunctions.includes('configure-resend-webhook'))
  assert.ok(topLevelFunctions.includes('formation-board-export'))
  assert.ok(topLevelFunctions.includes('manage-workspace-team-transfer'))
  assert.ok(topLevelFunctions.includes('create-workspace-checkout-session'))
  assert.ok(topLevelFunctions.includes('process-billing-access-reminders'))
  assert.ok(topLevelFunctions.includes('process-chat-mobile-notifications'))
  assert.ok(topLevelFunctions.includes('process-chat-mobile-notifications-now'))
  assert.ok(topLevelFunctions.includes('process-training-coach-attendance'))
  assert.ok(topLevelFunctions.includes('calendar-change-notifications'))
  assert.ok(topLevelFunctions.includes('send-parent-password-reset'))
  assert.ok(topLevelFunctions.includes('fans'))
  assert.ok(topLevelFunctions.includes('parent-calendar-feed'))
  assert.ok(topLevelFunctions.includes('coach-calendar-feed'))
  assert.equal(topLevelFunctions.includes('_coach-calendar-authority'), false)
  assert.equal(topLevelFunctions.includes('_calendar-subscription-tokens'), false)
  assert.ok(topLevelFunctions.includes('create-fan-account'))
  assert.ok(topLevelFunctions.includes('partner-image'))
  assert.ok(topLevelFunctions.includes('partner-retention'))
  assert.ok(topLevelFunctions.includes('get-coach-invite-history'))
  assert.ok(topLevelFunctions.includes('manage-team-branding'))
  assert.ok(topLevelFunctions.includes('manage-phone-team-administration'))
  assert.ok(topLevelFunctions.includes('create-coach-web-handoff'))
  assert.ok(topLevelFunctions.includes('coach-club-promotion'))
  assert.ok(topLevelFunctions.includes('fresh-coach-signup'))
  assert.ok(topLevelFunctions.includes('fresh-coach-signup-background'))
  assert.ok(topLevelFunctions.includes('live-activity-token-handoff'))
  assert.equal(topLevelFunctions.includes('_fresh-coach-signup'), false)
  assert.equal(topLevelFunctions.includes('_fresh-coach-billing'), false)
  assert.equal(topLevelFunctions.includes('_coach-club-promotion'), false)
  assert.equal(topLevelFunctions.includes('_coach-web-handoff'), false)
  assert.ok(topLevelFunctions.includes('club-matchday-tv'))
  assert.ok(topLevelFunctions.includes('adult-player-setup'))
  assert.ok(topLevelFunctions.includes('adult-player-workspace'))
  assert.ok(topLevelFunctions.includes('coach-offline-media'))
  assert.ok(topLevelFunctions.includes('process-adult-player-mobile-push'))
  assert.ok(topLevelFunctions.includes('welcome-guide'))
  assert.equal(topLevelFunctions.includes('_welcome-guide'), false)
  assert.equal(topLevelFunctions.includes('_setup-folders'), false)
  assert.equal(topLevelFunctions.length, 99)
})

test('Chromium packaging is limited to PDF function roots', () => {
  const globalFunctions = netlifyConfig.match(/\[functions\]\s+([\s\S]*?)(?=\[functions\.)/)?.[1] ?? ''

  assert.doesNotMatch(globalFunctions, /external_node_modules/)
  for (const functionName of [
    'formation-board-export',
    'parent-development-history',
    'render-pdf',
    'send-parent-email',
  ]) {
    assert.match(
      netlifyConfig,
      new RegExp(`\\[functions\\."${functionName}"\\]\\s+external_node_modules = \\["@sparticuz/chromium"\\]`),
    )
  }
})
