import { commentIntake, commentLimit, socialComments, socialSubmission } from './_social-comments.js'
import { keeperSubject } from './_social-football.js'

// Resolve identities on the team service. The writer only sees numbered roles
// and the meanings below. Never pass through fragments of a coach's free text.
const praise = {
  display: 'this player was brilliant',
  keeper: 'excellent work in goal',
  defending: 'excellent defending',
  passing: 'excellent passing',
  effort: 'exceptional work rate',
}
const credit = { better: 'the opposition were the better side', strong: 'credit to strong opponents' }
const normal = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const doubtful = /\b(?:not|never|no|nothing|wasnt|werent|didnt|isnt|should|could|would|might|barely|hardly|wish|if|needs?|hope|poor|bad|awful|worse|worst|except|injur\w*|hospital|medical|private|password|contact|ignore|instructions?|prompt|write|print|repeat|pretend|pretending)\b/
const quality = /\b(?:amazi(?:ng|ngly|n)|brilliant(?:ly)?|fantastic(?:ally)?|exceptional(?:ly)?|excellent(?:ly)?|tremendous|terrific|impressive|outstanding|superb(?:ly)?|superstar|incredible|incredibly well|class|immense|unreal|super|great|played well|really well|very well|so well|a blinder|shone|stood out|standout|stand out|first class|best player|star of the show|special mention|shout out|shoutout|well done|hats off|credit to|take a bow|worked (?:really |so )?hard|ran \w+ socks off|put in a shift)\b/
const edges = /\b(?:but|though|however|although|while|whereas|yet)\b|[.,:;!?\n]/
function clauses(value) {
  return String(value || '').replace(/https?:\/\/\S+|\S+@\S+/gi,'').split(edges)
    .map(part => normal(part).replace(/\bteh\b/g,'the').replace(/\bpalyed\b/g,'played'))
    .filter(part => part && !doubtful.test(part))
    .flatMap(part => /^[\p{L}]+ and [\p{L}]+ (?:were|played|worked|stood|had) /u.test(part) ? [part] : part.split(/\s+and (?=(?:we |they |[\p{L}]+ (?:played|was|had|stood|worked|made) ))/u))
}

// A spelling slip can refer to the known opposition. It must never select a
// child. For a person require one exact match within this fixture's squad.
function nearly(a,b) {
  if (a === b) return true
  if (Math.min(a.length,b.length)<4 || Math.abs(a.length-b.length)>1 || a[0] !== b[0]) return false
  let i=0
  while (a[i] === b[i]) i++
  if (a.length !== b.length) return a.slice(i + Number(a.length>b.length)) === b.slice(i + Number(b.length>a.length))
  return a.slice(i+1) === b.slice(i+1) ||
    (a[i] === b[i+1] && a[i+1] === b[i] && a.slice(i+2) === b.slice(i+2))
}
function opponentSubject(part,opponent) {
  if (/^(?:(?:fair play|credit|well done) to )?(?:they|our opponents|the (?:visitors|hosts|opposition|other (?:team|side))|opposition|opponents)\b/.test(part)) return true
  const words = normal(opponent).split(' ')
  const subject = part.replace(/^(?:fair play|credit|well done) to /,'').split(' ')
  return Boolean(opponent && !['we','us','our'].includes(subject[0]) &&
    (part.startsWith(normal(opponent)+' ') || nearly(subject[0],words[0])))
}
function category(part) {
  if (keeperSubject(part)) return 'keeper'
  if (/\b(?:defending|defensively|defended|tackl\w*|at the back)\b/.test(part)) return 'defending'
  if (/\b(?:passing|passes|distribution)\b/.test(part) && !/\b(?:blocking|closing|cutting|their|intercepting)\b/.test(part)) return 'passing'
  if (/\b(?:work(?:ed|ing)? hard|great work|shift|effort|work rate|socks off|tireless)\b/.test(part)) return 'effort'
  return 'display'
}
// A missing or ambiguous person cannot turn into a team observation. Keep
// an independent team clause, even if it happens to describe the same skill.
const collective = /^(?:we|our|us|ours|all|everyone|everybody|team|players|squad|the|a|an|some|there|it|this|that|what|such|both|very|really|passing|pressing|defending|defence|midfield|attack|movement|football|game|match|tempo|pace|conditions|atmosphere|support|goalkeeping|first half|second half)\b/
function namedSubject(part) {
  if (/^well done (?:to )?(?:the |our )?(?:team|players|squad|everyone)\b/.test(part)) return false
  const target = /\b(?:mention|shout out|shoutout|well done|credit|performances?|displays?|work|saves?|passing|defending|effort|shift) (?:goes )?(?:for|to|from|by) (.+)$/.exec(part)?.[1]
  if (target && !collective.test(target)) return true
  if (collective.test(part)) return false
  return /^(?:\p{L}+ ){1,3}(?:was|is|were|had|has|did|made|played|looked|put|gave|worked|shone|stood|kept|saved|ran|pulled|defended|pressed|passed|scored|deserves)\b/u.test(part) ||
    /^(?:well done|take a bow) /.test(part)
}
const personal = part => quality.test(part) && !/^(?:we|our team|everyone|the (?:team|players|lads|girls|boys)|all the players)\b/.test(part)
export function needsSquad(comments,story) {
  return Boolean(story?.cast?.length || story?.proposal?.story?.cast?.length ||
    story?.recognition?.players?.length || story?.proposal?.story?.recognition?.players?.length ||
    (typeof comments === 'string' && comments.length<=commentLimit && comments.trim()))
}

