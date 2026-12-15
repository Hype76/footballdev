// Only football observations cross the model boundary. Keep names, contact details,
// instructions, score claims and the original comment out of both the prompt and storage.
// IDs are positions in this append-only list, independent of the private staff notes.
const observations = [
  [/\b(?:play(?:ed|ing)?|pass(?:ed|ing)?|build(?:ing)?|built|mov(?:ed|ing)) (?:the ball )?out (?:from )?(?:of )?(?:the )?back\b|\bbuild(?:ing)? from (?:the )?back\b/, 'building from the back', 'Some of our best moves started deep in our own half.', 'It was good to see us build attacks from the back.'],
  [/\b(?:high press(?:ing)?|press(?:ed|ing)? (?:them |the opposition )?(?:high|from the front)|clos(?:ed|ing) (?:them )?down high|won (?:it|the ball) (?:back )?high)\b/, 'pressing high up the pitch', 'We gave them very little time to play out from the back.', 'The work off the ball started right up front.'],
  [/\b(?:won|winning|win|winning it|getting|got) (?:the ball |it |possession )?back (?:quickly|straight away)|\bcounter.?press/, 'quick ball recovery', 'As soon as we lost the ball, we were after it again.', 'We were quick to win possession back.'],
  [/\b(?:switch(?:es|ing|ed)? (?:of |the )?(?:play|ball)|chang(?:ed|ing) the point of attack)\b/, 'switching the play', 'It was good to see us spot the space on the far side.', 'We looked to move the ball from one side of the pitch to the other.'],
  [/\b(?:down (?:both |the |our )?(?:flanks?|wings?|wide areas)|us(?:e|ed|ing) (?:the |our )?width|wide players|out wide|wing play)\b/, 'using the width of the pitch', 'We looked dangerous when we got the ball out wide.', 'We made good use of the space down the flanks.'],
  [/\b(?:through balls?|passes? in behind|runs? (?:in )?behind)\b/, 'getting in behind', 'There was a real threat in behind the defence.', 'We kept looking for a way in behind.'],
  [/\b(?:one.?twos?|one.touch|two.touch|link.up play|quick combinations?)\b/, 'quick combinations', 'The quick exchanges were a joy to watch.', 'We looked sharp when we linked up in tight spaces.'],
  [/\b(?:(?:great|fantastic|lovely|brilliant|crisp|good|superb|excellent|quick|slick|beautiful|quality|better|much improved|sharp) (?:short |forward )?pass(?:ing|es)|moved (?:it|the ball) (?:quickly|well|beautifully)|pass(?:ed|ing) (?:it|the ball) (?:well|beautifully|quickly)|passing (?:was |looked )?(?:great|excellent|brilliant|superb|fantastic|spot on))\b/, 'quality of passing', 'The way we moved the ball was a real highlight.', 'Some of the passing was a pleasure to watch.'],
  [/\b(?:kept (?:the ball|possession)|patient (?:in possession|build.up|on the ball)|compos(?:ed|ure) (?:on|in) (?:the ball|possession)|ball retention)\b/, 'patience in possession', 'We took our time on the ball and waited for the pass to open up.', 'There was real composure in possession.'],
  [/\b(?:midfield (?:battled|bossed|dominated|controlled|ran|outstanding|was (?:brilliant|excellent))|(?:bossed|dominated|controlled|ran|won) (?:the )?(?:midfield|middle))\b/, 'strong midfield performance', 'The midfield put in a real shift in the middle of the park.', 'Our midfield had a big say in the game.'],
  [/\b(?:defend(?:ed|ing) (?:so |really |very )?(?:well|brilliantly|superbly|as a team|as a unit)|solid (?:at the back|defen[cs]e)|(?:brilliant|excellent|great|superb|fantastic|resolute|strong) defend(?:ing|ers)|defen[cs]e (?:was |were |looked )?(?:solid|brilliant|excellent|outstanding|superb)|defensive (?:display|shape|work))\b/, 'defensive organisation', 'The way we defended together deserves a mention.', 'There was a lot to like about our work at the back.'],
  [/\b(?:last.ditch (?:tackle|block)|goal.line clearance|cleared (?:it |one )?off the line|blocks? on the line)\b/, 'last-ditch defending', 'There was some vital defending right in front of goal.', 'We had to dig deep to keep the ball out at close quarters.'],
  [/\b(?:great|excellent|superb|big|brilliant|fine|fantastic|amazing|incredible|world class|outstanding|crucial|important|double) (?:\w+ )?saves?\b|\b(?:keeper|goalie) (?:was |played )?(?:superb|brilliant|outstanding|amazing|excellent|a blinder)|\b(?:pulled off|made) (?:a |some )?(?:\w+ )?saves?\b/, 'goalkeeping', 'Our keeper deserves plenty of credit for the work between the posts.', 'There was some fine work in goal, too.'],
  [/\b(?:counter.?attack\w*|on the break|quick transitions?|broke (?:forward )?(?:at pace|quickly))\b/, 'speed on the break', 'We looked a threat as soon as we won the ball back.', 'We were quick to turn defence into attack.'],
  [/\b(?:set pieces?|corners?|free kicks?) (?:were |was |looked )?(?:dangerous|a threat|excellent|brilliant|worked)|\b(?:dangerous|a threat) (?:from|at) (?:set pieces?|corners?|free kicks?)\b/, 'threat from set pieces', 'Our set plays gave the defence plenty to think about.', 'We looked dangerous from dead balls.'],
  [/\b(?:clinical|composed|sharp|ruthless) (?:finishing|in front of goal)|\btook our chances (?:well|brilliantly)/, 'composure in front of goal', 'There was a cool head to the finishing.', 'We showed real composure when the chances came.'],
  [/\b(?:never (?:gave up|stopped|quit|dropped (?:their|our) heads)|kept (?:going|battling|fighting|working)|fought (?:hard|back|to the end)|dug (?:in|deep)|heads (?:never |didn.t )?went? (?:back )?up|resilien(?:ce|t)|determination|character|fighting spirit)\b/, 'resilience', 'Even when it got tough, we kept going together.', 'The players kept digging in for each other.'],
  [/\b(?:work ?rate|worked (?:so |really |very )?hard|tireless|put in a shift|gave (?:it )?(?:everything|their all)|ran (?:their|our) socks off|effort from everyone)\b/, 'work rate', 'Everyone put in a shift for the team.', 'The effort across the pitch really stood out.'],
  [/\b(?:team ?work|team spirit|as a team|worked (?:well )?together|played for each other|backed each other|togetherness|whole squad|team effort|team performance|all round (?:display|performance))\b/, 'teamwork', 'What stood out was how well the players backed each other.', 'Everyone played their part in a proper team effort.'],
  [/\b(?:slow start|slow first half|started (?:slowly|slow|poorly)|took (?:a while|time) to (?:settle|get going))\b/, 'taking time to settle', 'It took us a little while to find our feet.', 'We needed a few minutes to settle into the game.'],
  [/\b(?:(?:strong|great|flying|bright|fast|brilliant|quick) start|started (?:well|brightly|strongly|fast)|straight out of the blocks|(?:on it|ready|sharp|strong) from the (?:first|opening) whistle)\b/, 'bright start', 'We were straight into our stride from kick-off.', 'The players set a good tempo early on.'],
  [/\b(?:(?:much )?(?:stronger|better|best|brilliant|superb|excellent|fantastic|great|strong|improved) (?:in the )?(?:second|2nd) half|(?:second|2nd) half (?:was |we were )?(?:much )?(?:better|brilliant|excellent|superb)|(?:improved|came alive|stepped (?:it )?up|came out (?:flying|stronger)|lifted the tempo) (?:in the (?:second|2nd) half|after (?:the break|half.?time)))\b/, 'improvement after the break', 'We really found our rhythm after the interval.', 'There was a real lift in our play after half-time.'],
  [/\b(?:strong finish|finished (?:strongly|well|on top)|kept pushing (?:right )?(?:until|to) the end)\b/, 'finishing strongly', 'We were still pushing as the final whistle approached.', 'We ended the game on the front foot.'],
  [/\b(?:subs?|substitutes?|bench|changes) (?:all )?(?:made|had|brought|gave|changed|lifted)|\bimpact (?:from|off) the bench/, 'impact of substitutes', 'The players coming off the bench made a real difference.', 'We got a real lift from the changes.'],
  [/\b(?:in training|on the training (?:pitch|ground)|worked on (?:in the week|during the week)|practised (?:during|in|all) the week)\b/, 'practice showing on match day', 'It was great to see the work from training come through on match day.', 'Some of the things we’ve been practising really came together.'],
  [/\b(?:debut(?:s|ants?)?|first (?:ever )?(?:game|match) (?:for|with) (?:us|the team|the club))\b/, 'a first appearance', 'Pulling on the shirt for the first time made the day extra special.', 'It was a big day for those pulling on the shirt for the first time.'],
  [/\b(?:a year older|years? (?:above|older)|older (?:team|side|opponents|age group)|playing up an age|played up an age)\b/, 'facing older opposition', 'Playing against an older side gave us a different challenge.', 'We had the extra challenge of facing older opponents.'],
  [/\b(?:windy|strong winds?|howling (?:wind|gale)|against the wind)\b/, 'windy conditions', 'The wind made judging the flight of the ball a challenge.', 'It was a tricky day to play in that wind.'],
  [/\b(?:rain(?:ing|y)?|downpour|wet (?:pitch|weather|conditions)|pouring down)\b/, 'wet conditions', 'The wet conditions added an extra challenge.', 'It was a soggy day for football.'],
  [/\b(?:muddy|heavy|boggy|waterlogged) (?:pitch|ground)|\bin the mud\b/, 'heavy pitch', 'It was hard going underfoot on a heavy pitch.', 'The pitch made it a real test of legs.'],
  [/\b(?:support from|supporters|cheering|touchline support|thanks? (?:to |you )?(?:all |the |our )?(?:parents|fans)|travelling support)\b/, 'touchline support', 'A big thank you to everyone who cheered us on.', 'It was lovely to hear the support from the touchline.'],
  [/\b(?:sportsmanship|fair play|played in (?:a )?(?:great|good|fantastic) spirit)\b/, 'sportsmanship', 'It was good to see the game played in such a positive spirit.', 'The spirit in which the game was played deserves a mention.'],
  [/\b(?:proud|pleased with (?:them|the team|the players)|credit to (?:them|the team))\b/, 'pride in the players', 'The players can be proud of their efforts.', 'Plenty for this group to be proud of.'],
  [/\b(?:(?:fast|quick) ?paced?|(?:fast|quick|high|brisk|frantic|fierce|relentless|lively|cracking) (?:tempo|pace)|(?:tempo|pace)(?: of (?:the )?(?:game|match))? (?:was |felt |stayed )?(?:really |very |so )?(?:high|fast|quick|frantic|relentless)|(?:fast|quick|frantic) (?:game|match)|(?:game|match) (?:was |felt )?(?:really |very |so )?(?:quick|fast|frantic)|(?:at |going )(?:a )?(?:100|hundred) (?:mph|miles an hour)|non ?stop action|(?:set|kept|pushed) (?:the )?(?:tempo|pace) high)\b/, 'high match tempo', 'There was hardly a moment to catch your breath.', 'The game moved at a cracking tempo.'],
  [/\b(?:end to end|(?:play|game|ball) (?:went|swung|moved) (?:back and forth|from (?:one )?end to (?:the other|end))|chances (?:at|up) both ends)\b/, 'end-to-end play', 'As soon as one attack ended, play was heading back the other way.', 'The action swung from one end of the pitch to the other.'],
  [/\b(?:(?:hard fought|tough|difficult|testing|challenging|hard|competitive) (?:game|match|fixture|contest|opposition)|(?:game|match|fixture) (?:was |proved )?(?:a |very |really )?(?:hard fought|tough|difficult|competitive)|(?:against|faced|facing) (?:a |an )?(?:very |really )?(?:strong|good|tough|excellent) (?:side|team|opposition))\b/, 'a demanding game', 'We had to work hard for everything we got.', 'It was a real test for the team.'],
  [/\b(?:(?:creat(?:ed|ing)|made|had|carved out) (?:lots of|a lot of|plenty of|loads of|some|several|many|numerous|so many) (?:good |great |clear cut )?(?:chances|openings|opportunities)|(?:lots of|plenty of|loads of) chances for us)\b/, 'chances created', 'We kept finding ways to get a sight of goal.', 'We gave ourselves plenty of opportunities in front of goal.'],
  [/\b(?:(?:great|brilliant|fantastic|electric|amazing|lively|superb) atmosphere|atmosphere (?:was |felt )?(?:great|fantastic|brilliant|electric|amazing|lively|superb))\b/, 'lively atmosphere', 'There was a real buzz around the pitch.', 'You could feel the energy on the touchline.'],
  [/\b(?:dominat(?:ed|ing) possession|control(?:led|ling) (?:the )?(?:ball|possession|play|game)|had (?:most|the majority) of (?:the )?(?:ball|possession))\b/, 'control of possession', 'We spent long spells on the ball, setting the rhythm of the game.', 'We saw plenty of the ball and used it to dictate the tempo.'],
  [/\b(?:played with (?:real |great |lots of |plenty of )?(?:intensity|energy)|(?:high|great|real) intensity|(?:full|bags) of energy)\b/, 'energetic play', 'There was a real spring in our step.', 'The energy the players brought to the game stood out.'],
  [/\b(?:tough|tricky|awful|terrible|difficult|testing|challenging|horrible) (?:weather|conditions)\b/, 'difficult conditions', 'The conditions gave the players an extra test.', 'It was a tough day to play football.'],
  [/\b(?:(?:great|lovely|quality|excellent|brilliant|fantastic|superb|beautiful|some good|really good) football|(?:great|strong|brilliant|excellent|fantastic|superb|solid) performance|one of our best (?:games|performances|displays))\b/, 'quality of play', 'Some of the football we played was a joy to watch.', 'There was a lot to enjoy about the way we played.'],
  [/\b(?:game|match|story|tale) of (?:two|2) halves\b/, 'contrasting halves', 'The game had a very different feel after the break.', 'The two halves could hardly have been more different.'],
  [/\b(?:wasteful in front of goal|missed (?:some|a few|too many|our|several) (?:good |big )?chances|(?:couldn.t|could not|didn.t|did not|struggled to) (?:finish|convert|take) (?:the |our |those )?(?:chances|opportunities))\b/, 'chances went begging', 'We had openings and will look to make more of them.', 'We could have been sharper in front of goal.'],
  [/\b(?:won|winning|picked up|first to|strong on) (?:most of |all )?(?:the |our )?second balls?\b/, 'getting to second balls', 'We were quick to pick up the loose ball.', 'We did well to get to the second ball.'],
  [/\b(?:movement off the ball|off the ball (?:movement|runs)|runs off the ball|created space for (?:each other|one another))\b/, 'movement off the ball', 'Our runs gave the player on the ball options.', 'Our movement helped us find space for each other.'],
  [/\b(?:kept (?:our|their) shape|stayed compact|held (?:our|their) shape|kept it tight at the back)\b/, 'staying compact in defence', 'We kept our shape well without the ball.', 'We stayed compact and worked together at the back.'],
]

