import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { liveBrowserProof, parentSigninRequest, parentSigninReturn } from '../apps/parent-mobile/src/parentSigninCore.js'
import { notifyParentInvite, sendParentSetupCheck, tryParentAppInvitation } from '../netlify/functions/lib/_parent-app-notifications.js'
import { filterMobileNotificationMessages } from '../netlify/functions/lib/_mobile-notification-preferences.js'

process.env.SUPABASE_SERVICE_ROLE_KEY = 'local-example-only'
process.env.VITE_SUPABASE_URL = 'https://signin.example.test'
const { createParentSignin } = await import('../netlify/functions/parent-app-signin.mjs')
const user = { id: 'parent', email: 'sam@example.test', email_confirmed_at: '2026-12-14T10:00:00Z' }
const session_id = '10000000-0000-4000-8000-000000000001'
const auth = 'Bearer mock.' + Buffer.from(JSON.stringify({ session_id })).toString('base64url') + '.test'
const origin = 'https://parent.footballplayer.online'
const verifier = 'a'.repeat(64)
const challenge = createHash('sha256').update(verifier).digest('hex')

function fixture() {
  const f = { lookups: [], limits: [], issued: [], sent: [], signedOut: [], provider: [], revoked: false, current: user }
  const admin = {
    auth: {
      getUser: async token => ({ data: { user: token === auth.slice(7) ? user : null } }),
      admin: {
        getUserById: async id => ({ data: { user: id === user.id ? f.current : null } }),
        generateLink: async options => {
          f.provider.push(options)
          return { data: { user: f.issuedUser || user, properties: { hashed_token: 'provider-only' } } }
        },
        signOut: async (...args) => { f.signedOut.push(args) },
      },
    },
    from(table) {
      assert.equal(table, 'parent_app_signins')
      return { async upsert(row, options) {
        assert.equal(options.onConflict, 'auth_user_id,method')
        f.row = row
        f.issued.push(row)
        return { error: null }
      } }
    },
    async rpc(name, args) {
      if (name === 'consume_password_recovery_rate_limit') {
        f.limits.push(args)
        return { data: { allowed: !f.throttled } }
      }
      if (name === 'parent_app_account_id') {
        f.lookups.push(args)
        return { data: !f.revoked && args.p_signin && args.p_email === user.email ? user.id : null }
      }
      assert.equal(name, 'consume_parent_app_signin')
      if (f.row?.challenge !== args.p_challenge || f.row.method !== args.p_method || f.row.code_digest !== args.p_digest) return { data: null }
      const { auth_user_id, email_digest, browser_session } = f.row
      f.row = null
      return { data: { userId: auth_user_id, emailDigest: email_digest, sessionId: browser_session } }
    },
  }
  const publicAuth = () => ({ auth: { async verifyOtp(options) {
    assert.deepEqual(options, { token_hash: 'provider-only', type: 'email' })
    if (f.enrolMfa) f.revoked = true
    return { data: { session: { user: f.sessionUser || user, access_token: 'app-access', refresh_token: 'app-refresh' } } }
  } } })
  const endpoint = createParentSignin(admin, publicAuth, async (mail, settings) => {
    assert.equal(settings.telemetryClient, false)
    f.sent.push(mail)
  })
  f.call = async (body, headers = {}, context = {}) => {
    const tasks = []
    const response = await endpoint(new Request(origin + '/.netlify/functions/parent-app-signin', {
      method: 'POST', headers: { 'Content-Type': 'application/json', origin, authorization: auth, ...headers },
      body: JSON.stringify(body),
    }), { ip: '192.0.2.1', waitUntil: task => tasks.push(task), ...context })
    assert.match(response.headers.get('cache-control'), /no-store/)
    await Promise.all(tasks)
    return { status: response.status, ...await response.json() }
  }
  f.request = (email = user.email) => f.call({ action: 'request', challenge, email })
  f.code = () => f.sent.at(-1).html.match(/>(\d{6})</)?.[1]
  f.browser = () => f.call({ action: 'approve', challenge })
  return f
}

