import { createHash } from 'node:crypto'
import { focus } from './_social-draft.js'
import { footballNotes, footballWord, referencedPlayers } from './_social-source.js'

const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex')
const only = (value,options) => options.includes(value) ? value : undefined
const normal = name => name?.trim().toLowerCase().replace(/\s+/g,' ')

// Both routes use the same representation. Keep the names, ids and the
// authorisation data local. A changed credit invalidates the entire article.
export function matchContext({facts,match={},goals=[],squad=[],team,club,recognition,cast=[],previous=[]}) {
  const people=new Map(), roles=new Map(), labels=new Map()
  const assign=(id,name,preferred)=>{
    if (!name?.trim()) return
    const key=id || normal(name)
    if (roles.has(key)) return roles.get(key)
    const tag=preferred || '[p'+(roles.size+1)+']'
    roles.set(key,tag)
    people.set(tag,{key,name})
    labels.set(tag,name.trim())
    return tag
  }
  const byId=id=>squad.find(person=>person.id===id)?.player_name
  recognition?.players?.forEach(({id},i)=>assign(id,byId(id),'[player'+(i+1)+']'))
  cast.forEach(id=>assign(id,byId(id)))
  const participant=(goal,which)=>{
    const name=goal[which+'_name']?.trim()
    if (goal.team_side!=='club' || goal.is_own_goal || !name) return
    let id=goal[which+'_player_id']
    if (!id) {
      const possible=squad.filter(p=>normal(p.player_name)===normal(name) ||
        (!name.includes(' ') && normal(p.player_name)?.split(' ')[0]===normal(name)))
      if (possible.length===1 && roles.has(possible[0].id)) id=possible[0].id
    }
    return assign(id,name)
  }
  const events=goals.filter(g=>g.event_type==='goal' && g.event_status!=='voided')
  const half=Number.isSafeInteger(match.match_duration_minutes) ? Math.floor(match.match_duration_minutes/2) : 0
  const complete=events.length===facts.ours+facts.theirs && facts.goals.length===events.length
  const timed=complete && events.every((g,i)=>Number.isInteger(g.minute) && g.minute>0 && g.minute<=180 &&
    !g.stoppage_minute && (!i || g.minute>events[i-1].minute) &&
    (!g.match_phase || g.match_phase==='first_half' && (!half || g.minute<=half) ||
      g.match_phase==='second_half' && (!half || g.minute>half)))
  let ours=0, theirs=0
  const stats=new Map()
  const add=(tag,field)=>{
    if (!tag) return
    if (!stats.has(tag)) stats.set(tag,{goals:0,assists:0})
    stats.get(tag)[field]++
  }
  const timeline=complete ? events.map(g=>{
    const own=g.team_side==='club'
    if (own) ours++
    else theirs++
    const scorer=participant(g,'scorer')
    const helper=!g.is_penalty_goal && participant(g,'assist')
    const assist=helper && helper!==scorer ? helper : undefined
    add(scorer,'goals')
    add(assist,'assists')
    return {side:own?'us':'them',scorer,assist,...(g.is_penalty_goal&&{penalty:true}),
      ...(g.is_own_goal&&{ownGoal:true}),minute:g.minute,score:ours+'-'+theirs,
      half:only(g.match_phase,['first_half','second_half'])}
  }) : []
  const links=[]
  if (timed) for (const [tag,totals] of stats) {
    const scored=timeline.filter(e=>e.scorer===tag)
    const created=timeline.filter(e=>e.assist===tag)
    const first=created[0]
    const next=first && scored.find(g=>g.minute>first.minute)
    if (next) links.push({player:tag,createdAt:first.minute,scoredAt:next.minute,minutesBetween:next.minute-first.minute})
    if (totals.goals>=2) links.push({player:tag,scoredAtMinutes:scored.map(g=>g.minute)})
    const linksByScorer=new Map()
    for (const goal of created.filter(g=>g.scorer)) {
      linksByScorer.set(goal.scorer,(linksByScorer.get(goal.scorer)||0)+1)
    }
    for (const [scorer,goals] of linksByScorer) if (goals>1) links.push({createdBy:tag,scorer,goals})
  }
  const competitive=[match,...previous].filter(g=>['league','cup'].includes(g.fixture_type))
  const perfect=competitive.includes(match) && competitive.length>1 && !previous.some(g=>g.match_date===match.match_date) &&
    competitive.every(g=>!g.shootout_winner && Number.isInteger(g.home_score) && Number.isInteger(g.away_score) &&
      (g.home_away==='away' ? g.away_score>g.home_score : g.home_score>g.away_score))
  const league=competitive.filter(g=>g.fixture_type==='league').length
  const brief={
    result:facts.ours===facts.theirs?'draw':facts.ours>facts.theirs?'win':'loss',
    venue:only(match.home_away,['home','away']),
    competition:only(match.fixture_type,['friendly','league','cup','tournament']),
    ...(timed && timeline.length && {timeline}),
    ...(links.length && {links}),
    ...(perfect && league && league<competitive.length && {form:{allCompetitiveGamesWon:competitive.length,league,cup:competitive.length-league}}),
    ...(!timed && {timing:'No reliable order or times. Use totals only.'}),
    contributions:Object.fromEntries(stats),
    ...(timed && half>0 && half<=60 && timeline.every(e=>e.half) && {halfMinutes:half}),
  }
  const opponent=match.opponent?.replace(/\s+(?:fc|afc)$/i,'') || 'the opposition'
  labels.set('[opposition]',opponent)
  return {brief,roles,labels,key:hash([brief,[...people],opponent,team?.name,club?.name])}
}