const plain = text => text.toLowerCase().replace(/[^a-z]+/g,' ').trim()

export const commentLimit = 8000

// These short topic labels also support old posts and the hidden view.
export function socialComments(input) {
  if (input == null || input === '') return []
  if (typeof input !== 'string' || input.length > commentLimit) throw Object.assign(new Error('Check the report comments.'), { statusCode: 400 })
  const text = input.toLowerCase().replace(/[’]/g,"'").replace(/https?:\/\/\S+|\S+@\S+/g,'')
    .replace(/[-\u2010-\u2015\u2212]/g,' ').replace(/[^\S\n]+/g,' ')
  const matches = []
  const normalized = plain(text)
  for (const clause of text.split(/[.!?;\n,]|\b(?:but|however|although|while|whereas)\b/)) {
    // Preserve an explicit self-assessment without reversing other negations.
    const ownMisses = /^(?:we )?(?:couldn.t|could not|didn.t|did not|struggled to) (?:finish|convert|take) (?:the |our |those )?(?:chances|opportunities)$/.test(clause.trim())
    // Skip doubtful praise, the other team's actions and ideas for future sessions.
    if (!ownMisses && /\b(?:not|never managed|no|lack\w*|poor|bad|struggl\w*|failed|disappoint\w*|unable|unsuccessful|weak|trouble|need(?:s|ed)? to|next time|(?:did|was|were|could|should|do|does|would)n'?t|ignore|instructions?|prompt|repeat|include|print|password|medical|injur\w*)\b/.test(clause)) continue
    if (/\b(?:they|their (?:keeper|goalie|players|team|defen[cs]e|midfield|press|passing|work rate|subs)|(?:opposition|opponents?|other (?:side|team)|visitors|hosts)(?:'s?| (?!high\b|from the front\b)\w+))\b/.test(clause)) continue
    for (const [id,[pattern,,first,second]] of observations.entries()) {
      if (!pattern.test(clause) || matches.some(item => item.id === id)) continue
      const choices = [first,second].flatMap((line,index) => normalized.includes(plain(line)) ? [] : [index])
      if (choices.length) matches.push({ id, choices })
    }
  }
  return matches.slice(0,6)
}

export function commentIntake(details) {
  return details.map(item => observations[item.id]?.[1]).filter(Boolean)
}

// Keep a local comparison for the duration of this request. Neither the
// submitted wording nor this function is part of the prompt or saved story.
export function socialSubmission(input) {
  const details = socialComments(input)
  const original = plain(input || '')
  const clauses = (input || '').split(/[.!?;\n]/).map(plain).filter(s => s.split(' ').length >= 3)
  return { details, copied: post => {
    const words = plain(post)
    return Boolean(words && (original.includes(words) || clauses.some(line => (' ' + words + ' ').includes(' ' + line + ' '))))
  } }
}

export function commentPlan(details, choices) {
  const order = Array.isArray(choices) ? choices.filter(item => Array.isArray(item) && Number.isInteger(item[0]) && details[item[0]]) : []
  const selected = [...new Set([...order.map(item => item[0]), ...details.keys()])].slice(0,2)
  return selected.map(index => {
    const detail = details[index]
    const voice = order.find(item => item[0] === index)?.[1]
    return [detail.id, detail.choices.includes(voice) ? voice : detail.choices[0]]
  })
}

export function commentText(story) {
  if (!Array.isArray(story?.comments)) return ''
  return story.comments.slice(0,2).map(([id, voice]) =>
    Number.isInteger(id) && [0,1].includes(voice) ? observations[id]?.[voice+2] : '').filter(Boolean).join(' ')
}
