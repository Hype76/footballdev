import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { parse } from '@babel/parser'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import QRCode from 'qrcode'
import { coachClubShareLink, COACH_CLUB_PROMOTION_TERMS } from '../src/lib/coach-club-promotion.js'

const root = process.cwd()
const modules = path.join(root, 'apps/coach-mobile/node_modules')
const promotionCode = 'FP-0123456789ABCDEF'
const promotionLink = coachClubShareLink(promotionCode)
const promotion = { code: promotionCode, shareUrl: promotionLink, qr: await QRCode.toDataURL(promotionLink, { margin: 4, width: 640 }), terms: COACH_CLUB_PROMOTION_TERMS }
const source = await readFile(process.env.COACH_SCROLL_SOURCE || 'apps/coach-mobile/App.js', 'utf8')
const nodes = parse(source, { sourceType: 'module', plugins: ['jsx'] }).program.body
const home = nodes.find(n => n.type === 'FunctionDeclaration' && n.id.name === 'CoachHome')
const elements = []
function visit(node) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'JSXElement') elements.push(node)
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(visit)
    else if (value && typeof value === 'object') visit(value)
  }
}
visit(home)
const shell = elements.find(n => n.openingElement.name.name === 'KeyboardAvoidingView')
const scroller = elements.find(n => n.openingElement.attributes.some(a => a.name?.name === 'testID' && a.value?.value === 'coach-content-scroll'))
assert.ok(scroller, 'Coach uses the stable native scroll container')
const scrollKey = scroller.openingElement.attributes.find(a => a.name?.name === 'key')
assert.ok(scrollKey, 'Each page owns its native scroll view')
const scrollKeySource = source.slice(scrollKey.value.expression.start, scrollKey.value.expression.end)
assert.equal(scrollKeySource, "viewportKey ? scrollBounds.pageKey + '/' + viewportKey : scrollBounds.pageKey", 'A Match Day viewport gets its own native scroll position inside the route scope')
const pageKeyNode = home.body.body.find(n => n.type === 'VariableDeclaration' && n.declarations[0].id.name === 'scrollPageKey')
const pageKeySource = source.slice(pageKeyNode.start, pageKeyNode.end)
for (const scope of ['user?.id', 'activeContext?.id', 'activeRoute', 'moreRoute']) assert.ok(pageKeySource.includes(scope), 'The native page identity includes '+scope)
assert.equal(new Function('user','activeContext','activeRoute','moreRoute',pageKeySource+';return scrollPageKey')(null,null,'home',''),'::home:','Profile loading or removal cannot crash the scroll lifecycle')
const header = elements.find(n => n.openingElement.name.name === 'CoachHeader')
assert.ok(header.start > shell.start && header.end < shell.end && header.start > scroller.end, 'The fixed Coach header stays outside the native scrolling content')
const dragAttribute = scroller.openingElement.attributes.find(a => a.name?.name === 'onScrollBeginDrag')
assert.ok(dragAttribute, 'Coach dismisses the focused field at the start of a drag')
const dragSource = source.slice(dragAttribute.value.expression.start, dragAttribute.value.expression.end)
const touchAttribute = scroller.openingElement.attributes.find(a => a.name?.name === 'onTouchStart')
const touchSource = source.slice(touchAttribute.value.expression.start, touchAttribute.value.expression.end)
let shellSource = source.slice(shell.start, shell.end)
for (const node of elements.filter(n => n.openingElement.name.name === 'CoachQuickActions' && n.start > shell.start && n.end < shell.end)) {
  shellSource = shellSource.slice(0, node.start - shell.start) + '<View/>' + shellSource.slice(node.end - shell.start)
}
const viewportNode = home.body.body.find(n => n.type === 'VariableDeclaration' && n.declarations[0].id.name === 'renderContentViewport')
const viewportSource = source.slice(viewportNode.start, viewportNode.end)
const names = ['CoachHeader', 'ContextOptionBadge', 'ContextSwitcher', 'PrimaryNavigation', 'ScreenIntro', 'SecondaryAction', 'MoreScreen', 'createCoachStyles']
const selected = names.map(name => { const n = nodes.find(n => n.type === 'FunctionDeclaration' && n.id.name === name); return source.slice(n.start, n.end) }).join('\n').replaceAll("require('./assets/football-player-logo.png')", "require('./apps/coach-mobile/assets/football-player-logo.png')")
const callbacks = ['scrollContentToTop', 'bindContentScroll', 'restoreContentScrollPosition', 'focusNotificationSettings'].map(name => {
  const declaration = home.body.body.find(n => n.type === 'VariableDeclaration' && n.declarations[0].id.name === name)
  return source.slice(declaration.start, declaration.end)
}).join('\n')
const boundsNode = home.body.body.find(n => n.type === 'VariableDeclaration' && n.declarations[0].id.name === 'scrollBounds')
const boundsSource = source.slice(boundsNode.start, boundsNode.end).replace('contentScrollRef.current?.scrollTo(options)', '{window.corrections.push(options);contentScrollRef.current?.scrollTo(options)}')
const boundsLifecycleNode = home.body.body.find(n => n.type === 'ExpressionStatement' && n.expression.callee?.name === 'useLayoutEffect' && source.slice(n.start, n.end).includes('scrollBounds.dispose()'))
const boundsLifecycle = source.slice(boundsLifecycleNode.start, boundsLifecycleNode.end)
const measuredPage = elements.find(n => n.openingElement.attributes.some(a => a.name?.name === 'onLayout' && source.slice(a.start, a.end).includes('scrollBounds.onPageLayout(event)')))
assert.ok(measuredPage && measuredPage.start > scroller.start && measuredPage.end < scroller.end, 'Actual page content is measured inside its native scroller')
const resetEffect = home.body.body.find(node => node.type === 'ExpressionStatement' && node.expression.callee?.name === 'useEffect'
  && source.slice(node.start, node.end).includes('scrollContentToTop()') && source.slice(node.start, node.end).includes('pendingScrollRestoreRef'))
