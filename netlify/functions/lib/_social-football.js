// Build an ordered account from server-owned football terms. Names have
// already been resolved to per-fixture roles. Never substitute an arbitrary
// capture, unfamiliar word, raw quotation or spelling from a coach's note.
const phrases = [
  // Decisions and their consequences. Keep a request distinct from an event.
  [/we (?:asked|told|wanted)|asked|told/, 'asked', 'action'],
  [/(?:this|that|it|which) (?:gave|allowed|left)|giving|gave|allowing|allowed/, 'gave', 'action'],
  [/so that|so|in order to/, 'so', 'link'],
  [/because|as a result of/, 'because', 'link'],
  [/which (?:made|meant)|that (?:made|meant)|as a result/, 'which meant', 'link'],
  [/instead of|rather than/, 'instead of', 'link'],
  [/before/, 'before', 'link'],
  [/then|from there/, 'then', 'link'],
  [/when|whenever|as soon as/, 'when', 'link'],
  [/with|alongside/, 'with', 'link'],
  [/for/, 'for', 'link'],
  [/to/, 'to', 'link'],
  [/from/, 'from', 'link'],
  [/into/, 'into', 'link'],
  [/and/, 'and', 'link'],
  // Off the ball.
  [/(?:spot(?:ted|ting)?|see|saw|read|recognis(?:ed|ing)|find|found|finding) (?:the |a |some )?(?:space|gap|gaps|room)/, 'spotted space', 'action'],
  [/(?:drift(?:ed|ing)?|drop(?:ped|ping)?|com(?:e|ing)|came|sat) (?:much |a little )?(?:deep(?:er)?|short)/, 'dropped deep', 'action'],
  [/(?:stay(?:ed|ing)?|keep(?:ing)?|kept|get|getting|got|push(?:ed|ing)?|go|went|move[ds]?|moving) (?:out |really |much )?wid(?:e|er)|(?:held|hold|holding) (?:the |our |their )?width|hug(?:ging|ged)? the touchline/, 'hold the width', 'action'],
  [/(?:pull(?:ed|ing)?|drag(?:ged|ging)?|draw(?:ing)?|drew)/, 'draw', 'action'],
  [/out of (?:position|shape)|away from the middle/, 'out of position', 'target'],
  [/(?:made|making|make|create[ds]?|creating|open(?:ed|ing)? up|leav(?:e|ing)|left) (?:the |some |more |a )?(?:space|room|gap)/, 'created space', 'action'],
  [/(?:run(?:ning)?|ran|runs|move(?:d|ment)?|moving|breaking|broke|get(?:ting)?|got|dart(?:ed|ing)?) (?:in |on )?(?:behind|beyond)/, 'run in behind', 'action'],
  [/late runs? (?:into|across|through)/, 'late run into', 'action'],
  [/diagonal runs? (?:into|across|through)/, 'diagonal run into', 'action'],
  [/decoy runs?/, 'decoy run', 'action'],
  [/runs? (?:into|across|through)/, 'run into', 'action'],
  [/(?:run(?:ning)?|ran|broke|burst|cut(?:ting)?|came|drift(?:ed|ing)?|tuck(?:ed|ing)?|mov(?:e|ed|ing)) (?:back )?inside/, 'moved inside', 'action'],
  [/overlap(?:s|ping|ped)?/, 'overlap', 'action'],
  [/underlap(?:s|ping|ped)?/, 'underlap', 'action'],
  [/(?:create[ds]?|creating|had|gave us) (?:an? )?(?:overload|extra (?:player|man))|overload(?:ed|ing)?/, 'overload', 'action'],
  [/(?:made|make|making|offer(?:ed|ing)?) (?:a |an )?(?:run|option|outlet)/, 'offered a run', 'action'],
  [/stretch(?:ed|ing)?/, 'stretched', 'action'],
  // Pressing, defending and transitions.
  [/(?:cut(?:ting)? off|block(?:ed|ing)?|clos(?:e|ing|ed) off|screen(?:ed|ing)?|shut(?:ting)? off|stop(?:ped|ping)?|den(?:y|ied|ying))/, 'closed off', 'action'],
  [/(?:pass(?:es|ing)?|ball|route|option) back|back pass(?:es)?/, 'pass back', 'target'],
  [/passing (?:lane|line|option)s?/, 'passing lanes', 'target'],
  [/press(?:ed|ing)? (?:them |us )?high(?:er)?|high press/, 'high press', 'action'],
  [/press(?:ed|ing)?|clos(?:ed|ing|e) down|shut(?:ting)? down/, 'pressed', 'action'],
  [/forc(?:ed|e|ing)/, 'forced', 'action'],
  [/w(?:in|on|inning) (?:the ball |it |possession )?back|regain(?:ed|ing)? possession/, 'won possession back', 'action'],
  [/lost (?:the ball|possession)|losing (?:the ball|possession)/, 'lost possession', 'action'],
  [/track(?:ed|ing)? back|recover(?:y runs?|ed|ing)/, 'tracked back', 'action'],
  [/cover(?:ed|ing)?|swept up|sweep(?:ing)? up/, 'covered', 'action'],
  [/tackl(?:e|ed|ing)/, 'tackle', 'action'],
  [/intercept(?:ed|ion|ing)/, 'interception', 'action'],
  [/kept our shape|stay(?:ed|ing)? compact|held our shape/, 'held shape', 'action'],
  [/step(?:ped|ping)? up|push(?:ed|ing)? (?:up|higher)|squeez(?:e|ed|ing) up/, 'pushed up', 'action'],
  // Play on the ball.
  [/switch(?:ed|ing)? (?:the )?(?:play|ball)|switched sides/, 'switched play', 'action'],
  [/(?:play(?:ed|ing)?|built|build(?:ing)?) (?:it |the ball )?(?:out )?from (?:the )?back/, 'built from the back', 'action'],
  [/(?:play(?:ed|ing)?|pass(?:ed|ing)?|work(?:ed|ing)?) (?:it |the ball )?(?:through|past|around)/, 'played through', 'action'],
  [/(?:played|playing|went|going|go) (?:it )?long/, 'played long', 'action'],
  [/(?:squar(?:e|ed|ing)|roll(?:ed|ing)?|slip(?:ped|ping)?|lay(?:ing)?|laid|fed|thread(?:ed|ing)?|pass(?:ed|ing)?|pick(?:ed|ing)? out|found|played) (?:it |the ball )?(?:through )?(?:to |for )?(?=role\d+)/, 'passed to', 'action'],
  [/(?:carri(?:ed|ying)|carry|dribbled|dribbling|drove|driving|ran with) (?:it |the ball )?(?:at|into|through|past|down)/, 'carried the ball towards', 'action'],
  [/cross(?:ed|ing)? (?:it |the ball )?(?:to|towards|into|for)/, 'crossed towards', 'action'],
  [/cut(?:ting)? (?:it |the ball )?back|cutback/, 'cut back', 'action'],
  [/squar(?:e|ed|ing) (?:it|the ball)/, 'squared the ball', 'action'],
  [/clear(?:ed|ing|ance)|head(?:ed|ing)? (?:it |the ball )?away/, 'cleared', 'action'],
  [/first time|one touch/, 'first time', 'target'],
  [/on (?:the |our )?counter(?: attack)?|in transition/, 'in transition', 'target'],
  // Locations, teammates and opponents.
  [/in behind|behind|beyond/, 'behind', 'target'],
  [/between (?:the |their )?(?:lines|units)/, 'between the lines', 'target'],
  [/between/, 'between', 'link'],
  [/off (?:the |our )?ball/, 'off the ball', 'target'],
  [/out of possession|without (?:the )?ball/, 'out of possession', 'target'],
  [/on (?:the |our )?ball|in possession/, 'in possession', 'target'],
  [/high up (?:the )?pitch|high up/, 'high up', 'target'],
  [/(?:more |enough |extra |some |the )?(?:space|room) (?:to play|to work|to run into|on the ball)/, 'room to play', 'target'],
  [/more room|more space|extra space|extra room/, 'more space', 'target'],
  [/their|opposing|oppositions?|opponents?/, 'opposing', 'side'],
  [/they|visitors|hosts/, '[opposition]', 'actor'],
  [/our/, 'own', 'side'],
  [/we|us/, '[team]', 'actor'],
  [/left (?:full ?backs?|backs?)/, 'left back', 'target'],
  [/right (?:full ?backs?|backs?)/, 'right back', 'target'],
  [/cent(?:re|er) (?:backs?|half|halves)|centrebacks?|central defenders?/, 'centre back', 'target'],
  [/full ?backs?/, 'full back', 'target'],
  [/wing ?backs?/, 'wing back', 'target'],
  [/defenders?|defen[cs]e|back line|back (?:three|four|five)|defensive line/, 'defence', 'target'],
  [/midfield(?:ers?)?|middle of the park/, 'midfield', 'target'],
  [/wingers?|wide players?/, 'winger', 'target'],
  [/strikers?|centre forwards?|forwards?/, 'forward', 'target'],
  [/(?:goal)?keepers?|goalie/, 'goalkeeper', 'target'],
  [/left (?:wing|channel|flank|side)|(?:on|down|up|to) the left/, 'left flank', 'target'],
  [/right (?:wing|channel|flank|side)|(?:on|down|up|to) the right/, 'right flank', 'target'],
  [/channels?/, 'channel', 'target'],
  [/touchline|sideline/, 'touchline', 'target'],
  [/both (?:flanks|wings|sides)/, 'both flanks', 'target'],
  [/out wide|wide/, 'wide', 'target'],
  [/(?:down|through|in) the middle|central areas?/, 'centre', 'target'],
  [/box|penalty area/, 'box', 'target'],
  [/six yard (?:box|area)/, 'six yard area', 'target'],
  [/far post|back post/, 'far post', 'target'],
  [/near post/, 'near post', 'target'],
  [/goal line|off the line/, 'goal line', 'target'],
  [/second balls?/, 'second balls', 'target'],
  [/the press|pressure/, 'pressure', 'target'],
  [/final third|attacking third/, 'final third', 'target'],
  [/own half|own third/, 'own half', 'target'],
]

