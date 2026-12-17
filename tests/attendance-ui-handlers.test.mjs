import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { attendanceTargetKey, createAttendanceOutbox, projectAttendanceChoice, withCoachAttendanceResponse } from '../apps/mobile-core/src/attendanceOutboxCore.js'
import { canRespondToCoachInviteOnBehalf, getCoachInviteAttendanceChoice } from '../apps/mobile-core/src/coachPhase31ECore.js'
import { withMobileAsyncTimeout } from '../apps/mobile-core/src/http.js'
import { isParentAccessDenied, shouldClearParentChatOnSettlement } from '../apps/parent-mobile/src/parentRefreshCore.js'
import { createRequire } from 'node:module'
const {parse}=createRequire(import.meta.url)('@babel/parser')
function extracted(file,name) {
  const source=fs.readFileSync(new URL(file,import.meta.url),'utf8'), ast=parse(source,{sourceType:'module',plugins:['jsx']})
  let result
  const visit=node=>{ if(!node||typeof node!=='object')return; if(node.type==='FunctionDeclaration'&&node.id?.name===name)result=source.slice(node.start,node.end); if(node.type==='ObjectMethod'&&node.key?.name===name)result=`function ${source.slice(node.start,node.end)}`; if(node.type==='VariableDeclarator'&&node.id?.name===name)result=`const ${name} = ${source.slice(node.init.start,node.init.end)}`; Object.values(node).forEach(value=>Array.isArray(value)?value.forEach(visit):visit(value)) }
  visit(ast); assert.ok(result,`${name} exists`); return result
}
function bind(source,name,dependencies) { const values={adultLink:null,canRespondToCoachInviteOnBehalf,getCoachInviteAttendanceChoice,withCoachAttendanceResponse,...dependencies}; return new Function(...Object.keys(values),`${source}; return ${name}`)(...Object.values(values)) }
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}

test('actual attendance view guard rejects uncommitted, switched, returned and unmounted callback tokens', () => {
  const ref = { current: null }
  let nextEffect, cleanup
  const guard = bind(extracted('../apps/mobile-core/src/useAttendanceOutbox.js', 'useAttendanceUiGuard'), 'useAttendanceUiGuard', {
    useRef: () => ref,
    useLayoutEffect: effect => { nextEffect = effect },
    useCallback: callback => callback,
  })
  const commit = () => { cleanup?.(); cleanup = nextEffect() }
  const firstCapture = guard('parent-a:view-1')
  assert.equal(firstCapture()(), false, 'A callback cannot use an uncommitted view')
  commit()
  const oldReceipt = firstCapture()
  assert.equal(oldReceipt(), true)
  const secondCapture = guard('parent-b:view-2')
  commit()
  assert.equal(oldReceipt(), false)
  const secondReceipt = secondCapture()
  assert.equal(secondReceipt(), true)
  const returnedCapture = guard('parent-a:view-1')
  commit()
  assert.equal(oldReceipt(), false, 'Returning to the same scope cannot revive an older receipt')
  assert.equal(secondReceipt(), false)
  const returnedReceipt = returnedCapture()
  assert.equal(returnedReceipt(), true)
  cleanup()
  assert.equal(returnedReceipt(), false)
  cleanup = nextEffect()
  assert.equal(returnedReceipt(), false, 'Effect remount creates a fresh token')
  assert.equal(returnedCapture()(), true)
  cleanup()
})
const invitation={invitationId:'invite',invitationType:'match_attendance',parentLinkId:'parent',childId:'player',attendancePreparation:{route:'parent_match'}}
function parentFixture(overrides = {}) {
  const gate=deferred(),scope={current:'user:parent'},generation={current:1},notices=[],calls=[]
  const dependencies={isOffline:false,activeActionId:'',selectedLink:{id:'parent',playerId:'player',linkType:'parent'},selectedMobileUser:{id:'user'},parentSyncScopeRef:scope,parentActionScopeRef:generation,
    invitationResponsesInFlight:{current:new Set()},
    attendanceOutbox:{enqueue:async(...args)=>{calls.push(args);return gate.promise}},isParentInvitationActionable:()=>true,setNotice:value=>notices.push(value),getParentFriendlyError:(_e,message)=>message,
    setActiveActionId:()=>{},setResources:()=>{},respondToParentInvitation:async()=>{},loadParentData:async()=>{},...overrides}
  return {gate,scope,generation,notices,calls,run:bind(extracted('../apps/parent-mobile/App.js','handleInvitationResponse'),'handleInvitationResponse',dependencies)}
}
test('actual Parent handler returns closure receipt only after durable local acceptance',async()=>{
  const f=parentFixture();let closed=false;const response=f.run(invitation,'available').then(value=>{closed=Boolean(value?.durable)})
  assert.equal(closed,false);f.gate.resolve({});await response;assert.equal(closed,true);assert.equal(f.notices.length,0)
})
for(const field of ['scope','generation'])test(`actual Parent late durable result cannot close new ${field}`,async()=>{
  const f=parentFixture();const response=f.run(invitation,'available');f[field].current=field==='scope'?'other:parent':2;f.gate.resolve({})
  assert.equal(await response,false);assert.equal(f.notices.length,0)
})
test('actual Parent stale storage failure cannot show old error in new account',async()=>{
  const f=parentFixture();const response=f.run(invitation,'available');f.scope.current='other:parent';f.gate.reject(new Error('Synthetic disk failure'))
  assert.equal(await response,false);assert.equal(f.notices.length,0)
})
test('actual Parent identity guard prevents even local enqueue for another child',async()=>{
  const f=parentFixture();assert.equal(await f.run({...invitation,childId:'other'},'available'),false);assert.equal(f.calls.length,0)
})

