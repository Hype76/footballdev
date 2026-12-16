/* eslint-disable react-refresh/only-export-components */
import { Component, Suspense, lazy, useEffect, useState } from 'react'
import { Navigate, Outlet, createBrowserRouter, useLocation } from 'react-router-dom'
import { ClubWorkspaceSelection, Layout } from '../components/layout/Layout.jsx'
import { signupConfirmation } from '../lib/auth-redirect-error.js'
import { MATCHDAY_GUIDE_PATH, matchdayGuideLinks } from '../lib/matchday-guide.js'
import { hasPublicFreeSignupMetadata } from '../lib/public-signup.js'
import { canViewClubMatchdayTv } from '../lib/club-matchday-tv.js'
import { isClubTvLocked } from '../lib/club-tv-lock.js'
import {
  canCreateEvaluation,
  canUseFormationBoards,
  canManageClubSettings,
  canManageFeedbackForms,
  canManageFormFields,
  canManageMatchDay,
  canManageParentEmailTemplates,
  canManageParentLinks,
  canManagePolls,
  canUseResourceLibrary,
  canUseDataTransfer,
  canManageTeamSettings,
  canManageUsers,
  canUseStaffChat,
  canViewActivityLog,
  canViewBilling,
  canViewEndSeasonStats,
  hasTeamWorkflowContext,
  isAdultPlayerUser,
  isClubAdmin,
  isSuperAdmin,
  isParentPortalUser,
  isTesterAccessExpired,
  needsTeamWorkflowContext,
  useAuth,
} from '../lib/auth.js'
import { clearChunkRecoveryMarker, isDynamicImportError, recoverFromStaleChunk } from '../lib/chunkRecovery.js'
import { isPlanAccessActive } from '../lib/plans.js'
import { CAPABILITIES } from '../lib/paywall-access.js'
import { canUseUiFeature, createUiFeatureUnavailableMessage, getRouteCapability } from '../lib/paywall-ui.js'
import { buildMainAppUrl, getMainAppOrigin, isParentPortalHost } from '../lib/app-origins.js'
import {
  buildParentInviteAcceptancePath,
  canOpenParentPortal,
  getParentInviteToken,
  hasActiveParentPortalLink,
  isParentInviteSignInIntent,
  isParentIntentPath,
  rememberParentAccessIntent,
} from '../lib/parent-auth-intent.js'
import { readLoginAccessIntent } from '../lib/login-access-intent.js'
import { CURRENT_RECOVERY_PHASE, isRecoveryModuleVisible, isRecoveryPathVisible } from '../lib/recovery-phase.js'
import { WorkspaceSessionBridge } from '../lib/workspace-session-bridge.jsx'

function lazyRoute(importer, exportName) {
  return lazy(async () => {
    try {
      const module = await importer()
      clearChunkRecoveryMarker()
      return { default: module[exportName] }
    } catch (error) {
      if (recoverFromStaleChunk(error)) {
        return new Promise(() => {})
      }

      throw error
    }
  })
}

const AddPlayerPage = lazyRoute(() => import('../pages/AddPlayerPage.jsx'), 'AddPlayerPage')
const ActivityLogPage = lazyRoute(() => import('../pages/ActivityLogPage.jsx'), 'ActivityLogPage')
const AdultPlayerPage = lazyRoute(() => import('../pages/AdultPlayerPage.jsx'), 'AdultPlayerPage')
const ArchivedPlayersPage = lazyRoute(() => import('../pages/ArchivedPlayersPage.jsx'), 'ArchivedPlayersPage')
const BillingPage = lazyRoute(() => import('../pages/BillingPage.jsx'), 'BillingPage')
const CoachAppHandoffPage = lazyRoute(() => import('../pages/CoachAppHandoffPage.jsx'), 'CoachAppHandoffPage')
const CoachAppUpgradePage = lazyRoute(() => import('../pages/CoachAppUpgradePage.jsx'), 'CoachAppUpgradePage')
const ClubSettingsPage = lazyRoute(() => import('../pages/ClubSettingsPage.jsx'), 'ClubSettingsPage')
const ClubMatchdayTvPage = lazyRoute(() => import('../pages/ClubMatchdayTvPage.jsx'), 'ClubMatchdayTvPage')
const ClubMatchdayTvSettingsPage = lazyRoute(() => import('../pages/ClubMatchdayTvSettingsPage.jsx'), 'ClubMatchdayTvSettingsPage')
const ClubSignupPage = lazyRoute(() => import('../pages/ClubSignupPage.jsx'), 'ClubSignupPage')
const DataTransferPage = lazyRoute(() => import('../pages/DataTransferPage.jsx'), 'DataTransferPage')
const CoachHomePage = lazyRoute(() => import('../pages/CoachHomePage.jsx'), 'CoachHomePage')
const ClubOwnerInvitePage = lazyRoute(() => import('../pages/ClubOwnerInvitePage.jsx'), 'ClubOwnerInvitePage')
const WorkspaceTeamTransferPage = lazyRoute(() => import('../pages/WorkspaceTeamTransferPage.jsx'), 'WorkspaceTeamTransferPage')
const AssessmentsMenuPage = lazyRoute(() => import('../pages/CoachActionMenuPages.jsx'), 'AssessmentsMenuPage')
const PlayersMenuPage = lazyRoute(() => import('../pages/CoachActionMenuPages.jsx'), 'PlayersMenuPage')
const SessionsMenuPage = lazyRoute(() => import('../pages/CoachActionMenuPages.jsx'), 'SessionsMenuPage')
const CreateEvaluationPage = lazyRoute(() => import('../pages/CreateEvaluationPage.jsx'), 'CreateEvaluationPage')
const EndSeasonStatsPage = lazyRoute(() => import('../pages/EndSeasonStatsPage.jsx'), 'EndSeasonStatsPage')
const EmailQueuePage = lazyRoute(() => import('../pages/EmailQueuePage.jsx'), 'EmailQueuePage')
const FeedbackFormsPage = lazyRoute(() => import('../pages/FeedbackFormsPage.jsx'), 'FeedbackFormsPage')
const FormationBoardsPage = lazyRoute(() => import('../pages/FormationBoardsPage.jsx'), 'FormationBoardsPage')
const FormBuilderPage = lazyRoute(() => import('../pages/FormBuilderPage.jsx'), 'FormBuilderPage')
const GdprPage = lazyRoute(() => import('../pages/GdprPage.jsx'), 'GdprPage')
const InformationPage = lazyRoute(() => import('../pages/InformationPage.jsx'), 'InformationPage')
const LoginPage = lazyRoute(() => import('../pages/LoginPage.jsx'), 'LoginPage')
const MatchDayPage = lazyRoute(() => import('../pages/MatchDayPage.jsx'), 'MatchDayPage')
const GuestScorerPage = lazyRoute(() => import('../pages/GuestScorerPage.jsx'), 'GuestScorerPage')
const NotFoundPage = lazyRoute(() => import('../pages/NotFoundPage.jsx'), 'NotFoundPage')
const ParentEmailTemplatesPage = lazyRoute(() => import('../pages/ParentEmailTemplatesPage.jsx'), 'ParentEmailTemplatesPage')
const ParentInvitePage = lazyRoute(() => import('../pages/ParentInvitePage.jsx'), 'ParentInvitePage')
const FreshCoachSignupPage = lazyRoute(() => import('../pages/FreshCoachSignupPage.jsx'), 'FreshCoachSignupPage')
const ParentAppSigninPage = lazyRoute(() => import('../pages/ParentAppSigninPage.jsx'), 'ParentAppSigninPage')
const ParentLinkingPage = lazyRoute(() => import('../pages/ParentLinkingPage.jsx'), 'ParentLinkingPage')
const ParentChatPage = lazyRoute(() => import('../pages/ParentChatPage.jsx'), 'ParentChatPage')
const ParentChatStaffPage = lazyRoute(() => import('../pages/ParentChatStaffPage.jsx'), 'ParentChatStaffPage')
const ParentPollsPage = lazyRoute(() => import('../pages/ParentPollsPage.jsx'), 'ParentPollsPage')
const ParentPortalPage = lazyRoute(() => import('../pages/ParentPortalPage.jsx'), 'ParentPortalPage')
const ParentSignupWelcomePage = lazyRoute(() => import('../pages/ParentSignupWelcomePage.jsx'), 'ParentSignupWelcomePage')
const FansPage = lazyRoute(() => import('../pages/FansPage.jsx'), 'FansPage')
const FanInvitePage = lazyRoute(() => import('../pages/FanInvitePage.jsx'), 'FanInvitePage')
const FriendsFamilyPage = lazyRoute(() => import('../pages/FriendsFamilyPage.jsx'), 'FriendsFamilyPage')
const PlayerProfile = lazyRoute(() => import('../pages/PlayerProfile.jsx'), 'PlayerProfile')
const PlayersPage = lazyRoute(() => import('../pages/PlayersPage.jsx'), 'PlayersPage')
const PlatformAdminPage = lazyRoute(() => import('../pages/PlatformAdminPage.jsx'), 'PlatformAdminPage')
const PlatformBillingOptionsPage = lazyRoute(() => import('../pages/PlatformBillingOptionsPage.jsx'), 'PlatformBillingOptionsPage')
const PlatformClubManagementPage = lazyRoute(() => import('../pages/PlatformClubManagementPage.jsx'), 'PlatformClubManagementPage')
const PlatformFeedbackPage = lazyRoute(() => import('../pages/PlatformFeedbackPage.jsx'), 'PlatformFeedbackPage')
const PollsPage = lazyRoute(() => import('../pages/PollsPage.jsx'), 'PollsPage')
const PublicFeaturesPage = lazyRoute(() => import('../pages/PublicFeaturesPage.jsx'), 'PublicFeaturesPage')
const PublicLandingPage = lazyRoute(() => import('../pages/PublicLandingPage.jsx'), 'PublicLandingPage')
const PublicParentsPage = lazyRoute(() => import('../pages/PublicParentsPage.jsx'), 'PublicParentsPage')
function PublicCompareRedirect() { const { search, hash } = useLocation(); return <Navigate to={'/' + search + hash} replace /> }
const MarketingPage = lazyRoute(() => import('../components/marketing/MarketingPage.jsx'), 'MarketingPage')
const FreeSignupGuide = lazyRoute(() => import('../components/tutorials/FreeSignupGuide.jsx'), 'FreeSignupGuide')
const AppTutorialPage = lazyRoute(() => import('../components/tutorials/TutorialLibrary.jsx'), 'AppTutorialPage')
const PublicPricingPage = lazyRoute(() => import('../pages/PublicPricingPage.jsx'), 'PublicPricingPage')
const ResetPasswordPage = lazyRoute(() => import('../pages/ResetPasswordPage.jsx'), 'ResetPasswordPage')
const ResourceLibraryPage = lazyRoute(() => import('../pages/ResourceLibraryPage.jsx'), 'ResourceLibraryPage')
const SessionsPage = lazyRoute(() => import('../pages/SessionsPage.jsx'), 'SessionsPage')
const StaffChatPage = lazyRoute(() => import('../pages/StaffChatPage.jsx'), 'StaffChatPage')
const StaffInvitePage = lazyRoute(() => import('../pages/StaffInvitePage.jsx'), 'StaffInvitePage')
const AdultPlayerInvitePage = lazyRoute(() => import('../pages/AdultPlayerInvitePage.jsx'), 'AdultPlayerInvitePage')
const TeamManagementPage = lazyRoute(() => import('../pages/TeamManagementPage.jsx'), 'TeamManagementPage')
const TeamBrandingSetupPage = lazyRoute(() => import('../pages/TeamBrandingSetupPage.jsx'), 'TeamBrandingSetupPage')
const CoachResourceUploadPage = lazyRoute(() => import('../pages/CoachResourceUploadPage.jsx'), 'CoachResourceUploadPage')
const ClubAppearanceSetupPage = lazyRoute(() => import('../pages/ClubAppearanceSetupPage.jsx'), 'ClubAppearanceSetupPage')
const UserFeedbackPage = lazyRoute(() => import('../pages/UserFeedbackPage.jsx'), 'UserFeedbackPage')
const TesterFeedbackPage = lazyRoute(() => import('../pages/TesterFeedbackPage.jsx'), 'TesterFeedbackPage')
const TermsPage = lazyRoute(() => import('../pages/TermsPage.jsx'), 'TermsPage')
const UserAccessPage = lazyRoute(() => import('../pages/UserAccessPage.jsx'), 'UserAccessPage')
const UserSettingsPage = lazyRoute(() => import('../pages/UserSettingsPage.jsx'), 'UserSettingsPage')

