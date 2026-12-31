import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const root = fileURLToPath(new URL('../apps/coach-mobile/', import.meta.url))
const entry = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { TeamAssessmentEditor } from './src/TeamAssessmentEditor.js';
window.record = { id:'assessment-1', playerId:'player-1', formId:'form-1', ownerId:'owner', version:1, updatedAt:'now', lastEditorName:'Latest Coach', allowedFieldIds:['score','fit','choice'], values:{ score:'2', fit:true, choice:'a' }, notes:'Original' };
window.calls=[]; window.saved=[]; window.back=0; window.stop=[];
const styles = { panel:{}, row:{display:'flex',flexDirection:'row',flexWrap:'wrap'}, primary:{minHeight:44,padding:10}, secondary:{minHeight:44,padding:10}, stack:{}, input:{minHeight:44}, inputMultiline:{}, heading:{}, body:{}, danger:{}, label:{}, primaryText:{}, secondaryText:{}, disabled:{} };
createRoot(document.getElementById('root')).render(<TeamAssessmentEditor user={{id:'coach-2',roleRank:3}} context={{id:'team-1'}} player={{id:'player-1'}} entry={{id:'assessment-1',playerId:'player-1',formId:'form-1',ownerId:'owner',version:1,updatedAt:'now'}} form={{id:'form-1',name:'Assessment',fields:[{id:'score',label:'Score',type:'number',roleRank:1,options:[]},{id:'fit',label:'Fit',type:'boolean',roleRank:1,options:[]},{id:'choice',label:'Choice',type:'select',roleRank:1,options:[{label:'Option A',value:'a'},{label:'Option B',value:'b'}]}]}} styles={styles} onSaved={x=>window.saved.push(x)} onBack={()=>window.back++} onStopSharing={async x=>window.stop.push(x)} />);
`
const plugin = { name: 'synthetic', setup(build) {
  build.onResolve({ filter: /^react-native$/ }, () => ({ path: 'native', namespace: 'synthetic' }))
  build.onResolve({ filter: /coachTeamAssessments$/ }, () => ({ path: 'assessment', namespace: 'synthetic' }))
  build.onLoad({ filter: /.*/, namespace: 'synthetic' }, args => ({ loader: 'jsx', resolveDir: root, contents: args.path === 'native' ? `export * from 'react-native-web'; export const Alert = {alert(title,message,buttons){window.alertInfo={title,message,buttons};}};` : `