test('actual Parent inline reply confirms after the server save without waiting for the wider refresh',async()=>{
  const network=deferred(),refresh=deferred(),updates=[],actions=[]
  const f=parentFixture({respondToParentInvitation:()=>network.promise,loadParentData:()=>refresh.promise,setResources:update=>updates.push(update),setActiveActionId:value=>actions.push(value)})
  let completed=false
  const result=f.run({...invitation,attendancePreparation:null},'unavailable',{inlineFeedback:true}).then(receipt=>{completed=true;return receipt})
  assert.equal(completed,false);assert.equal(updates.length,0)
  network.resolve({});assert.deepEqual(await result,{saved:true})
  assert.deepEqual(actions,['invite:invite','']);assert.equal(f.notices.length,0)
  const other={invitationId:'other',responseState:'available'}
  const resources={invitations:{items:[invitation,other],loading:false},matches:{items:[{id:'unrelated'}]}}
  const next=updates[0](resources)
  assert.equal(next.invitations.items[0].responseState,'unavailable');assert.equal(next.invitations.items[1],other);assert.equal(next.matches,resources.matches)
  refresh.reject(new Error('Synthetic refresh failed after confirmed save'));await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.notices.length,0)
})

test('actual Parent inline network failure returns an error without changing the saved choice or inserting a top notice',async()=>{
  let writes=0,refreshes=0
  const f=parentFixture({respondToParentInvitation:async()=>{throw new Error('Synthetic save failure')},setResources:()=>writes++,loadParentData:async()=>refreshes++})
  const receipt=await f.run({...invitation,attendancePreparation:null},'available',{inlineFeedback:true})
  assert.equal(typeof receipt.error,'string');assert.equal(writes,0);assert.equal(refreshes,0);assert.equal(f.notices.length,0)
})

for(const field of ['scope','generation'])test(`actual Parent inline late network receipt cannot mutate new ${field}`,async()=>{
  const network=deferred();let writes=0,refreshes=0
  const f=parentFixture({respondToParentInvitation:()=>network.promise,setResources:()=>writes++,loadParentData:async()=>refreshes++})
  const result=f.run({...invitation,attendancePreparation:null},'available',{inlineFeedback:true})
  f[field].current=field==='scope'?'other:parent':2;network.resolve({});await result
  assert.equal(writes,0);assert.equal(refreshes,0);assert.equal(f.notices.length,0)
})

