import { useEffect, useRef, useState } from 'react'
import { Linking, Text, View } from 'react-native'
import { PrimaryButton } from '../../mobile-core/src/ui'
import { useMobileAuth } from '../../mobile-core/src/auth'
import { parentSigninReturn } from './parentSigninCore'
import { finishParentSignin, startBrowserSignin, takeBrowserVerifier } from './parentSignin'

export function ParentSignInOptions({ tokens, disabled, hidePasswordForm }) {
  const { finishSignIn } = useMobileAuth()
  const [returning, setReturning] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef(false)
  const working = useRef(false)
  const blocked = useRef(disabled)
  blocked.current = disabled
  const text = { color: tokens.textSecondary, fontSize: 15, lineHeight: 22 }

  useEffect(() => {
    active.current = true
    const current = () => active.current && !blocked.current
    async function receive(url) {
      const result = parentSigninReturn(url)
      if (!result || !current() || working.current) return
      working.current = true
      try {
        const proof = await takeBrowserVerifier()
        if (!current() || !proof) return
        setError('')
        if (result.password) {
          hidePasswordForm(false)
          return
        }
        hidePasswordForm(true)
        setReturning(true)
        setBusy(true)
        await finishParentSignin({ verifier: proof, code: result.code }, current)
        if (current()) finishSignIn()
      } catch {
        if (current()) {
          setError('We couldn’t finish browser sign-in. Try again or sign in with your password.')
          setReturning(false)
          hidePasswordForm(false)
        }
      } finally {
        working.current = false
        if (current()) setBusy(false)
      }
    }
    const subscription = Linking.addEventListener('url', event => { void receive(event.url) })
    void Linking.getInitialURL().then(receive).catch(() => {})
    return () => { active.current = false; subscription.remove() }
  }, [finishSignIn, hidePasswordForm])

  async function openBrowser() {
    if (working.current || disabled) return
    working.current = true
    setBusy(true)
    setError('')
    hidePasswordForm(true)
    try {
      await startBrowserSignin()
    } catch {
      if (active.current) setError('Couldn’t start sign-in. Check your connection and try again.')
    } finally {
      working.current = false
      if (active.current) {
        hidePasswordForm(false)
        setBusy(false)
      }
    }
  }

  return <View style={{ gap: 10 }}>
    {returning ? <Text accessibilityLiveRegion="polite" style={text}>Finishing sign-in...</Text> : <>
      <PrimaryButton themeTokens={tokens} loading={busy} disabled={disabled} onPress={openBrowser}>Continue with browser</PrimaryButton>
      <Text style={[text, { textAlign: 'center' }]}>Or sign in with your password</Text>
    </>}
    {error ? <Text accessibilityLiveRegion="polite" style={[text, { color: tokens.danger }]}>{error}</Text> : null}
  </View>
}
