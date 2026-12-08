/* eslint-disable */
/* Ported trusted v70 reference; DOM and lifecycle access are scoped by React. */
import { mountFirst250Counter } from './first250-counter.js'
export default function mountReference(scope) {
scope.onDispose(mountFirst250Counter(scope));
const { document, window, fetch, addEventListener, matchMedia, IntersectionObserver, setTimeout, clearTimeout, setInterval, clearInterval } = scope;
const menu=document.querySelector('.menu-toggle');
const nav=document.querySelector('.main-nav');
function closeMenu(){menu?.setAttribute('aria-expanded','false');nav?.classList.remove('open')}
menu?.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')!=='true';menu.setAttribute('aria-expanded',String(open));nav.classList.toggle('open',open)});
nav?.querySelectorAll('a').forEach(a=>a.addEventListener('click',closeMenu));
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu()});

const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
if(!reduced&&'IntersectionObserver' in window){document.documentElement.classList.add('js-motion');const io=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('visible');io.unobserve(e.target)}}),{threshold:.08});document.querySelectorAll('.reveal').forEach(el=>io.observe(el))}
const progress=document.querySelector('.scroll-progress');
function updateProgress(){const height=document.documentElement.scrollHeight-innerHeight;if(progress)progress.style.width=(height>0?scrollY/height*100:0)+'%'}
addEventListener('scroll',updateProgress,{passive:true});addEventListener('resize',updateProgress);updateProgress();

const views={coach:{image:'coach-light.webp',alt:'Coach home with next session, next match and team activity',kind:'mobile',title:'Know what needs your attention.',copy:'See the next session, the next match and outstanding availability from your team home.'},parent:{image:'parent-matchday.webp',alt:'Parent match details with venue, kit and player availability',kind:'mobile',title:'The plan, without the guesswork.',copy:'Parents see the fixture, arrival time, kit and availability for their linked player.'},club:{image:'club-settings-simon.webp?v=76',alt:'Cambourne Town FC club settings with shared club identity, contact details, and home and away kits',kind:'desktop',title:'A shared home for your teams.',copy:'Club tools and team access keep the organisation connected while each squad gets on with its football.'}};
document.querySelectorAll('.feature-layout').forEach(section=>{section.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>{const view=views[button.dataset.view];section.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));const img=section.querySelector('[data-view-image]');img.src='/marketing-v70/assets/'+view.image;img.alt=view.alt;img.className=view.kind;const device=section.querySelector('[data-view-kind]');if(device)device.dataset.viewKind=view.kind;section.querySelector('[data-view-title]').textContent=view.title;section.querySelector('[data-view-copy]').textContent=view.copy;const caption=section.querySelector('[data-view-caption]');if(caption)caption.textContent=view.kind==='desktop'?'Screens from Football Player in a web browser':'Screens from the Football Player mobile app'}))});

const screens={"setup-team":["setup-team.webp","Create a team account with team name and sign-in details"], "setup-players":["setup-players.webp","Add a player with squad details and parent contact options"], "setup-fixture":["setup-fixture.webp","Create a match fixture with team, opponent and fixture type"], "setup-squad":["setup-squad.webp","Select the matchday squad and choose who receives notifications"], "setup-game":["setup-game.webp","Game Mode live controller with score, match timer and match event controls"], "setup-conclude":["setup-conclude.webp","Confirm the final result to conclude a match"],coach:['coach-light.webp','Coach team home'],squad:['lineup-mobile.webp','Match squad and formation'],fixture:['fixture-mobile.webp','Match details with arrival time, venue and kit'],live:['live-mobile.webp','Game Mode live event controls'],alerts:['match-notifications.webp','Football Player match alert notifications']};
// Keep the selected screenshot beside its step on phones, rather than below the whole list.
document.querySelectorAll('.walkthrough').forEach(walkthrough=>{
 const buttons=[...walkthrough.querySelectorAll('[data-walk]')];
 const visual=walkthrough.querySelector('.walk-visual');
 if(!visual||!buttons.length)return;
 const originalParent=visual.parentElement;
 const mobile=window.matchMedia('(max-width: 620px)');
 visual.id='walkthrough-preview';
 visual.setAttribute('role','region');
 visual.setAttribute('aria-label','Selected setup screenshot');
 let selected=buttons.find(button=>button.getAttribute('aria-pressed')==='true')||buttons[0];
 function placePreview(){
  buttons.forEach(button=>{
   button.setAttribute('aria-controls',visual.id);
   if(mobile.matches)button.setAttribute('aria-expanded',String(button===selected));
   else button.removeAttribute('aria-expanded');
  });
  if(mobile.matches)selected.after(visual);
  else originalParent.append(visual);
 }
 buttons.forEach(button=>button.addEventListener('click',()=>{
  selected=button;
  buttons.forEach(other=>other.setAttribute('aria-pressed',String(other===button)));
  const [file,alt]=screens[button.dataset.walk];
  const img=visual.querySelector('[data-walk-image]');
  img.src='/marketing-v70/assets/'+file;img.alt=alt;
  visual.querySelector('[data-walk-caption]').textContent=button.dataset.caption;
  placePreview();
  // Moving the previous panel can shift a later step above the viewport.
  if(mobile.matches)button.scrollIntoView({block:'start',behavior:'instant'});
 }));
 mobile.addEventListener('change',placePreview);
 placePreview();
});