test('actual Parent inline durable failure reports storage failure without claiming a save',async()=>{
  const f=parentFixture();const result=f.run(invitation,'available',{inlineFeedback:true});f.gate.reject(new Error('Synthetic disk failure'))
  const receipt=await result;assert.equal(Boolean(receipt.saved||receipt.durable),false);assert.equal(typeof receipt.error,'string');assert.equal(f.notices.length,0)
})
test('actual Coach late durable write cannot close a newer confirmation',async()=>{
  const gate=deferred(), confirm={invites:[{id:'invite',eventId:'match-1',playerId:'player',kind:'match',teamId:'team',clubId:'club',attendancePreparation:{}}],status:'available'},focusedEvent={current:'match-1'},saving={current:false},closed=[],bulk=[],selections=[]
  const run=bind(extracted('../apps/coach-mobile/src/CoachPhase31EScreens.js','recordAvailabilityOnBehalf'),'recordAvailabilityOnBehalf',{
    attendanceScope:'coach-test-scope',availabilityConfirm:confirm,bulkAction:'',availabilitySaving:saving,stale:false,captureAttendanceScope:()=>()=>true,focusedEvent,
    user:{id:'coach',roleRank:20,activeTeamId:'team',clubId:'club'},attendanceOutbox:{enqueue:()=>gate.promise},setAvailabilityError:()=>{},setBulkAction:value=>bulk.push(value),setAvailabilityConfirm:value=>closed.push(value),setSelectedPlayerIds:value=>selections.push(value),getCoachFriendlyError:(_e,m)=>m,setNotice:()=>{},setCoachInviteAvailabilityOnBehalf:async()=>{},refreshAfterBulkAction:async()=>{}
  })
  const response=run();assert.deepEqual(closed,[null]);assert.equal(saving.current,true)
  focusedEvent.current='match-2';gate.resolve({});await response
  assert.deepEqual(closed,[null]);assert.deepEqual(selections,[]);assert.equal(saving.current,false)
})
test('actual Coach scope change suppresses stale failure and final UI changes',async()=>{
  const gate=deferred();let current=true;const confirm={invites:[{id:'invite',eventId:'match-1',playerId:'player',kind:'match',teamId:'team',clubId:'club',attendancePreparation:{}}],status:'available'},notices=[],bulk=[]
  const run=bind(extracted('../apps/coach-mobile/src/CoachPhase31EScreens.js','recordAvailabilityOnBehalf'),'recordAvailabilityOnBehalf',{
    attendanceScope:'coach-test-scope',availabilityConfirm:confirm,bulkAction:'',availabilitySaving:{current:false},stale:false,captureAttendanceScope:()=>()=>current,focusedEvent:{current:'match-1'},user:{id:'coach',roleRank:20,activeTeamId:'team',clubId:'club'},attendanceOutbox:{enqueue:()=>gate.promise},setAvailabilityError:()=>{},setBulkAction:value=>bulk.push(value),setAvailabilityConfirm:()=>{},setSelectedPlayerIds:()=>{},getCoachFriendlyError:(_e,m)=>m,setNotice:value=>notices.push(value),setCoachInviteAvailabilityOnBehalf:async()=>{},refreshAfterBulkAction:async()=>{}
  })
  const response=run();assert.deepEqual(notices,['Saving availability...']);current=false;gate.reject(new Error('Synthetic storage error'));await response
  assert.deepEqual(notices,['Saving availability...']);assert.deepEqual(bulk,['available'])
})
test('actual own-Coach handler rejects known closed occurrence before local enqueue',async()=>{
  let calls=0
  const run=bind(extracted('../apps/coach-mobile/src/CoachPhase31EScreens.js','respondToTrainingAsCoach'),'respondToTrainingAsCoach',{
    attendanceScope:'coach-test-scope',stale:false,user:{id:'coach',activeTeamId:'team'},captureAttendanceScope:()=>()=>true,attendanceOutbox:{enqueue:async()=>{calls++}},submitOwnTrainingCoachAttendance:async()=>{},load:async()=>{},reloadHome:async()=>{},setNotice:()=>{}
  })
  await assert.rejects(run({id:'attendance',coachUserId:'coach',teamId:'team',attendancePreparation:{},cancelled:true,occurrenceStartsAt:'2099-01-01T12:00:00Z'},'available'),/closed/)
  assert.equal(calls,0)
})
test('actual own-Coach handler returns stale receipt after local completion in different authority',async()=>{
  const gate=deferred();let current=true
  const run=bind(extracted('../apps/coach-mobile/src/CoachPhase31EScreens.js','respondToTrainingAsCoach'),'respondToTrainingAsCoach',{
    attendanceScope:'coach-test-scope',stale:false,user:{id:'coach',activeTeamId:'team'},captureAttendanceScope:()=>()=>current,attendanceOutbox:{enqueue:()=>gate.promise},submitOwnTrainingCoachAttendance:async()=>{},load:async()=>{},reloadHome:async()=>{},setNotice:()=>{}
  })
  const result=run({id:'attendance',coachUserId:'coach',teamId:'team',attendancePreparation:{},occurrenceStartsAt:'2099-01-01T12:00:00Z'},'available');current=false;gate.resolve({});assert.deepEqual(await result,{stale:true})
})

