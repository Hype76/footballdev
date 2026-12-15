// Terra writes only public commentary. The service inserts the verified
// passage of play and resolves names locally under the current club policy.
export function socialInstructions({recognition={},coachComments=[],observations=[]}) {
  const players = Object.keys(recognition).some(tag=>tag.startsWith('[player'))
  const opponent = recognition['[opposition]']
  return [
    'Write the actual words for our grassroots football club’s social post. Warm British English, a coach talking to parents on the touchline. Speak as we and our. Return post and a closing index from 0 to 2 for a separate restricted view.',
    'Keep it human. Rephrase what stood out in short, complete sentences. Use active verbs. No stock phrases or lists.',
    coachComments.length ? 'Lead with the football described by coachComments. Cover the main points together in one short paragraph.' :
      'There are no comments about how our team played. Add no general reflections about us.',
    'The app will insert the verified match story, including the score, minutes, scorers, assists and awards. Never repeat those facts, announce a result or write numbers. The score and goals are guidance only, us first. Only write the surrounding commentary, no headings or markers.',
    'Only team observations and coachComments concern us. Never invent a performance, result, event or feeling. No names, gender, hashtags or emoji.',
    observations.length && 'Use observations as supporting background only.',
    (opponent || players) && 'Recognition is essential. Give each recognition tag a single sentence, with its exact tag and the reason in that same sentence. Separate these sentences with a blank line. Do not add anything else.',
    opponent && 'Give credit to [opposition] in a sentence of its own. Preserve the coach’s judgement. Use that exact tag once. The opponent name replaces the tag.',
    players && 'Finish with the player. Make that player the subject of a short sentence, then say what stood out. Keep it direct and warm.',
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

// The provider gets no vocabulary or prewritten match phrases. On return,
// accept neutral language and football terms grounded in a supplied point.
// Unknown entities (including lowercase names) and new events fail closed.
// This is also checked when reading saved social text back.
const words = text => text.toLowerCase().replace(/[’']/g,'').match(/[a-z]+/g) || []
const neutral = new Set(words([
  'a an the we our us ourselves you your they them themselves their this that these those it its there here as and or so but too even yet also just each every both all any other one another',
  'of for to by from with at on out in up down off over through against into across around between than about when while then after before what where how who which why whatever whenever',
  'be am can did does do doing done had have has having was were is are being been could would should will weve theres thats didnt wasnt couldnt never really quite very plenty some more most little much such once again enough particularly especially still always throughout together onwards',
  'football match game side sides team squad group players everyone player pitch ball play played playing work worked working made make making keep keeps kept keeping came come going went put gave give giving got get getting taking took take looked looking felt see seeing saw find finding found showed showing brought needed helped wanted',
  'same today day time moment moments way part bit right left back stand stood stands standing real difference during whole start started starting finish end whistle beginning last early response us front',
].join(' ')))
const terms = [
  [/quality|strong|better|excellent|outstanding|brilliant|work rate|teamwork|resilience|great|bright|improv|pass|combination|defen|goalkeeping|tempo|support|press|opposition|practice|pride|energetic|demanding|competitive|finish|halves|sportsmanship|play|saves|first appearance|work in goal/,
    'good well great fine nice fantastic superb lovely excellent quality class first sharp outstanding wonderful terrific impressive brilliant brilliantly standout display performance performances effort highlight highlights stood shine shone showed watch watching pleasure best special praise credit deserve deserved deserves important worth mention clear clearly strength strong hard big'],
  [/better side|strong opponents/, 'opponents opposition better stronger superior tough facing faced fair respect full credit deserved quality outplayed'],
  [/this player|excellent work|excellent passing|excellent defending|exceptional work rate/, 'amazing amazingly exceptional exceptionally blinder tremendous immense magnificent incredible incredibly thank thanks shout mention mentions goes bow individual personal huge hats recognition contribution congratulate congratulations really impressed deserves deserved difference pick standout top notch tireless example'],
  [/high match tempo|energetic|speed on the break|end-to-end/, 'tempo high pace frantic non stop quick quickly energy energetic intensity fast breath catch barely hardly draw flew brisk lively relentless speed moved moving let slowed slow never pause paused room spare start instant cracking action'],
  [/end-to-end|chances|behind/, 'ends attack attacks attacking chance chances spaces space openings opportunities breaking created create creating kept looking dangerous threat'],
  [/chances went begging/, 'missed take sharper clinical finish finishing convert front better openings'],
  [/pressing|quick ball recovery|work rate|resilience|second balls/, 'pressed press pressing chasing chased chase high higher loose close closed closing hurry rushed quickly quick regain regained winning second balls front forwards gave minutes opposition'],
  [/passing|combinations|switching|width|from the back|getting in behind|possession|movement off the ball|practice/, 'passes passed pass passing distribution moves move moving moved deep build built building short quick sharp quickly beautifully linked linking link exchanged exchanges combinations forward space spaces opened open created carried picked tight wide movement options attack attacks own half runs found spread'],
  [/switching|width/, 'switch switched switches switching flanks wing wings wide width areas stretch stretched side other change point'],
  [/movement off the ball/, 'runs running clever space options created offer create'],
  [/possession|midfield|settle/, 'patient patience composure time possession rhythm control controlled settled settle calm spell spells while took taking feet dictated'],
  [/goalkeeping|work in goal/, 'keeper goalkeeper keepers goalkeeping saves save saved saving stops stop important posts sharp called upon busy hands safe crucial vital'],
  [/defen|compact/, 'defender defenders defending defend defended defence shape organisation organised solid compact tight tackles tackle tackling blocks block line protected held back unit'],
  [/midfield/, 'middle midfield midfielders park battled ran controlled central'],
  [/speed on the break/, 'break counter attack attacked broke pace fast speed'],
  [/set pieces/, 'set pieces piece dead threat dangerous deliveries'],
  [/composure in front/, 'composure finishing finish finished sharp clinical took chances calm'],
  [/teamwork|work rate|resilience|pride|sportsmanship/, 'worked together team teamwork back backed battling battled dug dig deep sticking stuck fighting fight fought spirit character hard hardest efforts commitment effort resilience heads kept determination rate shift run ran everything tough proud pride supported persistence tried pushed pushing never support others patience'],
  [/bright start|settle|after the break|contrasting halves|closing stages|finish|after the interval|after the restart/, 'first second half halves break interval restart rhythm began begin started bright brighter brightly lifted picked improved improvement better stronger late finished finishing closing final stages soon grew different looked settled settle slow push pushing'],
  [/practice/, 'practice training practised practises work week ground clear paid came skills sessions'],
  [/substitutes/, 'bench changes subs substitutes difference impact coming came lift'],
  [/appearance/, 'debut shirt appearance debutants first time pulling'],
  [/older/, 'older opposition opponents challenge'],
  [/conditions|heavy pitch/, 'conditions weather made challenge challenging tricky difficult tough test'],
  [/wet conditions/, 'rain wet soaked downpour raining soggy rainy'],
  [/windy/, 'wind windy gusts breeze'],
  [/heavy pitch/, 'heavy mud muddy boggy'],
  [/support|atmosphere/, 'fans parents supporters crowd touchline support supporting cheering cheered atmosphere thank thanks loud voices noise lovely travelled'],
  [/sportsmanship/, 'fair sportsmanship respect spirit'],
  [/demanding|competitive/, 'hard tough demanding challenge test competitive challenging close tight'],
].map(([evidence,text])=>[evidence,words(text)])

function grounded(line,evidence) {
  const known = new Set(neutral)
  for (const [topic,allowed] of terms) if (topic.test(evidence)) {
    for (const term of allowed) known.add(term)
  }
  const roles=line.replace(/\[(?:player[1-3]|opposition)\]/g,'')
  const plain = /goalkeeping|work in goal/.test(evidence) ? roles.replace(/\bin goal\b/g,'') : roles
  if (/\b(?:on top|got the better of|job done|had the better of|took it|came away with|got the result|out in front|more than enough|came out ahead)\b/i.test(plain)) return false
  if (/\b(?:saw|watched|seeing|watching) (?!us |our |the |how |them )\w+ (?:play|come|make|do|give|take|show|put|work)\b/i.test(plain)) return false
  return words(plain).every(word=>known.has(word))
}
const personalPraise = /\b(?:outstanding|superb|stood out|standout|special mention|excellent|brilliant\w*|fantastic|terrific|class|exceptional\w*|impressive|shone|immense|wonderful|great|magnificent|credit|praise|highlight|blinder|take a bow|real shift|tremendous|quality|deserves|top drawer|top class|incredible)\b/i
// Require evidence of the main point even when the writer has otherwise
// produced fluent prose. Personal and opposition claims are checked separately.
export const focus = [
  [/high match tempo|energetic play/,/tempo|pace|speed|breath|quick|energy|energetic|frantic|intens|flew|non.stop|slow|lively|fast/],
  [/quality of passing|quick combinations/,/pass|mov\w* (?:it|the ball)|exchang|combin|link|one.two/],
  [/building from the back/,/back|deep|build|built|own half/],
  [/pressing high/,/press|chas|clos\w* down|from the front|off the ball|high up/],
  [/switching|width/,/switch|wide|width|flank|stretch|wing|side to side|space/],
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
  // A statement about us is never evidence about our opponents or a
  // specific player. Do not infer who an unqualified pronoun refers to.
  const opposition = line.includes('[opposition]')
  if (/\b(?:they|their|theirs|themselves|opponents?|opposing|visitors|hosts|other (?:team|side)|both (?:sides|teams)|either (?:side|team))\b/.test(lower)) return false
  if (/\bopposition\b/.test(lower.replace('[opposition]',''))) return false
  if (!mentions.length && /\b(?:a|one|our|the|this|that) player\b|\b(?:them|you) (?:play\w*|were|had|show\w*|put|gave|stood|did|work\w*)\b/.test(lower)) return false
  if (opposition && (mentions.length!==1 || /\b(?:our (?:side|team|players)|we (?!faced|came up against|(?:have to )?give credit to \[opposition\])|against \[opposition\])/.test(lower))) return false
  if (mentions.length && !opposition && (/\b(?:we|our (?:side|team|players))\b/.test(lower) || new Set(mentions.map(([,meaning])=>meaning)).size>1)) return false
  for (const [tag,meaning] of mentions) {
    if (tag==='[opposition]') {
      if (!(/\b(?:better|stronger|superior|best|outplayed)\b/.test(lower) && meaning.includes('better') ||
        /\b(?:strong|tough|excellent|credit|impressive|quality|very good|good side)\b/.test(lower) && !meaning.includes('better'))) return false
      if (/\b(?:not|never|weren.t|wasn.t|we (?:were|looked|played) (?:the )?(?:better|stronger|best))\b/.test(lower)) return false
    } else if (!personalPraise.test(line) || /\b(?:poor|bad|awful|weak|terrible|useless|lazy|rubbish|worst|mistakes?|blame|fault|let us down|didn.t|wasn.t|couldn.t|not|disappoint\w*|struggled|unlucky)\b/.test(lower)) return false
  }
  const available = (mentions.length ? mentions.map(([,meaning])=>meaning).join(' ') : topics).toLowerCase()
  if (!available) return false
  if (/\b(?:better|stronger|superior|best) (?:team|side)\b/.test(lower) && !line.includes('[opposition]')) return false
  if (!grounded(lower,available)) return false
  // Result phrases from older drafts are handled before this check.
  const plain = lower.replaceAll(/\[(?:opposition|player[1-3])\]/g,'').replace(/\b(?:in goal|goalkeeping|goal line|getting in behind|called upon|draw breath|in front of goal)\b/g,'')
  const prose = /improvement after|contrasting halves/.test(available) ? plain.replace(/\b(?:second half|first half|half.time)\b/g,'') : plain
  if (unverified.test(prose) || /\b(?:won|lost|drew)\b/.test(plain.replace(/\bwon (?:it|the ball) back\b/g,''))) return false
  if (/\b(?:helped|could|to) (?:stretched|switched|moved|kept|found|played|worked|created|opened|started|chased|pressed|passed)\b/.test(plain)) return false
  if (/\b(?:both side|had both|was called|named|came back (?:to|from|after))\b/.test(plain)) return false
  return true
}

export function checkedPost(post,{observations=[],coachComments=[],recognition={},matchPhrases=[]},legacy=false) {
  if (typeof post !== 'string' || post.length>1150) return ''
  const tagged = recognition['[opposition]'] && !post.includes('[opposition]') ?
    post.replace(/\bthe opposition\b/,'[opposition]') : post
  const text = tagged.trim().replace(/\r\n?/g,'\n').replace(/\n+/g,'\n\n')
    .replace(/\bmention for (\[player[1-3]\]) for\b/g,'mention to $1 for')
    .replace(/\bmention (?:to|for) (\[player[1-3]\])\. You were ([a-z ]+)\./g,'mention for $1, who was $2.')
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