export async function listTeamAssessmentHistory(){window.calls.push(['history']); if(window.historyFail) throw Error('History failed'); if(window.delayHistory) return new Promise(resolve=>{window.resolveHistory=resolve}); return [{version:1,editorName:'Earlier Coach',updatedAt:'2026-12-31T13:00:00Z',values:{score:'2',private:'Secret'},notes:'Old note',allowedFieldIds:['score','private']}] }
export async function openTeamAssessment(user,entry){window.calls.push(['open',user.id,entry.id]); if(window.openFail) throw Error('Open failed'); return structuredClone(window.record)}
export async function saveTeamAssessment(user,entry,version,values,notes,form){window.calls.push(['save',user.id,entry.id,version,structuredClone(values),notes,form.id]); if(window.failure){const e=Error('Save failed'); e.code=window.failure; throw e} window.record={...window.record,version:version+1,values:structuredClone(values),notes}; return structuredClone(window.record)}
` }))
} }
const bundle = await build({ stdin: { contents: entry, resolveDir: root, loader: 'jsx' }, jsx: 'automatic', loader: { '.js': 'jsx' }, bundle: true, write: false, platform: 'browser', format: 'iife', plugins: [plugin], logLevel: 'silent' })
const server = createServer((request, response) => { if (request.url === '/test.js') { response.writeHead(200, { 'Content-Type': 'application/javascript' }); response.end(bundle.outputFiles[0].text) } else response.end('<!doctype html><div id="root"></div><script src="/test.js"></script>') })
server.listen(0, '127.0.0.1'); await once(server, 'listening')
const browser = await chromium.launch({ headless: true })
test.after(async () => { await browser.close(); await new Promise(resolve => server.close(resolve)) })

test('another coach continues the same shared assessment, retries and explicitly reloads conflicts', async () => {
  const page = await browser.newPage()
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    const score = page.getByLabel('Score'), notes = page.getByLabel('Coach summary note')
    await score.waitFor(); assert.equal(await score.inputValue(), '2')
    await page.getByText('Last edited by Latest Coach').waitFor()
    await page.getByRole('button', { name: 'View version history' }).click()
    await page.getByText(/Version 1 \| Earlier Coach/).waitFor()
    await page.getByText('Score: 2').waitFor()
    await page.getByText('Coach summary note: Old note').waitFor()
    assert.equal(await page.getByText(/Secret/).count(), 0)
    await page.getByRole('button', { name: 'Hide version history' }).click()
    await page.evaluate(() => { window.historyFail = true })
    await page.getByRole('button', { name: 'View version history' }).click()
    await page.getByText('History failed').waitFor()
    await page.getByRole('button', { name: 'Close version history' }).click()
    await page.evaluate(() => { window.historyFail = false; window.delayHistory = true })
    await page.getByRole('button', { name: 'View version history' }).click()
    await page.waitForFunction(() => typeof window.resolveHistory === 'function')
    await page.getByRole('button', { name: 'Save shared assessment' }).click()
    await page.getByText('Shared assessment saved').waitFor()
    await page.evaluate(() => window.resolveHistory([{version:1,editorName:'Stale Coach',values:{score:'old'},allowedFieldIds:['score']}]))
    assert.equal(await page.getByText(/Stale Coach/).count(), 0)
    await page.evaluate(() => { window.delayHistory = false })
    await page.evaluate(() => { window.record.version = 1; window.saved = []; window.calls = [window.calls[0]] })
    await page.reload()
    await score.waitFor()
    assert.deepEqual(await page.evaluate(() => window.calls[0]), ['open', 'coach-2', 'assessment-1'])
    await score.fill('4'); await notes.fill('New note')
    assert.equal(await page.getByRole('button', { name: 'Stop sharing' }).isDisabled(), true)
    await page.getByRole('button', { name: 'Back' }).click()
    assert.match(await page.evaluate(() => window.alertInfo.title), /Leave without saving/)
    assert.equal(await page.evaluate(() => window.back), 0)
    await page.evaluate(() => window.alertInfo.buttons[0].onPress?.())
    await page.evaluate(() => { window.failure = 'NETWORK' })
    await page.getByRole('button', { name: 'Save shared assessment' }).click()
    await page.getByText('Save failed').waitFor(); assert.equal(await score.inputValue(), '4')
    await page.evaluate(() => { window.failure = '' })
    await page.getByRole('button', { name: 'Retry' }).click()
    await page.getByText('Shared assessment saved').waitFor()
    assert.deepEqual(await page.evaluate(() => window.calls.at(-1)), ['save','coach-2','assessment-1',1,{score:'4',fit:true,choice:'a'},'New note','form-1'])
    assert.equal(await page.evaluate(() => window.saved[0].version), 2)
    await score.fill('5'); await page.evaluate(() => { window.failure = 'STALE_CONFLICT'; window.record = {...window.record, version:3, values:{...window.record.values, score:'8'}} })
    await page.getByRole('button', { name: 'Save shared assessment' }).click()
    await page.getByText(/Another coach changed/).waitFor(); assert.equal(await score.inputValue(), '5')
    assert.equal(await page.getByRole('button', { name: 'Save shared assessment' }).isDisabled(), true)
    await page.evaluate(() => { window.delayHistory = true; window.resolveHistory = null })
    await page.getByRole('button', { name: 'View version history' }).click()
    await page.waitForFunction(() => typeof window.resolveHistory === 'function')
    await page.getByRole('button', { name: 'Reload assessment' }).click()
    assert.match(await page.evaluate(() => window.alertInfo.title), /Reload shared assessment/)
    await page.evaluate(() => window.alertInfo.buttons[1].onPress())
    await page.waitForFunction(() => document.querySelector('[aria-label="Score"]')?.value === '8')
    await page.evaluate(() => window.resolveHistory([{version:1,editorName:'Stale Reload',values:{score:'old'},allowedFieldIds:['score']}]))
    assert.equal(await page.getByText(/Stale Reload/).count(), 0)
    await page.getByRole('button', { name: 'Stop sharing' }).click()
    assert.match(await page.evaluate(() => window.alertInfo.message), /private draft/)
    await page.evaluate(() => window.alertInfo.buttons[1].onPress())
    await page.waitForFunction(() => window.stop.length === 1)
    assert.equal(await page.evaluate(() => window.stop[0].version), 3)
    assert.equal(await page.evaluate(() => window.stop[0].values.score), '8')
  } finally { await page.close() }
})