const demo=document.querySelector('[data-demo]');
if(demo){
 const squad=[[1,'Oliver Reed','Goalkeeper'],[4,'Noah Brooks','Defender'],[7,'Maya Collins','Midfielder'],[8,'Leo Bennett','Midfielder'],[9,'Alex Morgan','Forward'],[10,'Amelia Shaw','Forward'],[11,'Theo Clarke','Winger'],[14,'Isla Parker','Winger']];
 const notifications=demo.querySelector('[data-notifications]'),original=notifications.innerHTML,picker=demo.querySelector('.scorer-picker'),screen=demo.querySelector('[data-scorer-screen]'),goal=demo.querySelector('[data-event="goal"]'),parent=demo.querySelector('.parent-device');
 const feedback=demo.querySelector('[data-demo-feedback]'),buttons=[...demo.querySelectorAll('[data-event]')];
 // A tab-local first-use hint, never a visitor identifier or network event.
 const goalCueKey='fp-demo-goal-used-v1';
 let goalUsed=false;
 try{goalUsed=sessionStorage.getItem(goalCueKey)==='1'}catch{}
 goal.classList.toggle('goal-first-use',!goalUsed);
 function dismissGoalCue(){
  goal.classList.remove('goal-first-use');
  if(goalUsed)return;
  goalUsed=true;
  try{sessionStorage.setItem(goalCueKey,'1')}catch{}
 }
 let home=0,away=0,phase='first',minute=23;

 const clubhouse=demo.querySelector('.clubhouse-demo');
 const clubhouseGoal=clubhouse?.querySelector('[data-clubhouse-celebration]');
 const clubhouseReplay=clubhouse?.querySelector('[data-clubhouse-replay]');
 const clubhouseScore=clubhouse?.querySelector('[data-clubhouse-score]');
 let clubhouseTimer,clubhouseLandingTimer,lastClubhouseGoal;
 function hideClubhouseGoal(){
  clearTimeout(clubhouseTimer);
  clearTimeout(clubhouseLandingTimer);
  if(clubhouseGoal){
   clubhouseGoal.hidden=true;
   clubhouseGoal.classList.remove('is-landing');
  }
  clubhouseScore?.classList.remove('clubhouse-score-landed');
 }
 function landClubhouseGoal(){
  if(reduced||!clubhouseGoal||!clubhouseScore){hideClubhouseGoal();return}
  const card=clubhouseGoal.getBoundingClientRect(),score=clubhouseScore.getBoundingClientRect();
  if(!card.width||!card.height||!score.width||!score.height){hideClubhouseGoal();return}
  const dx=score.left+score.width/2-card.left-card.width/2;
  const dy=score.top+score.height/2-card.top-card.height/2;
  const scale=Math.min(score.width/card.width,score.height/card.height);
  clubhouseGoal.style.setProperty('--goal-landing-x',`${dx}px`);
  clubhouseGoal.style.setProperty('--goal-landing-y',`${dy}px`);
  clubhouseGoal.style.setProperty('--goal-landing-scale',String(scale));
  clubhouseGoal.classList.add('is-landing');
  clubhouseLandingTimer=setTimeout(()=>{
   hideClubhouseGoal();
   void clubhouseScore.offsetWidth;
   clubhouseScore.classList.add('clubhouse-score-landed');
  },700);
 }
 function showClubhouseGoal(){
  if(!clubhouseGoal||!lastClubhouseGoal)return;
  hideClubhouseGoal();
  clubhouseGoal.querySelector('[data-clubhouse-goal-detail]').textContent=lastClubhouseGoal.detail;
  clubhouseGoal.querySelector('[data-clubhouse-goal-score]').textContent=lastClubhouseGoal.score;
  void clubhouseGoal.offsetWidth;
  clubhouseGoal.hidden=false;
  clubhouseTimer=setTimeout(landClubhouseGoal,reduced?4500:3400);
 }
 function celebrateClubhouse(detail){
  if(!clubhouseGoal)return;
  lastClubhouseGoal={detail,score:`${home} : ${away}`};
  clubhouseReplay.hidden=false;
  showClubhouseGoal();
 }
 clubhouseReplay?.addEventListener('click',showClubhouseGoal);
 function update(){if(clubhouse){clubhouse.querySelector('[data-clubhouse-score]').textContent=`${home} : ${away}`;clubhouse.querySelector('[data-clubhouse-minute]').textContent=phase==='finished'?'FT':phase==='half'?'HT':`${minute}′`;clubhouse.querySelector('[data-clubhouse-fixture]').dataset.fixtureState=phase==='finished'?(home>away?'won':home<away?'lost':'drawn'):'live';clubhouse.querySelectorAll('[data-clubhouse-live-count]').forEach(el=>{el.textContent=phase==='finished'?'5':'6'})}demo.querySelector('[data-score]').textContent=`${home} : ${away}`;demo.querySelector('[data-match-phase]').textContent=phase==='finished'?'Full-time':phase==='half'?'Half-time':`${phase==='first'?'First':'Second'} half · ${minute}′`;demo.querySelector('[data-half-label]').textContent=phase==='half'?'Second half':'Half-time';buttons.forEach(button=>button.disabled=phase==='finished'||(phase==='half'&&['goal','opposition'].includes(button.dataset.event))||(phase==='second'&&button.dataset.event==='half'))}
 function closePicker(restore=true){picker.hidden=true;screen.inert=false;goal.setAttribute('aria-expanded','false');if(restore)goal.focus()}
 function notify(title,copy){
  const alert=document.createElement('div');alert.className='notification pop';const logo=document.createElement('img');logo.src='/marketing-v70/assets/fp-logo.webp';logo.alt='';const body=document.createElement('div'),heading=document.createElement('div');heading.className='notification-head';const brand=document.createElement('strong');brand.textContent='Football Player';const time=document.createElement('span');time.textContent='now';heading.append(brand,time);const text=document.createElement('p'),bold=document.createElement('b');bold.textContent=title;text.append(bold,document.createElement('br'),document.createTextNode(copy));body.append(heading,text);alert.append(logo,body);notifications.querySelector('.notification-placeholder')?.remove();notifications.prepend(alert);while(notifications.children.length>3)notifications.lastElementChild.remove();
  if(matchMedia('(max-width: 700px)').matches){parent.focus({preventScroll:true});parent.scrollIntoView({behavior:reduced?'auto':'smooth',block:'center'})}
 }
 squad.forEach(([number,name,position])=>{const button=document.createElement('button');button.type='button';button.className='squad-player';const shirt=document.createElement('span');shirt.className='squad-shirt';shirt.textContent=number;const detail=document.createElement('span'),playerName=document.createElement('strong'),role=document.createElement('small');playerName.textContent=name;role.textContent=position;detail.append(playerName,role);button.append(shirt,detail);button.setAttribute('aria-label',`${name}, shirt ${number}`);button.addEventListener('click',()=>{if(picker.hidden||phase==='finished'||phase==='half')return;home++;closePicker();update();celebrateClubhouse(`${name} · Riverside U14`);feedback.textContent=`Goal recorded for ${name}.`;notify('Goal update',`${name} scored for Riverside U14 (${minute}′). Riverside U14 v Oakfield U14. Score ${home} - ${away}.`)});demo.querySelector('[data-demo-squad]').append(button)});
 goal.setAttribute('aria-expanded','false');
 buttons.forEach(button=>button.addEventListener('click',()=>{
  if(phase==='finished')return;const type=button.dataset.event;
  if(type==='goal'){if(phase==='half')return;dismissGoalCue();picker.hidden=false;screen.inert=true;goal.setAttribute('aria-expanded','true');picker.querySelector('[data-cancel-scorer]').focus();return}
  if(type==='opposition'){if(phase==='half')return;away++;celebrateClubhouse('Oakfield U14');feedback.textContent='Goal recorded for Oakfield U14.';notify('Opposition goal',`Oakfield U14 scored (${minute}′). Riverside U14 v Oakfield U14. Score ${home} - ${away}.`)}
  if(type==='half'){hideClubhouseGoal();if(phase==='first'){phase='half';minute=40;feedback.textContent='Half-time recorded.';notify('Half-time',`It is half-time for Riverside U14 v Oakfield U14. Score ${home} - ${away}.`)}else if(phase==='half'){phase='second';minute=41;feedback.textContent='Second half started.';notify('Second half started',`The second half has started for Riverside U14 v Oakfield U14. Score ${home} - ${away}.`)}}
  if(type==='full'){hideClubhouseGoal();phase='finished';feedback.textContent='Full-time. Ready for the coach to review.';notify('Full time',`The match is full time for Riverside U14 v Oakfield U14. Score ${home} - ${away}.`)}
  update();
 }));
 picker.querySelector('[data-cancel-scorer]').addEventListener('click',()=>closePicker());
 picker.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();closePicker()}});
 demo.querySelector('[data-reset]').addEventListener('click',()=>{hideClubhouseGoal();lastClubhouseGoal=undefined;if(clubhouseReplay)clubhouseReplay.hidden=true;home=0;away=0;phase='first';minute=23;closePicker(false);notifications.innerHTML=original;feedback.textContent='Try recording a goal.';update()});
 demo.querySelector('[data-back-scoring]').addEventListener('click',()=>{const target=goal.disabled?demo.querySelector('[data-event="half"]'):goal;(target.disabled?demo.querySelector('[data-reset]'):target).focus({preventScroll:true});demo.querySelector('.scorer-device').scrollIntoView({behavior:reduced?'auto':'smooth',block:'center'})});
}