const token = new RegExp('\\b(?:role(\\d+)|'+phrases.map(([pattern])=>'('+pattern.source+')').join('|')+')\\b','g')
const objectKeeper = /\b(?:their|opposing|opposition|opponents?|past (?:the|a)|back to (?:the|a)|against (?:the|a)|closed down (?:the|a)|pressed (?:the|a)|beat (?:the|a)|rounded (?:the|a)) (?:goalkeeper|keeper|goalie)\b/

export function keeperSubject(clause) {
  return !objectKeeper.test(clause) && /\b(?:keeper|goalkeeper|goalie|in goal|between the (?:posts|sticks)|saves?|goalkeeping)\b/.test(clause)
}

// Match in the order of play. An actor can also be the object of an action
// ("asked [p1] to stay wide"). Do not move that actor to the start.
export function tacticalDetail(clause,actors) {
  const parts=[]
  for (const m of clause.matchAll(token)) {
    const [,word,kind]=m[1] ? [null,actors[Number(m[1])-1],'actor'] : phrases[m.findIndex((v,i)=>i>=2 && v!==undefined)-2]
    if (!word || kind==='link' && (!parts.length || parts.at(-1).kind==='link')) continue
    if (word!==parts.at(-1)?.word) parts.push({word,kind})
  }
  while (['link','side'].includes(parts.at(-1)?.kind)) parts.pop()
  const actions=parts.filter(p=>p.kind==='action')
  if (!actions.length || actions.length===1 && !parts.some(p=>p.kind==='target') &&
      !['hold the width','dropped deep','run in behind','spotted space','moved inside','tracked back'].includes(actions[0].word)) return ''
  return parts.map(p=>p.word).join(' ')
}