for (const kind of ['match', 'training']) test(`Prepared cached ${kind} tries online on a live profile and stays local on an offline profile`, async () => {
  const preparation = { route: 'coach_player_' + kind, target: { eventId: 'event', playerId: 'player', ...(kind === 'training' ? { requestId: 'request' } : {}) } }
  const invite = { kind, eventId: 'event', playerId: 'player', occurrenceDate: '2099-01-01', teamId: 'team', clubId: 'club', attendancePreparation: preparation }
  for (const isOfflineProfile of [false, true]) {
    const attempts = []
    const run = bind(extracted('../apps/coach-mobile/src/CoachPhase31EScreens.js', 'recordAvailabilityOnBehalf'), 'recordAvailabilityOnBehalf', {
      attendanceScope: 'synthetic', availabilityConfirm: { invites: [invite], status: 'available' },
      bulkAction: '', availabilitySaving: { current: false }, stale: true, captureAttendanceScope: () => () => true,
      focusedEvent: { current: 'event' }, user: { id: 'coach', roleRank: 20, activeTeamId: 'team', clubId: 'club', isOfflineProfile },
      attendanceOutbox: { enqueue: async (choice, status, label, options) => { attempts.push([choice, options.preferOnline]); return { status: 'pending' } } },
      setBulkAction() {}, setAvailabilityConfirm() {}, setSelectedPlayerIds() {}, setNotice() {}, getCoachFriendlyError: e => e.message,
    })
    await run()
    assert.deepEqual(attempts, [[preparation, !isOfflineProfile]])
  }
})

test('A stalled Coach replay aborts without imposing the Coach deadline on Parent', async () => {
  let signal
  const execute = bind(extracted('../apps/mobile-core/src/attendanceCommandData.js', 'executeAttendanceCommand'), 'executeAttendanceCommand', {
    supabase: { rpc: () => ({ data: 'parent', abortSignal(value) { signal = value; return new Promise(() => {}) } }) },
    withMobileAsyncTimeout: (operation, options) => {
      assert.deepEqual(options, { abort: true, timeoutMs: 10000 })
      return withMobileAsyncTimeout(operation, { ...options, timeoutMs: 5 })
    },
  })
  await assert.rejects(execute({ preparation: { route: 'coach_player_training' } }), /timed out/)
  assert.equal(signal.aborted, true)
  assert.equal(await execute({ preparation: { route: 'parent_training' } }), 'parent')
})