const primaryActionClassName =
  'inline-flex min-h-11 items-center justify-center rounded-lg bg-[#047857] px-5 py-3 text-sm font-black text-white transition hover:bg-[#065f46] focus:outline-none focus:ring-2 focus:ring-[#0f9f6e] focus:ring-offset-2 focus:ring-offset-white disabled:cursor-not-allowed disabled:opacity-60'

const secondaryActionClassName =
  'inline-flex min-h-11 items-center justify-center rounded-lg border border-[#d7e5dc] bg-white px-5 py-3 text-sm font-black text-[#101828] shadow-sm shadow-[#047857]/10 transition hover:border-[#0f9f6e] hover:bg-[#ecfdf5] focus:outline-none focus:ring-2 focus:ring-[#0f9f6e] focus:ring-offset-2 focus:ring-offset-white disabled:cursor-not-allowed disabled:opacity-60'

const supportEmail = 'support@footballplayer.online'

function LoadingScreen() {
  const showLoader = useDelayedLoader()

  if (!showLoader) {
    return <main className="min-h-screen bg-[var(--app-bg)]" aria-hidden="true" />
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--app-bg)] px-4 py-8 text-[var(--text-primary)]">
      <div className="route-loading-panel rounded-lg px-6 py-5 text-sm font-bold">
        Loading...
      </div>
    </main>
  )
}

function useDelayedLoader(delay = 350) {
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setIsVisible(true), delay)

    return () => window.clearTimeout(timer)
  }, [delay])

  return isVisible
}

function DelayedRouteFallback() {
  const showLoader = useDelayedLoader()

  if (!showLoader) {
    return null
  }

  return (
    <div className="route-minimal-loader px-4 py-6 text-sm font-bold text-[var(--text-muted)]" role="status" aria-live="polite">
      Loading...
    </div>
  )
}

function ExternalRedirect({ to }) {
  window.location.replace(to)
  return <LoadingScreen />
}

function isParentHost() {
  return isParentPortalHost()
}

function buildParentSignInPath({ hash = '', search = '' } = {}) {
  const params = new URLSearchParams(String(search || '').replace(/^\?/, ''))
  params.set('tab', 'parent')
  const nextSearch = params.toString()
  const nextHash = hash ? String(hash).startsWith('#') ? String(hash) : `#${hash}` : ''

  return `/sign-in${nextSearch ? `?${nextSearch}` : ''}${nextHash}`
}

function getParentLoginTarget() {
  const targetPath = buildParentSignInPath()
  return isParentHost() ? buildMainAppUrl(targetPath) : targetPath
}

function ParentSignInRedirect() {
  const location = useLocation()
  const { isLoading, session } = useAuth()
  const inviteToken = getParentInviteToken(location.search)
  const confirmingInvite = isParentHost() && inviteToken && new URLSearchParams(location.search).get('confirmed') === '1'

  // The confirmation session belongs to the Parent origin. Finish linking there before leaving it.
  if (confirmingInvite && isLoading) return <LoadingScreen />
  if (confirmingInvite && session?.user) {
    return <Navigate to={buildParentInviteAcceptancePath(inviteToken)} replace />
  }
  const targetPath = buildParentSignInPath({
    hash: confirmingInvite ? '' : location.hash,
    search: location.search,
  })

  if (isParentHost()) {
    return <ExternalRedirect to={buildMainAppUrl(targetPath)} />
  }

  return <Navigate to={targetPath} replace />
}

function DedicatedSignInPage({ role }) {
  const location = useLocation()
  const params = new URLSearchParams(location.search)
  const requestedMode = String(params.get('tab') ?? params.get('mode') ?? params.get('access') ?? '').trim().toLowerCase()
  const coachIntent = ['signup', 'sign-up', 'club', 'team', 'login'].includes(requestedMode) || params.has('plan') || params.has('checkout')
  if (role === 'parent' && !String(params.get('parentInvite') ?? '').trim() && coachIntent) {
    return <Navigate to={`/sign-in/coach${location.search}${location.hash}`} replace />
  }
  return <LoginPage role={role} />
}

function NavigateToParentInvite() {
  return <Navigate to={window.location.pathname.replace(/^\/invite\//, '/parent-invite/')} replace />
}

function RouteGateState({ title, message, eyebrow = 'Workspace', actions = null, rules = [] }) {
  return (
    <div className="space-y-5 sm:space-y-6">
      <section className="overflow-hidden rounded-lg border border-[#d7e5dc] bg-white shadow-sm shadow-[#047857]/10">
        <div className="grid gap-0 xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="px-5 py-6 sm:px-6 lg:px-8">
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#047857]">{eyebrow}</p>
            <h1 className="mt-3 text-3xl font-black leading-[1.05] tracking-tight text-[#101828] sm:text-4xl">{title}</h1>
            <p className="mt-4 max-w-3xl text-base font-semibold leading-7 text-[#4b5f55]">{message}</p>
            {actions ? <div className="mt-6 flex flex-col gap-3 sm:flex-row">{actions}</div> : null}
          </div>

          {rules.length > 0 ? (
            <aside className="border-t border-[#d1fae5] bg-[#ecfdf5] p-5 sm:p-6 xl:border-l xl:border-t-0">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#047857]">What this means</p>
              <div className="mt-4 space-y-2">
                {rules.map((rule) => (
                  <article key={rule.title} className="rounded-lg border border-[#d7e5dc] bg-white p-4 shadow-sm shadow-[#047857]/10">
                    <p className="text-sm font-black text-[#101828]">{rule.title}</p>
                    <p className="mt-2 text-sm font-semibold leading-6 text-[#4b5f55]">{rule.body}</p>
                  </article>
                ))}
              </div>
            </aside>
          ) : null}
        </div>
      </section>
    </div>
  )
}

function RecoverableParentAccessState({ accessModeOptions = [], reason = 'no_active_parent_link' }) {
  const { selectAccessMode } = useAuth()
  const [isOpening, setIsOpening] = useState(false)
  const [selectionError, setSelectionError] = useState('')
  const recoveryOptions = accessModeOptions.filter((option) => ['team', 'platform_admin'].includes(option?.id))
  const isLookupFailure = reason === 'lookup_failed'
  const message = selectionError || (
    isLookupFailure
      ? 'Football Player could not confirm Parent access just now. Your signed-in Coach access remains available.'
      : 'This signed-in account does not currently have an active Parent link. Choose an available Coach workspace to continue.'
  )

  const handleAccessModeSelect = async (accessMode) => {
    setIsOpening(true)
    setSelectionError('')

    try {
      await selectAccessMode(accessMode, {
        redirectTo: buildMainAppUrl(accessMode === 'platform_admin' ? '/platform-admin' : '/coach'),
      })
    } catch (error) {
      console.error(error)
      setSelectionError(error.message || 'Could not open this workspace.')
      setIsOpening(false)
    }
  }

  return (
    <RouteGateState
      eyebrow="Workspace access"
      title={isLookupFailure ? 'Parent access could not be confirmed' : 'Choose an available workspace'}
      message={message}
      rules={[
        {
          title: 'Your session is still active',
          body: 'This check does not change club, team, parent, player, or invitation records.',
        },
        {
          title: isLookupFailure ? 'Retry before changing access' : 'Parent and Coach access are separate',
          body: isLookupFailure
            ? 'A temporary Parent-link lookup problem is not treated as proof that the link is missing.'
            : 'A confirmed Coach workspace can remain available even when this account has no active Parent link.',
        },
      ]}
      actions={(
        <>
          {recoveryOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => handleAccessModeSelect(option.id)}
              className={primaryActionClassName}
              disabled={isOpening}
            >
              {isOpening ? 'Opening...' : `Open ${option.label}`}
            </button>
          ))}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={recoveryOptions.length > 0 ? secondaryActionClassName : primaryActionClassName}
            disabled={isOpening}
          >
            Retry
          </button>
        </>
      )}
    />
  )
}

