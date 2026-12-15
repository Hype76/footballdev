// This is the social post only. Match facts, names and awards are rendered
// locally. A provider response may not introduce names or new match details.
export const socialInstructions = [
  'Write a social post in natural British English for our grassroots football club. Return the actual prose in post. Choose a closing number from 0 to 2 for a separate restricted view.',
  'Make coachComments the story. Pick the most interesting detail, rephrase it and connect it to the game. Use observations from the saved match report as background only. Never mention the coach or the notes.',
  'Write like a coach talking to parents. Use we and our, direct verbs and short sentences. For a comeback, lead with the verified phrase about coming from behind. Avoid filler, repetition and awkward phrases. Read it back for grammar.',
  'Scores are us then them. Goal entries are [ours, minute, penalty, own goal]. The app adds scores, players, awards and fixture details. Leave them out. Never invent events, conditions or praise.',
  'Compose freely using ONLY the supplied words and optional intact matchPhrases. Words are a vocabulary, not evidence. Each football detail must come from coachComments or observations. Only a complete matchPhrase may describe the result, a goal or a change of lead.',
  'Use sentence case. Full stops, commas and exclamation marks only. No names, numbers, hashtags or emojis.',
].join(' ')

const starts = ['We','Our','The','It','There','What','A','With','On','In','From','This','When',
  'Switching','Moving','Keeping','Playing','Getting','Building','Pressing','Passing','Training']

export function socialFormat({ words, matchPhrases }) {
  // All options come from fixed lowercase English words or verified clauses.
  const first = [...starts.filter(word => words.split(' ').includes(word.toLowerCase())),
    ...matchPhrases.map(phrase => phrase[0].toUpperCase() + phrase.slice(1)).filter(phrase => opening.test(phrase))]
  const options = [...words.split(' '), ...matchPhrases]
  const pattern = '^(?:(?:' + first.join('|') + ')(?:[ ,-]+(?:' + options.join('|') + '))*[.!?][ \\n]*)+$'
  return {
    type: 'json_schema',
    json_schema: {
      name: 'football_social_post', strict: true,
      schema: { type: 'object', additionalProperties: false, required: ['post', 'closing'],
        properties: { post: { type: 'string', pattern }, closing: { type: 'integer', enum: [0, 1, 2] } } },
    },
  }
}

// Function words and neutral team language only. Football-specific vocabulary
// is enabled by the corresponding approved observation, never by raw notes.
const common = 'a an the our we us this that these those it its there what how where when as to at of on up down in from out across through with for by into around off over about and but or so then too again together just even also every all each other very really right more still much plenty some same was were is are had have has did doing do could made make making gave give giving took take taking got get getting came come kept keep keeping went going put found find finding saw see seeing showed showing helped played play playing felt feel set left looked stayed stood brought back way day game games match team players squad group football pitch ball today moment moments time work worked forward little part watch watching'

const vocabulary = [
  [/tempo|energetic play/, 'speed energy intensity lively high tempo pace fast quick quickly sharp brisk breath barely catch draw flew stopped pause moment moving moved cracking throughout'],
  [/end-to-end/, 'end one speed attack attacks action swung straight straightaway either lively chances'],
  [/passing|combinations|switching|width|building from the back|getting in behind/, 'passed pass passes passing moving move moved moves forward space spaces quickly sharp short link linked build building built deep attacks start started'],
  [/switching|width/, 'switch switches switched switching wide width flanks opposite far stretch stretched stretching open opened opening create created'],
  [/pressing|ball recovery/, 'press pressed pressing front high chase chasing chased quickly close closed working loose possession'],
  [/possession/, 'patient patience composed composure possession control controlled rhythm dictated spells calm'],
  [/midfield|defen|goalkeeping/, 'solid strong organised sharp needed important worked'],
  [/goalkeeping/, 'keeper goalkeeping saves save called upon there'],
  [/defen/, 'defending defence defensive organised organisation blocks line shape'],
  [/midfield/, 'midfield middle central'],
  [/speed on the break/, 'broke break counter attack attacked pace quickly fast'],
  [/set pieces/, 'set pieces piece threat dangerous'],
  [/composure in front|chances created/, 'chances openings created creating front goal finishing composed calm'],
  [/work rate|teamwork|resilience|pride/, 'effort commitment working hard chased battling resilience responded response spirit together proud determination giving loose stuck another everyone'],
  [/settle|bright start|brightly/, 'start started rhythm settle settled find while'],
  [/bright start|brightly/, 'bright brightly'],
  [/improvement after|contrasting halves|after the break/, 'half halves break after better stronger changed improved difference contrast'],
  [/finish|closing stages/, 'finished finish whistle kept pushing strong strongly closing stages'],
  [/substitutes/, 'changes bench substitutes impact lift'],
  [/practice/, 'practise practised practising training week work worked hard pay paid paying show showing'],
  [/appearance/, 'first appearance debut shirt special'],
  [/older opposition/, 'older opposition challenge'],
  [/windy|wet conditions|heavy pitch|difficult conditions/, 'conditions challenge challenging tricky'],
  [/windy/, 'wind windy'],
  [/wet conditions/, 'rain wet raining'],
  [/heavy pitch/, 'heavy muddy mud ground underfoot'],
  [/touchline support|atmosphere/, 'touchline cheering cheers crowd support supporters thanks thank everyone behind voice voices heard energy atmosphere'],
  [/sportsmanship/, 'spirit sporting respect sides both'],
  [/demanding|competitive/, 'hard test tough demanding competitive challenge'],
  [/quality of play/, 'quality performance good well great lovely pleasure enjoy enjoyed'],
  [/teamwork|resilience|work rate|goalkeeping|passing|support|practice/, 'difference highlight real important'],
]