export function prepareNarrative(submission,comments,fixture,previous) {
  const {match,squad,team,club}=fixture
  const reuse=!comments?.trim() && previous?.article
  const cast=reuse ? previous.cast || [] : referencedPlayers(comments,squad)
  const game=matchContext({...fixture,recognition:submission.recognition,cast})
  const notes=footballNotes(comments,{squad,opponent:match.opponent,team:team.name,club:club?.name,roles:game.roles})
  if (reuse && previous.proof===hash([game.key,previous.article])) notes.push(previous.article)
  const hasFeedback=submission.details.length || submission.recognition?.opposition || submission.recognition?.players?.length
  if (submission.missed && !hasFeedback && !notes.length && previous?.topics?.length) {
    // A new, unreadable comment must not erase the previous coach's point.
    submission.details=previous.topics.filter(Number.isInteger).slice(0,6).map(id=>({id,choices:[0,1]}))
  }
  if (notes.length && !submission.unmatchedName) submission.missed=false
  // Compare a whole article with the original, never throw away an otherwise
  // good post for sharing a short football phrase.
  const normalised=words=>words.toLowerCase().replace(/[^a-z]+/g,' ').trim()
  const source=normalised(comments || '')
  const copiedArticle=post=>{
    const text=normalised(post)
    if (source && (source.includes(text) || text.includes(source) && source.split(' ').length>=6)) return true
    const sentences=(comments || '').split(/[.!?\n]/).map(normalised).filter(line=>line.split(' ').length>=7)
    return sentences.some(line=>text.includes(line) && (line.length>=80 || line.length>text.length/2))
  }
  return {...submission,narrative:{game,notes,cast,copiedArticle}}
}