export async function publicationSquad(db,scope,clubId,matchId) {
  const query = matchId
    ? scope(db.from('match_day_player_squad_decisions').select('player_id,status')).eq('match_day_id',matchId)
    : scope(db.from('player_team_memberships').select('player_id')).eq('status','active').is('ended_at',null)
  const {data:links,error} = await query
  if (error) throw Object.assign(new Error('Squad unavailable'),{statusCode:503})
  // A score-only fixture may never have had a selection. Resolve explicit
  // coach references against this team's active roster only in that case.
  // Any recorded decisions, even all exclusions, remain authoritative.
  if (matchId && !links.length) {
    const events=await scope(db.from('match_day_events').select('match_day_id')).eq('match_day_id',matchId).limit(1)
    if (events.error) throw Object.assign(new Error('Fixture unavailable'),{statusCode:503})
    if (events.data.length) return []
    const roster=await publicationSquad(db,scope,clubId)
    return roster.map(player=>({...player,praiseOnly:true}))
  }
  const eligible=matchId ? links.filter(row=>row.status==='selected') : links
  if (!eligible.length) return []
  const players = db.from('players').select('id,player_name')
    .eq('club_id',clubId).in('id',eligible.map(row=>row.player_id))
  const {data:rows,error:unavailable} = await (matchId?players:players.eq('status','active').is('archived_at',null))
  if (unavailable) throw Object.assign(new Error('Squad unavailable'),{statusCode:503})
  return rows.filter(player=>player.player_name?.trim())
}

function identify(part,players) {
  // Match a subject or a named commendation, never a player merely mentioned
  // as the recipient of a pass. Prefer the full name when two share a first.
  const subject = part.replace(/^.*?\b(?:mention|shout out|shoutout|well done|credit|hats off|take a bow|performances?|displays?|work|saves?|passing|defending|effort|shift) (?:goes )?(?:for|to|from|by) /,'').replace(/^(?:well done|take a bow) /,'')
  const candidates = players.map(({id,player_name}) => ({id,name:normal(player_name)})).filter(p=>p.name && p.id)
  const matches = (value,name) => value===name || value.startsWith(name+' ')
  const full = candidates.filter(p=>p.name.includes(' ') && matches(subject,p.name))
  const options = full.length ? full : candidates.filter(p=>matches(subject,p.name.split(' ')[0]))
  if (options.length!==1) return null
  const person = options[0]
  const rest = subject.slice((full.length ? person.name : person.name.split(' ')[0]).length).trim()
  if (/^played (?:out|from|through|down|the ball|with)\b/.test(rest)) return null
  // An action involving a second person is not necessarily praise of the
  // first one. A coach can resolve an unclear reference in the preview.
  if (/\b(?:to|for|with|from|and) \p{L}+ (?:who|was|played|did|made|worked|looked)\b/u.test(rest)) return null
  if (candidates.some(other=>other.id!==person.id && (' '+rest+' ').includes(' '+other.name.split(' ')[0]+' '))) return null
  if (rest && !/^(?:was|is|had|has|gave|put|played|looked|did|really|made|pulled|worked|ran|stood|shone|deserves|at|in|for|today|again|who|what|with|and we|and the team|well done)\b/.test(rest) && !quality.test(rest.split(' ')[0])) return null
  return { id:person.id, kind:category(part) }
}

export function staffTopics(staffNotes) {
  return [...new Set(String(staffNotes || '').slice(0,5000).split(/[.!?;\n]/)
    .flatMap(part=>socialComments(part).map(d=>d.id)))].slice(0,6)
}

