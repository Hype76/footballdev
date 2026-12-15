import { useRef, useState } from 'react'
import { Image, Pressable, SafeAreaView, ScrollView, Text, View } from 'react-native'
import { useDeviceAppearance } from './useDeviceAppearance'
import { createParentMobileTheme } from './parentThemeCore'
import { PrimaryButton, TextField } from './ui'
import { createMobileAccount, resendMobileSignupLink } from './mobileSignup'
import { MobileLegalNotice } from './MobileLegalNotice'
import { getMobileConnectionErrorMessage } from './mobileFetchCore'
import { PASSWORD_POLICY_SUMMARY } from '../../../src/lib/password-policy.js'

export function MobileSignupScreen({ appRole, logoSource, onBack }) {
  const [form, setForm] = useState({ name: '', teamName: '', email: '', password: '', confirmation: '' })
  const [accepted, setAccepted] = useState(false)
  const [pendingAction, setPendingAction] = useState('')
  const busy = Boolean(pendingAction)
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(false)
  const [notice, setNotice] = useState('')
  const [status, setStatus] = useState('')
  const [freshSignup, setFreshSignup] = useState(false)
  const inFlight = useRef(false)
  const mode = useDeviceAppearance(appRole)
  const tokens = createParentMobileTheme({ mode }).tokens
  const coach = appRole === 'coach'
  const set = key => value => setForm(current => ({ ...current, [key]: value }))
  async function submit() {
    if (inFlight.current) return
    setError('')
    if (form.password !== form.confirmation) { setError('Your passwords do not match.'); return }
    if (!accepted) { setError('Please accept the terms and privacy policy.'); return }
    inFlight.current = true; setPendingAction('signup')
    try {
      const result = await createMobileAccount({ ...form, appRole })
      setForm(current => ({ ...current, password: '', confirmation: '' }))
      if (!result.needsEmailVerification) { onBack(); return }
      setFreshSignup(Boolean(result.freshSignup))
      setComplete(true)
    } catch (failure) {
      setError(getMobileConnectionErrorMessage(failure)
        ? 'We couldn’t confirm account creation. If the email arrived, open the link inside. Otherwise check your connection and try again. Your details are still here.'
        : failure.message || 'Account creation could not be completed. Please try again.')
    } finally { inFlight.current = false; setPendingAction('') }
  }
  async function resendLink() {
    if (inFlight.current) return
    inFlight.current = true; setPendingAction('resend'); setStatus(''); setError('')
    try {
      await resendMobileSignupLink({ appRole, email: form.email, name: form.name, teamName: form.teamName, freshSignup })
      setStatus('New link requested. Use the most recent email.')
    } catch (failure) { setError(failure.message || 'We could not request another link. Please try again.') }
    finally { inFlight.current = false; setPendingAction('') }
  }
  return <SafeAreaView style={{ flex: 1, backgroundColor: tokens.portalBackground }}>
    <ScrollView bounces={false} alwaysBounceVertical={false} overScrollMode="never" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 24, paddingTop: 48, gap: 18, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
      <Image source={logoSource} style={{ width: 72, height: 72 }} />
      <Text style={{ fontSize: 30, fontWeight: '800', color: tokens.textPrimary }}>{complete ? 'Check your email' : 'Create your account'}</Text>
      <Text style={{ fontSize: 16, lineHeight: 24, color: tokens.textSecondary }}>{complete ? freshSignup ? 'If you can start again, open the link in your email to choose a password and create your free Match Day team. Your old workspace stays deleted and previous introductory offers cannot be used again. If you already have an active account, sign in instead.' : `Open the confirmation link sent to ${form.email.trim()}, then return here to sign in. Check your junk folder if you can’t see the email.` : coach ? 'Start with free Match Day. Set up your team, invite parents and share live match alerts.' : 'Stay close to your player. Create your account now, then connect using an invitation from your team.'}</Text>
      {!complete && <View style={{ gap: 14 }}>
        <TextField editable={!busy} light={mode === 'light'} label="Your name" autoCapitalize="words" value={form.name} onChangeText={set('name')} />
        {coach && <TextField editable={!busy} light={mode === 'light'} label="Team name" autoCapitalize="words" value={form.teamName} onChangeText={set('teamName')} />}
        <TextField editable={!busy} light={mode === 'light'} label="Email" keyboardType="email-address" autoComplete="email" value={form.email} onChangeText={set('email')} />
        <TextField editable={!busy} light={mode === 'light'} label="Password" secureTextEntry autoComplete="new-password" value={form.password} onChangeText={set('password')} />
        <Text style={{ color: tokens.textSecondary, lineHeight: 21 }}>{PASSWORD_POLICY_SUMMARY}</Text>
        <TextField editable={!busy} light={mode === 'light'} label="Confirm password" secureTextEntry autoComplete="new-password" value={form.confirmation} onChangeText={set('confirmation')} />
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: accepted }} onPress={() => setAccepted(value => !value)} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={{ color: tokens.textPrimary, fontSize: 16 }}>{accepted ? '✓ ' : '○ '}I accept the terms and privacy policy</Text></Pressable>
        <View style={{ flexDirection: 'row', gap: 24 }}>
          {[['Terms', 'terms'], ['Privacy policy', 'gdpr']].map(([label, path]) => <Pressable key={path} accessibilityRole="button" onPress={() => setNotice(path)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: tokens.accentText, textDecorationLine: 'underline' }}>{label}</Text></Pressable>)}
        </View>
        {error ? <Text accessibilityRole="alert" style={{ color: tokens.danger }}>{error}</Text> : null}
        <PrimaryButton themeTokens={tokens} loading={pendingAction === 'signup'} disabled={busy || !accepted} onPress={submit}>Create account</PrimaryButton>
      </View>}
      {complete && <View style={{ gap: 14 }}>
        {error ? <Text accessibilityRole="alert" style={{ color: tokens.danger }}>{error}</Text> : null}
        {pendingAction === 'resend' || status ? <Text accessibilityLiveRegion="polite" style={{ color: tokens.textSecondary }}>{pendingAction === 'resend' ? 'Requesting a new link...' : status}</Text> : null}
        <PrimaryButton themeTokens={tokens} disabled={busy} onPress={onBack}>Back to sign in</PrimaryButton>
        <PrimaryButton themeTokens={tokens} loading={pendingAction === 'resend'} disabled={busy} variant="secondary" onPress={resendLink}>Resend confirmation link</PrimaryButton>
      </View>}
      {!complete && <PrimaryButton themeTokens={tokens} disabled={busy} variant="secondary" onPress={onBack}>Already have an account? Sign in</PrimaryButton>}
    </ScrollView>
    <MobileLegalNotice notice={notice} tokens={tokens} onClose={() => setNotice('')} />
  </SafeAreaView>
}