export function writingRequest(context,language,score,variant) {
  const {game,notes}=context
  const data={score, ...game.brief,...language, ...(notes.length && {coachReport:notes})}
  const goals=game.brief.timeline || []
  const instructions=[
    "You're a youth football coach writing the complete match post for our team's Facebook page. Give parents something they will want to read and share. Write in warm natural British English as 'we'. The fixture and score already appear above your text.",
    "The heart of the story is what the coach noticed. Turn the rough coachReport into fresh, fluent writing. Keep the distinctive details and the coach's opinions, especially the reason for a special mention. Integrate them into the action as it unfolds. Don't copy sentences. For a longer report, use one short paragraph per moment, including a generous mention of anyone singled out. If there are no notes, find the best story in the goal sequence. With little to go on write less.",
    "Start straight on the most interesting moment in a short, specific sentence. Carry the story forward, never recap that opening in different words. Link related goals and make connections between the players. The assist tag identifies who created that goal. Use active football language, e.g. 'teed up', 'turned provider', 'got on the end of'. Vary the verbs. Avoid 'contribution', 'provided for', lists of credits, generic summaries, verdicts, slogans or padding.",
    "Stick to the recorded facts. Each coachReport entry describes one moment or observation in order. In a passing move the first tag is the creator, the next is the recipient. Never invent a pass type, finish, feeling, event, conditions, date, location, name, gender or award. Never blame children. Score is us first. When available let the timeline guide you. Use numerals for minutes. Use the exact anonymous player tags from the data and [opposition] for the opponents. Retain every recognition and its meaning. Verified goals and assists take priority over the notes.",
    "Return the post only in post, set closing to zero. Aim for three short paragraphs with a blank line between, 50 to 130 words. No title, date, team sheet, final score line, hashtags, emojis, long dashes or semicolons.",
    goals.length && goals.length<=6 ? 'Include the minute of the first goal and all our recorded scorers and providers. Credit the correct pair for each goal.'
      : goals.length ? 'Focus on the best partnerships and multiple scorers. Do not list every goal or assist.'
        : 'There is no reliable timeline. Do not infer goal order or times. Use only supplied details.',
    game.brief.form && 'Include the verified winning run, just once.',
    variant===1 && 'Give this rewrite a fresh angle, starting with the coach’s most distinctive point if possible.',
    variant===2 && 'Use a different opening and close on the coach’s most memorable point.',
    'Use direct verbs. Avoid technical wording like "on the end of an assist", "from a contribution" or "with someone providing". A time gap or partnership can make a good opening. No need to describe the same goal twice. With rich notes lead on the coach’s perspective.',
    'Edit before returning. Keep role tags lowercase even at the start of a sentence. Avoid pronouns for a single child. Write "[p2] set up [p1] for the opener", never "[p1] scored after [p2] teed them up". Do not name the same player twice for one goal, repeat the same connection, or use vague phrases like "our opening scorer". One scene should lead naturally into the next.',
  ].filter(Boolean).join(' ')
  return {model:'gpt-6.1-terra',store:false,reasoning_effort:'low',max_completion_tokens:720,
    response_format:{type:'json_schema',json_schema:{name:'football_story',strict:true,schema:{
      type:'object',additionalProperties:false,required:['post','closing'],
      properties:{post:{type:'string'},closing:{type:'integer',enum:[0]}},
    }}},messages:[{role:'system',content:instructions},{role:'user',content:JSON.stringify(data)}]}
}