test('only exact Parent routes and a live device verifier can start an exchange', () => {
  const url = 'footballplayerparents://signin/finish#' + challenge
  assert.deepEqual(parentSigninReturn(url), { code: challenge })
  assert.deepEqual(parentSigninReturn('footballplayerparents://signin/email'), { email: true })
  for (const bad of [null, url + '?param=1', url + '&refresh_token=fake', url.replace('signin', 'signin.example'), url.replace('footballplayerparents', 'https'), url.replace('#', '?code='), url.slice(0, -1)]) {
    assert.equal(parentSigninReturn(bad), null)
  }
  const stored = JSON.stringify({ started: 100, verifier })
  assert.equal(liveBrowserProof(stored, 101), verifier)
  for (const now of [99, 300100]) assert.equal(liveBrowserProof(stored, now), '')
  assert.equal(liveBrowserProof('bad', 100), '')
  assert.equal(parentSigninRequest({ code: '123456', verifier }), null)
  assert.equal(parentSigninRequest({ email: user.email, code: challenge, verifier }), null)
})

test('browser approval is explicit, bound to the original session, app and origin, then consumed once', async () => {
  const f = fixture()
  for (const headers of [{ origin: 'https://example.test' }, { authorization: '' }, { authorization: 'Bearer other' }]) {
    assert.ok((await f.call({ action:'approve', challenge }, headers)).status >= 400)
  }
  assert.equal(f.issued.length, 0)
  const approved = await f.browser()
  assert.deepEqual(Object.keys(approved), ['status','code'])
  assert.match(approved.code,/^[a-f0-9]{64}$/)
  assert.equal(f.row.browser_session, session_id)
  assert.equal(JSON.stringify(f.row).includes(approved.code), false)
  assert.ok(Date.parse(f.row.expires_at) <= Date.now()+90000)
  assert.equal((await f.call({action:'browser', code:approved.code, verifier:'e'.repeat(64)})).status,403)
  assert.equal(f.provider.length,0)
  const body = parentSigninRequest({ code: approved.code, verifier })
  assert.deepEqual(await f.call(body), { status:200, userId:user.id, access:'app-access', refresh:'app-refresh' })
  assert.equal((await f.call(body)).status,403)
  assert.equal(f.lookups.length,3)
  assert.ok(f.lookups.every(row => row.p_session === session_id && row.p_signin))
  assert.deepEqual(f.provider,[{type:'magiclink',email:user.email}])
})

test('email requests hide account availability, use the verified address and require the requesting phone', async () => {
  const f = fixture()
  const accepted = {status:202,requested:true}
  assert.deepEqual(await f.request('other@example.test'),accepted)
  assert.equal(f.sent.length,0)
  f.throttled = true
  assert.deepEqual(await f.request(),accepted)
  assert.equal(f.sent.length,0)
  f.throttled = false
  assert.deepEqual(await f.request('SAM@EXAMPLE.TEST'),accepted)
  assert.deepEqual(f.sent[0].to,[user.email])
  const code = f.code()
  assert.match(code,/^\d{6}$/)
  assert.equal(Object.values(f.row).includes(code),false)
  assert.equal(JSON.stringify(f.limits).includes(user.email),false)
  assert.equal(JSON.stringify(f.limits).includes('192.0.2.1'),false)
  const body = parentSigninRequest({ code,email:user.email,verifier })
  assert.equal((await f.call({...body, email:'elsewhere@example.test'})).status,403)
  assert.equal((await f.call({...body, verifier:'f'.repeat(64)})).status,403)
  assert.equal((await f.call({...body, code:'123'})).status,400)
  assert.equal(f.provider.length,0)
  assert.equal((await f.call(body)).status,200)
  assert.equal((await f.call(body)).status,403)
})

