import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { TutorialLibrary } from '../tutorials/TutorialLibrary.jsx'
import pages from './reference-pages.json'
import { PlatformBannerNotice } from '../platform/PlatformBannerNotice.jsx'
import { PUBLIC_SITE_BANNER_KEY } from '../../lib/platform-banner-config.js'
import { PUBLIC_FREE_SIGNUP_PATH } from '../../lib/public-signup.js'
import { createReferenceScope } from './reference-scope.js'
import { MarketingContactDialog } from './MarketingContactDialog.jsx'
import { MarketingClubQuoteDialog } from './MarketingClubQuoteDialog.jsx'
import { WebsiteHelpChat } from '../login/WebsiteHelpChat.jsx'
import { mountMarketingPricing } from './marketing-pricing.js'
import './marketing-reference.css'
import './marketing-inline-pages.css'
const modules = import.meta.glob(['./reference-*.js', '!./reference-scope.js', '!./reference-tutorials.js'])
const paths = {"app.js":"./reference-app.js","development-builder.js":"./reference-development-builder.js","development.js":"./reference-development.js","footer-qr.js":"./reference-footer-qr.js","kit-preview.js":"./reference-kit-preview.js","offer-share.js":"./reference-offer-share.js","pricing-info.js":"./reference-pricing-info.js"}

function scrollToClubhouseOnLoad(root, page) {
  if (page !== 'matchday' || window.location.hash !== '#clubhouse-screen') return () => {}
  const target = root.querySelector('#clubhouse-screen')
  if (!target) return () => {}
  let frame
  const align = () => {
    window.cancelAnimationFrame(frame)
    frame = window.requestAnimationFrame(() => target.scrollIntoView({ block: 'start', behavior: 'instant' }))
  }
  const observer = new ResizeObserver(align)
  const userEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown']
  const stop = () => {
    window.cancelAnimationFrame(frame)
    window.clearTimeout(timeout)
    observer.disconnect()
    userEvents.forEach(event => window.removeEventListener(event, stop))
  }
  const timeout = window.setTimeout(stop, 3500)
  userEvents.forEach(event => window.addEventListener(event, stop, { passive: true }))
  observer.observe(root)
  align()
  return stop
}

export function MarketingPage({ page = 'home' }) {
  const reference = pages[page] || pages.home, host = useRef(null)
  const [library] = useState(() => document.createElement('div'))
  const [contactOpen, setContactOpen] = useState(false)
  const [quoteOpen, setQuoteOpen] = useState(false)
  useLayoutEffect(() => {
    const root = host.current; let active = true
    root.innerHTML = reference.html
    if (page === 'how-to') root.querySelector('[data-tutorial-library]').append(library)
    const mainNav = root.querySelector('.main-nav')
    if (mainNav) {
      const makeLink = (href, label, className = '') => {
        const link = document.createElement('a')
        link.href = href
        link.textContent = label
        if (className) link.className = className
        return link
      }
      const clubhouseUrl = page === 'matchday' ? '#clubhouse-screen' : '/matchday/#clubhouse-screen'
      let clubhouseLink = mainNav.querySelector('.clubhouse-nav-link')
      if (!clubhouseLink) {
        clubhouseLink = makeLink(clubhouseUrl, 'Clubhouse', 'clubhouse-nav-link')
        const matchDayLink = mainNav.querySelector('a[href="/matchday/"]')
        if (matchDayLink) matchDayLink.after(clubhouseLink)
        else mainNav.prepend(clubhouseLink)
      }
      const menuButton = root.querySelector('.nav-inner .menu-toggle')
      if (menuButton) {
        menuButton.parentElement.classList.add('has-clubhouse-nav')
        menuButton.before(makeLink(clubhouseUrl, 'Clubhouse', 'clubhouse-quick-link'))
      }
      if (!mainNav.querySelector('a[href="/testimonials/"]')) {
        const contactLink = [...mainNav.querySelectorAll('a')].find(link => link.textContent.trim() === 'Contact')
        mainNav.insertBefore(makeLink('/testimonials/', 'Testimonials'), contactLink || null)
      }
    }
    root.querySelectorAll('a[href="/sign-in?mode=signup&plan=matchday"]').forEach(link => { link.href = PUBLIC_FREE_SIGNUP_PATH })
    root.querySelectorAll('.signin-new a[href="/sign-in"]').forEach(link => { link.href = PUBLIC_FREE_SIGNUP_PATH })
    root.querySelectorAll('.signin-joining-help').forEach(link => { link.setAttribute('data-contact-open', '') })
    root.querySelectorAll('.main-nav a').forEach(link => {
      if (link.textContent.trim() === 'Contact') link.setAttribute('data-contact-open', '')
    })
    const disposeClubhouseScroll = scrollToClubhouseOnLoad(root, page)
    const scope = createReferenceScope(root), priorTitle = document.title
    document.title = reference.title
    const disposePricing = page === 'pricing' ? mountMarketingPricing(root) : () => {}
    void (async () => { for (const name of reference.scripts) { const module = await modules[paths[name]]?.(); if (!active) return; module?.default(scope) } })().catch(error => { if (active) console.error('Marketing interaction failed', error) })
    return () => {
      active = false
      disposeClubhouseScroll()
      disposePricing()
      scope.dispose()
      root.innerHTML = ''
      document.title = priorTitle
    }
  }, [reference, page, library])
  useEffect(() => { const open = () => setContactOpen(true); window.addEventListener('football-player:open-contact', open); return () => window.removeEventListener('football-player:open-contact', open) }, [])
  return <div className={`marketing-reference marketing-page-${page}`} onClick={event => { if (event.target.closest('[data-club-quote-open]')) { event.preventDefault(); setQuoteOpen(true) } else if (event.target.closest('[data-contact-open]')) { event.preventDefault(); setContactOpen(true) } }}>
    <PlatformBannerNotice ariaLabel="Platform announcement" bannerKey={PUBLIC_SITE_BANNER_KEY} />
    <div ref={host} />
    {page === 'how-to' && createPortal(<TutorialLibrary help={<WebsiteHelpChat inline />} />, library)}
    <MarketingContactDialog open={contactOpen} onClose={() => setContactOpen(false)} />
    <MarketingClubQuoteDialog open={quoteOpen} onClose={() => setQuoteOpen(false)} />
    {page !== 'how-to' && <WebsiteHelpChat />}
  </div>
}
