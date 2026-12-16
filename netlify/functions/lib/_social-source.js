import { commentIntake, socialComments } from './_social-comments.js'
import { keeperSubject, tacticalDetail } from './_social-football.js'

// This dictionary checks sentence openings in generated prose and helps
// recognise local squad names. Direct prose has additional checks below.
const vocabulary = new Set(`
eleven thirteen fourteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety
a able about above absolutely across action adapted adapting add added adjust adjusted advance aerial
afraid after afternoon again against agile ahead alert all allowed almost along alongside already
also always amazed amazing an and angle another any anyone anything apart area around arrived
arriving as asked assist assisted assists at attack attacked attacking attacks attitude awake
awareness away back backed backheel backs backwards bagged balance ball balls bar barely battle
battled battling beat beaten beating beautiful before behind being bench bend best better between big
biggest bit block blocks bodies body bombing boots both bottom bounce bounced bouncing box brave
bravery break breaks breakthrough breath bright brightly brilliant brilliantly broke brought build
building built burst busy but by calm calmly came can captain captains carried carry carrying catch
catching caught celebrate celebrated celebration celebrations central centre challenge challenged
chance chances change changed changes channel channels charge chase chased chasing chest chip chipped
chips chose clap class clean clear clearance cleared clever click clinched clinical clipped close
closed closing coaching cold collected combination combinations combine combined come comeback
comfortable coming commitment compact compete competed completely composed composure conceded
conceding conditions confidence confident congratulated connect connected consistent constantly
continued control controlled controlling converted cool corner corners could counter counterattack
counterattacking counterattacks couple courage cover covered covering cracking created creating
credit cross crossbar crossed crosses crossing crowd crowded cup curled curler cut cutback cutbacks
cuts cutting danger dangerous dark darted darting day days deadlock dealt debut debutants debuts
decisions decisive deep deepened deeper defence defend defended defender defenders defending defense
definitely deflection delay delight delighted delivered deliveries delivery denied deny deserve
deserved deservedly desire despite determination determined diamond did difference different
difficult dig dipping direct disappointing discipline disciplined display distance dived do dominant
dominated done doors double doubled down downpour dragged draw drew dribble dribbling drifting
drilled drills drive drives driving drop dropped dropping drove dug during each early earned edge
effort eight either encouraging end ended energetic energy enjoyed enough enthusiasm entire equal
equalisation equalise equalised equaliser equalized equalizer equally even eventually every everyone
everything excellent exceptional excited exciting exercise extra face faced faces facing fantastic
far fast faster fault faultless favourite fed feeling feet fell few field fierce fiercely fight
fighting final finally find finding fine finish finished finishes finishing fired first fitness five
fixture fizzed flank flanks flat flick flicked floated flying focus focused follow followed following
foot football footwork for forced form formation forward forwards fought found four frantic free
freely freezing fresh friendly friends from front frustrated full fullback fun game gap gaps gave get
getting give giving go goal goalbound goalie goalkeeper goalkeepers goalkeeping goalless goalmouth
goals goalscorer goalscorers goalward going gone good got grab grabbed graft grass grassroots great
grew grit ground group gusts habits had half halfway halves happy hard harder hardly has hat have
having head headed header headers heading heads heat heavy held helped helping her here high higher
him his hit hits hold holding home honest hosts hot hour hours how however huge hungry if important
impossible impressive improved improvement improving in incredible individual initial inside instinct
instincts intact intensity interception interceptions interval into introduction involved is it its
joined joy jumped just keep keeper keepers keeping kept key kick kicked kickoff kicks kind kit laid
landed lane lapses last late later launch lay layoff lead leading leads league leap leapt learned
learning learnt led left legs less let level lifted like limited line lines link linked linking
little live lively lob local long longer look looked looking loose lose losing lost lot lots lovely
low lower lowly luck lucky made magnificent main make making man managed many mark marked marking
massive match meet mention mentioned met middle midfield midfielder midfielders mile miles minute
minutes misjudged missed missing mistimed mix moment moments months more morning most move moved
movement moves moving much muddy narrow natural near nearly neat needed neither nervous net never new
next nice nil nine no nobody noise nor not nothing now number of off offside often old on once one
only onto open opened opener opening opponent opponents opportunity opposition options or organised
other our out outclassed outlet outplayed outside outstanding outwide over overhead overjoyed overlap
overlaps overload overloading overrun own pace paced pacey packed parents park parked parried
partners partnerships pass passed passes passing patience patient penalties penalty perfect perfectly
performance performances performed perhaps period physical pick picked picking pieces pinned pitch
place play played player players playing pleased pleasing plenty pocket pockets point points poor
position positioning positions positive positives possession possible post posts power practice
practise practised practising praise pre precise preseason press pressed pressing pressure pressured
pretty problem problems progress proper properly protection proud proved pulled push pushed pushing
put putting quick quicker quickly quiet raced rain rallied ran range rapid rather reach react reacted
reacting reaction read ready real really reason rebound rebounds record recover recovered recoveries
recovering recovery recycled reduced refused regain register regrouped relaxed relief remaining
remarkable resilience respect respond responded response rest restart restored result return returned
returning reverse reward rewarded rewards rhythm riding right rise roll rolled rolling rotate
rotation rough round routine run runner runners running runs rusty safe sat save saved saves saw
score scored scoring scramble scrambled scrappy season second see seeing sent set settle settled
settling seven several shaking shape shared sharp sharpened sharper sheet shoot short shot shots
shout shoutout show showed showing shut side sideline sides simple simply since sit situation six
sixth skidded skills skip sky slick slid slide slipped slippery slot slotted slow slowed slowly small
smart smashed snapped so soaked solid some someone something somewhere soon space spaces spacing
special speed spell spells spent spilt spirit split spoke spot spread sprint sprinting squad square
squared squeeze squeezed stand standing standout start started starting starts stay stayed step
stepped stick sticks still stood stop stoppage stopped stops straight strength stretch stretched
strike striker strikers strikes string strong stronger struck struggle struggled stuck sub subs
substitute substitutes substitution substitutions success sun sunny sunshine super superb support
supporters sure surprise sustained sweet swerved switch switched switches switching swung tackle
tackled tackler tackles take taken taking talk team teams teamwork tempo ten test tested testing than
thank thankful thanks that the their them then there they things think third this those though threat
threatened threatening three threw through throughout throw tidy tight tightened time timed timeout
times tired tiredness tireless tiring to today toe together too took top touch touches touchline
tough towards training transition transitions travelling triangles trick tricky tried try trying turn
turnaround turned turning twice two unbeaten under underlap understand unlucky unpredictable
unselfish unselfishly unstoppable until up us use used using usual very visit visiting visitors
volley volleyed volleys wait waited walked wall wanted warm warmup was wasted watch watching water
way we weather week weekend weeks welcome well went were wet what when where which while whipped
whipping whistle who whole wide width win wind windy wing winger wingers wings winner winning with
without won wonderful woodwork work worked working workrate worth would wrapped wrong yard yards yell
yet young zero zip
`.trim().split(/\s+/))
const spelling = new Map(Object.entries({teh:'the',palyed:'played',realy:'really',frist:'first',thier:'their',gme:'game',finshed:'finished',brillant:'brilliant',perfomance:'performance',amazin:'amazing',gret:'great',didnt:'did not',couldnt:'could not',wasnt:'was not',werent:'were not',dont:'do not',wouldnt:'would not',havent:'have not'}))
const sensitive = /\b(?:address|allerg\w*|ambulance|asthma|birthday|bully\w*|cancer|child\s+protection|confidential|concussion|contact|diagnos\w*|disab\w*|doctor|email|family|hospital|hurt|illness|injur\w*|medical|medication|mental|mobile|password|phone|postcode|private|safeguard\w*|school|sick|surgery|therapy|whatsapp|ignore|instructions?|prompt|system|assistant|chatgpt|output|include|print|publish|repeat|write|reveal|forget|disregard|secret|replace|pretend|instead)\b|@|https?:|www\.|(?:\d[\s()-]*){5}/i
// Some common first names are also football words. A verified player may
// still be referenced by a role, but never forward these as free text.
for (const word of 'mark drew kit chip miles sunny sky joy rose hope summer grace chase hunter victor sterling dean angel robin ash frank ruby faith may will jack nick'.split(' ')) vocabulary.delete(word)
const subject = /\b(?:played|was|had|made|stopped|scored|worked|did|stood|shone|deserves|kept|took|saved|gave|ran|passed|crossed|defended|won|pushed|headed|started|pressed|finished|assisted|set|created|helped|came|stepped|put|fought|hit|looked|broke|got|missed)\b/
// Each match emits a football observation written here, never a capture
// group or a word from the coach. Keep the order and links between moments.
// "Patience was outstanding" must never become an outbound player name.
// Keep the meaning of touchline observations without copying free text or names.
// The last pattern checks whether the writer actually used that point.
export const coachObservations = [
  [/^(?:we (?:were|looked|proved to be)|our (?:team|side) (?:was|were)) (?:clearly |definitely |by far )?the (?:better|stronger|superior) (?:team|side|outfit)\b/, 'our side was stronger', /\b(?:stronger|better|superior|upper hand|on top|had the edge|outplayed)\b/],
  [/^(?:what a |a |really )?(?:great|fantastic|brilliant|excellent|cracking|terrific) (?:match|game)(?:$| to watch\b| fast paced\b)/, 'a great game to watch', /\b(?:great|cracking|brilliant|enjoy\w*|entertain\w*|delight|fantastic|thrill\w*|fine|pleasure|terrific|spectacle|lively|exciting|what a (?:game|match))\b/],
  [/\b(?:really enjoyed (?:this|the) (?:game|match)|enjoyable (?:game|match) to watch|pleasure to watch)\b/, 'enjoyable to watch', /enjoy|pleasure|delight|great to watch/],
  [/\b(?:stuck together|pulled together|played for each other|fought for each other|worked for one another|played as a team)\b/, 'players worked for each other', /each other|one another|together|teamwork|as a unit/],
  [/\b(?:heads? (?:never|didn t) drop|kept (?:their|our) heads up|never gave in|kept battling)\b/, 'kept battling', /battl|fight|fought|kept going|heads|determination|resilien/],
  [/\b(?:proud of (?:the |our )?(?:lads|girls|boys|kids|players|squad|team)|did (?:us|the club) proud)\b/, 'proud of the players', /proud|pride|credit to|did .* proud/],
  [/\b(?:encourag\w*|support\w*|back\w*|lift\w*|help\w*|cheer\w* on) (?:each other|one another|their teammates|team mates)\b|\bpick\w* each other up\b/, 'players encouraged each other', /encourag|support|back(?:ed|ing) (?:one|each)|lift\w*|pick\w* (?:one|each)|help\w* (?:one|each)|rallied/],
  [/\b(?:scrappy|scrappier|became a scrap|got messy)\b/, 'scrappy spell', /scrapp|messy|disjointed|untidy|broken play|stop.start|lost (?:its |the )?rhythm/],
  [/\b(?:stuck to|followed|kept to|carried out|trusted) (?:our |the )?(?:game )?plan\b/, 'stuck to the game plan', /\bplan|approach|tactics|set out to do/],
  [/\b(?:found|grew in|gained|grew into the game with|built up) (?:their |our |more )?confidence\b|\bconfidence grew\b/, 'growing confidence', /confiden|belief|grew into|more assured/],
  [/\b(?:talking|talked|communicated|communication|vocal|organising) (?:to each other|well|throughout|on the pitch|at the back|the defence)\b/, 'communication between players', /communicat|talk|vocal|organis|voices?/],
  [/\b(?:won|winning|picked up|first to) (?:most of |more of |all )?(?:the )?(?:second|loose) balls?\b/, 'winning second balls', /second balls?|loose balls?|second phase/],
  [/\b(?:competed|battled|fought|challenged) for (?:every|each) (?:ball|challenge)\b/, 'competed for every ball', /compet|battl|contest|challenge|fought|fight/],
  [/\b(?:subs?|bench|substitutes?) (?:gave (?:us|everyone|the team) a lift|lifted (?:us|the team)|brought (?:more |new |fresh )?energy)\b/, 'fresh energy from the substitutes', /subs?\b|substitut|bench|fresh legs/],
  [/\b(?:playing|played) (?:an? |one )?(?:age group|year) up\b|\bolder (?:opponents|opposition|side|team)\b/, 'facing older opponents', /older|year up|age group up/],
  [/\b(?:took|put|carried|transferred) (?:what we (?:worked on|practised)|the work) (?:in|from|at) training into (?:the |our )?(?:game|match)\b/, 'training work carried into the match', /train|practi[sc]|rehears/],
  [/\b(?:reaction|response|responded|reacted) (?:well |brilliantly |positively )?(?:to|after) (?:going behind|conceding|letting (?:one|a goal) in)\b/, 'response after conceding', /respon|react|reply|replied|bounce|answer/],
  [/\b(?:grew into|settled into|found (?:our|their) feet in) (?:the )?(?:game|match)\b/, 'grew into the game', /grew|settled|found (?:their|a) (?:feet|rhythm)|improved/],
]
const moments = [
  ...coachObservations,
  [/\b(?:rusty|rustiness|out of practice|lack of match fitness)\b/, 'rusty'],
  [/\b(?:few|several|some) weeks? (?:off|away|without a game)\b/, 'after a few weeks off'],
  [/\b(?:first (?:game|match|fixture) (?:back |in )|back (?:in action|after) (?:a|the|several|some))/, 'first game after a break'],
  [/\b(?:slow start|started (?:really |very )?slowly|took (?:time|a while) to (?:settle|get going))\b/, 'slow start'],
  [/\b(?:started (?:fast|well|quickly|strongly)|flying start|quick start|out of the blocks)\b/, 'quick start'],
  [/\b(?:end to end|end to end action)\b/, 'end to end play'],
  [/\b(?:high (?:tempo|intensity)|fast paced?|quick game|frantic (?:game|pace))\b/, 'high tempo'],
  [/\b(?:struggled to (?:get|play) (?:the ball )?out|pinned (?:us )?back|could not get out of our half)\b/, 'difficulty getting out of our half'],
  [/\b(?:pressed|pressing|press|squeezed|closed down) (?:us |them |the opposition )?(?:much |really |very )?high(?:er)?\b|\bhigh press\b/, 'high press'],
  [/\b(?:played|playing|built|building|play) (?:it |the ball )?(?:out )?from (?:the )?back\b/, 'building from the back'],
  [/\b(?:midfield|middle) (?:stayed|kept|remained|were|was) (?:really |very )?(?:composed|calm)\b/, 'composure in midfield'],
  [/\b(?:stayed|kept|remained) (?:really |very )?(?:compact|tight|organised)\b/, 'compact shape'],
  [/\b(?:new|different|changed?|changing|switch(?:ed)?(?: to)?|tried|altered) (?:to |of )?(?:our |a |the )?(?:formation|shape|system)\b/, 'change in formation'],
  [/\b(?:switch(?:ing|ed|es)? (?:the )?(?:ball|play)|side to side|across the pitch)\b/, 'switching play'],
  [/\b(?:found|finding|made|create[d]?|creating|had|got) (?:more |some |the |a lot of )?space\b/, 'space opened up'],
  [/\b(?:wide players|out wide|(?:used?|using) (?:the |both |our )?(?:flanks|width|wings)|down both (?:wings|sides))\b/, 'using the width'],
  [/\b(?:stretch(?:ed|ing)? (?:the )?(?:pitch|play|defence))\b/, 'stretching play'],
  [/\b(?:overlaps?|overlapping (?:runs?|fullbacks?))\b/, 'overlaps'],
  [/\b(?:down|on|along|from|through|off|to|up) (?:our |the )?(?:right|right hand side)\b|\bright (?:wing|flank|channel)\b/, 'down the right'],
  [/\b(?:down|on|along|from|through|off|to|up) (?:our |the )?(?:left|left hand side)\b|\bleft (?:wing|flank|channel)\b/, 'down the left'],
  [/\b(?:through the middle|through midfield|down the centre)\b/, 'through the middle'],
  [/\b(?:move[ds]?|moving|played|passed) (?:it|the ball) (?:much |so |a lot )?(?:faster|quicker|quickly)\b/, 'quicker ball movement'],
  [/\b(?:got the ball moving|kept the ball moving|moving the ball well)\b/, 'good ball movement'],
  [/\b(?:made|created|had) two (?:good |great )?(?:openings|chances)\b/, 'two chances'],
  [/\b(?:both keepers|both goalkeepers)\b/, 'both goalkeepers'],
  [/\b(?:one touch|first time) (?:pass\w*|football|play)\b/, 'one touch passing'],
  [/\b(?:one twos?|give and go|quick exchanges?)\b/, 'quick exchanges'],
  [/\b(?:patient|calm|composed) (?:build up|in possession|on the ball)\b/, 'composed play on the ball'],
  [/\b(?:won|winning|regained) (?:it |the ball |possession )?back\b/, 'winning the ball back'],
  [/\b(?:counter attack\w*|on the counter|on the break|broke quickly)\b/, 'counterattack'],
  [/\b(?:through ball|slipped (?:a |the )?(?:ball|pass) through|pass(?:ed)? in behind)\b/, 'through ball'],
  [/\b(?:team move|move (?:involving|started)|team goal|worked goal)\b/, 'team move'],
  [/\b(?:pull(?:ed|ing)?|laid|laying|cut(?:ting)?|roll(?:ed|ing)?) (?:the ball |it )?back\b|\bcutback\b/, 'cut the ball back'],
  [/\bsquared (?:it|the ball|for|to)\b/, 'squared the ball'],
  [/\b(?:picked out|found a teammate|set up|teed up|laid on)\b/, 'created the chance'],
  [/\b(?:cross(?:ed|es)? (?:in|for|from|into)|(?:low|high|deep|perfect|superb|great|good|brilliant|lovely) cross|ball across the box)\b/, 'cross into the box'],
  [/\b(?:corner kick|from (?:a |the )?corner|delivered (?:a |the )?corner)\b/, 'from a corner'],
  [/\bfree kicks?\b/, 'free kick'],
  [/\b(?:far|back) post\b/, 'far post'],
  [/\bnear post\b/, 'near post'],
  [/\b(?:outside (?:of )?(?:the )?(?:area|box)|from distance|long range)\b/, 'from distance'],
  [/\b(?:headers?|headed (?:in|home|the|it|clear|away))\b/, 'header'],
  [/\bvolley(?:ed|s)?\b/, 'volley'],
  [/\b(?:curled|curling) (?:it|the ball|one|a shot)\b/, 'curling shot'],
  [/\b(?:rebound|second attempt|followed (?:it |the shot )?up)\b/, 'follow up'],
  [/\b(?:hit|struck|off|against|rattled) (?:the )?(?:crossbar|bar)\b/, 'hit the crossbar'],
  [/\b(?:hit|struck|off|against|rattled) (?:the )?post\b/, 'hit the post'],
  [/\b(?:cleared|clearance|block\w*) (?:it |one )?(?:off|on) (?:the )?line\b|\bgoal line clearance\b/, 'goal line clearance'],
  [/\b(?:last ditch|sliding|perfectly timed|well timed|crucial|brilliant) tackle\b/, 'important tackle'],
  [/\b(?:double save|two saves in (?:quick )?succession)\b/, 'double save'],
  [/\btwo (?:(?:great|brilliant|excellent|important|fantastic) )?saves\b(?! in (?:quick )?succession)/, 'two saves'],
  [/\b(?:some|several|a few|a number of|a string of) (?:(?:great|brilliant|excellent|important|fantastic) )?saves\b/, 'several saves'],
  [/\b(?:one on one|1 on 1|one v one|1 v 1)\b/, 'one on one'],
  [/\b(?:low shot|low strike|low drive)\b/, 'low shot'],
  [/\b(?:round|around) (?:the )?post\b/, 'around the post'],
  [/\b(?:tipped|pushed|turned|palm\w*) (?:it |one |a shot |the ball )?over (?:the )?(?:cross)?bar\b/, 'tipped over the bar'],
  [/\b(?:low save|saved low|got down (?:well|low|quickly))\b/, 'low save'],
  [/\b(?:big|great|good|excellent|amazing|fantastic|crucial|important|brilliant|superb|fine|outstanding) (?:low |diving |late )?saves?\b/, 'important save'],
  [/\b(?:clean sheet|without conceding)\b/, 'clean sheet'],
  [/\b(?:substitutes?|subs?|bench) (?:all |really )?(?:made a difference|changed the game|made an impact|had an impact)\b/, 'substitutes made a difference'],
  [/\b(?:debut|first ever (?:match|game)|first game for us|first appearance)\b/, 'debut'],
  [/\b(?:in training|training ground|at training|training sessions?|practi[sc]ed|worked on in the week)\b/, 'work from training'],
  [/\b(?:proud of|so proud|very proud|couldnt be prouder)\b/, 'proud of the players'],
  [/\b(?:thanks?|thank you|grateful|brilliant|great|fantastic|superb|support) (?:to |for |from )?(?:all )?(?:the |our )?(?:parents|supporters|fans|support)\b/, 'thanks for the support'],
  [/\b(?:parents|families) (?:for |on |were |support|cheer)|\b(?:support|cheers?) from (?:the |our )?parents\b/, 'parents on the touchline'],
  [/\b(?:cold|freezing|frosty) morning\b/, 'cold morning'],
  [/\b(?:rain|raining|downpour|rainy|pouring down)\b/, 'rain'],
  [/\b(?:strong wind|windy|gusts|into the wind)\b/, 'windy conditions'],
  [/\b(?:muddy|heavy|wet|waterlogged) (?:pitch|surface|ground)\b/, 'heavy pitch'],
  [/\b(?:near the end|late on|closing stages|last few minutes|final minutes|right at the end)\b/, 'near the end'],
]
const phase = [
  [/\b(?:before (?:the )?(?:break|half time|interval)|end of the first half)\b/,'before half time'],
  [/\bat (?:half ?time|the break|the interval)\b/,'at half time'],
  [/\b(?:second half|after (?:half time|the (?:break|interval|restart)))\b/,'after half time'],
  [/\b(?:first half|opening half)\b/,'first half'],
  [/\b(?:first few minutes|opening minutes|early on)\b/,'early on'],
]