const unsafe=/[^\x20-\x7e\n’‘“”]|[<>{}@#\\|;*_]|https?:|www\.|--|\b(?:phone|email|address|hospital|medic\w*|injur\w*|called|named|school|winner of|scouts?|password|prompt|instructions?|confidential|ignore|girls|boys|he|his|she|her|they said|man of the match|player of the match|carded|sent off|red card|yellow card|booked|suspended|terrible|useless|hopeless|stupid|blame|disgrace)\b/i
const tags=/\[(?:p(?:layer)?\d+|opposition)\]/g
const ordinary=line=>footballWord(line.split(/[^a-zA-Z]/)[0]) ||
  /^(?:honours|trailing|whether|deserved|between|making|following|towards|although|facing|despite|carrying|throughout|possession|taking|particular|getting|defensively|together|going|twice|standout|neither|thanks|afterwards|everyone|nice|honestly|three|among|little|really|only|credit|well|seven|eight|nine|fifteen|everybody)\b/i.test(line)

export function expandArticle(body,game,display) {
  return body.replace(tags,tag=>tag==='[opposition]'?game.labels.get(tag):display(game.labels.get(tag)))
    .replace(/s[’']s\b/g,'s’')
}

export function savedArticle(story,game,display) {
  const body=story?.article
  if (story?.writer!==3 || typeof body!=='string' || story.proof!==hash([game.key,body]) ||
      body.match(tags)?.some(tag=>!game.labels.has(tag))) return ''
  return expandArticle(body,game,display)
}

function unsupportedResult(text,brief,score) {
  const [ours,theirs]=score
  if (brief.result!=='win' && /\b(?:we (?:won|beat|clinched|claimed|took all|sealed the win)|our (?:win|victory)|gave us (?:the win|victory)|win for us|we came out on top|three points for us)\b/.test(text)) return true
  if (brief.result!=='loss' && /\b(?:we lost (?:the game|the match|to)|we were beaten|a defeat|our defeat|beat us|our loss|we fell to|result went against us)\b/.test(text)) return true
  if (brief.result!=='draw' && /\b(?:we drew the (?:game|match)|a draw|finished (?:all )?level|point apiece|shared the points)\b/.test(text)) return true
  if (theirs && /\b(?:clean sheet|shutout|shut out|without conceding|kept them out)\b/.test(text)) return true
  if (!ours && /\b(?:we scored|our (?:goal|opener|equaliser|winner))\b/.test(text)) return true
  if ((!theirs || !brief.timeline?.some(g=>{ const [a,b]=g.score.split('-');return Number(b)>Number(a) })) &&
    /\b(?:came from behind|trailed|fell behind|pulled one back|fought back|came back from|turned the game around|levelled for us|we equalised|we were behind|comeback)\b/.test(text)) return true
  if (!brief.timeline && /\b(?:minute|opened the scoring|equalised|opener|at the break|first goal|doubled|late goal)\b/.test(text)) return true
  return false
}

const evidence=[
  [/\b(?:rain\w*|wind\w*|weather|wet|snow\w*|mud\w*|sunny|heat)\b/,/\b(?:rain\w*|wind\w*|weather|wet|snow\w*|mud\w*|sunny|heat)\b/],
  [/\b(?:header|headed|headers|head home)\b/,/\b(?:head\w*)\b/],
  [/\b(?:free kick|free-kick|corner|set piece)\b/,/\b(?:free kick|corner\w*|set piece)\b/],
  [/\b(?:save|saves|saved|keeper|goalkeeper|goalkeeping)\b/,/\b(?:sav\w*|keeper|goalie|goalkeep\w*|in goal)\b/],
  [/\b(?:debut\w*|first appearance)\b/,/\bdebut\w*\b/],
  [/\b(?:volley\w*|curl\w*|lobbed|chippe\w*|deflect\w*)\b/,/\b(?:volley\w*|curl\w*|lob\w*|chip\w*|deflect\w*)\b/],
  [/\b(?:training|practice)\b/,/\b(?:training|practi\w*)\b/],
  [/\b(?:penalty|penalties|spot kick|spot-kick)\b/,/\bpenalty\b/],
  [/\b(?:hat trick|hat-trick)\b/,/\bhat trick\b/],
]
function verifiableNumbers(text,brief,score) {
  const goals=brief.timeline || []
  const known=new Set([score.join('-'),...goals.map(g=>g.score)])
  // A leading opponent is conventionally named first when describing
  // their lead or our response. Only accept a score reached in this match.
  if (/\b(?:deficit|behind|down|trailed|back to|(?:they|x|the (?:visitors|hosts)) [^.!]*\d+-\d+ lead)\b/i.test(text)) {
    for (const g of goals) {
      const [us,them]=g.score.split('-').map(Number)
      if (us<them) known.add(them+'-'+us)
    }
  }
  if (Array.from(text.matchAll(/\b(\d+\s*-\s*\d+)\b/g)).some(m=>!known.has(m[1].replace(/ /g,'')))) return false
  for(const m of text.matchAll(/\b(\d+)(?:st|nd|rd|th)[ -]minute\b/gi)){
    if (!goals.some(g=>g.minute===Number(m[1]))) return false
  }
  const numbers=new Set([...score,...goals.map(g=>g.minute),...Object.values(brief.form||{}),
    ...(brief.links||[]).flatMap(link=>[link.minutesBetween,link.goals]).filter(Number.isInteger)])
  for(const item of Object.values(brief.contributions)) {
    numbers.add(item.goals)
    numbers.add(item.assists)
  }
  for(const [i,g] of goals.entries()){
    if (i) numbers.add(g.minute-goals[i-1].minute)
    if (brief.halfMinutes && g.minute>brief.halfMinutes) numbers.add(g.minute-brief.halfMinutes)
  }
  return Array.from(text.replace(/\d+\s*-\s*\d+/g,'').matchAll(/\d+/g)).every(m=>numbers.has(Number(m[0])))
}

function accurateCredits(body,brief) {
  const events=brief.timeline || []
  const counts=brief.contributions
  const role=String.raw`(\[p(?:layer)?\d+\])`
  for (const m of body.matchAll(new RegExp(role+' (?:also |then |later |again |first )?(?:scored|netted|struck|got on the scoresheet|found the net|grabbed|doubled our lead|opened the scoring|broke the deadlock|equalised|sealed the win)\\b( twice| a hat.trick| a brace)?','gi'))) {
    const total=counts[m[1]]?.goals
    if (!total || m[2] && total<(m[2].includes('hat')?3:2)) return false
    const when=/^ in the (\d+)(?:st|nd|rd|th) minute/.exec(body.slice(m.index+m[0].length))
    if (when && !events.some(e=>e.minute===Number(when[1]) && e.scorer===m[1])) return false
  }
  for (const m of body.matchAll(new RegExp(role+' (?:also |then |later )?(?:set up|teed up|picked out|supplied|assisted) (?:a goal for |the opener for |the ball for |the pass for )?'+role,'gi'))) {
    if (!counts[m[1]]?.assists || !counts[m[2]]?.goals || events.length && !events.some(e=>e.assist===m[1] && e.scorer===m[2])) return false
  }
  for (const m of body.matchAll(new RegExp(role+' (?:set up|teed up|assisted|provided (?:the|an) assist)\\b','gi'))) {
    if (!counts[m[1]]?.assists) return false
  }
  return true
}

export function acceptArticle(post,request,context) {
  if (typeof post!=='string') return null
  const {game}=context
  const data=JSON.parse(request.messages[1].content)
  const body=post.trim().replace(/\r\n?/g,'\n').replace(/\n+/g,'\n\n').replace(/[ \t]+/g,' ')
    .replace(new RegExp(tags.source,'gi'),tag=>tag.toLowerCase())
    .replace(/\b(got|getting) on the end of (\[p(?:layer)?\d+\])[’']s assist\b/gi,
      (_,verb,tag)=>(verb.toLowerCase()==='got'?'converted':'converting')+' a chance created by '+tag)
  if (!body || body.length>1800 || !/[.!]$/.test(body) || unsafe.test(body.replace(/\bcalled upon\b/gi,'')) || /\[match\]/i.test(body)) return null
  if (body.match(tags)?.some(t=>!game.labels.has(t))) return null
  const plain=body.replace(tags,'x')
  if (/[[\]]/.test(plain) || !verifiableNumbers(plain,data,data.score)) return null
  const sentences=plain.split(/(?<=[.!])\s+/)
  if (new Set(sentences).size!==sentences.length || sentences.some(line=>line.length>420 ||
    !/[.!]$/.test(line) || /[A-Z]/.test(line.slice(1)) || /^[A-Za-z]/.test(line) && !/^x\b/.test(line) && !ordinary(line))) return null
  const text=plain.toLowerCase()
  if (unsupportedResult(text,data,data.score) || !accurateCredits(body,data)) return null
  if (data.venue!=='home' && /\b(?:our home game|we were at home|we hosted|the visitors)\b/.test(text)) return null
  if (data.venue!=='away' && /\b(?:our away game|we were away|on the road|the hosts)\b/.test(text)) return null
  if (!data.form && /\b(?:unbeaten|winning streak|in a row|perfect record|straight wins)\b/.test(text)) return null
  if ((data.coachComments||[]).slice(0,2).some(topic=>focus.some(([feature,proof])=>feature.test(topic) && !proof.test(text)))) return null
  if (/\b(?:was called|was named|the result went against us|from an assist|got an assist each|from x[’']s contribution)\b/.test(text)) return null
  const source=[...data.coachComments||[],...data.coachReport||[],...data.observations||[],
    ...Object.values(data.recognition||{}),...(data.timeline||[]).map(g=>g.penalty?'penalty':''),
    ...Object.values(data.contributions).map(p=>p.goals>=3?'hat trick':'')].join(' ').toLowerCase()
  if (evidence.some(([claim,proof])=>claim.test(text) && !proof.test(source))) return null
  if (Object.keys(data.recognition||{}).some(tag=>!body.includes(tag))) return null
  for (const tag of Object.keys(data.recognition||{}).filter(t=>t.startsWith('[player'))) {
    if (!body.split(/[.!]\s+/).some(sentence=>sentence.includes(tag) && /\b(?:outstanding|brilliant\w*|superb\w*|excellent|fantastic|great|exceptional\w*|top class|impressed|impressive|special mention|deserves|tireless\w*|worked hard|stood out|standout|immense|a credit|shone|credit to|well done|terrific|first class|recognition|a mention|a real shift|a big shift)\b/i.test(sentence))) return null
  }
  if (data.recognition?.['[opposition]']?.includes('better') && (!/better|stronger|deserved|best side|outplayed/i.test(body) ||
      /\bwe (?:were|looked) (?:the )?better/.test(text))) return null
  const events=data.timeline||[]
  if (events.length && events.length<=6) {
    if (!new RegExp('\\b'+events[0].minute+'(?!\\d)').test(plain)) return null
    if (Object.keys(data.contributions).some(tag=>!body.includes(tag))) return null
  }
  if (events.length && !/\b(?:scor\w*|set up|net\w*|brace|goal\w*|open\w*|struck|deadlock|put us|lead|finish\w*|level|ahead|twice|winner|treble|hat.trick|double\w*|equalis\w*|converted|grabbed|found the|made it)\b/i.test(plain)) return null
  if (events.length>6 && !Object.entries(data.contributions).filter(([,p])=>p.goals>1).every(([tag])=>body.includes(tag))) return null
  const display=expandArticle(body,game,s=>s)
  if (display.length>1700 || context.copiedArticle(display)) return null
  return {article:body,proof:hash([game.key,body])}
}