function AccessIntentRecoveryState({ availableAccessMode = '', intendedAccessMode = 'parent' }) {
  const { selectAccessMode, signOut } = useAuth()
  const [isOpening, setIsOpening] = useState(false)
  const [selectionError, setSelectionError] = useState('')
  const normalizedAvailableMode = ['parent', 'team', 'platform_admin'].includes(availableAccessMode)
    ? availableAccessMode
    : ''
  const availableLabel = normalizedAvailableMode === 'parent'
    ? 'Parent workspace'
    : normalizedAvailableMode === 'platform_admin'
      ? 'Platform Admin'
      : 'Team / Coach workspace'
  const intendedLabel = intendedAccessMode === 'team' ? 'Team / Coach' : 'Parent'

  const handleContinue = async () => {
    if (!normalizedAvailableMode) return
    setIsOpening(true)
    setSelectionError('')

    try {
      const targetPath = normalizedAvailableMode === 'parent'
        ? '/parent-portal'
        : normalizedAvailableMode === 'platform_admin'
          ? '/platform-admin'
          : '/coach'
      await selectAccessMode(normalizedAvailableMode, { redirectTo: buildMainAppUrl(targetPath) })
    } catch (error) {
      console.error(error)
      setSelectionError(error.message || 'Could not open the available workspace.')
      setIsOpening(false)
    }
  }

  const handleDifferentAccount = async () => {
    setIsOpening(true)
    setSelectionError('')

    try {
      await signOut()
      window.sessionStorage.clear()
      if (intendedAccessMode === 'parent') rememberParentAccessIntent()
      window.location.assign(intendedAccessMode === 'parent' ? getParentLoginTarget() : '/sign-in')
    } catch (error) {
      console.error(error)
      setSelectionError(error.message || 'Could not sign out this device.')
      setIsOpening(false)
    }
  }

  return (
    <RouteGateState
      eyebrow="Workspace access"
      title={`${intendedLabel} access is not available for this account`}
      message={selectionError || 'Your current session has been kept active. Continue with an available workspace, or choose to sign in with a different account.'}
      rules={[
        {
          title: 'No automatic sign-out',
          body: 'A route or access mismatch does not sign this device out and does not revoke sessions on other devices.',
        },
        {
          title: 'Choose before changing account',
          body: 'Signing in with a different account happens only after you select that action.',
        },
      ]}
      actions={(
        <>
          {normalizedAvailableMode ? (
            <button type="button" onClick={handleContinue} className={primaryActionClassName} disabled={isOpening}>
              {isOpening ? 'Opening...' : `Open ${availableLabel}`}
            </button>
          ) : null}
          <button type="button" onClick={handleDifferentAccount} className={normalizedAvailableMode ? secondaryActionClassName : primaryActionClassName} disabled={isOpening}>
            {isOpening ? 'Please wait...' : 'Sign in with a different account'}
          </button>
        </>
      )}
    />
  )
}

function ParentAccessSignInRedirect() {
  return <AccessIntentRecoveryState intendedAccessMode="parent" />
}

function TeamAccessSignInRedirect() {
  return <AccessIntentRecoveryState intendedAccessMode="team" />
}

function LoginIntentSignInRedirect({ availableAccessMode = '', intent }) {
  return <AccessIntentRecoveryState availableAccessMode={availableAccessMode} intendedAccessMode={intent} />
}

function TeamAccessUnavailableState() {
  const { signOut } = useAuth()

  const handleReturnToClubLogin = async () => {
    try {
      await signOut()
    } finally {
      window.location.assign('/sign-in')
    }
  }

  return (
    <RouteGateState
      eyebrow="Club login"
      title="Club Coach access was not found"
      message="This account signed in successfully, but it is not linked to a Club Coach profile."
      rules={[
        {
          title: 'No club data changed',
          body: 'Club login does not create a new club or change an existing club profile.',
        },
        {
          title: 'Use the right access path',
          body: 'Ask a club admin to invite this email, or use Sign Up if you need to create a new club.',
        },
      ]}
      actions={(
        <button
          type="button"
          onClick={handleReturnToClubLogin}
          className={primaryActionClassName}
        >
          Return to Club login
        </button>
      )}
    />
  )
}

function AdultPlayerAccessUnavailableState() {
  const { signOut } = useAuth()

  const handleSignOut = async () => {
    await signOut()
    window.location.assign('/sign-in')
  }

  return (
    <RouteGateState
      eyebrow="Player account"
      title="Player access is not available"
      message="This account is signed in, but its verified adult-player link is inactive or no longer eligible."
      rules={[
        {
          title: 'Access fails closed',
          body: 'No Parent, Coach, or administration access is granted as a fallback.',
        },
        {
          title: 'Ask the platform team',
          body: 'A controlled platform operation must review the player record and account link.',
        },
      ]}
      actions={(
        <button type="button" onClick={handleSignOut} className={secondaryActionClassName}>
          Sign out
        </button>
      )}
    />
  )
}

function ClubSuspendedState() {
  return (
    <RouteGateState
      eyebrow="Club access"
      title="Club access suspended"
      message="This club workspace has been suspended by the platform admin. Contact platform support if this should be reactivated."
      rules={[
        { title: 'Data is retained', body: 'Suspension blocks access without removing club records.' },
        { title: 'Platform controlled', body: 'Only a platform admin can reactivate this workspace.' },
      ]}
    />
  )
}

function ClubArchivedState() {
  return (
    <RouteGateState
      eyebrow="Club access"
      title="Club workspace archived"
      message="This Club workspace has been archived by the Platform Admin. Its records are retained, but active access is paused until it is restored."
      rules={[
        { title: 'Data is retained', body: 'Archiving keeps the Club, Teams, users, players, development records, fixtures, and history.' },
        { title: 'Platform controlled', body: 'Only a Platform Admin can restore or permanently delete the archived workspace.' },
      ]}
    />
  )
}

function AccountSuspendedState() {
  return (
    <RouteGateState
      eyebrow="Account access"
      title="Account access suspended"
      message="This account has been suspended. Contact your club admin or platform support if this should be reactivated."
      rules={[
        { title: 'Access is blocked', body: 'This login cannot open club tools while suspended.' },
        { title: 'Ask an admin', body: 'A club admin or platform admin needs to review the account.' },
      ]}
    />
  )
}

function TesterAccessExpiredState() {
  return (
    <RouteGateState
      eyebrow="Billing"
      title="Workspace access needs review"
      message="This workspace needs plan access reviewed before Coaches can continue using club tools. Your existing club data remains safe."
      rules={[
        { title: 'Club records stay safe', body: 'Plan access gates tools without deleting saved football data.' },
        { title: 'Ask your Club Admin', body: 'A Club Admin or support can review billing and plan access for this workspace.' },
      ]}
      actions={(
        <a
          href={`mailto:${supportEmail}`}
          className={primaryActionClassName}
        >
          Contact support
        </a>
      )}
    />
  )
}

function PlanAccessRequiredState() {
  return (
    <RouteGateState
      eyebrow="Billing"
      title="Plan access needs attention"
      message="This workspace needs an active plan before Coaches can keep using club tools. Your existing club data remains safe."
      rules={[
        { title: 'Club records stay safe', body: 'Billing gates access to tools without deleting saved football data.' },
        { title: 'Plan required', body: 'An active plan is needed before Coaches can continue daily operations.' },
      ]}
      actions={(
        <a
          href={`mailto:${supportEmail}`}
          className={primaryActionClassName}
        >
          Contact support
        </a>
      )}
    />
  )
}

function RecoveryPhaseBlockedState() {
  return (
    <RouteGateState
      eyebrow="Recovery"
      title="This area is hidden during Phase 1"
      message={`Football Player is in Phase ${CURRENT_RECOVERY_PHASE} recovery. This module is not part of the current test surface, so it is hidden until the core tools are trusted.`}
      rules={[
        { title: 'Core tools first', body: 'Phase 1 is limited to setup, teams, players, sessions, and development records.' },
        { title: 'No data changed', body: 'This block only prevents access to an unfinished recovery surface.' },
      ]}
      actions={(
        <a href="/coach" className={primaryActionClassName}>
          Return to workspace
        </a>
      )}
    />
  )
}

function FormBuilderUnavailableState() {
  return (
    <RouteGateState
      eyebrow="Development fields"
      title="Development fields are managed from team-level access."
      message="Choose a team-level coach, manager, or team admin account to manage custom development fields for that team."
      actions={(
        <a href="/coach" className={secondaryActionClassName}>
          Return to workspace
        </a>
      )}
    />
  )
}

function FeedbackFormsUnavailableState() {
  return (
    <RouteGateState
      eyebrow="Feedback forms"
      title="Feedback forms are managed by Managers and Team Admins."
      message="Coaches can complete active feedback forms, but reusable form structure is managed by the team leads."
      actions={(
        <a href="/coach" className={secondaryActionClassName}>
          Return to workspace
        </a>
      )}
    />
  )
}