test('Coach foreground confirmation aborts a stalled RPC and queues the original command', async () => {
  const requests = []
  const execute = bind(extracted('../apps/mobile-core/src/attendanceCommandData.js', 'executeAttendanceCommand'), 'executeAttendanceCommand', {
    supabase: { rpc: (_name, parameters) => {
      const request = { parameters, signal: null, abortSignal(signal) { this.signal = signal; return new Promise(() => {}) } }
      requests.push(request)
      return request
    } },
    withMobileAsyncTimeout: (operation, options) => {
      assert.deepEqual(options, { abort: true, timeoutMs: 4000 })
      return withMobileAsyncTimeout(operation, { ...options, timeoutMs: 5 })
    },
  })
  let commands = []
  const outbox = createAttendanceOutbox({
    scope: 'coach-test-scope', read: async () => commands, update: async change => (commands = change(commands)),
    execute, isCurrent: () => true, canSend: () => requests.length === 0, makeId: () => 'synthetic-uuid',
  })
  const preparation = { route: 'coach_player_match', target: { eventId: 'fixture', playerId: 'player' }, baseline: { revision: '0', status: 'pending', respondedAt: null } }
  const queued = await outbox.enqueue(preparation, 'available', 'Fixture', { preferOnline: true })
  assert.equal(requests[0].signal.aborted, true)
  assert.equal(requests[0].parameters.command_id_value, queued.id)
  assert.deepEqual(requests[0].parameters.expected_value, queued.preparation.baseline)
  assert.equal(commands[0].status, 'pending')
})

function attendanceHookFixture(execute = async () => { throw new Error('Unexpected network execution') }) {
  const refs=[], states=[], effects=[], writes=[], networks=[]
  let cursor=0, pending=[], api, id=0
  const useRef=value=>{const i=cursor++;return refs[i]??= {current:value}}
  const useState=value=>{const i=cursor++;states[i]??=value;return [states[i], change=>{states[i]=typeof change==='function'?change(states[i]):change;writes.push(states[i])}]}
  const effect=(kind, callback,deps)=>{const i=cursor++;pending.push({i,kind,callback,deps})}
  const hook=bind(extracted('../apps/mobile-core/src/useAttendanceOutbox.js','useAttendanceOutbox'),'useAttendanceOutbox',{
    useRef,useState,useCallback:callback=>callback,useLayoutEffect:(callback,deps)=>effect('layout',callback,deps),useEffect:(callback,deps)=>effect('passive',callback,deps),
    createAttendanceOutbox,projectAttendanceChoice,Crypto:{randomUUID:()=>String(++id)},executeAttendanceCommand:execute,
    AppState:{currentState:'active',addEventListener:()=>({remove(){}})},NetInfo:{addEventListener:callback=>{networks.push(callback);return ()=>{}}},
    setInterval:()=>1,clearInterval:()=>{},
  })
  const render=options=>{cursor=0;pending=[];api=hook({subscribeNetwork:callback=>{networks.push(callback);return ()=>{}},...options});return api}
  const commit=()=>{for(const kind of ['layout','passive'])for(const item of pending.filter(x=>x.kind===kind)){
    const old=effects[item.i];if(old&&item.deps.every((value,i)=>Object.is(value,old.deps[i])))continue
    old?.cleanup?.();effects[item.i]={...item,cleanup:item.callback()}
  }}
  const unmount=()=>effects.forEach(item=>item?.cleanup?.())
  return {render,commit,unmount,writes,networks,get api(){return api}}
}
const preparation={route:'parent_match',target:{invitationId:'hook-invite'},baseline:{revision:0,status:'pending',respondedAt:null}}
function hookScope(scope, storage={commands:[]}) {
  return {scope,read:async()=>storage.commands,update:async change=>(storage.commands=change(storage.commands))}
}

