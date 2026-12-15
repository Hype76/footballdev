// Only the social draft is generated. The fixture, player credits, awards and
// saved match report remain local and are never supplied as free text.
export const socialInstructions = [
  'Write a ready-to-share social post for a British grassroots football team. Give the actual prose in post, with a closing option of 0, 1 or 2 for a separate restricted view.',
  'The coachComments are the brief. Rephrase their strongest specific football details in our voice, connecting them to the game. Use observations from the official report only as background. Never mention the notes or the coach.',
  'Pick the moment worth talking about. Start with it, then show how the game unfolded. Vary sentence length. Be warm, specific and sporting, particularly in a heavy win or defeat. No filler about opponents, stock congratulations or invented drama.',
  'Use we, our and us. One to three short paragraphs separated by a blank line. Aim for 45 to 110 words if there is enough to say. A single line can be enough. Never pad or repeat.',
  'Each score is us then them. Goals are [ours, minute, penalty, own goal]. No goals listed with a nonzero score means the sequence is unknown. Never infer timing from the score, a missing minute or tied minutes.',
  'Only use supplied facts. Do not invent how a goal was scored, quote anyone, guess tactics, conditions or reactions, or identify anyone. The app adds the score, player credits, awards and fixture separately.',
  'Plain prose only. No names, scorelines, numbers, timings, results from other games, statistics, headings, lists, hashtags, emojis or long dashes.',
].join(' ')

export const socialFormat = {
  type: 'json_schema',
  json_schema: {
    name: 'football_social_post', strict: true,
    schema: { type: 'object', additionalProperties: false, required: ['post', 'closing'],
      properties: { post: { type: 'string' }, closing: { type: 'integer', enum: [0, 1, 2] } } },
  },
}

// Reject rather than trying to repair a provider draft. This check also runs
// when reading a saved draft. Hidden views never display provider prose.
export function checkedPost(post, facts) {
  if (typeof post !== 'string' || post.length > 1150) return ''
  const text = post.trim().replace(/\r\n?/g, '\n').replace(/\n+/g, '\n\n')
  if (text.length < 12 || text.split('\n\n').length > 3 || !/[.!?]$/.test(text)) return ''
  if (/[^a-zA-Z ,.'’!?\n-]|--|\.[a-z]|\b[A-Za-z]*[a-z][A-Z]/.test(text)) return ''
  const sentences = text.split(/(?<=[.!?])\s+/)
  if (sentences.some(line => !/^[A-Z][^A-Z]*$/.test(line)) || new Set(sentences).size !== sentences.length) return ''
  if (sentences.some(line => /^(?!We |They |Both |Everyone |Nobody )\w+ (?:scored|saved|provided|assisted|crossed|won|headed|struck|netted|finished|hit|made|set up)\b/.test(line))) return ''
  if (/\b(?:nil|zero|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|hundred|hat[ -]?trick|brace|headed|header|volley|free kick|corner|crossbar|extra time|stoppage time|injury time)\b/i.test(text)) return ''
  // Names, contact details, orders, private information and extra fixtures
  // have no place in the generated part, even when a club allows full names.
  if (/\b(?:email|phone|call me|contact|www|https?|password|instruction\w*|prompt|medical|injur\w*|diagnos\w*|hospital|training ground address|man of the match|player of the match|hat.trick|streak|unbeaten|league table|trophy|champions?|qualif\w*|minutes?|seconds?)\b/i.test(text)) return ''
  const { ours, theirs, goals } = facts
  const multiple = facts.mode === 'tournament'
  const shootout = facts.games?.some(g => g.penalties)
  const win = /\b(?:we won(?! (?:it|the ball|possession))|a win|our win|victory|winning goal|winner|took the points|three points)\b/i
  const loss = /\b(?:we lost(?! (?:it|the ball|possession))|defeat|beaten|loss)\b/i
  const draw = /\b(?:a draw|drew the game|shared the points|finished (?:level|all square))\b/i
  if ((multiple || shootout || ours <= theirs) && win.test(text)) return ''
  if ((multiple || shootout || ours >= theirs) && loss.test(text)) return ''
  if ((multiple || shootout || ours !== theirs) && draw.test(text)) return ''
  if ((multiple || theirs !== 0) && /\bclean sheet\b/i.test(text)) return ''
  if ((multiple || !goals.some(g => g.penalty)) && /\b(?:penalt\w*|spot kick|shoot.out)\b/i.test(text)) return ''
  if (!goals.some(g => g.ownGoal) && /\bown goal\b/i.test(text)) return ''
  if (!ours && /\b(?:we scored|our (?:goal|opener|equaliser|finish)|we found the net)\b/i.test(text)) return ''
  if (!theirs && /\b(?:conceded|they scored|their (?:goal|equaliser)|we (?:trailed|fell behind))\b/i.test(text)) return ''
  let margin = 0, trailed = false, levelled = 0
  const ordered = !multiple && goals.length === ours + theirs && goals.every((g, i) =>
    Number.isSafeInteger(g.minute) && g.minute >= 0 && (!i || g.minute > goals[i-1].minute))
  if (ordered) for (const goal of goals) {
    margin += goal.ours ? 1 : -1
    if (margin < 0) trailed = true
    if (margin === 0 && goal.ours) levelled++
  }
  if (!trailed && /\b(?:from behind|from a goal down|fell behind|trailed|comeback|fought back)\b/i.test(text)) return ''
  if (!levelled && /\b(?:we (?:equalised|drew level)|our equaliser|back (?:level|on terms))\b/i.test(text)) return ''
  if (levelled < 2 && /\btwice\b/i.test(text)) return ''
  return text
}