function EmailTemplatesUnavailableState() {
  return (
    <RouteGateState
      eyebrow="Email templates"
      title="Email templates are managed by your club admin."
      message="This area is not available for your current role or plan. Parent email templates stay managed by the club admin so Coaches use approved parent updates."
      actions={(
        <a href="/coach" className={secondaryActionClassName}>
          Return to workspace
        </a>
      )}
    />
  )
}

function TeamContextRequiredState() {
  const { isProfileLoading, selectTeam, teamOptions, user } = useAuth()

  const handleTeamSelect = async (teamId) => {
    try {
      await selectTeam(teamId)
    } catch (error) {
      console.error(error)
    }
  }

  const hasTeams = teamOptions.length > 0

  useEffect(() => {
    if (teamOptions.length !== 1 || isProfileLoading || isClubAdmin(user)) {
      return
    }

    void handleTeamSelect(teamOptions[0].id)
  // Auto-select applies only while this blocked route is mounted.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isProfileLoading, teamOptions])

  if (!hasTeams) {
    return (
      <RouteGateState
        eyebrow="Team access"
        title="Choose your team"
        message="This account is not linked to a team yet. Ask a club admin to add this account to a team before using team tools."
        actions={(
          <a href="/coach" className={secondaryActionClassName}>
            Return to club home
          </a>
        )}
      />
    )
  }

  return (
    <section className="mx-auto max-w-4xl rounded-lg border border-[#d7e5dc] bg-white p-5 shadow-sm shadow-[#047857]/10 sm:p-7">
      <p className="text-xs font-black uppercase tracking-[0.18em] text-[#047857]">Team access</p>
      <h1 className="mt-3 text-3xl font-black leading-[1.05] tracking-tight text-[#101828] sm:text-4xl">Choose your team</h1>
      <p className="mt-4 max-w-2xl text-base font-semibold leading-7 text-[#4b5f55]">
        You are linked to more than one team. Select the team you want to work with.
      </p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {teamOptions.map((team) => (
          <button
            key={team.id}
            type="button"
            onClick={() => void handleTeamSelect(team.id)}
            disabled={isProfileLoading}
            className="group flex min-h-24 w-full items-center justify-between gap-4 rounded-lg border border-[#d7e5dc] bg-[#f7faf8] px-4 py-4 text-left shadow-sm shadow-[#047857]/10 transition hover:border-[#0f9f6e] hover:bg-[#ecfdf5] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span className="min-w-0">
              <span className="block truncate text-base font-black text-[#101828]">{team.name || 'Unnamed team'}</span>
              <span className="mt-1 block text-sm font-semibold text-[#4b5f55]">{team.roleLabel || team.role || team.accessLabel || 'Team access'}</span>
            </span>
            <span className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg border border-[#d7e5dc] bg-white px-4 text-sm font-black text-[#047857] transition group-hover:border-[#047857] group-hover:bg-[#047857] group-hover:text-white">
              {isProfileLoading ? 'Opening...' : 'Open team'}
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

function FeatureUnavailableState({ capability, user }) {
  const title = capability ? 'This feature is not available' : 'This area is not available'
  const message = createUiFeatureUnavailableMessage(user, capability)

  return (
    <RouteGateState
      eyebrow="Plan access"
      title={title}
      message={message}
      rules={[
        { title: 'No data changed', body: 'This block only prevents access to a feature that is not available for this workspace.' },
        { title: 'Existing records stay safe', body: 'Saved club, team, player, and parent records are not removed by plan access checks.' },
      ]}
      actions={(
        <a href="/coach" className={secondaryActionClassName}>
          Return to workspace
        </a>
      )}
    />
  )
}

function RouteFeatureUnavailableState({ path, user }) {
  return <FeatureUnavailableState capability={getRouteCapability(path)} user={user} />
}

function isClubSuspended(user) {
  return user?.clubStatus === 'suspended'
}

function isClubArchived(user) {
  return Boolean(user?.clubArchivedAt)
}

function isAccountSuspended(user) {
  return user?.accountStatus === 'suspended'
}

function getDefaultWorkspacePath(user) {
  if (!user) {
    return '/'
  }

  if (isSuperAdmin(user)) {
    return '/platform-admin'
  }

  if (isParentPortalUser(user)) {
    return '/parent-portal'
  }

  if (isAdultPlayerUser(user)) {
    return '/player'
  }

  if (isAccountSuspended(user) || isClubSuspended(user) || isClubArchived(user)) {
    return '/'
  }

  if (isTesterAccessExpired(user)) {
    return canViewBilling(user) ? '/billing' : '/coach'
  }

  if (!isPlanAccessActive(user)) {
    return canViewBilling(user) ? '/billing' : '/coach'
  }

  if (canManageTeamSettings(user)) {
    return '/coach'
  }

  if (canCreateEvaluation(user)) {
    return '/coach'
  }

  if (canManageUsers(user)) {
    return '/user-access'
  }

  return '/information'
}

function RedirectToWorkspaceHome({ user }) {
  if (isParentHost() && user && !isParentPortalUser(user)) {
    return <ExternalRedirect to={getMainAppOrigin()} />
  }

  return <Navigate to={getDefaultWorkspacePath(user)} replace />
}

function useWorkspaceRouteGate({
  redirectSuperAdmin = true,
  blockExpiredTester = true,
  requireActivePlan = false,
  showPlanAccessState = false,
  parentIntent = false,
} = {}) {
  const { accessModeOptions, accessRouteMismatch, isLoading, isProfileLoading, session, user } = useAuth()
  const loginIntent = readLoginAccessIntent()

  if (isLoading && !session?.user) {
    return { element: <LoadingScreen />, user: null }
  }

  if (!session?.user) {
    if (parentIntent) {
      return { element: <ParentSignInRedirect />, user: null }
    }

    return {
      element: isParentHost() ? <ParentSignInRedirect /> : <Navigate to="/sign-in" replace />,
      user: null,
    }
  }

  if (!user && isProfileLoading) {
    return { element: <DelayedRouteFallback />, user: null }
  }

  if (!user) {
    if (accessRouteMismatch?.adultPlayerAccessUnavailable) {
      return {
        element: <AdultPlayerAccessUnavailableState />,
        user: null,
      }
    }

    if (accessRouteMismatch?.loginIntentMismatch) {
      return {
        element: <LoginIntentSignInRedirect availableAccessMode={accessRouteMismatch.availableAccessMode} intent={accessRouteMismatch.intendedAccessMode || loginIntent} />,
        user: null,
      }
    }

    if (accessRouteMismatch?.teamAccessUnavailable) {
      return {
        element: <TeamAccessUnavailableState />,
        user: null,
      }
    }

    if (parentIntent && accessRouteMismatch?.parentAccessReason === 'awaiting_invite') {
      return { element: <PageSuspense><ParentSignupWelcomePage /></PageSuspense>, user: null }
    }

    if (
      accessRouteMismatch?.parentAccessUnavailable
      && (accessRouteMismatch.parentAccessReason === 'lookup_failed' || accessModeOptions.length > 0)
    ) {
      return {
        element: (
          <RecoverableParentAccessState
            accessModeOptions={accessModeOptions}
            reason={accessRouteMismatch.parentAccessReason}
          />
        ),
        user: null,
      }
    }

    return {
      element: <ParentAccessSignInRedirect />,
      user: null,
    }
  }

  if (isAdultPlayerUser(user)) {
    return {
      element: <Navigate to="/player" replace />,
      user,
    }
  }

  if (parentIntent && user?.parentPortalLinks?.length && user.parentPortalLinks.every((link) => link.linkType === 'fan')) {
    return { element: <Navigate to="/fans" replace />, user }
  }

  if (parentIntent) {
    if (!isParentPortalUser(user)) {
      if (loginIntent === 'parent') {
        return { element: <ParentAccessSignInRedirect />, user }
      }

      return { element: <ParentAccessSignInRedirect />, user }
    }

    if (!hasActiveParentPortalLink(user)) {
      return { element: <ParentAccessSignInRedirect />, user }
    }

    return { element: null, user }
  }

  if (redirectSuperAdmin && isSuperAdmin(user)) {
    return { element: isParentHost() ? <ExternalRedirect to={getMainAppOrigin()} /> : <Navigate to="/platform-admin" replace />, user }
  }

  if (isParentHost() && !isParentPortalUser(user)) {
    return { element: <ExternalRedirect to={getMainAppOrigin()} />, user }
  }

  if (isParentHost() && isParentPortalUser(user)) {
    return { element: <Navigate to="/parent-portal" replace />, user }
  }

  if (!redirectSuperAdmin && isParentPortalUser(user)) {
    return { element: null, user }
  }

  if (isParentPortalUser(user)) {
    if (loginIntent === 'team') {
      return { element: <TeamAccessSignInRedirect />, user }
    }

    return { element: <RedirectToWorkspaceHome user={user} />, user }
  }

  if (isAccountSuspended(user)) {
    return { element: <AccountSuspendedState />, user }
  }

  if (isClubArchived(user)) {
    return { element: <ClubArchivedState />, user }
  }

  if (isClubSuspended(user)) {
    return { element: <ClubSuspendedState />, user }
  }

  if (blockExpiredTester && isTesterAccessExpired(user)) {
    return { element: <TesterAccessExpiredState />, user }
  }

  if (requireActivePlan && !isPlanAccessActive(user)) {
    return {
      element: showPlanAccessState ? <PlanAccessRequiredState /> : <RedirectToWorkspaceHome user={user} />,
      user,
    }
  }

  return { element: null, user }
}

function RouteErrorFallback({ error }) {
  const isChunkError = isDynamicImportError(error)
  const title = isChunkError ? 'App update needed' : 'This page could not load'
  const message = isChunkError
    ? 'A new version has been deployed and this browser still has an old page file. Refresh once to load the latest version.'
    : 'The page hit an unexpected error. Refresh the page or return to your workspace.'

  return (
    <RouteGateState
      eyebrow="Page error"
      title={title}
      message={message}
      rules={[
        {
          title: isChunkError ? 'Old app file' : 'Route failed',
          body: isChunkError
            ? 'The browser kept an older JavaScript file after a new build.'
            : 'The current route stopped before the workspace could finish loading.',
        },
        {
          title: 'No data changed',
          body: 'Refreshing the app does not remove club, player, parent, or match records.',
        },
      ]}
      actions={(
        <>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={primaryActionClassName}
          >
            Refresh app
          </button>
          <a
            href="/"
            className={secondaryActionClassName}
          >
            Go to workspace
          </a>
        </>
      )}
    />
  )
}

class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = {
      error: null,
    }
  }

  static getDerivedStateFromError(error) {
    return {
      error,
    }
  }

  componentDidCatch(error) {
    console.error(error)
  }

  render() {
    if (this.state.error) {
      return <RouteErrorFallback error={this.state.error} />
    }

    return this.props.children
  }
}

function PageSuspense({ children }) {
  return (
    <RouteErrorBoundary>
      <Suspense fallback={<DelayedRouteFallback />}>{children}</Suspense>
    </RouteErrorBoundary>
  )
}

function WorkspaceHome() {
  const { accessModeOptions, accessRouteMismatch, clubOptions, isProfileLoading, user } = useAuth()
  const loginIntent = readLoginAccessIntent()

  if (!user && clubOptions.length > 1) {
    return <ClubWorkspaceSelection />
  }

  if (!user && isProfileLoading) {
    return <DelayedRouteFallback />
  }

  if (!user) {
    if (accessRouteMismatch?.adultPlayerAccessUnavailable) {
      return <AdultPlayerAccessUnavailableState />
    }

    if (accessRouteMismatch?.loginIntentMismatch) {
      return <LoginIntentSignInRedirect availableAccessMode={accessRouteMismatch.availableAccessMode} intent={accessRouteMismatch.intendedAccessMode || loginIntent} />
    }

    if (accessRouteMismatch?.teamAccessUnavailable) {
      return <TeamAccessUnavailableState />
    }

    if (accessRouteMismatch?.parentAccessReason === 'awaiting_invite') {
      return <PageSuspense><ParentSignupWelcomePage /></PageSuspense>
    }

    if (
      accessRouteMismatch?.parentAccessUnavailable
      && (accessRouteMismatch.parentAccessReason === 'lookup_failed' || accessModeOptions.length > 0)
    ) {
      return (
        <RecoverableParentAccessState
          accessModeOptions={accessModeOptions}
          reason={accessRouteMismatch.parentAccessReason}
        />
      )
    }

    return <ParentAccessSignInRedirect />
  }

  if (isSuperAdmin(user)) {
    return isParentHost() ? <ExternalRedirect to={getMainAppOrigin()} /> : <Navigate to="/platform-admin" replace />
  }

  if (isParentHost() && !isParentPortalUser(user)) {
    return <ExternalRedirect to={getMainAppOrigin()} />
  }

  if (isParentPortalUser(user)) {
    return <Navigate to="/parent-portal" replace />
  }

  if (isAdultPlayerUser(user)) {
    return <Navigate to="/player" replace />
  }

  if (isAccountSuspended(user)) {
    return <AccountSuspendedState />
  }

  if (isClubArchived(user)) {
    return <ClubArchivedState />
  }

  if (isClubSuspended(user)) {
    return <ClubSuspendedState />
  }

  if (isTesterAccessExpired(user)) {
    return canViewBilling(user) ? <Navigate to="/billing" replace /> : <TesterAccessExpiredState />
  }

  if (!isPlanAccessActive(user)) {
    return canViewBilling(user) ? <Navigate to="/billing" replace /> : <PlanAccessRequiredState />
  }

  return <RedirectToWorkspaceHome user={user} />
}

function PublicLandingOrWorkspaceHome() {
  const { isLoading, session } = useAuth()

  if (isLoading && !session?.user) {
    return <LoadingScreen />
  }

  if (!session?.user) {
    return isParentHost() ? (
      <ParentSignInRedirect />
    ) : (
      <PageSuspense>
        <PublicLandingPage />
      </PageSuspense>
    )
  }

  if (isParentHost()) {
    return <Navigate to="/parent-portal" replace />
  }

  return (
    <PageSuspense>
      <WorkspaceHome />
    </PageSuspense>
  )
}

function RequireUser() {
  const location = useLocation()
  const { clubOptions, isLoading, session, user } = useAuth()

  if (isLoading && !session?.user) {
    return <LoadingScreen />
  }

  if (!session?.user) {
    if (isParentIntentPath(location.pathname)) {
      return <ParentSignInRedirect />
    }

    if (!isParentHost() && location.pathname.replace(/\/+$/, '') === '/player') {
      return <Navigate to="/sign-in?access=player" replace />
    }

    return isParentHost() ? <ParentSignInRedirect /> : <Navigate to="/sign-in" replace />
  }

  const isPasswordReset = location.pathname.replace(/\/+$/, '').toLowerCase() === '/reset-password'
  if (!user && clubOptions.length > 1 && !isPasswordReset && !isParentHost() && !isParentIntentPath(location.pathname)) {
    return <ClubWorkspaceSelection />
  }

  if (user && isClubTvLocked(user) && location.pathname !== '/club-matchday-tv') return <Navigate to="/club-matchday-tv" replace />
  return <Outlet />
}

function RequireClubWorkspace() {
  const { element } = useWorkspaceRouteGate({
    requireActivePlan: true,
    showPlanAccessState: true,
  })

  if (element) {
    return element
  }

  return <Outlet />
}

function RequirePlayerWorkflowAccess() {
  const { element, user } = useWorkspaceRouteGate()
  const location = useLocation()
  const routeCapability = getRouteCapability(location.pathname)

  if (element) {
    return element
  }

  if (!isRecoveryPathVisible(location.pathname, { user })) {
    return <RecoveryPhaseBlockedState />
  }

  if ((location.pathname === '/calendar' || location.pathname.startsWith('/calendar/')) && isClubAdmin(user)) {
    if (canUseUiFeature(user, CAPABILITIES.clubWideCalendar)) {
      return <Outlet />
    }

    return <FeatureUnavailableState capability={CAPABILITIES.clubWideCalendar} user={user} />
  }

  if (needsTeamWorkflowContext(user) || !hasTeamWorkflowContext(user)) {
    return <TeamContextRequiredState />
  }

  if (!canCreateEvaluation(user) || !canUseUiFeature(user, routeCapability)) {
    if (routeCapability) {
      return <FeatureUnavailableState capability={routeCapability} user={user} />
    }

    return <RedirectToWorkspaceHome user={user} />
  }

  return <Outlet />
}

function RequireAdultPlayerAccess() {
  const { accessRouteMismatch, isLoading, isProfileLoading, session, user } = useAuth()

  if (isLoading && !session?.user) {
    return <LoadingScreen />
  }

  if (!session?.user) {
    return <Navigate to="/sign-in?access=player" replace />
  }

  if (!user && isProfileLoading) {
    return <DelayedRouteFallback />
  }

  if (!user && accessRouteMismatch?.adultPlayerAccessUnavailable) {
    return <AdultPlayerAccessUnavailableState />
  }

  if (!isAdultPlayerUser(user)) {
    return <RedirectToWorkspaceHome user={user} />
  }

  return <Outlet />
}

function RequireParentPortalAccess() {
  const location = useLocation()
  const { element, user } = useWorkspaceRouteGate({
    redirectSuperAdmin: false,
    blockExpiredTester: false,
    parentIntent: true,
  })

  if (element) {
    return element
  }

  if (!canOpenParentPortal(user)) {
    return <ParentAccessSignInRedirect />
  }

  if (!isRecoveryPathVisible(location.pathname, { user })) {
    return <RecoveryPhaseBlockedState />
  }

  return <Outlet />
}

function RequireParentLinkingAccess() {
  const { element, user } = useWorkspaceRouteGate()

  if (element) {
    return element
  }

  if (!isRecoveryModuleVisible('parentInvites', { user })) {
    return <RecoveryPhaseBlockedState />
  }

  if (needsTeamWorkflowContext(user)) {
    return <TeamContextRequiredState />
  }

  if (!canManageParentLinks(user) || !canUseUiFeature(user, CAPABILITIES.parentInvitations)) {
    return <FeatureUnavailableState capability={CAPABILITIES.parentInvitations} user={user} />
  }

  return <Outlet />
}

function RequireEmailQueueAccess() {
  const { element, user } = useWorkspaceRouteGate({ redirectSuperAdmin: false })

  if (element) {
    return element
  }

  if (!isSuperAdmin(user)) {
    return <RedirectToWorkspaceHome user={user} />
  }

  return <Outlet />
}

function RequirePollAccess() {
  const { element, user } = useWorkspaceRouteGate()

  if (element) {
    return element
  }

  if (!isRecoveryModuleVisible('pollsAvailability', { user })) {
    return <RecoveryPhaseBlockedState />
  }

  if (!canManagePolls(user) || !canUseUiFeature(user, CAPABILITIES.teamPolls)) {
    return <FeatureUnavailableState capability={CAPABILITIES.teamPolls} user={user} />
  }

  return <Outlet />
}

function RequireStaffChatAccess() {
  const { element, user } = useWorkspaceRouteGate()
  const location = useLocation()

  if (element) {
    return element
  }

  if (!isRecoveryModuleVisible('staffChat', { user })) {
    return <RecoveryPhaseBlockedState />
  }

  if (!canUseStaffChat(user) || !canUseUiFeature(user, getRouteCapability(location.pathname))) {
    return <RedirectToWorkspaceHome user={user} />
  }

  return <Outlet />
}

function RequireResourceLibraryAccess() {
  const { element, user } = useWorkspaceRouteGate()

  if (element) {
    return element
  }

  if (!isRecoveryModuleVisible('resourceLibrary', { user })) {
    return <RecoveryPhaseBlockedState />
  }

  if (!canUseResourceLibrary(user) || !canUseUiFeature(user, CAPABILITIES.resourceLibrary)) {
    return <RedirectToWorkspaceHome user={user} />
  }

  return <Outlet />
}

function RequireFormationBoardAccess() {
  const { element, user } = useWorkspaceRouteGate()

  if (element) {
    return element
  }

  if (!canUseFormationBoards(user) || (user?.planKey === 'matchday' && !canUseUiFeature(user, CAPABILITIES.matchDay))) {
    return <RedirectToWorkspaceHome user={user} />
  }

  return <Outlet />
}

function RequireMatchDayAccess() {
  const { element, user } = useWorkspaceRouteGate()

  if (element) {
    return element
  }

  if (!isRecoveryModuleVisible('matchDay', { user })) {
    return <RecoveryPhaseBlockedState />
  }

  if (needsTeamWorkflowContext(user)) {
    return <TeamContextRequiredState />
  }

  if (!canManageMatchDay(user) || !canUseUiFeature(user, CAPABILITIES.matchDay)) {
    return <FeatureUnavailableState capability={CAPABILITIES.matchDay} user={user} />
  }

  return <Outlet />
}

function PublicOnly() {
  const location = useLocation()
  const { isLoading, session } = useAuth()

  if (isLoading && !session?.user) {
    return <LoadingScreen />
  }

  if (session?.user) {
    if (isParentIntentPath(location.pathname) || isParentInviteSignInIntent(location)) {
      return <Outlet />
    }

    return <Navigate to={isParentHost() ? '/parent-portal' : '/'} replace />
  }

  return <Outlet />
}

function CoachSignupWelcome({ replay = false }) {
  const { isLoading, isProfileLoading, session, user } = useAuth()
  const { search } = useLocation()
  if (isLoading || (session?.user && isProfileLoading)) return <LoadingScreen />
  // Keep the requested chapter on this fixed route during sign-in. No redirect URL or token in the email.
  if (replay && !session?.user) return <PageSuspense><LoginPage role="coach" matchdayGuide /></PageSuspense>
  if ((signupConfirmation || replay) && session?.access_token && hasPublicFreeSignupMetadata(session.user) &&
      user?.id === session.user.id && user.isWorkspaceOwner && user.planKey === 'matchday' &&
      user.planStatus === 'active' && !user.isPlanComped && user.role === 'head_manager') {
    const requested = replay && new URLSearchParams(search).get('chapter')
    const chapter = matchdayGuideLinks.find(item => item.key === requested)?.chapter
    return <PageSuspense><FreeSignupGuide key={user.id} accessToken={session.access_token} chapter={chapter} /></PageSuspense>
  }
  if (replay) {
    return <main className="mx-auto max-w-lg space-y-5 p-6">
      <h1 className="text-2xl font-bold">Free Matchday setup guide</h1>
      <p>This guide is for the Coach who owns a Free Matchday team. Open the link using that account.</p>
      <a className="inline-flex min-h-11 items-center font-bold underline" href="/how-to/">Browse all public tutorials</a>
    </main>
  }
  return (
    <main className="mx-auto max-w-lg space-y-5 p-6">
      <h1 className="text-2xl font-bold">Welcome to Football Player</h1>
      <SignupAppLinks role="coach" />
      <a className="inline-flex min-h-11 items-center font-bold underline" href={session?.user && user ? '/' : '/sign-in/coach'}>
        {session?.user && user ? 'Continue on website' : 'Sign in on the website'}
      </a>
    </main>
  )
}

function RequireFormBuilderAccess() {
  const { element, user } = useWorkspaceRouteGate()

  if (element) {
    return element
  }

  if (!isRecoveryModuleVisible('formBuilder', { user })) {
    return <RecoveryPhaseBlockedState />
  }

  if (!canManageFormFields(user)) {
    return <FormBuilderUnavailableState />
  }

  if (!canUseUiFeature(user, CAPABILITIES.customDevelopmentFields)) {
    return <FeatureUnavailableState capability={CAPABILITIES.customDevelopmentFields} user={user} />
  }

  return <Outlet />
}

function RequireFeedbackFormsAccess() {
  const { element, user } = useWorkspaceRouteGate()

  if (element) {
    return element
  }

  if (!isRecoveryModuleVisible('formBuilder', { user })) {
    return <RecoveryPhaseBlockedState />
  }

  if (!canManageFeedbackForms(user)) {
    return <FeedbackFormsUnavailableState />
  }

  if (!canUseUiFeature(user, CAPABILITIES.customDevelopmentFields)) {
    return <FeatureUnavailableState capability={CAPABILITIES.customDevelopmentFields} user={user} />
  }

  return <Outlet />
}

function RequireParentEmailTemplatesAccess() {
  const { element, user } = useWorkspaceRouteGate()

  if (element) {
    return element
  }

  if (!canManageParentEmailTemplates(user)) {
    return <EmailTemplatesUnavailableState />
  }

  if (!isRecoveryModuleVisible('emailMessages', { user })) {
    return <EmailTemplatesUnavailableState />
  }

  if (!canUseUiFeature(user, CAPABILITIES.parentEmails)) {
    return <FeatureUnavailableState capability={CAPABILITIES.parentEmails} user={user} />
  }

  return <Outlet />
}

function RequireClubSettingsAccess() {
  const { element, user } = useWorkspaceRouteGate()

  if (element) {
    return element
  }

  if (!canManageClubSettings(user) || !canUseUiFeature(user, CAPABILITIES.basicLogoBranding)) {
    return <FeatureUnavailableState capability={CAPABILITIES.basicLogoBranding} user={user} />
  }

  return <Outlet />
}

function RequireClubMatchdayTvAccess() {
  const { element, user } = useWorkspaceRouteGate()
  if (element) return element
  if (!canViewClubMatchdayTv(user)) return <FeatureUnavailableState capability={CAPABILITIES.clubAdministration} user={user} />
  return <Outlet />
}

function RequireBillingAccess() {
  const { element, user } = useWorkspaceRouteGate({
    blockExpiredTester: false,
  })

  if (element) {
    return element
  }

  if (!isRecoveryModuleVisible('billing', { user })) {
    return <RecoveryPhaseBlockedState />
  }

  if (!canViewBilling(user)) {
    return <RedirectToWorkspaceHome user={user} />
  }

  return <Outlet />
}

function RequireUserAccess() {
  const { element, user } = useWorkspaceRouteGate()

  if (element) {
    return element
  }

  if (!canManageUsers(user) || !canUseUiFeature(user, CAPABILITIES.teamStaffRoles)) {
    return <FeatureUnavailableState capability={CAPABILITIES.teamStaffRoles} user={user} />
  }

  return <Outlet />
}

function RequireTeamSettingsAccess() {
  const { element, user } = useWorkspaceRouteGate()

  if (element) {
    return element
  }

  if (!canManageTeamSettings(user) || !canUseUiFeature(user, CAPABILITIES.teamStaffRoles)) {
    return <FeatureUnavailableState capability={CAPABILITIES.teamStaffRoles} user={user} />
  }

  return <Outlet />
}

function RequireEndSeasonStatsAccess() {
  const { element, user } = useWorkspaceRouteGate()

  if (element) {
    return element
  }

  if (!canViewEndSeasonStats(user) || !canUseUiFeature(user, CAPABILITIES.basicClubAnalytics)) {
    return <FeatureUnavailableState capability={CAPABILITIES.basicClubAnalytics} user={user} />
  }

  if (!isRecoveryModuleVisible('reports', { user })) {
    return <RecoveryPhaseBlockedState />
  }

  return <Outlet />
}

function RequireActivityLogAccess() {
  const { element, user } = useWorkspaceRouteGate({
    redirectSuperAdmin: false,
  })

  if (element) {
    return element
  }

  if (!canViewActivityLog(user)) {
    return <RedirectToWorkspaceHome user={user} />
  }

  if (!isRecoveryModuleVisible('activityLog', { user })) {
    return <RecoveryPhaseBlockedState />
  }

  if (!isSuperAdmin(user) && !canUseUiFeature(user, CAPABILITIES.fullOperationalAuditLog)) {
    return <FeatureUnavailableState capability={CAPABILITIES.fullOperationalAuditLog} user={user} />
  }

  return <Outlet />
}

function RequireDataTransferAccess() {
  const { element, user } = useWorkspaceRouteGate({
    redirectSuperAdmin: false,
    blockExpiredTester: false,
  })

  if (element) {
    return element
  }

  if (!canUseDataTransfer(user)) {
    return <RedirectToWorkspaceHome user={user} />
  }

  return <Outlet />
}

function RequirePlatformFeedbackAccess() {
  const { element, user } = useWorkspaceRouteGate({
    redirectSuperAdmin: false,
    blockExpiredTester: false,
  })

  if (element) {
    return element
  }

  if (!isRecoveryModuleVisible('platformFeedback', { user })) {
    return <RecoveryPhaseBlockedState />
  }

  return <Outlet />
}

function RequireTesterFeedbackAccess() {
  const { element } = useWorkspaceRouteGate({
    redirectSuperAdmin: false,
    blockExpiredTester: false,
  })

  if (element) {
    return element
  }

  return <Outlet />
}

function RequirePlatformAdminAccess() {
  const { element, user } = useWorkspaceRouteGate({
    redirectSuperAdmin: false,
    blockExpiredTester: false,
  })

  if (element) {
    return element
  }

  if (!isSuperAdmin(user)) {
    return <RedirectToWorkspaceHome user={user} />
  }

  return <Outlet />
}

export const router = createBrowserRouter([
  { path: '/club-signup', element: <PageSuspense><ClubSignupPage /></PageSuspense> },
  { path: '/welcome/coach', element: <CoachSignupWelcome /> },
  { path: MATCHDAY_GUIDE_PATH, element: <CoachSignupWelcome replay /> },
  { path: '/finish-signup', element: <PageSuspense><FreshCoachSignupPage /></PageSuspense> },
  { path: '/player-invite', element: <PageSuspense><AdultPlayerInvitePage /></PageSuspense> },
  { path: '/sign-in/choose', element: <PublicOnly />, children: [{ index: true, element: <PageSuspense><MarketingPage page="sign-in" /></PageSuspense> }] },
  { path: '/matchday', element: <PublicOnly />, children: [{ index: true, element: <PageSuspense><MarketingPage page="matchday" /></PageSuspense> }] },
  { path: '/for-teams', element: <PublicOnly />, children: [{ index: true, element: <PageSuspense><MarketingPage page="teams" /></PageSuspense> }] },
  { path: '/development', element: <PublicOnly />, children: [{ index: true, element: <PageSuspense><MarketingPage page="development" /></PageSuspense> }] },
  { path: '/clubs', element: <PublicOnly />, children: [{ index: true, element: <PageSuspense><MarketingPage page="clubs" /></PageSuspense> }] },
  { path: '/how-to', element: <PageSuspense><MarketingPage page="how-to" /></PageSuspense> },
  { path: '/how-to/:audience', element: <PageSuspense><AppTutorialPage /></PageSuspense> },
  { path: '/articles', element: <PublicOnly />, children: [{ index: true, element: <PageSuspense><MarketingPage page="articles" /></PageSuspense> }] },
  { path: '/about-us', element: <PublicOnly />, children: [{ index: true, element: <PageSuspense><MarketingPage page="about-us" /></PageSuspense> }] },
  { path: '/compare', element: <PublicOnly />, children: [{ index: true, element: <PublicCompareRedirect /> }] },
  {
    path: '/auth-session-bridge',
    element: <WorkspaceSessionBridge />,
  },
  {
    index: true,
    element: <PublicLandingOrWorkspaceHome />,
  },
  {
    path: '/invite/:token',
    element: <NavigateToParentInvite />,
  },
  {
    path: '/staff-invite',
    element: (
      <Suspense fallback={null}>
        <StaffInvitePage />
      </Suspense>
    ),
  },
  {
    path: '/staff-invite/:token',
    element: (
      <Suspense fallback={null}>
        <StaffInvitePage />
      </Suspense>
    ),
  },
  {
    path: '/workspace-invite',
    element: (
      <Suspense fallback={null}>
        <ClubOwnerInvitePage />
      </Suspense>
    ),
  },
  {
    path: '/workspace-invite/:token',
    element: (
      <Suspense fallback={null}>
        <ClubOwnerInvitePage />
      </Suspense>
    ),
  },
  {
    path: '/team-transfer/:requestId',
    element: (
      <Suspense fallback={null}>
        <WorkspaceTeamTransferPage />
      </Suspense>
    ),
  },
  {
    path: '/club-invite',
    element: (
      <Suspense fallback={null}>
        <ClubOwnerInvitePage />
      </Suspense>
    ),
  },
  {
    path: '/club-invite/:token',
    element: (
      <Suspense fallback={null}>
        <ClubOwnerInvitePage />
      </Suspense>
    ),
  },
  {
    path: '/portal',
    element: <Navigate to="/parent-portal" replace />,
  },
  {
    path: '/login',
    element: isParentHost() ? (
      <ParentSignInRedirect />
    ) : (
      <PublicOnly />
    ),
    children: isParentHost()
      ? []
      : [
          {
            index: true,
            element: (
              <PageSuspense>
                <PublicLandingPage />
              </PageSuspense>
            ),
          },
        ],
  },
  {
    path: '/sign-in/coach',
    element: <PublicOnly />,
    children: [{ index: true, element: <PageSuspense><DedicatedSignInPage role="coach" /></PageSuspense> }],
  },
  {
    path: '/sign-in/parent',
    element: <PublicOnly />,
    children: [{ index: true, element: <PageSuspense><DedicatedSignInPage role="parent" /></PageSuspense> }],
  },
  {
    path: '/sign-in',
    element: <PublicOnly />,
    children: [
      {
        index: true,
        element: (
          <PageSuspense>
            <LoginPage />
          </PageSuspense>
        ),
      },
    ],
  },
  {
    path: '/team-branding',
    element: <PageSuspense><TeamBrandingSetupPage /></PageSuspense>,
  },
  {
    path: '/coach-app-handoff',
    element: <PageSuspense><CoachAppHandoffPage /></PageSuspense>,
  },
  {
    path: '/app-upgrade',
    element: <PageSuspense><CoachAppUpgradePage /></PageSuspense>,
  },
  {
    path: '/phone-resources',
    element: <PageSuspense><CoachResourceUploadPage /></PageSuspense>,
  },
  {
    path: '/club-appearance',
    element: <PageSuspense><ClubAppearanceSetupPage /></PageSuspense>,
  },
  {
    path: '/feedback/send',
    element: <RequireUser />,
    children: [{ index: true, element: <PageSuspense><UserFeedbackPage /></PageSuspense> }],
  },
  {
    path: '/home',
    element: <Navigate to="/login" replace />,
  },
  {
    path: '/landing',
    element: <Navigate to="/login" replace />,
  },
  {
    path: '/features',
    element: <PublicOnly />,
    children: [
      {
        index: true,
        element: (
          <PageSuspense>
            <PublicFeaturesPage />
          </PageSuspense>
        ),
      },
    ],
  },
  {
    path: '/parent',
    element: <Navigate to="/parents" replace />,
  },
  {
    path: '/parents',
    element: <PublicOnly />,
    children: [
      {
        index: true,
        element: (
          <PageSuspense>
            <PublicParentsPage />
          </PageSuspense>
        ),
      },
      {
        path: 'portal',
        element: <ParentSignInRedirect />,
      },
    ],
  },
  {
    path: '/pricing',
    element: <PublicOnly />,
    children: [
      {
        index: true,
        element: (
          <PageSuspense>
            <PublicPricingPage />
          </PageSuspense>
        ),
      },
    ],
  },
  {
    path: '/gdpr',
    element: (
      <PageSuspense>
        <GdprPage />
      </PageSuspense>
    ),
  },
  {
    path: '/terms',
    element: (
      <PageSuspense>
        <TermsPage />
      </PageSuspense>
    ),
  },
  {
    path: '/guest-scorer',
    element: <PageSuspense><GuestScorerPage /></PageSuspense>,
  },
  {
    path: '/fans',
    element: <PageSuspense><FansPage /></PageSuspense>,
  },
  {
    path: '/fan-invite/:token',
    element: <PageSuspense><FanInvitePage /></PageSuspense>,
  },
  {
    path: '/parent-app-signin',
    element: <PageSuspense><ParentAppSigninPage /></PageSuspense>,
  },
  {
    path: '/parent-invite/:token',
    element: (
      <PageSuspense>
        <ParentInvitePage />
      </PageSuspense>
    ),
  },
  {
    path: '/parent-login',
    element: <ParentSignInRedirect />,
  },
  {
    path: '/parents-login',
    element: <ParentSignInRedirect />,
  },
  {
    path: '/parent/sign-in',
    element: <ParentSignInRedirect />,
  },
  {
    path: '/parents/sign-in',
    element: <ParentSignInRedirect />,
  },
  {
    element: <RequireUser />,
    children: [
      {
        path: '/reset-password',
        element: (
          <PageSuspense>
            <ResetPasswordPage />
          </PageSuspense>
        ),
      },
      {
        element: <RequireClubMatchdayTvAccess />,
        children: [{
          path: '/club-matchday-tv',
          element: <PageSuspense><ClubMatchdayTvPage /></PageSuspense>,
        }],
      },
      {
        element: <Layout />,
        children: [
          {
            element: <RequireClubMatchdayTvAccess />,
            children: [{
              path: 'club-matchday-tv/settings',
              element: <PageSuspense><ClubMatchdayTvSettingsPage /></PageSuspense>,
              handle: { title: 'Matchday TV' },
            }],
          },
          {
            element: <RequireAdultPlayerAccess />,
            children: [
              {
                path: 'player',
                element: (
                  <PageSuspense>
                    <AdultPlayerPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Player',
                },
              },
            ],
          },
          {
            path: 'dashboard',
            element: <Navigate to="/" replace />,
          },
          {
            element: <RequirePlatformAdminAccess />,
            children: [
              {
                path: 'platform-admin',
                element: (
                  <PageSuspense>
                    <PlatformAdminPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Platform Admin',
                },
              },
              {
                path: 'platform-clubs',
                element: (
                  <PageSuspense>
                    <PlatformClubManagementPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Club and Team Management',
                },
              },
              {
                path: 'platform-analytics',
                element: (
                  <PageSuspense>
                    <PlatformAdminPage section="analytics" />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Platform Analytics',
                },
              },
              {
                path: 'platform-partners',
                element: (<PageSuspense><PlatformAdminPage section="partners" /></PageSuspense>),
                handle: { title: 'Partners and Offers' },
              },
              {
                path: 'platform-banners',
                element: (
                  <PageSuspense>
                    <PlatformAdminPage section="banners" />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Platform Banners',
                },
              },
              {
                path: 'platform-staff',
                element: (
                  <PageSuspense>
                    <PlatformAdminPage section="staff" />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Platform Admins',
                },
              },
              {
                path: 'platform-data-hygiene',
                element: (
                  <PageSuspense>
                    <PlatformAdminPage section="hygiene" />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Data Hygiene',
                },
              },
              {
                path: 'platform-matchday-config',
                element: (
                  <PageSuspense>
                    <PlatformAdminPage section="matchday-config" />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Matchday Plan Configuration',
                },
              },
              {
                path: 'platform-billing-options',
                element: (
                  <PageSuspense>
                    <PlatformBillingOptionsPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Billing Options',
                },
              },
            ],
          },
          {
            element: <RequirePlatformFeedbackAccess />,
            children: [
              {
                path: 'platform-feedback',
                element: (
                  <PageSuspense>
                    <PlatformFeedbackPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Platform Feedback',
                },
              },
            ],
          },
          {
            element: <RequireTesterFeedbackAccess />,
            children: [
              {
                path: 'feedback/new',
                element: (
                  <PageSuspense>
                    <TesterFeedbackPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Report Tester Feedback',
                },
              },
            ],
          },
          {
            element: <RequireActivityLogAccess />,
            children: [
              {
                path: 'activity-log',
                element: (
                  <PageSuspense>
                    <ActivityLogPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Activity Log',
                },
              },
            ],
          },
          {
            element: <RequireDataTransferAccess />,
            children: [
              {
                path: 'data-transfer',
                element: (
                  <PageSuspense>
                    <DataTransferPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Data Transfer',
                },
              },
            ],
          },
          {
            path: 'information',
            element: (
              <PageSuspense>
                <InformationPage />
              </PageSuspense>
            ),
            handle: {
              title: 'Information',
            },
          },
          {
            path: 'user-settings',
            element: (
              <PageSuspense>
                <UserSettingsPage />
              </PageSuspense>
            ),
            handle: {
              title: 'User Settings',
            },
          },
          {
            element: <RequireParentPortalAccess />,
            children: [
              {
                path: 'parent-portal',
                element: (
                  <PageSuspense>
                    <ParentPortalPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Family portal',
                },
              },
              {
                path: 'parent-chat',
                element: (
                  <PageSuspense>
                    <ParentChatPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Chat',
                },
              },
              {
                path: 'parent-messages',
                element: <Navigate to="/parent-chat" replace />,
              },
              {
                path: 'parent-polls',
                element: (
                  <PageSuspense>
                    <ParentPollsPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Polls',
                },
              },
              {
                path: 'friends-family',
                element: (
                  <PageSuspense>
                    <FriendsFamilyPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Fans',
                },
              },
            ],
          },
          {
            element: <RequireClubWorkspace />,
            children: [
              {
                path: 'coach',
                element: (
                  <PageSuspense>
                    <CoachHomePage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Home',
                },
              },
              {
                element: <RequirePlayerWorkflowAccess />,
                children: [
                  {
                    path: 'add-player',
                    element: (
                      <PageSuspense>
                        <AddPlayerPage />
                      </PageSuspense>
                    ),
                    handle: {
                      title: 'Add Player',
                    },
                  },
                  {
                    path: 'calendar',
                    element: (
                      <PageSuspense>
                        <SessionsPage calendarOnly />
                      </PageSuspense>
                    ),
                    handle: {
                      title: 'Calendar',
                    },
                  },
                  {
                    path: 'sessions',
                    element: (
                      <PageSuspense>
                        <SessionsMenuPage />
                      </PageSuspense>
                    ),
                    handle: {
                      title: 'Sessions',
                    },
                  },
                  {
                    path: 'sessions/start',
                    element: (
                      <PageSuspense>
                        <SessionsPage liveOnly />
                      </PageSuspense>
                    ),
                    handle: {
                      title: 'Start Session',
                    },
                  },
                  {
                    path: 'sessions/previous',
                    element: (
                      <PageSuspense>
                        <SessionsPage historyOnly />
                      </PageSuspense>
                    ),
                    handle: {
                      title: 'Previous Sessions',
                    },
                  },
                  {
                    path: 'players',
                    element: (
                      <PageSuspense>
                        <PlayersMenuPage />
                      </PageSuspense>
                    ),
                    handle: {
                      title: 'Players',
                    },
                  },
                  {
                    path: 'players/current',
                    element: (
                      <PageSuspense>
                        <PlayersPage compactMode />
                      </PageSuspense>
                    ),
                    handle: {
                      title: 'Current Players',
                    },
                  },
                  {
                    path: 'archived-players',
                    element: (
                      <PageSuspense>
                        <ArchivedPlayersPage />
                      </PageSuspense>
                    ),
                    handle: {
                      title: 'Archived Players',
                    },
                  },
                  {
                    element: <RequireParentLinkingAccess />,
                    children: [
                      {
                        path: 'parent-linking',
                        element: (
                          <PageSuspense>
                            <ParentLinkingPage />
                          </PageSuspense>
                        ),
                        handle: {
                          title: 'Parent Linking',
                        },
                      },
                    ],
                  },
                  {
                    element: <RequireEmailQueueAccess />,
                    children: [
                      {
                        path: 'email-queue',
                        element: (
                          <PageSuspense>
                            <EmailQueuePage />
                          </PageSuspense>
                        ),
                        handle: {
                          title: 'Email Queue',
                        },
                      },
                    ],
                  },
                  {
                    element: <RequirePollAccess />,
                    children: [
                      {
                        path: 'polls',
                        element: (
                          <PageSuspense>
                            <PollsPage />
                          </PageSuspense>
                        ),
                        handle: {
                          title: 'Availability',
                        },
                      },
                    ],
                  },
                  {
                    element: <RequireStaffChatAccess />,
                    children: [
                      {
                        path: 'staff-chat',
                        element: (
                          <PageSuspense>
                            <StaffChatPage />
                          </PageSuspense>
                        ),
                        handle: {
                          title: 'Coach Chat',
                        },
                      },
                      {
                        path: 'parent-chat-staff',
                        element: (
                          <PageSuspense>
                            <ParentChatStaffPage />
                          </PageSuspense>
                        ),
                        handle: {
                          title: 'Parent Chat',
                        },
                      },
                    ],
                  },
                  {
                    element: <RequireResourceLibraryAccess />,
                    children: [
                      {
                        path: 'resources',
                        element: (
                          <PageSuspense>
                            <ResourceLibraryPage />
                          </PageSuspense>
                        ),
                        handle: {
                          title: 'Resource Library',
                        },
                      },
                    ],
                  },
                  {
                    element: <RequireFormationBoardAccess />,
                    children: [
                      {
                        path: 'resources/formation-boards',
                        element: (
                          <PageSuspense>
                            <FormationBoardsPage />
                          </PageSuspense>
                        ),
                        handle: {
                          title: 'Formation Boards',
                        },
                      },
                    ],
                  },
                  {
                    path: 'create-evaluation',
                    element: (
                      <PageSuspense>
                        <CreateEvaluationPage />
                      </PageSuspense>
                    ),
                    handle: {
                      title: 'Create Development Record',
                    },
                  },
                  {
                    path: 'assess-player',
                    element: (
                      <PageSuspense>
                        <AssessmentsMenuPage />
                      </PageSuspense>
                    ),
                    handle: {
                      title: 'Development',
                    },
                  },
                  {
                    path: 'assess-player/new',
                    element: (
                      <PageSuspense>
                        <CreateEvaluationPage />
                      </PageSuspense>
                    ),
                    handle: {
                      title: 'New Development Record',
                    },
                  },
                  {
                    path: 'assess-player/completed',
                    element: (
                      <PageSuspense>
                        <PlayersPage
                          compactMode
                          defaultView="evaluated"
                          headerDescription="Review players who already have completed development records, then open a profile for the full history."
                          headerEyebrow="Development"
                          headerTitle="Completed development records"
                        />
                      </PageSuspense>
                    ),
                    handle: {
                      title: 'Completed Development Records',
                    },
                  },
                  {
                    path: 'create',
                    element: (
                      <PageSuspense>
                        <CreateEvaluationPage />
                      </PageSuspense>
                    ),
                    handle: {
                      title: 'Create Development Record',
                    },
                  },
                  {
                    path: 'player/:id',
                    element: (
                      <PageSuspense>
                        <PlayerProfile />
                      </PageSuspense>
                    ),
                    handle: {
                      title: 'Player Profile',
                    },
                  },
                ],
              },
            ],
          },
          {
            element: <RequireMatchDayAccess />,
            children: [
              {
                path: 'match-day',
                element: (
                  <PageSuspense>
                    <MatchDayPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Game Day',
                },
              },
            ],
          },
          {
            element: <RequireTeamSettingsAccess />,
            children: [
              {
                path: 'teams',
                element: (
                  <PageSuspense>
                    <TeamManagementPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Teams',
                },
              },
            ],
          },
          {
            element: <RequireEndSeasonStatsAccess />,
            children: [
              {
                path: 'end-season-stats',
                element: (
                  <PageSuspense>
                    <EndSeasonStatsPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'End of Season Stats',
                },
              },
            ],
          },
          {
            element: <RequireUserAccess />,
            children: [
              {
                path: 'user-access',
                element: (
                  <PageSuspense>
                    <UserAccessPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'User Access',
                },
              },
            ],
          },
          {
            element: <RequireFeedbackFormsAccess />,
            children: [
              {
                path: 'feedback-forms',
                element: (
                  <PageSuspense>
                    <FeedbackFormsPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Feedback Forms',
                },
              },
            ],
          },
          {
            element: <RequireFormBuilderAccess />,
            children: [
              {
                path: 'form-builder',
                element: (
                  <PageSuspense>
                    <FormBuilderPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Development Fields',
                },
              },
            ],
          },
          {
            element: <RequireParentEmailTemplatesAccess />,
            children: [
              {
                path: 'parent-email-templates',
                element: (
                  <PageSuspense>
                    <ParentEmailTemplatesPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Email Templates',
                },
              },
            ],
          },
          {
            element: <RequireClubSettingsAccess />,
            children: [
              {
                path: 'club-settings',
                element: (
                  <PageSuspense>
                    <ClubSettingsPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Club Settings',
                },
              },
            ],
          },
          {
            element: <RequireBillingAccess />,
            children: [
              {
                path: 'billing',
                element: (
                  <PageSuspense>
                    <BillingPage />
                  </PageSuspense>
                ),
                handle: {
                  title: 'Billing',
                },
              },
            ],
          },
        ],
      },
    ],
  },
  {
    path: '*',
    element: (
      <PageSuspense>
        <NotFoundPage />
      </PageSuspense>
    ),
  },
])
import { SignupAppLinks } from '../components/login/SignupAppLinks.jsx'