test('new code replaces previous verifier and neither channel issues a session after eligibility changes', async () => {
  const first=fixture()
  await first.request()
  const code=first.code()
  await first.call({ action:'request', challenge:'e'.repeat(64), email:user.email })
  assert.equal((await first.call({action:'email',code,verifier,email:user.email})).status,403)
  for (const method of ['browser','email']) {
    for (const scenario of ['revoked','address','provider','user','mfa','throttled']) {
      const f = fixture()
      const body = method === 'browser'
        ? { action:method, code:(await f.browser()).code, verifier }
        : (await f.request(), { action:method, code:f.code(), verifier, email:user.email })
      const other = { ...user, id:'other' }
      if (scenario === 'address') f.current = { ...user, email:'elsewhere@example.test' }
      if (scenario === 'revoked') f.revoked = true
      if (scenario === 'provider') f.issuedUser = other
      if (scenario === 'user') f.sessionUser = other
      if (scenario === 'mfa') f.enrolMfa = true
      if (scenario === 'throttled') f.throttled = true
      assert.deepEqual(await f.call(body), { status:scenario === 'throttled' ? 429 : 403 },method + scenario)
      assert.equal(f.signedOut.length,['user','mfa'].includes(scenario) ? 1 : 0)
    }
  }
})

test('team alerts and setup tests target the verified owner, respect opt-outs and disclose no child or invitation data', async () => {
  const device = { auth_user_id:user.id, status:'active', enabled:true, installation_id:'device-id', expo_push_token:'device-token', team_inbox_seen_at:new Date().toISOString() }
  const tables = {
    parent_player_links:[{id:'invitation',email:user.email,status:'pending',link_type:'parent',invite_sent_at:'sent'}],
    parent_mobile_push_installations:[device,{ ...device, auth_user_id:'else', expo_push_token:'other-token' }],
    parent_communication_preferences:[{auth_user_id:user.id,communication_channel:'both'}], mobile_notification_preferences:[],
  }
  const client = {
    from: table => {
      let rows=tables[table]
      return {
        select(){return this}, eq(key,value){rows=rows.filter(row=>row[key]===value);return this},
        in(key,values){rows=rows.filter(row=>values.includes(row[key]));return this},
        maybeSingle(){rows=rows[0];return this}, abortSignal(){return {data:rows}},
      }
    },
    rpc: (name, args) => {
      if (name === 'parent_app_account_id') return { abortSignal:()=>({data:args.p_email === user.email ? user.id : null}) }
      return {data:{allowed:true}}
    },
  }
  const sent=[]
  const send=async (messages,options) => {
    assert.equal(options.expectedAuthUserId,user.id)
    const accepted=await filterMobileNotificationMessages(messages,client,options)
    sent.push(...accepted)
    return {sent:accepted.length}
  }
  const notify=()=>notifyParentInvite(client,'invitation',user.email,send)
  const check=target=>sendParentSetupCheck(client,user.id,target,send)
  await notify()
  assert.deepEqual(sent[0].data,{app:'parent',type:'parent_access_invitation',route:'invites'})
  assert.equal(sent[0].to,'device-token')
  assert.equal(await check(device),true)
  assert.deepEqual(sent[1].data,{app:'parent',type:'parent_setup_check',route:'settings'})
  assert.equal(await check({...device,auth_user_id:'other'}),false)
  assert.equal(await check({...device,enabled:false}),false)
  tables.parent_communication_preferences=[{auth_user_id:user.id,communication_channel:'email'}]
  await notify()
  assert.equal(await check(device),false)
  tables.parent_communication_preferences=[]
  tables.mobile_notification_preferences=[{auth_user_id:user.id,app:'parent',invites:false}]
  await notify()
  tables.mobile_notification_preferences=[]
  for (const patch of [{status:'revoked'},{invite_sent_at:null},{expires_at:'2000-01-01'},{auth_user_id:'other'},{email:'new@example.test'}]) {
    const current=tables.parent_player_links[0]
    tables.parent_player_links=[{...current,...patch}]
    await notify()
    tables.parent_player_links=[current]
  }
  assert.equal(sent.length,2)
})

