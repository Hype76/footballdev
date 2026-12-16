// Only a server-enrolled account on the beta screen can supply a sample.
// The private response never includes someone else's test data. Never log
// comments, replies, database errors or authorization headers here.
export async function serveSocialTest(db,user,input,config,serve,kind) {
  const writing=input.action==='generate' || input.action==='regenerate'
  const actor=kind==='fixture' ? user.id : user.authUserId
  if (!actor || input.testPreview!==true || !['inspect','generate','regenerate','edit','accept','discard','privacy','rule','closing'].includes(input.action)) {
    return serve(db,user,input,config)
  }
  let until
  try {
    const {data,error}=await db.from('coach_social_test_windows').select('expires_at')
      .eq('tester_id',actor).gt('expires_at',new Date().toISOString()).maybeSingle()
    if (!error && Date.parse(data?.expires_at)>Date.now()) until=data.expires_at
  } catch { /* A missing enrolment never blocks the normal report. */ }
  if (!until) return serve(db,user,input,config)
  const notified=writing && input.testUntil===until
  const traceData={}
  const trace=notified ? {
    request(value) { traceData.model_request=value },
    answer(value,reason) {
      traceData.model_reply=typeof value==='string' ? value : null
      traceData.finish_reason=typeof reason==='string' ? reason : null
    },
  } : undefined
  const view=await serve(db,user,input,{...config,trace})
  if (Date.now()>=Date.parse(until) || view.policy?.mode==='hidden') return view
  const result={...view,testUntil:until}
  // Keep a flagged sample when filtering prevented a model call. No synthetic reply.
  if (notified && view.commentIssue && view.captureAllowed) {
    traceData.model_request={skipped:'no_safe_observation'}
  }
  delete result.captureAllowed
  if (!traceData.model_request) return result
  const shown=view.commentIssue ? {text:view.commentIssue} : input.action==='regenerate' && !view.unchanged ? view.suggestion : view
  if (!shown?.text || (!view.policy && !view.captureAllowed)) return result
  try {
    const {error}=await db.from('coach_social_test_samples').insert({
      tester_id:actor,expires_at:until,kind,action:input.action,comments:input.comments ?? '',...traceData,
      shown_draft:shown.text,outcome:view.unchanged || view.commentIssue?'unchanged':(shown.fallback || view.status==='fallback' && shown===view)?'fallback':'ready',
    })
    if (error) result.testSaveFailed=true
    else result.testSaved=true
  } catch { result.testSaveFailed=true }
  return result
}

export async function purgeSocialTests(db,now) {
  const {error,count}=await db.from('coach_social_test_windows').delete({count:'exact'}).lte('expires_at',now)
  if (error) throw new Error('Could not remove expired social test windows.')
  return count || 0
}