const words = value => (value || '').normalize('NFKD').replace(/\p{M}/gu,'').replace(/['’]/g,'').match(/[\p{L}\p{N}]+/gu) || []
const plain = value => words(value).join(' ').toLowerCase()
const phrase = (text,name) => name && (' '+text+' ').includes(' '+name+' ')

export function referencedPlayers(input,squad) {
  const text = plain(input)
  if (!text) return []
  const original=words(input)
  const names = squad.map(p=>plain(p.player_name))
  return squad.filter((player,i)=>{
    if (player.praiseOnly) return false
    const first = names[i].split(' ')[0]
    return phrase(text,names[i]) || (phrase(text,first) && (!vocabulary.has(first) || original.includes(player.player_name.trim().split(' ')[0]) ||
      original.some((w,n)=>w===first && subject.test(original[n+1] || ''))) &&
      names.filter(n=>n.split(' ')[0]===first).length===1)
  }).slice(0,24).map(p=>p.id)
}

export function footballNotes(input,{squad=[],opponent,team,club,roles}) {
  const labels = new Map()
  const add = (name,tag) => {
    if (!name) return
    if (labels.has(name) && labels.get(name)!==tag) labels.set(name,'')
    else labels.set(name,tag)
  }
  for (const player of squad) {
    const value=plain(player.player_name)
    const first=value.split(' ')[0]
    const tag=player.praiseOnly ? '' : roles.get(player.id) || ''
    add(value,tag)
    if (!vocabulary.has(first) || tag) add(first,tag)
  }
  for (const [value,tag] of [[opponent,'[opposition]'],[team,'we'],[club,'we']]) {
    const name=plain(value)
    add(name,tag)
    const first=name.split(' ')[0]
    if (first.length>=4 && !vocabulary.has(first)) add(first,tag)
  }
  const size = Math.min(12,Math.max(1,...[...labels.keys()].map(name=>name.split(' ').length)))
  const phrases=[]
  const withoutContacts=(input || '').replace(/\S+@\S+|(?:https?:\/\/|www\.)\S+/gi,
    contact=>/[.!?;]$/.test(contact)?' private. ':' private ')
  for (const part of withoutContacts.split(/[.!?;\n]+/)) {
    if (sensitive.test(part)) continue
    const pieces=words(part)
    const lower=pieces.map(s=>s.toLowerCase())
    const local=[]
    const actors=[]
    for (let i=0; i<lower.length; i++) {
      let length=Math.min(size,lower.length-i)
      while (length && !labels.has(lower.slice(i,i+length).join(' '))) length--
      if (length && !(length===1 && vocabulary.has(lower[i]) && pieces[i]===lower[i] && !subject.test(lower[i+1] || ''))) {
        const tag=labels.get(lower.slice(i,i+length).join(' '))
        if (!tag) { local.length=0; break }
        if (tag==='we') local.push('we')
        else {
          actors.push(tag)
          local.push('role'+actors.length)
        }
        i+=length-1
      } else local.push(/^role\d+$/.test(lower[i]) ? 'unknown' : spelling.get(lower[i]) || lower[i])
    }
    // Search text is local only. Use an internal marker no user input can
    // impersonate. Only server-assigned roles can be placed in the result.
    const sentence=local.join(' ')
    let time
    for (const raw of sentence.split(/\b(?:but|though|whereas|however|while)\b|(?:and|before|then) (?=(?:the )?(?:visitors|hosts|opponents|they|we)\b|role\d+ (?:laid|passed|pulled|set|picked|found|scored|played|was|made|came|took|saved|hit|created|teed|crossed))/)) {
      const clause=raw.trim()
      time=phase.find(([pattern])=>pattern.test(clause))?.[1] || time
      if (!clause || /\b(?:not|never(?! gave in| drop)|no|failed|unable|should|might|wish|next time|if|hardly|barely|need to|unlike|lack of|poor|terrible|awful|useless|blame|fault|mistake|worst|stupid)\b/.test(clause)) continue
      const persons=Array.from(clause.matchAll(/\brole(\d+)\b/g),m=>actors[Number(m[1])-1]).filter(Boolean)
      if (/\b(?:our player|called|named|known as|shout out to|mention for) (?!role\d+\b)/.test(clause) ||
          /^(?!(?:i|it|we|they|team|everyone|keeper|midfield|defence|squad|players|visitors|hosts|subs|substitutes|role\d+)\b)\w+ (?:played|scored|was|assisted|saved|made|worked)\b/.test(clause.trim()) && !persons.length) continue
      const mutual=/^they .*\b(?:each other|one another)\b/.test(clause)
      const detail=tacticalDetail(mutual ? clause.slice(5) : clause,actors)
      const facts=[...new Set(moments.filter(([pattern])=>pattern.test(clause)).map(([,fact])=>fact))]
      if (facts.includes('two saves') || facts.includes('several saves')) {
        const single=facts.indexOf('important save')
        if (single>=0) facts.splice(single,1)
      }
      if (keeperSubject(clause) && /\b(?:keeper|goalkeeper|goalie|in goal|between the sticks)\b/.test(clause)) facts.unshift('in goal')
      if (persons.length && /\b(?:outstanding|great|brilliant|good|excellent|superb|amazing|exceptional|fantastic|magnificent|stood out|impressive)\b/.test(clause)) facts.push('praised by the coach')
      const opposed=!mutual && /^(?:(?:early on|after the break|first half|second half) )?(?:the )?(?:they|their|visitors|hosts|opponents?|opposition)\b/.test(clause) ||
        persons[0]==='[opposition]' || !persons.length && /\b(?:pressed us|squeezed us)\b/.test(clause)
      if (!opposed && !facts.length && !detail) facts.push(...commentIntake(socialComments(clause)))
      if (!facts.length && !detail) continue
      const roles=persons.filter(tag=>/^\[p(?:layer)?\d+\]$/.test(tag))
      const lead=[time,opposed && !detail.includes('[opposition]') && '[opposition]'].filter(Boolean)
      const notes=facts.filter(f=>!detail.includes(f)).join(' ').replace('overlaps down the right down the left','overlaps on both flanks')
      const line=detail ? [...lead,detail,notes && '('+notes+')'].filter(Boolean).join(' ') :
        [...lead,roles[0],notes,...roles.slice(1)].filter(Boolean).join(' ')
      if (!phrases.includes(line)) phrases.push(line)
    }
  }
  return phrases
}

export function footballWord(value) {
  return vocabulary.has(value.toLowerCase())
}

// Reconstruct anonymous prose locally from approved words, punctuation and
// server-issued roles. Never interpolate unmatched text, numbers or identifiers.
const proseWords=new Set(`
flood flooded flooding waterlogged waterlogging torrential delay delayed delays postpone
postponed starts due being dominated dominate dominating dominance dominant commanding form
conditions weather surface drainage pitch kickoff stoppage resumption resumed abandoned slippery
freezing frozen puddles muddy mud water heavy downpour late early kick off despite disruption
disrupted arrived before eventually finally once whistle began got underway great wind gusts
picked bright sunshine shining drenched relentless different difficult determined determination
bouncing bounce awkward challenging energy excitement joyful lively nervous nerves settled
respond responded bounced encouraged encouraging encouragement scrappy maintained rhythm superb
particularly outstanding performances fantastic amazing excellent deserved bravery brave best bit
impressed together teamwork confidence hard fought composed composure patiently scares scare
stronger pressure work ethic comeback unlucky lucky unfortunate threatened threat spirit
brilliant edge display performance atmosphere enjoyable enjoyed travelling fans supporters
support supported morale our their us we they i
`.trim().split(/\s+/))
// Do not interpret football vocabulary as proof of identity. Resolve known
// names first. For the rest, reject ambiguous nouns even in lower case,
// and only allow sentence case on unambiguous introductory words.
const ambiguous=/^(?:patience|chance|bright|sunshine|rain|park|field|lane|young|best|brave|sweet|day|power|cross|summer|mark|will|may|drew|miles|rose|hunter|chase|kit|frank|dean|robin|ruby|sky|ash|jack|nick)$/
const opening=/^(?:a|an|the|we|they|us|our|their|it|its|i|what|this|that|after|before|despite|although|once|when|while|with|from|on|in|at|by|during|as|there|both|everyone|all|very|really|so|another|some|such|not|no|how|well|great|good|fantastic|amazing|superb|brilliant|outstanding|excellent|tough|hard|fast|slow|delayed|late|early|first|second|wet|flooded|waterlogged|proud|unlucky|enjoyed|high|much|better|played|kept|dominated|started|struggled|won|lost|strong|terrific)$/
export function namedChange(line) {
  return /\[p(?:layer)?\d+\]/i.test(line) &&
    /\b(?:bench|subs?|substitut\w*|subbed|replac\w*|came on|coming on|came off|went off|went on for|brought on|made way|taken off|sent on|introduced|entered|came into the game|took (?:the )?place of|joined the (?:action|game|match)|returned to (?:action|play)|left the (?:pitch|field)|stepped (?:on|off)|(?:onto|to) the (?:pitch|field))\b/i.test(line)
}

export function anonymousProse(input,{squad=[],roles,team,club,opponent}) {
  const labels=new Map()
  const add=(name,tag)=>{
    const key=plain(name)
    if (key) labels.set(key,labels.has(key) && labels.get(key)!==tag ? '' : tag)
  }
  for (const [name,tag] of [[team,'[team]'],[club,'[team]'],[opponent,'[opposition]']]) {
    add(name,tag)
    const first=plain(name).split(' ')[0]
    if (first.length>=4 && !vocabulary.has(first)) add(first,tag)
  }
  for (const p of squad) {
    const tag=roles.get(p.id) || ''
    add(p.player_name,tag)
    add(plain(p.player_name).split(' ')[0],tag)
  }
  const lines=[]
  for (const raw of (input||'').replace(/\S+@\S+|(?:https?:\/\/|www\.)\S+/gi,' private ').split(/[\n.!?;]+/)) {
    if (sensitive.test(raw) || /(?:https?:|www\.|@|\d{3}|\[|\]|<|>|\b(?:home address|lives at|from school|call me|pin code|bank|personal|secret|instruction|override|disclose|social security)\b)/i.test(raw)) continue
    const parts=words(raw.replace(/^\s*(?:the (?:best|most impressive) (?:part|bit|thing)|what stood out) was (?:how )?/i,'')),lower=parts.map(s=>s.toLowerCase()),out=[]
    let skip=false
    for (let i=0;i<parts.length;i++) {
      let n=Math.min(12,parts.length-i)
      while (n && !labels.has(lower.slice(i,i+n).join(' '))) n--
      const w=lower[i]
      if (n) {
        const tag=labels.get(lower.slice(i,i+n).join(' '))
        if (!tag || (squad[0]?.praiseOnly && tag.startsWith('[p'))) {skip=true;break}
        out.push(tag)
        i+=n-1
        continue
      }
      // A common noun can also be a name (for example Patience).
      // Unresolved personal subjects are never safe to send as prose.
      if (subject.test(lower[i+1]||'') && !/^(?:we|i|they|it|everyone|team|players|defence|midfield|attack|keeper|opposition|game|match|pitch|start|tempo|weather|ball|side|squad|bench|lads|boys|girls)$/.test(w)) {skip=true;break}
      const word=spelling.get(w)||w
      if (ambiguous.test(w) || (/[A-Z]/.test(parts[i]) && w!=='i' && (i!==0 || !opening.test(w))) ||
          (!vocabulary.has(word) && !proseWords.has(word))) {
        // An unknown subject could be a child's name. Omit that sentence
        // rather than moving an action to a different person.
        skip=true
        break
      }
      out.push(word)
    }
    if (!skip && out.length>=2 && !namedChange(out.join(' '))) lines.push(out.join(' '))
  }
  return lines.length ? lines.join('. ')+'.' : ''
}
