import { fingerprint, generateOnce } from './_coach-publication.js'

const limit = 2
const attempts = row => Number.isInteger(row.story?.rewrites) ? row.story.rewrites : 0
const busy = row => row.story?.writingAt > Date.now()-60000
const check = (ok, statusCode=409) => {
  if (!ok) throw Object.assign(new Error('Refresh the social draft.'),{statusCode})
}

function candidate(row) {
  const proposal = row.story.proposal
  return { ...row,status:proposal.status,closing:proposal.closing,edit:null,edit_key:null,
    story:{...proposal.story,rewrites:attempts(row)} }
}

export function clearProposal(story) {
  if (!story) return story
  const clean = {...story}
  delete clean.proposal
  delete clean.writingAt
  return clean
}

// Compare the currently authorised views, including display-name policy and
// corrected player/assist data. Nothing proposed is ever served by Share.
export function reviewView(row,render) {
  const current = render(row)
  const remaining = limit-attempts(row)
  const proposal = row.story?.proposal
  const allowed = current.policy.mode!=='hidden'
  // A previous writer could save an empty marker as a "successful"
  // suggestion even when it missed every comment. Leave the current draft
  // untouched and let the coach request a real replacement straight away.
  const placeholder = proposal?.story?.writer===2 && proposal.story.social==='[match]' && proposal.story.missed
  const alternative = allowed && proposal && !placeholder ? render(candidate(row)) : null
  const valid = alternative && proposal.version===fingerprint([current.text,current.policy,alternative.text])
  return { ...current,
    version:fingerprint([current.version,valid ? alternative.text : null]),
    ...(row.story?.missed && {omitted:true}),
    ...(allowed && {
      remaining:Math.max(0,remaining),
      edited:Boolean(row.edit && row.edit===current.text),
      ...(busy(row) && {writing:true}),
      ...(valid && {suggestion:{text:alternative.text,omitted:Boolean(proposal.story.missed),fallback:proposal.status==='fallback'}}),
    }),
  }
}

export const isRewrite = action => ['regenerate','accept','discard'].includes(action)

// The existing private JSON record holds a single optional alternative. Claim
// each attempt before contacting Terra. Retransmission, inspection and choice
// never spend a second call, even when two phones tap together.
export async function rewriteSocial({row,view,action,render,save,facts,config,submission}) {
  check(view.policy.mode!=='hidden' && !busy(row))
  if (action!=='regenerate') {
    check(view.suggestion)
    const choice = candidate(row)
    const changes = action==='accept' ? {story:choice.story,status:choice.status,closing:choice.closing,edit:null,edit_key:null}
      : {story:clearProposal(row.story)}
    return reviewView(await save(row,changes),render)
  }
  check(!view.suggestion && attempts(row)<limit)
  check(config.key,503)
  const rewrites = attempts(row)+1
  const active = await save(row,{story:{...clearProposal(row.story),rewrites,writingAt:Date.now()}})
  const draft = await generateOnce(facts,config.key,config.send,{...submission,variant:rewrites})
  const story = clearProposal(active.story)
  const alternative = render({...active,...draft,edit:null,edit_key:null})
  const duplicate = alternative.text===view.text
  if (!duplicate) story.proposal = {status:draft.status,story:draft.story,closing:draft.closing??0,
    version:fingerprint([view.text,view.policy,alternative.text])}
  const totals = {}
  for (const field of ['input_tokens','output_tokens','cached_tokens','estimated_usd']) {
    if (Number.isFinite(draft[field])) totals[field]=Number((Number(row[field] || 0)+draft[field]).toFixed(9))
  }
  const updated = await save(active,{story,...totals,model:draft.model})
  return {...reviewView(updated,render),...(duplicate && {unchanged:true})}
}
