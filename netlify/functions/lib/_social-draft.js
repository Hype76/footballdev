// Terra writes only public commentary. The service inserts the verified
// passage of play and resolves names locally under the current club policy.
export function socialInstructions({recognition={},coachComments=[],observations=[]}) {
  const players = Object.keys(recognition).some(tag=>tag.startsWith('[player'))
  const opponent = recognition['[opposition]']
  return [
    'Write the actual words for our grassroots football club’s social post. Warm British English, a coach talking to parents on the touchline. Speak as we and our. Return post and a closing index from 0 to 2 for a separate restricted view.',
    'Use the details in coachComments. Make it sound human. Tell readers what we did with active verbs. Avoid echoing the labels you are given. No stock phrases, filler, performance reviews or lists. Use short, complete sentences.',
    'The app will insert the verified match story, including the score, minutes, scorers, assists and awards. Never repeat those facts, announce a result or write numbers. The score and goals are guidance only, us first. Only write the surrounding commentary, no headings or markers.',
    'Use observations as supporting background only. No names, gender, guesses, invented events, conditions, emotions or praise. No hashtags or emoji.',
    opponent && 'Give credit to [opposition] in a sentence of its own. Preserve the coach’s judgement. Use that exact tag once. The opponent name replaces the tag.',
    players && 'Finish with a personal highlight or special mention in a separate paragraph. Use each supplied player tag exactly once. Give the specific reason in conversational language. Address the player directly if it reads well. No pronouns.',
    !opponent && !players && !coachComments.length && !observations.length && 'There is no commentary to add. Return an empty post string.',
  ].filter(Boolean).join(' ')
}

export function socialFormat({recognition}) {
  const tags = Object.keys(recognition || {}).map(key=>key.slice(1,-1))
  const pattern = "^(?:[a-zA-Z ,.!?'’\\n\\-]" + (tags.length ? '|\\[(?:'+tags.join('|')+')\\]' : '') + ')*$'
  return {
    type: 'json_schema',
    json_schema: { name:'football_social_post', strict:true, schema:{
      type:'object', additionalProperties:false, required:['post','closing'],
      properties:{ post:{ type:'string', pattern }, closing:{ type:'integer', enum:[0,1,2] } },
    } },
  }
}