assert.ok(resetEffect, 'The production page scroll-reset lifecycle is exercised')
const resetLifecycle = source.slice(resetEffect.start, resetEffect.end)
const keyboardLifecycle = home.body.body.filter(node => {
  if (node.type === 'VariableDeclaration') {
    const id = node.declarations[0].id
    return id.name === 'keyboardViewport' || (id.type === 'ArrayPattern' && id.elements[0]?.name === 'keyboardVisible')
  }
  return node.type === 'ExpressionStatement' && ['useEffect', 'useLayoutEffect'].includes(node.expression.callee?.name)
    && source.slice(node.start, node.end).includes('keyboardViewport')
}).map(node => source.slice(node.start, node.end)).join('\n')
const entry = `import {CoachTeamBrandingSetup} from './apps/coach-mobile/src/CoachTeamBrandingSetup.js';
import {CoachClubPromotionScreen} from './apps/coach-mobile/src/CoachClubPromotionScreen.js';
import {CoachKeyboardFocusContext} from './apps/coach-mobile/src/CoachKeyboardFocusContext.js';
import {createCoachKeyboardViewport} from './apps/coach-mobile/src/coachKeyboardViewportCore.js';
import {MobileActivityProvider,useMobileOffline} from './apps/mobile-core/src/MobileActivityContext.js';
import {MobileHeaderActivity} from './apps/mobile-core/src/MobileHeaderActivity.js';
import {ClubFeatureWave} from './apps/mobile-core/src/ClubFeatureWave.js';
const refreshUserProfile=async()=>{};

import React,{useRef,useMemo,useCallback,useEffect,useLayoutEffect,useState} from 'react';import {createRoot} from 'react-dom/client';
import {View,Text,Image,Pressable,ScrollView,TextInput,Keyboard,KeyboardAvoidingView,RefreshControl,StyleSheet,Platform,AppState,Modal} from 'react-native';
const SafeAreaProvider=({children})=><View style={{flex:1}}>{children}</View>;
const SafeAreaView=({style,...props})=><View {...props} style={[style,{paddingTop:47}]}/>;
const keyboardListeners=new Map();Platform.OS='ios';Keyboard.isVisible=()=>Boolean(window.keyboardY);Keyboard.metrics=()=>window.keyboardY?{screenY:window.keyboardY}:undefined;Keyboard.addListener=(name,fn)=>{const listeners=keyboardListeners.get(name)||new Set();listeners.add(fn);keyboardListeners.set(name,listeners);return{remove:()=>listeners.delete(fn)}};window.keyboardEvent=(name,y)=>{window.keyboardY=y;window.setHeight(y||850);keyboardListeners.get(name)?.forEach(fn=>fn({endCoordinates:{screenY:y}}))};
import {createCoachTheme,resolveCoachBranding} from './apps/coach-mobile/src/coachThemeCore.js';
import {getCoachBottomNavigationPadding} from './apps/coach-mobile/src/coachNavigationCore.js';
import {getCoachRouteIconKey} from './apps/mobile-core/src/mobileIconSystem.js';
import {createCoachScrollBounds} from './apps/coach-mobile/src/coachScrollBounds.js';
import {coachTimingClock} from './apps/coach-mobile/src/coachPerformanceDiagnosticsCore.js';
import {IconMenu} from './apps/mobile-core/src/IconSettings.js';
import {UpdatesEntry} from './apps/coach-mobile/src/CoachUpdates.js';
import {TutorialMenu} from './apps/mobile-core/src/TutorialMenu.js';
import {coachTutorialRole} from './src/lib/tutorials.js';
const updates={unread:true};const config={isProduction:true};let theme;
const useCoachTheme=()=>theme;
const useCoachSavedBadge=(_user,_context,remoteUrl)=>remoteUrl;
const useCoachAccountPreparationStatus=()=>({});
const coachAccountOfflineLabel=()=>'';
const CoachIcon=()=> <Text>+</Text>;
const NotificationStatusButton=({onPress})=><Pressable accessibilityRole="button" accessibilityLabel="Notification settings" onPress={onPress}><Text>Alerts</Text></Pressable>;
const StatePanel=()=>null,Notice=()=>null,BrandLoader=()=> <View style={{height:28}}/>;
const PartnersBanner=()=> <View style={{height:156}}><Text>Special Offers</Text></View>;
${selected}
function CoachRoute({onRequestScrollTop,onNotificationSettingsFocus}){const reveal=React.useContext(CoachKeyboardFocusContext);if(window.route==='more'&&window.moreRoute==='club-promotion')return <ScreenIntro title=""><SecondaryAction label="Back to More" onPress={()=>window.setMoreRoute('')}/><CoachClubPromotionScreen user={{id:'coach-one'}} palette={theme.palette}/></ScreenIntro>;if(window.route==='more'&&!window.moreRoute)return <MoreScreen updates={updates} context={{teamId:'fixture',type:'team'}} navigation={{more:['Notifications','Formation Boards','Sessions','Development','Resources','Chat','Polls','Invites and availability','Team','Settings','Feedback & Suggestions','Report a Bug'].map(label=>({key:label,label}))}} onSelectMore={()=>{}}/>;return <View><Text testID="content-anchor" style={{fontSize:24,color:theme.palette.textPrimary}}>Next calendar item</Text><TextInput accessibilityLabel="Fixture notes" multiline style={{marginTop:12,height:40}}/><View style={{height:window.shortContent?200:1100}}/>{!window.shortContent?<><Text>Overall Comments</Text><TextInput accessibilityLabel="Overall Comments" multiline onFocus={reveal} style={{height:96}}/><Text>Coach summary</Text><TextInput accessibilityLabel="Coach summary" multiline onFocus={reveal} style={{height:96}}/><View style={{height:100}}/></>:null}<Pressable accessibilityRole="button" accessibilityLabel="Return to top" onPress={onRequestScrollTop}><Text>Top</Text></Pressable></View>}
function App(){
const [mode,setMode]=useState('dark'),[activeRoute,setActiveRoute]=useState('home'),[selected,setSelected]=useState('a'),[isRefreshing,setRefreshing]=useState(false);
const [showSavedInvites,setShowSavedInvites]=useState(false);window.setShowSavedInvites=setShowSavedInvites;
const [offline,setOffline]=useState(false);window.setCoachOffline=setOffline;
const useOfflineBadge=offline,checkingConnection=false;
const markCoachInteraction=()=>{};
const [moreRoute,setMoreRoute]=useState('');window.setMoreRoute=setMoreRoute;
const [height,setHeight]=useState(850);window.setHeight=setHeight;
window.setMode=setMode;window.setRoute=setActiveRoute;window.refresh=setRefreshing;
window.route=activeRoute;window.moreRoute=moreRoute;
const isMatchInvitesRoute=activeRoute==='invites';const safeAreaInsets={bottom:16};
const user={id:'coach-one',isOfflineProfile:false};
const quickActionVisibility={ready:true,enabled:true};
theme={...createCoachTheme({mode,context:{clubAccent:'#51bac4'}})};theme.palette=theme.tokens;theme.styles=createCoachStyles(theme.palette);theme.branding={logoUrl:'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44"><rect width="44" height="44" fill="teal"/></svg>'};
const styles=theme.styles,palette=theme.palette;
const contexts=[{id:'a',clubId:'club',clubName:'FP TEST',clubLogoUrl:'https://badge.fixture.test/crest.svg',teamName:'U17 Green',roleLabel:'Team Admin',paymentAccess:{state:'allowed'}},{id:'b',clubId:'club',clubName:'FP TEST',teamName:'Spain',roleLabel:'Team Admin',paymentAccess:{state:'allowed'}}].slice(0,window.contextCount||2);
const contextResolution={contexts},activeContext=contexts.find(c=>c.id===selected)||contexts[0],selectedMobileUser={roleLabel:'Team Admin'};
const isSwitchingContext=false;
const notificationState={},notificationStateStatus='ready',notice='',setNotice=()=>{},setNotificationSettingsFocusRequest=()=>{},navigation={primary:[{key:'home',label:'Home'},{key:'calendar',label:'Calendar'},{key:'matchday',label:'Match Day'},{key:'more',label:'More'}]};
const contentScrollRef=useRef(null),contentOriginRef=useRef(0),pendingScrollRestoreRef=useRef(null);
const [contentScrollable,setContentScrollable]=useState(true);
${pageKeySource}
${boundsSource}
${keyboardLifecycle}
${boundsLifecycle}
useLayoutEffect(()=>{window.afterPageCommit?.(scrollBounds)},[scrollBounds]);
${callbacks}
const currentTabTiming={screen:()=>{window.timingLayouts=(window.timingLayouts||0)+1}};
const navigate=route=>{setActiveRoute(route);scrollContentToTop()},navigateFromTab=navigate,selectContext=id=>{setSelected(id);scrollContentToTop()},openNotificationSettings=()=>{setActiveRoute('settings');requestAnimationFrame(()=>focusNotificationSettings(0))},loadHome=()=>setRefreshing(true);
window.bounds=scrollBounds;window.focusSettings=()=>focusNotificationSettings(0);window.queueTop=scrollContentToTop;window.restoreScroll=restoreContentScrollPosition;window.pendingScroll=()=>pendingScrollRestoreRef.current;window.contentScrollable=contentScrollable;
window.nativeScrollRef=()=>contentScrollRef.current;
window.beginDrag=${dragSource};
window.beginTouch=${touchSource};
${resetLifecycle}
${viewportSource}
const routeContent=<CoachRoute onRequestScrollTop={scrollContentToTop} onNotificationSettingsFocus={focusNotificationSettings}/>;
const coachRoute=activeRoute==='matchday'?renderContentViewport(routeContent,{viewportKey:'fixtures'}):routeContent;
return <MobileActivityProvider active={isRefreshing}><SavedInvitesStatus stale={isMatchInvitesRoute && showSavedInvites}/><View style={[styles.appShell,{height}]}>${shellSource}</View></MobileActivityProvider>;
}
function SavedInvitesStatus({stale}){useMobileOffline(stale);return null;}
window.corrections=[];createRoot(document.getElementById('root')).render(<App/>);`
const result = await build({ stdin: { contents: entry, resolveDir: root, loader: 'jsx' }, plugins: [{name:'promotion-request',setup(builder){builder.onResolve({filter:/mobileSignup$/},()=>({path:'promotion-request',namespace:'fixture'}));builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export async function mobileAccountRequest(){return '+JSON.stringify(promotion)+'}',loader:'js'}))}}], bundle: true, write: false, jsx: 'automatic', loader: { '.js': 'jsx', '.png': 'dataurl', '.ttf': 'dataurl' }, nodePaths:[modules], conditions:['browser'], mainFields:['browser','module','main'], resolveExtensions:['.web.tsx','.web.ts','.web.js','.tsx','.ts','.jsx','.js','.json'], alias: { 'react-native': path.join(modules, 'react-native-web'), react: path.join(modules, 'react'), 'react-dom': path.join(modules, 'react-dom') }, define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'globalThis' }, banner:{js:'globalThis.process={env:{NODE_ENV:"production"}};'} })
const out = 'output/playwright/coach-smooth-scroll'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
try {
  for (const width of [320, 392]) {
    for (const contextCount of [1, 2]) {
      const context = await browser.newContext({ viewport: { width, height: 850 }, isMobile: true, hasTouch: true })
      const page = await context.newPage()
      await page.route('https://badge.fixture.test/crest.svg', route => route.fulfill({ path: 'apps/coach-mobile/assets/football-player-logo.png', contentType: 'image/png' }))
      const errors = []
      page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
      await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}input{max-width:100%;box-sizing:border-box}</style><div id="root"></div>')
      await page.evaluate(count => { window.contextCount = count }, contextCount)
      await page.addScriptTag({ content: result.outputFiles[0].text })
      await page.waitForFunction(() => window.timingLayouts > 0)
      const scroll = page.getByTestId('coach-content-scroll'), header = page.getByTestId('mobile-header-activity')
      await header.waitFor()
      for (const mode of ['light', 'dark']) {
        await page.evaluate(mode => window.setMode(mode), mode)
        for (const [route, label] of [['home', 'Live'], ['invites', 'Live'], ['invites', 'Offline'], ['invites', 'Live']]) {
          await page.evaluate(({ route, label }) => {
            window.setRoute(route)
            window.setShowSavedInvites(route === 'invites')
            window.setCoachOffline(label === 'Offline')
          }, { route, label })
          const status = header.getByLabel(label, { exact: true })
          await status.waitFor()
          assert.equal(await header.getByTestId('mobile-live-dot').count(), label === 'Live' ? 1 : 0)
          const contrast = await status.evaluate(element => {
            const luminance = color => color.match(/\d+/g).slice(0, 3).map(channel => {
              const value = Number(channel) / 255
              return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
            }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
            let surface = element.parentElement
            while (getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)') surface = surface.parentElement
            const lightness = [luminance(getComputedStyle(element).color), luminance(getComputedStyle(surface).backgroundColor)]
            return (Math.max(...lightness) + 0.05) / (Math.min(...lightness) + 0.05)
          })
          assert.ok(contrast >= 4.5, `${label} is readable in ${mode} mode on ${route}: ${contrast}`)
        }
      }
      await page.evaluate(() => window.setRoute('home'))
      await page.waitForTimeout(150)
      const initial = await scroll.boundingBox(), headerBox = await header.boundingBox()
      const activityBefore = await page.getByTestId('mobile-header-activity').boundingBox()
      await page.evaluate(() => {
        window.trace = []
        window.observe = true
        const tick = () => { if (!window.observe) return; const s=document.querySelector('[data-testid="coach-content-scroll"]'),h=document.querySelector('[data-testid="mobile-header-activity"]');const b=s.getBoundingClientRect();window.trace.push({y:b.y,height:b.height,offset:s.scrollTop,headerHeight:h.getBoundingClientRect().height});requestAnimationFrame(tick) };tick()
      })
      const cdp = await context.newCDPSession(page)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: width - 40, y: 650 }] })
      for (let i=1;i<=24;i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: width - 40, y: 650-i*5 }] })
        await page.waitForTimeout(20)
      }
      const held = await scroll.evaluate(el => el.scrollTop)
      await page.waitForTimeout(300)
      assert.ok(Math.abs(await scroll.evaluate(el => el.scrollTop)-held)<=2,'Held finger does not cause scroll oscillation')
      for (let i=1;i<=20;i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: width - 40, y: 530+i*3 }] })
        await page.waitForTimeout(20)
      }
      const reversed = await scroll.evaluate(el => el.scrollTop)
      await page.waitForTimeout(300)
      assert.ok(Math.abs(await scroll.evaluate(el => el.scrollTop)-reversed)<=2,'Reversing then holding does not oscillate the header or page')
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await page.waitForTimeout(250)
      const trace = await page.evaluate(() => { window.observe=false;return window.trace })
      assert.ok(trace.some(f=>f.offset>30),'Actual touch gesture scrolls the page')
      assert.ok(trace.every(f=>Math.abs(f.y-initial.y)<1&&Math.abs(f.height-initial.height)<1),'Scroll viewport never moves or resizes during touch')
      assert.ok(trace.every(f=>Math.abs(f.headerHeight-headerBox.height)<1),'Header never collapses or clips itself during touch')
      assert.deepEqual(await page.evaluate(()=>window.corrections),[],'No app-driven correction fights this gesture')
      assert.deepEqual(await page.getByTestId('mobile-header-activity').boundingBox(), activityBefore, 'The fixed header stays still during the gesture')
      await page.evaluate(()=>window.refresh(true))
      await page.getByTestId('brand-loader').waitFor()
      assert.deepEqual(await page.getByTestId('mobile-header-activity').boundingBox(), activityBefore, 'Loading does not move or resize the header slot')
      await page.evaluate(()=>window.refresh(false))
      await page.getByTestId('brand-loader').waitFor({state:'hidden'})
      await page.screenshot({ path: `${out}/held-${width}-${contextCount}.png` })
      await scroll.evaluate(el=>{window.previousScrollNode=el;window.previousBounds=window.bounds})
      await page.evaluate(()=>window.setRoute('calendar'))
      await page.waitForTimeout(180)
      assert.equal(await scroll.evaluate(el=>el===window.previousScrollNode),false,'A tab change starts a fresh native scroll view rather than retaining the prior page geometry')
      assert.equal(await page.evaluate(()=>window.bounds===window.previousBounds),false,'The bounds controller belongs to the current page, not an earlier tab')
      assert.equal(await scroll.evaluate(el=>el.scrollTop),0,'Route changes return to the header')
      if(contextCount===2){
        const switcher=page.getByRole('button',{name:'Change team or club',exact:true});
        assert.ok(Math.round((await switcher.boundingBox()).height)>=44,'The team switch button has a usable touch target');
        assert.notEqual(await switcher.evaluate(element=>getComputedStyle(element).backgroundColor),'rgba(0, 0, 0, 0)','The switch action has a visible button surface');
        await switcher.click();
        const close=page.getByRole('button',{name:'Close',exact:true});
        await close.waitFor();
        await page.waitForFunction(()=>{
          const control=[...document.querySelectorAll('[role="button"]')].find(button=>button.textContent==='Close');
          const top=control?.getBoundingClientRect().top;
          return top >= 47 && top < 90;
        });
        await close.scrollIntoViewIfNeeded();
        const closeHeight=(await close.boundingBox()).height;
        assert.ok(Math.round(closeHeight)>=44,`Close has a usable touch target below the simulated status bar (height: ${closeHeight})`);
        const current=page.getByRole('button',{name:'U17 Green, FP TEST, Team Admin',exact:true});
        assert.equal(await current.getByText('Selected',{exact:true}).count(),1);
        assert.equal(await current.locator('img').getAttribute('src'),'https://badge.fixture.test/crest.svg');
        await page.screenshot({path:`${out}/team-picker-${width}.png`});
        await close.click();
        await switcher.click();
        const next=page.getByRole('button',{name:'Spain, FP TEST, Team Admin',exact:true});
        assert.ok(await next.locator('img').count(),'Workspace rows render a badge');
        await next.click();
        assert.equal(await scroll.evaluate(el=>el.scrollTop),0)
      }
      await page.evaluate(()=>window.focusSettings())
      await page.waitForTimeout(500)
      const anchor=await page.getByTestId('content-anchor').boundingBox()
      assert.ok(anchor.y>=initial.y&&anchor.y<initial.y+65,'Settings focus accounts for header height')
      await page.evaluate(()=>window.setRoute('invites'))
      await page.waitForTimeout(180)
      assert.equal(await page.getByTestId('coach-scroll-header').count(),0,'Match invitations retain the compact route layout')
      assert.equal(await header.count(),1,'Match invitations retain the fixed header activity slot')
      assert.equal(await scroll.evaluate(el=>el.scrollTop),0)
      await page.evaluate(()=>{window.shortContent=true;window.setRoute('home');window.setMode('light')})
      await header.waitFor()
      await page.waitForTimeout(180)
      assert.equal(await scroll.evaluate(el=>el.scrollHeight),await scroll.evaluate(el=>el.clientHeight),'Short Home content fills the viewport without gaining a blank scroll range')
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:width-40,y:650}]})
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:width-40,y:646}]})
      await page.waitForTimeout(200)
      assert.equal(await scroll.evaluate(el=>el.scrollTop),0,'A tiny held drag cannot move a page that fits the viewport')
      assert.ok(Math.abs((await header.boundingBox()).height-headerBox.height)<1,'Short content does not collapse the header')
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:width-40,y:650}]})
      for(let i=1;i<=20;i++) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:width-40,y:650-i*18}]})
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      await page.waitForTimeout(180)
      assert.equal(await scroll.evaluate(el=>el.scrollTop),0,'A full upward swipe cannot scroll short Home content out of sight')
      await page.evaluate(()=>window.setRoute('more'))
      const finalTool=page.getByRole('button',{name:'Report a Bug',exact:true})
      await finalTool.waitFor()
      await page.waitForFunction(()=>{const scroll=document.querySelector('[data-testid="coach-content-scroll"]');return window.pendingScroll()===null&&(window.contentScrollable||scroll.scrollHeight<=scroll.clientHeight)})
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:width-40,y:650}]})
      for(let i=1;i<=26;i++){
        await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:width-40,y:650-i*20}]})
        await page.waitForTimeout(20)
      }
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      await page.waitForTimeout(250)
      await page.waitForFunction(()=>{const scroll=document.querySelector('[data-testid="coach-content-scroll"]'),footer=document.querySelector('[role="tablist"]');const items=document.querySelectorAll('[aria-label="Report a Bug"]');return items.length&&items[0].getBoundingClientRect().bottom<=footer.getBoundingClientRect().top&&scroll.scrollTop>=0})
      const footer=await page.getByRole('tablist').boundingBox(),toolBox=await finalTool.boundingBox(),moreViewport=await scroll.boundingBox()
      await page.screenshot({path:out+'/more-'+width+'-'+contextCount+'.png'})
      assert.ok(moreViewport.y+moreViewport.height<=footer.y+1,'The actual More tool grid scrolls inside the viewport above bottom navigation')
      assert.ok(toolBox.y+toolBox.height<=footer.y, 'The last actual More tool can be reached without falling beneath bottom navigation: '+JSON.stringify({width,contextCount,footer,toolBox,moreViewport,geometry:await scroll.evaluate(el=>({height:el.clientHeight,content:el.scrollHeight,offset:el.scrollTop}))}))
      assert.ok(footer.y+footer.height<=850,'Bottom navigation stays within the screen')
      assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight<=850),'Long tool grids never stretch the outer page')
      await page.screenshot({path:out+'/more-'+width+'-'+contextCount+'.png'})
      await page.evaluate(()=>window.setMoreRoute('club-promotion'))
      await page.getByRole('button',{name:'Share link',exact:true}).waitFor()
      await page.waitForTimeout(250)
      assert.ok(await page.getByRole('img',{name:'Scan to join Football Player with your coach promotion code'}).isVisible(),'The actual promotion QR participates in the page layout')
      await page.evaluate(()=>window.setHeight(600))
      await page.waitForTimeout(180)
      const beforeResize=await scroll.evaluate(el=>({height:el.clientHeight,content:el.scrollHeight}))
      await scroll.evaluate(el=>{el.scrollTop=el.scrollHeight-el.clientHeight})
      await page.evaluate(()=>window.setHeight(850))
      await page.waitForTimeout(180)
      const maximum=await page.getByTestId('coach-page-content').evaluate(el=>Math.max(0,el.getBoundingClientRect().height-document.querySelector('[data-testid="coach-content-scroll"]').clientHeight))
      await page.evaluate(({height,content,maximum})=>{window.corrections=[];window.promotionBounds=window.bounds;window.promotionCallbacks=[window.queueTop,window.restoreScroll,window.focusSettings];window.bounds.handlers.onScroll({nativeEvent:{contentOffset:{y:maximum+200},layoutMeasurement:{height},contentSize:{height:content+800}}})},{...beforeResize,maximum})
      await page.waitForTimeout(180)
      assert.ok(Math.abs((await page.evaluate(()=>window.corrections.at(-1)?.y))-maximum)<2,'Stale native dimensions cannot extend the actual promotion page after viewport growth')
      await page.screenshot({path:out+'/promotion-end-'+width+'-'+contextCount+'.png'})
      await page.evaluate(()=>{
        const request=window.requestAnimationFrame,cancel=window.cancelAnimationFrame;window.retainedOldFrames=[];
        window.requestAnimationFrame=fn=>{window.retainedOldFrames.push(fn);return 90000000+window.retainedOldFrames.length};window.cancelAnimationFrame=()=>{};
        try{for(const callback of window.promotionCallbacks)callback(900)}finally{window.requestAnimationFrame=request;window.cancelAnimationFrame=cancel}
      })
      await page.evaluate(()=>{
        window.afterPageCommit=current=>{
          if(current===window.promotionBounds)return;
          const request=window.requestAnimationFrame,cancel=window.cancelAnimationFrame,native=window.nativeScrollRef(),scrollTo=native.scrollTo;let requests=0,cancelled=0,calls=0;
          window.requestAnimationFrame=()=>{requests++;return 98000000};window.cancelAnimationFrame=()=>{cancelled++};native.scrollTo=()=>{calls++};
          try{
            window.promotionBounds.handlers.onScroll({nativeEvent:{contentOffset:{y:900},layoutMeasurement:{height:200},contentSize:{height:300}}});
            window.promotionBounds.handlers.onMomentumScrollEnd({nativeEvent:{contentOffset:{y:900}}});
            for(const callback of window.promotionCallbacks)callback(900);
            for(const frame of window.retainedOldFrames)frame();
            window.commitBoundary={oldActive:window.promotionBounds.isActive(),requests,cancelled,calls};
          }finally{window.requestAnimationFrame=request;window.cancelAnimationFrame=cancel;native.scrollTo=scrollTo;window.afterPageCommit=null}
        };
        window.shortContent=true;window.setMoreRoute('');window.setRoute('matchday');
      })
      await page.waitForFunction(()=>Boolean(window.commitBoundary))
      assert.deepEqual(await page.evaluate(()=>window.commitBoundary),{oldActive:false,requests:0,cancelled:0,calls:0},'Old-page handlers and queued frames are inactive during the next page layout commit, before passive cleanup')
      await page.waitForTimeout(180)
      await page.evaluate(()=>{window.corrections=[];window.promotionBounds.handlers.onScroll({nativeEvent:{contentOffset:{y:900},layoutMeasurement:{height:200},contentSize:{height:300}}});window.promotionBounds.handlers.onMomentumScrollEnd({nativeEvent:{contentOffset:{y:900}}})})
      await page.waitForTimeout(180)
      assert.deepEqual(await page.evaluate(()=>window.corrections),[],'Old promotion events cannot move the next screen')
      assert.equal(await scroll.evaluate(el=>el.scrollTop),0,'A short page remains at the top after late old-page events')
      const oldRequests=await page.evaluate(()=>{
        const request=window.requestAnimationFrame,cancel=window.cancelAnimationFrame,frames=new Map();let next=0,cancelled=0;
        window.requestAnimationFrame=fn=>{frames.set(++next,fn);return next};window.cancelAnimationFrame=id=>{cancelled++;frames.delete(id)};
        try{
          window.queueTop();const pending=window.pendingScroll();
          for(const callback of window.promotionCallbacks)callback(900);
          const result={queued:frames.size,cancelled,pendingUnchanged:window.pendingScroll()===pending};
          for(const fn of frames.values())fn();return result;
        }finally{window.requestAnimationFrame=request;window.cancelAnimationFrame=cancel}
      })
      assert.deepEqual(oldRequests,{queued:1,cancelled:0,pendingUnchanged:true},'Retained old-page top/restore/settings callbacks cannot schedule or cancel new-page scroll work')
      const lateFrames=await page.evaluate(()=>{
        const native=window.nativeScrollRef(),scrollTo=native.scrollTo,request=window.requestAnimationFrame,cancel=window.cancelAnimationFrame,currentFrames=[];let calls=0;
        native.scrollTo=(...args)=>{calls++;return scrollTo.apply(native,args)};
        window.requestAnimationFrame=fn=>{currentFrames.push(fn);return 99000000};window.cancelAnimationFrame=()=>{};
        try{window.queueTop();const pending=window.pendingScroll();for(const fn of window.retainedOldFrames)fn();const result={frames:window.retainedOldFrames.length,calls,pendingUnchanged:window.pendingScroll()===pending};for(const fn of currentFrames)fn();return result}finally{native.scrollTo=scrollTo;window.requestAnimationFrame=request;window.cancelAnimationFrame=cancel}
      })
      assert.ok(lateFrames.frames>=3,'Captured deferred scroll work from each old-page callback')
      assert.deepEqual({calls:lateFrames.calls,pendingUnchanged:lateFrames.pendingUnchanged},{calls:0,pendingUnchanged:true},'Already queued old-page frames cannot clear current work or touch the current native scroller')
      await page.evaluate(()=>{window.shortContent=false;window.setRoute('more')})
      await finalTool.waitFor()
      await page.waitForTimeout(180)
      for(const gesture of ['beginTouch','beginDrag']){
        const cancellation=await page.evaluate(name=>{
          const nativeRequest=window.requestAnimationFrame,nativeCancel=window.cancelAnimationFrame,frames=new Map();let next=0;
          window.requestAnimationFrame=fn=>{frames.set(++next,fn);return next};window.cancelAnimationFrame=id=>frames.delete(id);
          try{
            window.queueTop();window[name]({nativeEvent:{}});
            const scroll=document.querySelector('[data-testid="coach-content-scroll"]'),target=Math.min(160,scroll.scrollHeight-scroll.clientHeight);scroll.scrollTop=target;
            const queued=frames.size;for(const fn of frames.values())fn();
            return{queued,offset:scroll.scrollTop,target,pending:window.pendingScroll()};
          }finally{window.requestAnimationFrame=nativeRequest;window.cancelAnimationFrame=nativeCancel;window.bounds.handlers.onTouchEnd();window.bounds.handlers.onScrollEndDrag({nativeEvent:{contentOffset:{y:160}}})}
        },gesture)
        assert.ok(cancellation.target>0,'More has a scrollable offset for the cancellation regression')
        assert.deepEqual({queued:cancellation.queued,offset:cancellation.offset,pending:cancellation.pending},{queued:0,offset:cancellation.target,pending:null},'Starting '+gesture+' cancels a delayed route reset before it can jump the page')
      }
      await page.evaluate(()=>{window.bounds.handlers.onTouchEnd();window.shortContent=false;window.setMoreRoute('settings')})
      await page.waitForTimeout(180)
      await scroll.evaluate(el=>{el.scrollTop=el.scrollHeight-el.clientHeight;window.beforeMoreBackNode=el})
      await page.waitForTimeout(150)
      assert.ok(await page.evaluate(()=>window.bounds.getOffset())>0,'The More subpage has an offset before the hardware-back path')
      await page.evaluate(()=>window.setMoreRoute(''))
      await page.waitForTimeout(180)
      assert.equal(await scroll.evaluate(el=>el===window.beforeMoreBackNode),false,'Returning from a More subpage owns a fresh native page')
      assert.equal(await scroll.evaluate(el=>el.scrollTop),0,'A same-tab More return cannot clamp the old subpage offset into the new menu')
      assert.equal(await page.evaluate(()=>window.bounds.getOffset()),0,'A same-tab More return resets the shared bounds controller too')
      await page.evaluate(()=>{window.shortContent=true;window.setRoute('matchday')})
      await page.waitForTimeout(180)
      assert.equal(await scroll.evaluate(el=>el.scrollTop),0,'Switching from More to a short Match Day page restores the top')
      assert.equal(await page.evaluate(()=>window.bounds.getOffset()),0)
      await page.getByLabel('Fixture notes').fill('Synthetic fixture note')
      assert.equal(await page.getByLabel('Fixture notes').evaluate(el=>document.activeElement===el),true,'Real multiline input has focus')
      await page.evaluate(()=>window.beginDrag({nativeEvent:{}}))
      assert.equal(await page.getByLabel('Fixture notes').evaluate(el=>document.activeElement===el),false,'Production drag callback blurs the focused multiline input')
      assert.equal(await page.getByLabel('Fixture notes').inputValue(),'Synthetic fixture note','Keyboard dismissal preserves entered notes')
      await page.evaluate(()=>window.bounds.handlers.onScrollEndDrag({nativeEvent:{contentOffset:{y:0}}}))
      await page.evaluate(()=>{window.shortContent=false;window.setMode('dark')})
      const comments = page.getByLabel('Overall Comments', {exact:true})
      await comments.fill('Saved comment remains visible while typing')
      await scroll.evaluate(el => { const field=document.querySelector('[aria-label="Overall Comments"]');el.scrollTop+=field.getBoundingClientRect().top-478 })
      await page.waitForTimeout(100)
      await page.evaluate(()=>window.keyboardEvent('keyboardDidShow',478))
      await page.waitForTimeout(200)
      let fieldBox=await comments.boundingBox(),viewportBox=await scroll.boundingBox()
      assert.ok(fieldBox.y>=viewportBox.y+23&&fieldBox.y+fieldBox.height<=455,'Actual multiline box fits between the fixed header and keyboard after the screenshot geometry')
      await page.evaluate(()=>window.keyboardEvent('keyboardDidChangeFrame',430))
      await page.waitForTimeout(200)
      fieldBox=await comments.boundingBox()
      assert.ok(fieldBox.y+fieldBox.height<=407,'Taller keyboard keeps the comment box visible')
      const summary=page.getByLabel('Coach summary',{exact:true})
      await summary.fill('Summary stays visible too')
      await page.waitForTimeout(200)
      fieldBox=await summary.boundingBox();viewportBox=await scroll.boundingBox()
      assert.ok(fieldBox.y>=viewportBox.y+23&&fieldBox.y+fieldBox.height<=407,'Switching to the summary uses its measured window position')
      await page.evaluate(()=>window.keyboardEvent('keyboardDidHide',null))
      await page.waitForTimeout(150)
      assert.equal(await comments.inputValue(),'Saved comment remains visible while typing')
      assert.equal(await summary.inputValue(),'Summary stays visible too')
      await page.setViewportSize({width,height:450})
      await page.getByLabel('Fixture notes').scrollIntoViewIfNeeded()
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow')
      assert.deepEqual(errors,[])
      await context.close()
    }
  }
  console.log('PASS: actual Coach scroll/header layout, held touch, stable viewport, route/context resets, Settings offset, compact invitations, multiline drag-dismiss, measured comment/summary visibility above resized keyboards, preserved text and reduced viewport at 320/392px. Native handset confirmation remains separate.')
} finally { await browser.close() }