test('a failed local save leaves a different provisional attendance answer visible', async () => {
  const firstWrite = deferred(), secondWrite = deferred()
  let writes = 0
  const f = attendanceHookFixture()
  const options = { scope: 'parent', read: async () => [], update: async change => {
    await (++writes === 1 ? firstWrite.promise : secondWrite.promise)
    return change([])
  } }
  const outbox = f.render(options)
  f.commit()
  await Promise.resolve()
  const first = outbox.enqueue(preparation, 'available')
  const other = { ...preparation, target: { invitationId: 'other-invite' } }
  const second = outbox.enqueue(other, 'unavailable')
  firstWrite.reject(new Error('Synthetic disk failure'))
  await assert.rejects(first, /disk failure/)
  const pending = f.render(options).commands
  assert.equal(pending.length, 1)
  assert.equal(pending[0].preparation.target.invitationId, 'other-invite')
  assert.equal(pending[0].status, 'persisting')
  secondWrite.resolve()
  await second
  f.unmount()
})
test('actual outbox abandoned scope render leaves committed engine able to durably save',async()=>{
 const f=attendanceHookFixture(),storage={commands:[]},a=hookScope('a',storage)
 const committed=f.render(a);f.commit();await Promise.resolve()
 f.render(hookScope('b')); // Deliberately abandon this render without running effects.
 f.render(a);f.commit()
 const result=await committed.enqueue(preparation,'available','Synthetic attendance')
 assert.equal(result.scope,'a');assert.equal(storage.commands.length,1);assert.equal(f.writes.at(-1).scope,'a')
 f.unmount()
})
test('actual outbox A/B/A and unmount reject late storage errors without overwriting new scope',async()=>{
 const f=attendanceHookFixture(),gate=deferred(),a=hookScope('a')
 const old=f.render({...a,update:()=>gate.promise});f.commit()
 const saving=old.enqueue(preparation,'available');const rejected=assert.rejects(saving,/Synthetic old storage failure/)
 f.render(hookScope('b'));f.commit();f.render(hookScope('a'));f.commit()
 await new Promise(resolve=>setImmediate(resolve));const before=f.writes.length
 gate.reject(new Error('Synthetic old storage failure'));await rejected
 assert.equal(f.writes.length,before);assert.equal(f.writes.at(-1).error,'')
 const second=deferred();const active=f.render({...hookScope('a'),update:()=>second.promise});f.commit()
 const pending=active.enqueue({...preparation,target:{invitationId:'second'}},'unavailable');const late=assert.rejects(pending,/Unmounted storage failure/)
 f.unmount();const count=f.writes.length;second.reject(new Error('Unmounted storage failure'));await late;assert.equal(f.writes.length,count)
})
test('actual outbox late durable acceptance and old network callback cannot mutate returned scope',async()=>{
 const f=attendanceHookFixture(),gate=deferred(),old=f.render({...hookScope('a'),update:()=>gate.promise});f.commit()
 const saving=old.enqueue(preparation,'available');const oldNetwork=f.networks[0]
 f.render(hookScope('b'));f.commit();f.render(hookScope('a'));f.commit();await new Promise(resolve=>setImmediate(resolve))
 const count=f.writes.length;oldNetwork({isConnected:true,isInternetReachable:true});gate.resolve([]);await saving;await new Promise(resolve=>setImmediate(resolve))
 assert.equal(f.writes.length,count);assert.equal(f.writes.at(-1).commands.length,0)
 f.unmount()
})