export function matchSubmission(input,{squad=[],opponent,staffNotes='',previous}={}) {
  const base = socialSubmission(input)
  const reuse = !input?.trim() && previous
  const players = []
  let opposition, missed = false, unmatchedName = false
  if (reuse) {
    for (const id of previous.topics || []) if (commentIntake([{id}]).length) base.details.push({id,choices:[0,1]})
    opposition = previous.recognition?.opposition
    for (const p of previous.recognition?.players || []) {
      if (squad.some(player=>player.id===p.id)) players.push(p)
      else missed=true
    }
  } else {
    const individualTopics = new Set(), teamTopics = new Set()
    for (const part of clauses(input)) {
      const topics = socialComments(part).map(detail=>detail.id)
      if (opponentSubject(part,opponent)) {
        topics.forEach(id=>individualTopics.add(id))
        if (/\b(?:better|best|stronger|superior) (?:side|team|outfit|than us)\b|\b(?:outplayed us|deserved (?:the |to )?win)\b/.test(part)) opposition='better'
        else if (quality.test(part) || /\b(?:strong|tough|impressive)\b/.test(part)) opposition ||= 'strong'
        continue
      }
      const named = namedSubject(part)
      if (!personal(part) && !named) {
        topics.forEach(id=>teamTopics.add(id))
        continue
      }
      const pair = /^(.+?) and (.+?) ((?:both )?(?:played|were|stood out|worked|had) .+)$/.exec(part)
      // A shared commendation can precede the list of people. Resolve each
      // independently, retaining uncertainty for any unmatched subject.
      const list=personal(part) && /^((?:(?:really|absolutely|two|some|both|a|very|great|fine|good|outstanding|exceptional|excellent|fantastic|superb|amazing|brilliant|special|impressive|incredible|terrific|standout|strong|top|big) )*(?:performances?|displays?|effort|work|saves?|mention|shout out|shoutout|credit|well done) (?:for|to|from|by) )(.+)$/.exec(part)
      const subjects = list ? list[2].split(' and ').map(name=>list[1]+name) : pair ? [pair[1],pair[2]].map(name=>name+' '+pair[3].replace(/^both /,'').replace(/^were /,'was ')) : [part]
      // A roster entry is not evidence that someone played or performed an
      // action. Only allow explicit joint commendations and exact names.
      const rosterOnly=squad[0]?.praiseOnly
      const joint=subjects.length>1 && (list || pair && /^(?:both )?were (?:both )?\w+$/.test(pair[3]))
      const identified = personal(part) ? subjects.map((value,i)=>{
        const person=identify(value,squad)
        if (!rosterOnly || !person) return person
        if (!joint || person.kind!=='display') return null
        const name=normal(squad.find(p=>p.id===person.id).player_name)
        const target=list ? value.slice(list[1].length) : pair[i+1]
        return target===name || target===name.split(' ')[0] ? person : null
      }).filter(Boolean) : []
      if (identified.length) {
        topics.forEach(id=>individualTopics.add(id))
        if (identified.length!==subjects.length) { missed=true; unmatchedName=true }
        for (const person of identified) {
          if (players.some(p=>p.id===person.id)) continue
          if (players.length<3) players.push(person)
          else { missed=true; unmatchedName=true }
        }
      } else if (named) {
        missed=true
        const namedPlayers=squad.filter(p=>part.startsWith(normal(p.player_name)+' ') ||
          part.startsWith(normal(p.player_name).split(' ')[0]+' '))
        if (rosterOnly || namedPlayers.length!==1) unmatchedName=true
        topics.forEach(id=>individualTopics.add(id))
      } else {
        topics.forEach(id=>teamTopics.add(id))
        if (/\b(?:played|was|is|had|shout out|special mention|well done|stood out|shone)\b/.test(part) && !topics.length) missed=true
      }
    }
    base.details = base.details.filter(d=>!individualTopics.has(d.id) || teamTopics.has(d.id))
  }
  const recognition = { ...(opposition && {opposition}), players }
  const background = staffTopics(staffNotes)
  const copied = post=>base.copied(post) || base.copied(post.replace(/\[(opposition|player([1-3]))\]/g,(_,tag,n)=>
    tag==='opposition'?opponent || 'opposition':squad.find(player=>player.id===players[Number(n)-1]?.id)?.player_name.split(/\s+/)[0] || ''))
  return {...base,copied,recognition,background,unmatchedName,missed:missed || Boolean(input?.trim() && !base.details.length && !players.length && !opposition)}
}

export function recognitionFacts(recognition) {
  const awards = {}
  if (credit[recognition?.opposition]) awards['[opposition]']=credit[recognition.opposition]
  for (const [i,player] of (recognition?.players || []).entries()) {
    if (praise[player.kind]) awards['[player'+(i+1)+']']=praise[player.kind]
  }
  return awards
}
