import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import { router } from './app/router.jsx'
import { TestSiteBanner } from './components/layout/TestSiteBanner.jsx'
import GlobalInstallAppButton from './components/pwa/GlobalInstallAppButton.jsx'
import OfflineDraftSync from './components/pwa/OfflineDraftSync.jsx'
import { FeedbackReplyAlert } from './components/platform-feedback/FeedbackReplies.jsx'
import { ToastProvider } from './components/ui/Toast.jsx'
import { AuthProvider } from './lib/auth.js'
import { MATCHDAY_GUIDE_PATH } from './lib/matchday-guide.js'
import { recoverFromStaleChunk } from './lib/chunkRecovery.js'
import './index.css'

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
  recoverFromStaleChunk(event.payload)
})

const PWA_VERSION_REQUEST = 'football-player:pwa-version-request'
const PWA_VERSION_RESPONSE = 'football-player:pwa-version-response'

function getCurrentEntryUrl() {
  const entryScript = document.querySelector('script[type="module"][src]')
  return entryScript ? new URL(entryScript.src, window.location.origin).href : ''
}

if (import.meta.env.MODE === 'production') {
  navigator.serviceWorker?.addEventListener('message', (event) => {
    if (event.data?.type !== PWA_VERSION_REQUEST) {
      return
    }

    event.source?.postMessage({
      type: PWA_VERSION_RESPONSE,
      requestId: String(event.data.requestId ?? ''),
      entryUrl: getCurrentEntryUrl(),
    })
  })

  void import('virtual:pwa-register').then(({ registerSW }) => {
    registerSW({
      immediate: true,
    })
  })
} else if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((registrations) => {
    registrations.forEach((registration) => {
      void registration.unregister()
    })
  })

  if ('caches' in window) {
    void caches.keys().then((cacheNames) => {
      cacheNames
        .filter((cacheName) => cacheName.includes('workbox') || cacheName.includes('app-navigation'))
        .forEach((cacheName) => {
          void caches.delete(cacheName)
        })
    })
  }
}

// An emailed film is independent of the account currently open in this browser.
// Do not start workspace hydration, offline writes or sign-in redirects on this page.
const directGuide = window.location.pathname.replace(/\/$/, '') === MATCHDAY_GUIDE_PATH
if (directGuide) document.querySelector('meta[name="robots"]')?.setAttribute('content', 'noindex, nofollow, noarchive')
const routes = <RouterProvider router={router} />
createRoot(document.getElementById('root')).render(
  <StrictMode>
    {directGuide ? routes : <AuthProvider>
      <ToastProvider>
        <TestSiteBanner />
        <OfflineDraftSync />
        <FeedbackReplyAlert />
        <GlobalInstallAppButton />
        {routes}
      </ToastProvider>
    </AuthProvider>}
  </StrictMode>,
)