test('actual Coach outbox works without a Parent-only native network listener',async()=>{
 const source=fs.readFileSync(new URL('../apps/mobile-core/src/useAttendanceOutbox.js',import.meta.url),'utf8')
 assert.doesNotMatch(source,/from ['"]@react-native-community\/netinfo['"]/)
 const f=attendanceHookFixture(),storage={commands:[]}
 const api=f.render({...hookScope('coach',storage),subscribeNetwork:undefined});f.commit()
 const result=await api.enqueue(preparation,'available');assert.equal(result.scope,'coach');assert.equal(storage.commands.length,1)
 f.unmount()
})

test('passive attendance cache recovery failure stays quiet until the user acts',async()=>{
 const f=attendanceHookFixture(),api=f.render({...hookScope('quiet-startup'),read:async()=>{throw new Error('Synthetic unreadable cache')}});f.commit()
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(api.error,'')
 assert.equal(f.writes.some(write=>write.error),false)
 f.unmount()
})

test('actual Coach adapter retains failed durable commands and confirms explicit recovery without native additions',async()=>{
 let attempts=0
 const f=attendanceHookFixture(async()=>{if(++attempts===1)throw new Error('Synthetic offline network');return {outcome:'saved',current:{revision:1,status:'available',respondedAt:'2026-10-05T10:00:00Z'}}}),storage={commands:[]}
 const api=f.render({...hookScope('coach',storage),subscribeNetwork:undefined});f.commit()
 await api.enqueue(preparation,'available');await new Promise(resolve=>setImmediate(resolve))
 assert.equal(storage.commands.length,1);assert.equal(storage.commands[0].status,'retryable');assert.equal(storage.commands[0].attempts,1)
 await api.retry();assert.equal(attempts,2);assert.equal(storage.commands.length,1);assert.equal(storage.commands[0].status,'saved')
 f.unmount()
})

test('actual shared outbox refreshes and retires an obsolete invitation without a warning command',async()=>{
 const closed=Object.assign(new Error('This player does not have an active training availability invitation.'),{code:'P0001'})
 const f=attendanceHookFixture(async()=>{throw closed}),storage={commands:[]};let refreshes=0
 const api=f.render({...hookScope('coach-obsolete',storage),subscribeNetwork:undefined,onConfirmed:()=>{refreshes++}});f.commit()
 await api.enqueue({...preparation,route:'coach_player_training'},'available');await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(storage.commands,[]);assert.equal(refreshes,1)
 assert.equal(f.writes.at(-1).commands.length,0);f.unmount()
})

test('actual recovered conflict requests one quiet authoritative refresh and safely reconciles a matching reply',async()=>{
 const f=attendanceHookFixture(),scope='parent-conflict',storage={commands:[{id:'conflict',scope,status:'conflict',targetKey:attendanceTargetKey(preparation),preparation,response:'available',receipt:{current:{revision:'1',status:'available',respondedAt:'2026-10-13T19:00:00Z'}}}]}
 let refreshes=0
 const api=f.render({...hookScope(scope,storage),onConfirmed:()=>{refreshes++}});f.commit()
 await new Promise(resolve=>setImmediate(resolve));assert.equal(refreshes,1)
 await api.reconcile([{...preparation,baseline:storage.commands[0].receipt.current}]);assert.deepEqual(storage.commands,[])
 assert.equal(refreshes,1);f.unmount()
})

test('actual Parent load reconciles only successful current invitation reads',()=>{
 const reconciled=[],requestIdRef={current:1}
 const run=bind(extracted('../apps/parent-mobile/App.js','onSettled'),'onSettled',{
   requestId:1,requestIdRef,reconcileAttendance:items=>{reconciled.push(items);return Promise.resolve()},
   calendarDependencies:['calendar','invitations','matches'],setResources:()=>{},
   liveSettlements:{},preparedItems:{},selectedLink:{id:'child'},prepareParentResourceItems:(_name,items)=>items,
   isParentAccessDenied,shouldClearParentChatOnSettlement,deniedResourceScopesRef:{current:new Set()},cacheScopeKey:'test',
 })
 run('invitations',{status:'fulfilled',value:[{attendancePreparation:preparation}]},{})
 assert.deepEqual(reconciled,[[preparation]])
 run('invitations',{status:'rejected'},{})
 requestIdRef.current=2;run('invitations',{status:'fulfilled',value:[{attendancePreparation:preparation}]},{})
 assert.equal(reconciled.length,1,'Failed reads and late account loads cannot resolve queued conflicts')
})
