// Build a sequence of football observations locally. A text token can only
// leave this service if it comes from this public vocabulary or is an opaque
// role assigned by the service. Unknown words never pass through as names.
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
const collective = /^(?:we|us|they|it|the|he|she|i|both|everyone|everybody|nobody|all|one|who|that|which|our|their|team|players|keeper|goalkeeper|goalie|back|defence|midfield|attack|squad|bench|subs|substitutes|opposition|visitors|hosts|today|first|then|also|really|finally|nearly|almost|just|again|still|never|and|but|so|after|when|once|before|always|eventually|later|only|even|not)$/
const detail = /\b(?:attac\w*|back|ball|battl\w*|bench|block\w*|box|brave\w*|break|build\w*|built|captain|challeng\w*|chanc\w*|chann\w*|chase\w*|clear\w*|clinical|combin\w*|compact|compos\w*|control\w*|corners?|counter\w*|cross\w*|debut\w*|defen\w*|deliver\w*|determination|direct|effort|ener\w*|equalis\w*|feet|fight\w*|finish\w*|flank\w*|foot\w*|formation|fought|free|goal\w*|grew|half|head\w*|held|high|improv\w*|intens\w*|inter\w*|keep\w*|kick\w*|lead|link\w*|long|low|mark\w*|match|midfield\w*|mov\w*|opposition|overlap\w*|pace|pass\w*|patien\w*|penalt\w*|pitch|play\w*|pocket\w*|position\w*|possess\w*|press\w*|proud|quick\w*|rain|rusty|rebound|recover\w*|respon\w*|right|run\w*|sav\w*|scor\w*|second|settle\w*|shape|shot\w*|slow\w*|space\w*|spirit|squad|stand\w*|start\w*|strong\w*|sub\w*|support\w*|switch\w*|tackl\w*|team\w*|tempo|threat\w*|through|touch\w*|train\w*|turn\w*|volley\w*|weather|wet|wide|width|wind\w*|wing\w*|work\w*)\b/
const words = value => (value || '').normalize('NFKD').replace(/\p{M}/gu,'').replace(/['’]/g,'').match(/[\p{L}\p{N}]+/gu) || []
const plain = value => words(value).join(' ').toLowerCase()
const phrase = (text,name) => name && (' '+text+' ').includes(' '+name+' ')

export function referencedPlayers(input,squad) {
  const text = plain(input)
  if (!text) return []
  const original=words(input)
  const names = squad.map(p=>plain(p.player_name))
  return squad.filter((player,i)=>{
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
    const tag=roles.get(player.id) || ''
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
  const withoutContacts=(input || '').replace(/\S+@\S+|(?:https?:\/\/|www\.)\S+/gi,' private ')
  for (const part of withoutContacts.split(/[.!?;\n]+/)) {
    if (sensitive.test(part)) continue
    const pieces=words(part)
    const lower=pieces.map(s=>s.toLowerCase())
    const cleaned=[]
    let unknown=0
    for (let i=0; i<lower.length; i++) {
      let length=Math.min(size,lower.length-i)
      while (length && !labels.has(lower.slice(i,i+length).join(' '))) length--
      if (length && !(length===1 && vocabulary.has(lower[i]) && pieces[i]===lower[i] && !subject.test(lower[i+1] || ''))) {
        const tag=labels.get(lower.slice(i,i+length).join(' '))
        if (!tag) { unknown=pieces.length; break }
        cleaned.push(tag)
        i+=length-1
        continue
      }
      const word=lower[i]
      const canonical=spelling.get(word) || (vocabulary.has(word) && word)
      if ((!i || /^(?:by|from|to|for|and|but|while|then|with)$/.test(lower[i-1])) &&
          !collective.test(word) && subject.test(lower[i+1] || '')) {
        unknown=pieces.length
        break
      }
      if (!canonical || (i && pieces[i]!==word && pieces[i]!==pieces[i].toUpperCase())) {
        if (subject.test(lower[i+1] || '') || /^(?:to|by|for|from)$/.test(lower[i-1])) {
          unknown=pieces.length
          break
        }
        if (cleaned.at(-1)!=='...') cleaned.push('...')
        unknown++
        continue
      }
      cleaned.push(canonical)
    }
    const line=cleaned.join(' ')
    if (unknown>pieces.length/4 || !detail.test(line) || cleaned.length<4 || phrases.includes(line)) continue
    phrases.push(line)
  }
  return phrases
}

export function footballWord(value) {
  return vocabulary.has(value.toLowerCase())
}
