# Mobile Hosted Auth Loopback Limitation

Reference: `FP-MOBILE-TEST-AUTH-LIMITATION-CLOSURE-06`

Steve accepts the hosted Supabase Auth loopback exception for `exp://127.0.0.1` and `exps://127.0.0.1`, including arbitrary loopback ports, for the current Footballplayer.online mobile product state.

This is an accepted and controlled platform limitation. It is not resolved, and the loopback destinations are not approved Footballplayer.online application destinations.

## Website confirmation and recovery FP-WEB-CONFIRMATION-20261215

Coach and Parent signup now use the existing website confirmation email. Password recovery opens the website reset form. Neither app handles a recovery link or reads credentials from the URL. The only new approved destinations are the exact website paths `https://footballplayer.online/welcome/coach` and `https://footballplayer.online/reset-password`. The existing Parent website sign-in destination stays in use. No loopback or native callback destination is added.

The Parent app retains password sign-in and the device-bound browser approval reviewed below. Requests for emailed sign-in codes and their redemption are retired. Returning coaches confirm a new team with a single-use link and choose their password on the website. Recent-session requirements and authenticator checks stay enabled.

## Previous Parent sign-in review FP-PARENT-APP-SIGNIN-20261214

The Parent app can request an email code or ask the parent to confirm their browser account. The browser returns an opaque code to a fixed app address. Only the requesting installation holds the verifier. The server checks the current verified address, active or pending Parent access, expiry, attempt limits and single use. Browser approval requires a live session. SSO accounts and accounts with an enrolled, verified second factor are ineligible for these methods.

Supabase receives no mobile redirect target. Its sign-in proof stays on the server. Only the response to the verified HTTPS exchange may establish a new Parent session. The mobile Auth guard still rejects credentials in links, provider callbacks, arbitrary session writers and loopback redirects. Coach sign-in is unchanged. Email codes used by signup and password recovery remain scoped to their existing purposes. The original loopback limitation remains.

## Original product basis

- Coach and Parent use password sign-in only.
- Neither app supplies `redirectTo` or `emailRedirectTo`.
- Neither app implements password recovery, magic links, OTP email links, invitation links, Auth URL callbacks, Expo Go Auth callbacks, or URL-session parsing.
- `detectSessionInUrl` remains `false`.
- The Auth Site URL is the dedicated test API origin only: `https://footballplayer-mobile-test-api.netlify.app`.
- The configured redirect allow-list is empty.
- Leaked-password protection is enabled.
- Production redirects are not approved.

## Prohibited mobile Auth capabilities

- Password recovery links
- Magic links
- OTP email links
- Invite links
- Auth URL callbacks
- Expo Go Auth callbacks
- URL-session parsing or URL-provided session authority

Any introduction of a prohibited capability requires a new named security reference and explicit review before implementation or release. The automated mobile Auth boundary guard must remain enabled in repository checks.

This acceptance may be revoked if Supabase changes the hosted redirect behaviour, or if the Coach or Parent Auth scope changes from the current password-sign-in-only model.
