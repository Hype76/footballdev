import { useEffect, useRef, useState } from 'react'
import { Linking, Pressable, Text, View } from 'react-native'
import { PrimaryButton, TextField } from '../../mobile-core/src/ui'
import { useMobileAuth } from '../../mobile-core/src/auth'
import { parentSigninReturn } from './parentSigninCore'
import { clearBrowserVerifier, finishParentSignin, requestParentCode, startBrowserSignin, takeBrowserVerifier } from './parentSignin'

export function ParentSignInOptions({ tokens, light, email, setEmail, disabled, hidePasswordForm }) {
  const { finishSignIn } = useMobileAuth()
  const [mode, setMode] = useState('choose')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [resendAt, setResendAt] = useState(0)
  const active = useRef(false)
  const working = useRef(false)
  const verifier = useRef('')
  const blocked = useRef(disabled)
  blocked.current = disabled
  const address = email.trim().toLowerCase()
  const text = { color: tokens.textSecondary, fontSize: 15, lineHeight: 22 }
  const link = { color: tokens.accentText, fontWeight: '700', textAlign: 'center', fontSize: 16 }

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
        hidePasswordForm(true)
        if (result.email) {
          setMode('email')
          setEmail('')
          return
        }
        setMode('returning')
        setBusy(true)
        await finishParentSignin({ verifier: proof, code: result.code }, current)
        finishSignIn()
      } catch {
        if (current()) {
          setError('We couldn’t finish browser sign-in. Try again or request an email code.')
          setMode('choose')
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
  }, [finishSignIn, hidePasswordForm, setEmail])

  useEffect(() => {
    if (!resendAt) return undefined
    const timer = setTimeout(() => setResendAt(0), Math.max(0, resendAt - Date.now()))
    return () => clearTimeout(timer)
  }, [resendAt])

  function choose(next) {
    if (working.current || disabled) return
    verifier.current = ''
    void clearBrowserVerifier().catch(() => {})
    setCode('')
    setError('')
    setMode(next)
    hidePasswordForm(next !== 'choose')
  }

  async function run(action) {
    if (working.current || disabled) return
    working.current = true
    setBusy(true)
    setError('')
    hidePasswordForm(true)
    try {
      if (action === 'browser') {
        await startBrowserSignin()
      } else if (action === 'send') {
        verifier.current = await requestParentCode(address)
        setCode('')
        setResendAt(Date.now() + 60000)
        setMode('code')
      } else {
        await finishParentSignin({ email: address, code, verifier: verifier.current }, () => active.current)
        verifier.current = ''
        finishSignIn()
      }
    } catch {
      if (active.current) setError(action === 'verify'
        ? 'Check the six digits or request a new code. You can also sign in with your password.'
        : 'Couldn’t start sign-in. Check your connection and try again.')
    } finally {
      working.current = false
      if (active.current) {
        if (action === 'browser') hidePasswordForm(false)
        setBusy(false)
      }
    }
  }

  const canSend = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) && address.length <= 254
  return <View style={{ gap: 10 }}>
    {mode === 'choose' ? <>
      <PrimaryButton themeTokens={tokens} loading={busy} disabled={disabled} onPress={() => run('browser')}>Continue with browser</PrimaryButton>
      <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={() => choose('email')} style={{ justifyContent: 'center', minHeight: 48 }}>
        <Text style={link}>Email me a code</Text>
      </Pressable>
      <Text style={[text, { textAlign: 'center' }]}>Or sign in with your password</Text>
    </> : mode === 'returning' ? <Text accessibilityLiveRegion="polite" style={text}>Finishing sign-in...</Text> : mode === 'email' ? <>
      <TextField label="Invited email address" autoComplete="email" keyboardType="email-address" light={light}
        value={email} onChangeText={value => { if (!working.current) setEmail(value) }} placeholder="you@example.com"
        onSubmitEditing={() => { if (canSend) void run('send') }} returnKeyType="send" textContentType="emailAddress" />
      <PrimaryButton themeTokens={tokens} disabled={!canSend} loading={busy} onPress={() => run('send')}>Send six-digit code</PrimaryButton>
    </> : <>
      <Text accessibilityLiveRegion="polite" style={text}>If {address} has a verified Parent account, check your inbox. Enter the latest code on this phone within 10 minutes.</Text>
      <TextField label="Six-digit code" value={code} onChangeText={value => { setError(''); setCode(value.replace(/\D/g, '').slice(0, 6)) }}
        placeholder="000000" keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" light={light}
        onSubmitEditing={() => { if (code.length === 6) void run('verify') }} returnKeyType="done" />
      <PrimaryButton themeTokens={tokens} loading={busy} disabled={code.length !== 6} onPress={() => run('verify')}>Sign in</PrimaryButton>
      <Pressable accessibilityRole="button" disabled={busy || Boolean(resendAt)} onPress={() => run('send')} style={{ minHeight: 48, justifyContent: 'center' }}>
        <Text style={resendAt ? [text, { textAlign: 'center' }] : link}>{resendAt ? 'You can resend in a minute' : 'Send a new code'}</Text>
      </Pressable>
    </>}
    {error ? <Text accessibilityLiveRegion="polite" style={[text, { color: tokens.danger }]}>{error}</Text> : null}
    {mode !== 'choose' && mode !== 'returning' ? <Pressable accessibilityRole="button" disabled={busy}
      style={{ minHeight: 48, justifyContent: 'center' }} onPress={() => choose('choose')}><Text style={link}>Back to sign-in options</Text></Pressable> : null}
  </View>
}