document.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));let count=0;document.querySelectorAll('[data-category]').forEach(row=>{const show=button.dataset.filter==='all'||row.dataset.category===button.dataset.filter;row.hidden=!show;if(show)count++});document.querySelector('[data-filter-status]').textContent=`Showing ${count} ${count===1?'area':'areas'}. On a phone, swipe across the table to compare providers.`}));

async function loadStats(){const els=document.querySelectorAll('[data-stat]');if(!els.length)return;const status=document.querySelector('[data-stats-status]');let stats=null;try{const stored=JSON.parse(sessionStorage.getItem('fp-v3-stats')||'null');if(stored&&Date.now()-stored.cachedAt<300000)stats=stored.data}catch{}
try{if(!stats){const config=window.FP_STATS;if(!config)throw Error('No configuration');const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),10000);try{const response=await fetch(config.endpoint,{headers:{apikey:config.key},signal:controller.signal});if(!response.ok)throw Error('Unavailable');[stats]=await response.json();if(!stats)throw Error('No totals')}finally{clearTimeout(timeout)}try{sessionStorage.setItem('fp-v3-stats',JSON.stringify({data:stats,cachedAt:Date.now()}))}catch{}}
els.forEach(el=>{const raw=stats[el.dataset.stat];const n=(typeof raw==='number'||(typeof raw==='string'&&raw.trim()!==''))?Number(raw):NaN;const valid=Number.isInteger(n)&&n>=0;el.toggleAttribute('data-unavailable',!valid);el.textContent=valid?new Intl.NumberFormat('en-GB').format(n):'Unavailable'});const date=new Date(stats.updated_at);status.textContent='Football Player activity'+(Number.isNaN(date.getTime())?'':' · Updated '+new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/London',timeZoneName:'short'}).format(date));}catch{els.forEach(el=>{el.setAttribute('data-unavailable','');el.textContent='Unavailable'});status.textContent='Activity totals are temporarily unavailable. Please try again later.'}}
loadStats();

}