test('push takes priority for a compatible inbox and a failed alert leaves email eligible', async () => {
  const link = { id:'link', link_type:'parent', status:'pending', invite_token:'invitation', invite_sent_at:null, email:user.email,
    club_id:'club',team_id:'team',player_id:'player',invited_by:'coach',expires_at:new Date(Date.now()+3600000).toISOString() }
  const actor = {id:'coach',role:'coach',email:'coach@example.test'}
  const device = { auth_user_id:user.id, team_inbox_seen_at:null, status:'active', enabled:true, expo_push_token:'one' }
  const tables = {
    parent_mobile_push_installations:[device],parent_communication_preferences:[],parent_player_links:[link],scheduled_email_queue:[],
    player_team_memberships:[{club_id:'club',team_id:'team',player_id:'player',status:'active',ended_at:null}],
  }
  const client = {
    from(table) {
      let data=tables[table], patch=null, error=null
      return {
        insert(job){
          if(data.length) error={code:'23505'}
          else data.push({id:'recovery',...job})
          return this
        },
        single(){return this.maybeSingle()},
        update(values){patch=values;return this},
        select(){return this},limit(){return this},
        is(key,value){return this.eq(key,value)},
        eq(key,value){data=data.filter(row=>(key==='payload->parentPortalInvite->>linkId'?row.payload.parentPortalInvite.linkId:row[key])===value);return this},
        in(key,values){data=data.filter(row=>values.includes(row[key]));return this},
        maybeSingle(){data=data[0];return this},
        abortSignal(){if(patch && data)Object.assign(Array.isArray(data)?data[0]:data,patch);return {data,error}},
      }
    },
    rpc(name,args){
      assert.equal(name,'parent_app_account_id')
      return {abortSignal:()=>({data:args.p_email===user.email?user.id:null})}
    },
  }
  let attempts=0
  const deliver=(sent,scheduled=true)=>tryParentAppInvitation(client,{...link},{actor,scheduled,send:async (messages,{expectedAuthUserId})=>{
    assert.equal(link.invite_sent_at,null,'provider must accept before the invitation is marked sent')
    assert.equal(expectedAuthUserId,user.id)
    assert.equal(messages[0].to,'one')
    attempts++
    return {sent}
  }})
  assert.equal(await deliver(1),null,'old app always gets email')
  device.team_inbox_seen_at=new Date().toISOString()
  for(const preference of ['both','email']) {
    tables.parent_communication_preferences=[{auth_user_id:user.id,communication_channel:preference}]
    assert.equal(await deliver(1),null)
  }
  tables.parent_communication_preferences=[]
  assert.equal(attempts,0)
  assert.deepEqual(await deliver(0),{emailFallback:true})
  assert.equal(link.invite_sent_at,null)
  let interrupted
  const waiting=tryParentAppInvitation(client,{...link},{actor,send:()=>new Promise((_,reject)=>{interrupted=reject})})
  await new Promise(resolve=>setImmediate(resolve))
  const recovery=tables.scheduled_email_queue[0]
  assert.equal(recovery.status,'scheduled')
  assert.ok(Date.parse(recovery.scheduled_at)>Date.now())
  assert.equal(recovery.retry_enabled,true)
  assert.equal(recovery.payload.parentPortalInvite.linkId,link.id)
  assert.equal(JSON.stringify(recovery).includes(link.invite_token),false)
  assert.equal(link.invite_sent_at,null)
  assert.deepEqual(await deliver(1,false),{changed:true},'the recovery job excludes a concurrent push')
  interrupted(new Error('Push timed out'))
  assert.deepEqual(await waiting,{emailFallback:true})
  assert.equal(link.invite_sent_at,null)
  assert.equal(recovery.status,'scheduled','interruption leaves the recovery worker eligible')
  tables.scheduled_email_queue=[]
  const outcome=await deliver(1,false)
  assert.equal(tables.scheduled_email_queue[0].status,'sent')
  assert.equal(link.invite_sent_at,outcome.sentAt)
  assert.equal(await deliver(1),null,'manual resend must still be available')
  link.invite_sent_at=null
  const scheduledResult=await deliver(1)
  assert.equal(link.invite_sent_at,scheduledResult.sentAt)
  assert.equal(attempts,3)
})
