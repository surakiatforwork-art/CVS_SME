import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const index=fs.readFileSync(resolve(root,'index.html'),'utf8').replace(/\r\n/g,'\n');
const section=(a,b)=>{const i=index.indexOf(a),j=index.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return index.slice(i,j)};
const overlay=section('<div id="historyOverlay"','<div id="setOverlay"');
const style=section('<style>','</style>')+'</style>';
const actions=section('  function openReportHistory(){','  function getReportDoc(){');
const ghostBridge=section('  window.PTGhostPushEnabled =','  function attachCopyHistoryHookOnce(){');
const shell='<!doctype html><html lang="th" data-cvs-view="main"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script src="/Tools/cvs-appearance.js"></script><script src="/Tools/cvs-ghost-push.js"></script>'+style+'<link rel="stylesheet" href="/Tools/cvs-appearance.css"></head><body><button id="mapHistoryFab">History</button>'+overlay+'<script>var $=id=>document.getElementById(id),CONFIG={REPORT_PATH:"Tools/Report.html"};function setReportOverlayLoading_(id,on){$(id).querySelector(".rep-modal").classList.toggle("is-loading",on)}'+actions+';var SETTINGS={ghostPushReport:false},ghostNavigations=[];function getPlacesSnapshotForSheet_(s){return s==="FIXTURE"?JSON.parse(localStorage.getItem("PT_REPORT_HISTORY_V1")).map(e=>({id:e.placeId,account:e.account,number:e.branchCode,account_name:e.branchName,lat:13.8,lng:100.4})):[]}'+ghostBridge+'</script></body></html>';
const origin='http://localhost:8497',browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||undefined});
const context=await browser.newContext({viewport:{width:390,height:844},timezoneId:'Asia/Bangkok',userAgent:'Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile'});
const page=await context.newPage(),errors=[],external=[];
const fixture=[
 ['A','7-ELEVEN','14285','สาขาตลาดประชานิเวศน์','2026-12-08T17:40:00+07:00'],
 ['B','CJ MORE','0387','สาขาสามัคคี','2026-12-08T17:08:00+07:00'],
 ['C','7-ELEVEN','05126','สาขางามวงศ์วาน 23','2026-12-08T16:36:00+07:00'],
 ['D','LOTUS GO FRESH','1208','สาขาติวานนท์','2026-12-07T16:04:00+07:00'],
 ['E','7-ELEVEN','09148','สาขาประชาชื่น 36','2026-12-06T15:32:00+07:00']
].map(([id,account,branchCode,branchName,date])=>({id,account,branchCode,branchName,createdAt:new Date(date).getTime(),reportDateISO:date.slice(0,10),reportText:'Fixture '+id+' — '+branchName,placeId:id,sheetName:'FIXTURE',summarySelections:{}}));
await page.addInitScript(({fixture})=>{
 if(window===window.top&&!sessionStorage.getItem('fixtureInit')){
  sessionStorage.setItem('fixtureInit','1');
  localStorage.setItem('PT_REPORT_HISTORY_V1',JSON.stringify(fixture));
  localStorage.setItem('PT_REPORT_UI_V1',JSON.stringify({showAllHistory:true,selectedIds:['D','E']}));
  localStorage.setItem('PT_CVS_APPEARANCE_V1','light');
  localStorage.setItem('PT_CVS_STYLE_V1','native');
 }
 window.__copyCalls=[];window.__lineCalls=[];
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{if(window.__failCopy)throw Error('fixture clipboard blocked');window.__copyCalls.push(t)}}});
 document.execCommand=()=>false;
 window.open=(url)=>{window.__lineCalls.push(url);return null;};
},{fixture});
await page.clock.setFixedTime(new Date('2026-12-08T18:20:00+07:00'));
page.on('pageerror',e=>errors.push(String(e)));
await page.route('**/*',async route=>{
 const url=new URL(route.request().url());
 if(url.origin!==origin){external.push(url.pathname);return route.abort()}
 if(url.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:shell});
 if(!url.pathname.startsWith('/Tools/'))return route.abort();
 try{return route.fulfill({contentType:url.pathname.endsWith('.js')?'text/javascript; charset=utf-8':url.pathname.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8',body:url.pathname==='/Tools/Report.html'?fs.readFileSync(resolve(root,url.pathname.slice(1)),'utf8').replace('window.top.location.href=url;','window.parent.ghostNavigations.push(url);'):fs.readFileSync(resolve(root,url.pathname.slice(1)))})}catch{return route.fulfill({status:404,body:''})}
});
const ui=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('PT_REPORT_UI_V1')));
const data=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('PT_REPORT_HISTORY_V1')));
const frame=page.frameLocator('#historyFrame');
const child=()=>page.frames().find(f=>f.url().includes('Report.html'));
const button=id=>frame.locator('#'+id);
const row=id=>frame.locator('[data-history-id="'+id+'"]');
const checked=()=>frame.locator('.histItem input:checked').evaluateAll(els=>els.map(e=>e.closest('.histItem').dataset.historyId));
const owner=async(expected,ids)=>{const v=await ui();assert.equal(v.selectionOwner,expected);assert.deepEqual(v.selectedIds.slice().sort(),ids.slice().sort())};
const count=async n=>{assert.equal(await button('historySelectedCount').textContent(),'เลือก '+n+' รายการ');assert.equal(await button('historyCompactSummary').isDisabled(),n===0);assert.equal(await button('historyCompactDelete').isDisabled(),n===0)};
const waitForReady=()=>frame.locator('#historyCompactHead').waitFor({state:'visible'});
const open=async()=>{await page.locator('#mapHistoryFab').click();await waitForReady();await page.waitForFunction(()=>!document.querySelector('#historyOverlay .rep-modal').classList.contains('is-loading'));};
try{
 await page.goto(origin);await open();
 assert.equal(await frame.locator('.histItem').count(),5);
 const beforeGhost=await data();
 await row('A').locator('.history-more').click();
 await frame.locator('[data-history-action="ghostpush"]').click();
 await frame.locator('dialog[open]').waitFor({state:'hidden'});
 assert.deepEqual(await data(),beforeGhost);
 const ghost=await page.evaluate(()=>ghostNavigations[0]);
 const params=new URL(ghost.split('#')[0]).searchParams;
 assert.equal(params.get('text'),fixture[0].reportText);
 assert.equal(params.get('date'),fixture[0].reportDateISO);
 assert.equal(params.get('lat'),'13.8');assert.equal(await child().evaluate(()=>window.__copyCalls.pop()),fixture[0].reportText);assert.equal(params.get('lng'),'100.4');
 console.log('Ghost Push history PASS: toggle off, stored text/date, no history mutation');

 await owner('all',['D','E']);await count(2);
 if(process.env.CVS_HISTORY_SCREENSHOT){
  await page.waitForTimeout(350);
  await page.screenshot({path:process.env.CVS_HISTORY_SCREENSHOT});
  await row('A').locator('.history-more').click();
  await page.waitForTimeout(250);
  await page.screenshot({path:process.env.CVS_HISTORY_SCREENSHOT.replace(/\.png$/,'-sheet.png')});
  await button('historySheetClose').click();
 }
 await button('historyToday').click();await count(0);assert.deepEqual(await checked(),[]);await owner('all',['D','E']);
 await button('historyAll').click();await count(2);assert.deepEqual(await checked(),['D','E']);
 await button('historyToday').click();await button('historySelectVisible').click();await count(3);await owner('today',['A','B','C']);
 assert.deepEqual(await checked(),['A','B','C']);
 await child().evaluate(()=>window.__rowBefore=document.querySelector('[data-history-id="A"]'));
 await row('B').locator('input').uncheck();await count(2);
 assert.equal(await child().evaluate(()=>window.__rowBefore===document.querySelector('[data-history-id="A"]')),true,'checkbox change retains rows');
 await button('historyAll').click();await count(0);assert.deepEqual(await checked(),[]);
 await button('historyToday').click();await count(2);assert.deepEqual(await checked(),['A','C']);
 await button('historyAll').click();await row('A').locator('input').check();await owner('all',['A']);await count(1);
 await button('historyToday').click();await count(0);assert.deepEqual(await checked(),[]);
 await row('B').locator('.history-branch').click();await owner('today',['B']);await count(1);
 // Search filters visible list, not ownership. Hidden same-tab selections are disclosed.
 await button('historySearch').fill('14285');assert.equal(await frame.locator('.histItem').count(),1);
 await count(1);assert.equal(await button('historySelectionHint').textContent(),'รวม 1 รายการนอกผลค้นหา');
 await button('historySelectVisible').click();await count(2);await owner('today',['A','B']);
 await button('historySearch').fill('ไม่มีข้อมูล');assert.equal(await frame.locator('.histItem').count(),0);
 assert.equal(await button('historySelectVisible').isDisabled(),true);await count(2);
 await button('historySearch').fill('');await count(2);
 await button('historyCompactSummary').click();
 let clip=await child().evaluate(()=>({copies:window.__copyCalls,lines:window.__lineCalls}));
 assert.equal(clip.copies.length,1);assert.ok(clip.copies[0].includes('14285')&&clip.copies[0].includes('0387')&&!clip.copies[0].includes('1208')&&!clip.copies[0].includes('05126'));
 assert.ok(clip.copies[0].indexOf('0387')<clip.copies[0].indexOf('14285'),'oldest first');
 assert.equal(clip.lines.length,1);
 assert.deepEqual(await data(),fixture,'summary does not modify history');
 // Bottom sheet: view exact stored text, copy only, copy+LINE. No new history entries.
 await row('C').locator('.history-more').click();await frame.locator('dialog[open]').waitFor();
 await frame.locator('[data-history-action="preview"]').click();
 assert.equal(await button('historyPreviewText').textContent(),fixture[2].reportText);
 await button('historyPreviewBack').click();
 await frame.locator('#historySheetActions [data-history-action="copy"]').click();
 await frame.locator('dialog[open]').waitFor({state:'hidden'});
 clip=await child().evaluate(()=>({copies:window.__copyCalls,lines:window.__lineCalls}));
 assert.equal(clip.copies.at(-1),fixture[2].reportText);assert.equal(clip.lines.length,1);
 await row('A').locator('.history-more').click();
 await frame.locator('[data-history-action="line"]').click();await frame.locator('dialog[open]').waitFor({state:'hidden'});
 clip=await child().evaluate(()=>({copies:window.__copyCalls,lines:window.__lineCalls}));
 assert.equal(clip.copies.at(-1),fixture[0].reportText);assert.equal(clip.lines.length,2);
 assert.deepEqual(await data(),fixture);
 await row('C').locator('.history-more').click();
 await child().evaluate(()=>window.__failCopy=true);
 await frame.locator('[data-history-action="line"]').click();
 await button('historySheetMessage').waitFor({state:'visible'});
 assert.equal(await child().evaluate(()=>window.__lineCalls.length),2,'failed clipboard must not launch LINE');
 await child().evaluate(()=>window.__failCopy=false);
 await button('historySheetClose').click();
 await row('C').locator('.history-more').click();await page.keyboard.press('Escape');
 await frame.locator('dialog[open]').waitFor({state:'hidden'});assert.equal(await row('C').locator('.history-more').evaluate(e=>e===document.activeElement),true);
 // Cancel deletion, then confirm selected-only deletion. Other-tab IDs not included.
 await button('historyCompactDelete').click();assert.ok((await button('modalText').textContent()).includes('2 รายการ'));await button('modalNo').click();assert.equal((await data()).length,5);
 await button('historyCompactDelete').click();await button('modalYes').click();
 assert.deepEqual((await data()).map(x=>x.id),['C','D','E']);await count(0);
 await button('historyAll').click();await row('D').locator('.history-more').click();
 await frame.locator('[data-history-action="delete"]').click();await button('modalYes').click();
 assert.deepEqual((await data()).map(x=>x.id),['C','E']);
 await row('E').locator('input').check();await owner('all',['E']);
 await page.locator('#historyClose').click();await open();
 await count(1);assert.deepEqual(await checked(),['E']);
 await button('historyToday').click();await count(0);
 await row('C').locator('input').check();await owner('today',['C']);
 // Date rollover invalidates old today's set, keeps history and all-tab content.
 await page.clock.setFixedTime(new Date('2026-12-09T00:01:00+07:00'));
 await child().evaluate(()=>window.dispatchEvent(new Event('focus')));
 await count(0);assert.equal(await frame.locator('.histItem').count(),0);await owner('today',[]);
 await button('historyAll').click();assert.equal(await frame.locator('.histItem').count(),2);
 // Layout at all theme/style combinations and representative screens, sticky footer inside iframe.
 for(const style of ['native','glass','classic']){
  await page.evaluate(s=>CVSAppearance.setStyle(s),style);
  for(const theme of ['light','dark']){
   await page.evaluate(t=>CVSAppearance.setMode(t),theme);
   await child().waitForFunction(([s,t])=>document.documentElement.dataset.cvsStyle===s&&document.documentElement.dataset.cvsTheme===t,[style,theme]);
   for(const [width,height] of [[320,568],[390,844],[430,932],[768,1024],[1280,800]]){
    await page.setViewportSize({width,height});
    const metrics=await child().evaluate(()=>{
     const f=document.getElementById('historyCompactFooter').getBoundingClientRect(),h=document.getElementById('historyCompactHead').getBoundingClientRect();
     return {overflow:document.documentElement.scrollWidth>innerWidth,footer:f.bottom,viewport:innerHeight,header:h.top,button:document.getElementById('historyCompactSummary').getBoundingClientRect().height};
    });
    assert.ok(!metrics.overflow&&Math.abs(metrics.footer-metrics.viewport)<1&&metrics.button>=46,JSON.stringify({style,theme,width,height,metrics}));
   }
  }
 }

 // Large fixture exercises sticky geometry at the smallest supported viewport.
 await page.setViewportSize({width:320,height:568});
 await page.evaluate(()=>{
  const rows=Array.from({length:240},(_,i)=>({id:'long-'+i,account:'7-ELEVEN',branchCode:String(10000+i),branchName:'สาขาทดสอบรายการยาว '+i,createdAt:Date.parse('2026-12-09T00:00:00+07:00')-i*60000,reportDateISO:'2026-12-08',reportText:'Report fixture '+i,summarySelections:{}}));
  localStorage.setItem('PT_REPORT_HISTORY_V1',JSON.stringify(rows));
 });
 await child().waitForFunction(()=>document.querySelectorAll('[data-history-id]').length===240);
 await child().evaluate(()=>document.scrollingElement.scrollTop=100000);
 const scroll=await child().evaluate(()=>{
  const header=document.getElementById('historyCompactHead').getBoundingClientRect(),footer=document.getElementById('historyCompactFooter').getBoundingClientRect(),last=document.querySelector('.histItem:last-child').getBoundingClientRect();
  return {top:header.top,bottom:footer.bottom,viewport:innerHeight,lastBottom:last.bottom,footerTop:footer.top};
 });
 assert.ok(Math.abs(scroll.top)<1&&Math.abs(scroll.bottom-scroll.viewport)<1&&scroll.lastBottom<=scroll.footerTop,JSON.stringify(scroll));
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log('History UX PASS: actual Report and parent popup, legacy migration, ownership, tab round trips, same-row identity, search, summary text/order, sheet preview/clipboard/LINE, confirmed scoped deletion, reload and midnight; 30 layout combinations, zero external API calls');
}finally{await browser.close()}