// Only offer outcome clauses supported by this game. A scoreboard alone
// cannot establish when either side led, or resolve a penalty shootout.
function matchPhrases({ ours, theirs, goals, games, mode }) {
  if (mode === 'tournament' || games?.some(g => g.penalties)) return []
  const phrases = []
  if (theirs === 0) phrases.push('we kept a clean sheet')
  if (ours > theirs) phrases.push('we earned the win', 'we took the lead')
  if (ours === theirs) phrases.push('we finished level')
  if (theirs > ours) phrases.push('the result went against us')
  if (goals.length !== ours + theirs || !goals.every((g,i) =>
    Number.isSafeInteger(g.minute) && g.minute >= 0 && (!i || g.minute > goals[i-1].minute))) return phrases
  let margin = 0, replies = 0
  for (const g of goals) {
    margin += g.ours ? 1 : -1
    if (g.ours && !margin) replies++
  }
  if (replies) phrases.push('we drew level', 'we came from behind' + (replies === 2 ? ' twice' : ''))
  if (ours > theirs && replies) phrases.push('we turned the game around')
  if (ours > theirs && ours === theirs + 1 && goals.at(-1)?.ours) phrases.push('we found the winner')
  return phrases
}

const wordsIn = text => text.toLowerCase().match(/[a-z]+/g) || []
// Do not let two observations combine into an outcome. In particular, a
// high press does not imply "won", nor does support imply "from behind".
const reserved = new Set(wordsIn('win wins won victory winning winner lost loss defeat beaten draw drew level equalise equalised lead led scored goals sheet ahead behind trailed comeback turned result'))
const opening = new RegExp('^(?:' + starts.join('|') + ')\\b')

export function socialLanguage(facts, labels) {
  const topics = labels.join(' ').toLowerCase()
  const extra = vocabulary.filter(([pattern]) => pattern.test(topics)).map(([,words]) => words)
  const words = new Set(wordsIn([common, topics, ...extra].join(' ')).filter(word => !reserved.has(word) && word !== 'practice'))
  const phrases = matchPhrases(facts)
  if (topics.includes('touchline support')) phrases.push('great support')
  if (topics.includes('quick ball recovery')) phrases.push('we won the ball back')
  if (topics.includes('getting in behind')) phrases.push('we got in behind')
  if (topics.includes('high match tempo')) phrases.push('draw breath')
  return { words: [...words].join(' '), matchPhrases: phrases }
}

// Enforce the same vocabulary locally on both generation and readback.
// Reject the whole draft on unknown words instead of guessing at redactions.
export function checkedPost(post, language) {
  if (typeof post !== 'string' || post.length > 1150 || !language?.words || !Array.isArray(language.matchPhrases)) return ''
  const text = post.trim().replace(/\r\n?/g, '\n').replace(/\n+/g, '\n\n')
  if (text.length < 12 || text.split('\n\n').length > 3 || /[^a-zA-Z ,.!?\n-]|--/.test(text)) return ''
  const sentences = text.split(/(?<=[.!?])\s+/)
  if (sentences.some(line => !opening.test(line) || !/^[A-Z][a-z ,-]+[.!?]$/.test(line)) || new Set(sentences).size !== sentences.length) return ''
  const allowed = new Set(language.words.split(' '))
  let prose = text.toLowerCase()
  for (const clause of language.matchPhrases) {
    // Match whole clauses without crossing punctuation or sentence boundaries.
    prose = prose.replace(new RegExp('\\b' + clause + '\\b'), ' ')
  }
  if (wordsIn(prose).some(word => reserved.has(word) || !allowed.has(word))) return ''
  if (/\b(?:helped|could|to) (?:stretched|switched|moved|kept|found|played|worked|created|opened|started|chased|pressed|passed)\b/.test(prose)) return ''
  if (/\b(?:came|coming|brought|fought|got|fighting) back (?:to|from|after)\b/.test(prose)) return ''
  return text
}