// Map claims to evidence, not to a list of words the model is allowed to use.
const claims = [
  [/\b(?:rain\w*|wet|soaked|downpour|soggy)\b/,/wet conditions/],
  [/\b(?:wind\w*|gust\w*)\b/,/windy/],
  [/\b(?:mud\w*|boggy|heavy pitch)\b/,/heavy pitch/],
  [/\b(?:fan[s]?|crowd|cheer\w*|parents|supporters|touchline|support from)\b/,/support|atmosphere/],
  [/\b(?:keeper|goalkeep\w*|saves?|between the posts|in goal)\b/,/goalkeeping|work in goal/],
  [/\b(?:defend\w*|defen[cs]e|tackl\w*|blocks?)\b/,/defen/],
  [/\b(?:press(?:ing|ed)?|chas\w*|clos\w* down)\b/,/pressing|recovery|resilience|work rate/],
  [/\b(?:switche?s?|switching|switched|flanks?|width|out wide|wide areas)\b/,/switching|width/],
  [/\b(?:pass(?:es|ed|ing)?|distribution)\b/,/pass|combination|switch|width|behind|back|possession/],
  [/\b(?:possession|dominat\w*|in control)\b/,/possession|midfield/],
  [/\b(?:chances?|opportunities|openings)\b/,/chances|end-to-end/],
  [/\b(?:work rate|worked hard|effort|commitment|determination|spirit|kept going|never gave up)\b/,/work rate|teamwork|resilience|pride|sportsmanship/],
  [/\b(?:training|practi[cs]\w*)\b/,/practice/],
  [/\b(?:pace|tempo|breath\w*|frantic|intensity|non-stop)\b/,/tempo|energetic|speed|end-to-end/],
  [/\b(?:midfield\w*)\b/,/midfield/],
  [/\b(?:bench|substitute\w*|subs)\b/,/substitutes/],
  [/\b(?:debut\w*|first appearance)\b/,/first appearance/],
  [/\b(?:well|great|lovely|best|brilliant|excellent|superb|outstanding|amazing|superior|fantastic|better|stronger|good football)\b/, /brilliant|quality|strong|better|excellent|outstanding|effort|work rate|teamwork|resilience|great|bright|improv|pass|combination|defen|goalkeeping|tempo|support|press|opposition|training|practice|pride|energetic|keeper|tough|demanding|competitive|finish|halves|sportsmanship|play|saves/],
]
const personalPraise = /\b(?:outstanding|superb|stood out|standout|special mention|excellent|brilliant\w*|fantastic|terrific|class|exceptional\w*|impressive|shone|immense|wonderful|great|magnificent|credit|praise|highlight|blinder|take a bow|real shift|tremendous|quality|deserves|top drawer|top class|incredible)\b/i
// Require evidence of the main point even when the writer has otherwise
// produced fluent prose. Personal and opposition claims are checked separately.
const focus = [
  [/high match tempo|energetic play/,/tempo|pace|speed|breath|quick|energy|energetic|frantic|intens|flew|non.stop|slow|lively|fast/],
  [/quality of passing|quick combinations/,/pass|mov\w* (?:it|the ball)|exchang|combin|link|one.two/],
  [/building from the back/,/back|deep|build|built|own half/],
  [/pressing high/,/press|chas|clos\w* down|from the front|off the ball|high up/],
  [/switching|width/,/switch|wide|flank|stretch|wing|side to side|space/],
  [/resilience|work rate|teamwork/,/spirit|team|resilien|hard|work|together|chas|dug|dig|effort|kept|gave|fight|fought|battl|backed|stuck|heads|determination|each other/],
  [/goalkeeping/,/keeper|goal|sav\w*|posts/],
  [/defen/,/defen|back|shape|compact|organis|tackl|block|solid/],
  [/chances went begging/,/sharper|wasteful|missed|make more|take|finish|convert|clinical|chances|openings/],
  [/after the break|contrasting halves/,/break|interval|restart|halves|second half|half.time|improv/],
  [/touchline support/,/thank|support|cheer|sideline|touchline|parents|crowd/],
]
const unverified = /\b(?:scor\w*|goals?|hat.trick|penalt\w*|assist\w*|winner|netted|defeat|victory|beat|beaten|lost|losing|win|winners|draw|points?|conced\w*|equalis\w*|comeback|lead|ahead|behind|clean sheet|minute\w*|half.time|kick.off|shoot.out|troph\w*|champion\w*|award\w*|player of the match|man of the match|breakthrough|first half|second half|full.time|injur\w*|medical|contact|phone|address|school|named|called|coach|manager|referee|red card|yellow card|sent off|free kick|corner|captain|he|his|she|her|son|daughter|boys|girls)\b/i
const generic = /^(?:the result went against us|the score tells? (?:only )?part of the story|a tough day(?: at the office)?|on to the next one|there was plenty to take from the game|plenty to take (?:away )?from (?:this|the game))[.!]?$/i
const start = /^(?:A|An|And|As|After|Against|All|At|Across|Back|Both|Big|Brilliant|But|Credit|Coming|Despite|Even|Every|Everyone|Fair|For|From|Full|Give|Good|Great|Hats|How|Huge|If|In|It|Keeping|Let|Lots|Lovely|Moving|Much|No|On|One|Our|Out|Passing|Plenty|Proud|Pressing|Respect|Seeing|So|Some|Special|Such|Switching|Taking|Thank|Thanks|That|The|Their|There|They|This|Those|Through|Today|We|Well|What|When|With|You|Worth|Building|Finding|Getting|Playing|Right|Time|To|Not|Nothing|Tough|Take|Hard|Strong|Shout|Outstanding|Mention|Watching|First|Once|Making|Winning|Working|Everywhere|Kept|\[)(?:\b|')/

function supported(line,topics,recognition) {
  const mentions = Object.entries(recognition).filter(([tag])=>line.includes(tag))
  const lower = line.toLowerCase()
  for (const [tag,meaning] of mentions) {
    if (tag==='[opposition]') {
      if (!(/\b(?:better|stronger|superior|best|outplayed)\b/.test(lower) && meaning.includes('better') ||
        /\b(?:strong|tough|excellent|credit|impressive|quality|very good|good side)\b/.test(lower) && !meaning.includes('better'))) return false
      if (/\b(?:not|never|weren.t|wasn.t|we (?:were|looked|played) (?:the )?(?:better|stronger|best))\b/.test(lower)) return false
    } else if (!personalPraise.test(line) || /\b(?:poor|bad|awful|weak|terrible|useless|lazy|rubbish|worst|mistakes?|blame|fault|let us down|didn.t|wasn.t|couldn.t|not|disappoint\w*|struggled|unlucky)\b/.test(lower)) return false
  }
  const available = [topics,...mentions.map(([,meaning])=>meaning)].filter(Boolean).join(' ').toLowerCase()
  if (/\b(?:better|stronger|superior|best) (?:team|side)\b/.test(lower) && !line.includes('[opposition]')) return false
  if (claims.some(([claim,evidence])=>claim.test(lower) && !evidence.test(available))) return false
  // Result phrases from older drafts are handled before this check.
  const plain = lower.replaceAll(/\[(?:opposition|player[1-3])\]/g,'').replace(/\b(?:in goal|goalkeeping|goal line|getting in behind|called upon|draw breath|in front of goal)\b/g,'')
  const prose = /improvement after|contrasting halves/.test(available) ? plain.replace(/\b(?:second half|first half|half.time)\b/g,'') : plain
  if (unverified.test(prose) || /\b(?:won|lost|drew)\b/.test(plain.replace(/\bwon (?:it|the ball) back\b/g,''))) return false
  if (/\b(?:helped|could|to) (?:stretched|switched|moved|kept|found|played|worked|created|opened|started|chased|pressed|passed)\b/.test(plain)) return false
  if (/\b(?:both side|had both|joy play|was called|named|came back (?:to|from|after))\b/.test(plain)) return false
  return true
}

export function checkedPost(post,{observations=[],coachComments=[],recognition={},matchPhrases=[]},legacy=false) {
  if (typeof post !== 'string' || post.length>1150) return ''
  const text = post.trim().replace(/\r\n?/g,'\n').replace(/\n+/g,'\n\n')
  if ((!text || text==='[match]') && !coachComments.length && !Object.keys(recognition).length) return '[match]'
  if ((!text || text==='[match]') && !legacy) return ''
  if (text.split('\n\n').length>5 || !new RegExp(socialFormat({recognition}).json_schema.schema.properties.post.pattern).test(text) || text.includes('--')) return ''
  if (Object.keys(recognition).some(tag=>text.split(tag).length!==2)) return ''
  const topics = [...coachComments,...observations].join(' ')
  const lines = text.split('\n\n').filter(p=>p!=='[match]').flatMap(part=>part.split(/(?<=[.!?]) +/))
  if (!lines.length || new Set(lines).size!==lines.length) return ''
  if (!legacy && coachComments.slice(0,2).some(topic=>focus.some(([subject,proof])=>subject.test(topic) && !proof.test(text.toLowerCase())))) return ''
  for (const line of lines) {
    if (line.length<9 || !/[.!]$/.test(line) || !start.test(line) || /[A-Z]/.test(line.slice(1)) || /[,.!?]([,.!?]|$)/.test(line.slice(0,-1))) return ''
    if (legacy) continue
    if (generic.test(line) || /\b(?:outstanding individual performance|warm shout.out|a contribution worth recognising|special shout.out goes out|showing strength in goalkeeping)\b/i.test(line)) return ''
    if (matchPhrases.includes(line.slice(0,-1).toLowerCase())) continue
    if (!supported(line,topics,recognition)) return ''
  }
  return text
}

export function fixtureSignals({ours,theirs,goals,mode,games}) {
  if (mode==='tournament' || games?.some(game=>game.penalties)) return []
  const signals = []
  if (theirs===0) signals.push('we kept a clean sheet')
  if (ours>theirs) signals.push('we earned the win','we took the lead')
  if (ours===theirs) signals.push('we finished level')
  if (theirs>ours) signals.push('the result went against us')
  if (goals.length!==ours+theirs || !goals.every((g,i)=>Number.isSafeInteger(g.minute) && g.minute>=0 && (!i || g.minute>goals[i-1].minute))) return signals
  let difference=0, replies=0
  for (const g of goals) {
    difference+=g.ours?1:-1
    if (g.ours && !difference) replies++
  }
  if (replies) signals.push('we drew level','we came from behind'+(replies===2?' twice':''))
  if (ours>theirs && replies) signals.push('we turned the game around')
  return signals
}
