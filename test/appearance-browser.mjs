import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const index=readFileSync(join(root,'index.html'),'utf8').replace(/\r\n/g,'\n');
const section=(a,b)=>index.slice(index.indexOf(a),index.indexOf(b,index.indexOf(a))+b.length);
const fixture=`<!doctype html><html lang="th" data-cvs-view="main"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script src="Tools/cvs-appearance.js"></script>${section('<style>','</style>')}<link rel="stylesheet" href="Tools/cvs-appearance.css"></head><body>
${section('<header>','</header>')}${section('<main>','</main>')}${section('<nav class="bottom-tabs"','</nav>')}
${section('<div id="setOverlay"','</div>\n</div>')}
<div id="testPopup" class="cvs-store-popup leaflet-popup" style="position:fixed;left:12px;top:280px"><div class="leaflet-popup-content-wrapper" style="padding:1px"><div class="leaflet-popup-content"><div class="map-popup-body"><div class="map-store-title"><span class="map-store-name">7-ELEVEN สาขาทดสอบ</span><button class="map-copy-store" aria-label="copy">⧉</button></div><div style="font-size:12px;margin-top:4px">🗓️ ไปล่าสุด: 2026-12-07</div><div class="map-actions"><button class="map-link map-nav">นำทาง</button><button class="map-link map-report">Report</button><button class="map-link map-done">เข้าแล้ว</button></div><div class="map-edit-actions"><button class="map-link map-edit map-edit-route">ปรับ Route</button><button class="map-link map-edit map-edit-location">ปรับ Location</button></div></div></div></div></div>
<iframe id="reportTest" style="position:fixed;left:-2000px;width:390px;height:844px" src="Tools/Report.html?embed=1"></iframe>
<script>
document.getElementById('badgeText').textContent='เหลือ 72/196';
document.getElementById('projTitle').textContent='CVS PHANToM';
document.getElementById('sheetLabel').textContent='CVSE 20';
document.getElementById('titleStats').textContent='ทั้งหมด 196 | เหลือ 72 | ไปแล้ว 124';
document.getElementById('list').innerHTML='<div class="item" data-id="1"><div class="name">[1234] 7-ELEVEN สาขาทดสอบ</div><div class="sub">🗓️ ไปล่าสุด: 2026-12-01</div><div class="actions"><button class="a-btn a-nav">นำทาง</button><button class="a-btn a-report">Report</button><button class="a-btn a-done">เข้าแล้ว</button></div></div>';
window.fabCalls={fit:0,me:0,gps:0,history:0};
var $=id=>document.getElementById(id);
function fitFrameNow(force){if(force)fabCalls.fit++;}
function recenterToMe(){fabCalls.me++;}
function openReportHistory(){fabCalls.history++;}
var SETTINGS={gpsMode:'realtime'};
function startRealtimeGPS_(){fabCalls.gps++;document.getElementById("gpsFabStatus").textContent="GPS: ติดตามอยู่";}
function requestGPSOnce_(){fabCalls.gps++;document.getElementById("gpsFabStatus").textContent="GPS: พร้อม";}
${section('  function requestGPS(){','  }')}
${section("  $('gpsPill').onclick = requestGPS;","  $('gpsPill').onclick = requestGPS;")}
  $('mapHistoryFab').addEventListener('click', openReportHistory);
  $('mePill').onclick = recenterToMe;
  $('fitPill').onclick = function(){ fitFrameNow(true); };
window.setTestMap=on=>{document.body.classList.toggle('map-open',on);document.getElementById('tabList').classList.toggle('active',!on);document.getElementById('tabMap').classList.toggle('active',on);document.getElementById('pageList').classList.toggle('active',!on);document.getElementById('pageMap').classList.toggle('active',on);document.documentElement.style.setProperty('--hdrH',document.querySelector('header').offsetHeight+'px');document.documentElement.style.setProperty('--tabsH',document.querySelector('.bottom-tabs').offsetHeight+'px');document.getElementById('testPopup').style.display=on?'block':'none';};setTestMap(false);
</script></body></html>`;
const server=createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/'){res.setHeader('content-type','text/html; charset=utf-8');res.end(fixture);return;}
 if(!path.startsWith('/Tools/')){res.writeHead(404);res.end();return;}
 try{res.setHeader('content-type',path.endsWith('.js')?'text/javascript; charset=utf-8':path.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8');res.end(readFileSync(join(root,path.slice(1))));}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:390,height:844},colorScheme:'light'});
const targetStyle=process.env.CVS_TEST_STYLE||'native';
if(targetStyle!=='native')await page.addInitScript(style=>{if(!localStorage.getItem('PT_CVS_STYLE_V1'))localStorage.setItem('PT_CVS_STYLE_V1',style)},targetStyle);
const errors=[];page.on('pageerror',e=>{errors.push(String(e));console.error(e)});
const origin='http://127.0.0.1:'+server.address().port;
await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
try{
 await page.goto(origin);
 await page.waitForFunction(()=>document.querySelectorAll('#titleStats .cvs-stat').length===3);
 const theme=()=>page.locator('html').getAttribute('data-cvs-theme');
 const colors=()=>page.evaluate(()=>{
   const style=s=>getComputedStyle(document.querySelector(s));
   return {header:style('header').backgroundImage,headerColor:style('header').backgroundColor,nav:style('.bottom-tabs').backgroundColor,body:style('body').backgroundColor,card:style('.item').backgroundColor,report:style('.a-report').backgroundColor,active:style('#tabList').backgroundColor,sync:style('#btnSync').backgroundColor,history:style('#mapFabToggle').backgroundColor,secondary:style('#fitPill').backgroundColor};
 });
 const light=await colors();
 assert.equal(await page.locator('#mapFabToggle').getAttribute('aria-expanded'),'false');
 assert.equal(await page.locator('html').getAttribute('data-cvs-style'),targetStyle);
 if(targetStyle==='classic'){
  assert.ok(light.header.includes('rgb(146, 220, 204)'),JSON.stringify(light));
  assert.equal(light.report,light.sync);assert.equal(light.history,light.sync);assert.equal(light.active,light.sync);
 }else{
  if(targetStyle==='glass'){
   assert.ok(light.header.includes('rgb(220, 236, 230)'),JSON.stringify(light));
   assert.equal(light.active,light.sync);
   assert.equal(await page.locator('header .search').evaluate(e=>getComputedStyle(e).borderRadius),'999px');
  }else {assert.equal(light.headerColor,'rgb(172, 220, 202)');assert.equal(light.nav,'rgb(210, 233, 223)');assert.notEqual(light.nav,light.body);assert.notEqual(light.active,light.nav);}
  assert.equal(light.report,light.sync);assert.notEqual(light.history,light.sync);
  assert.equal(await page.locator('#btnMenu svg').evaluate(e=>e.getBoundingClientRect().width),23);
 }
 assert.notEqual(light.card,light.body);
 assert.notEqual(light.secondary,light.history);
 assert.equal(await theme(),'light');
 assert.equal(await page.locator('#btnMenu svg').count(),1);
 assert.equal(await page.locator('.a-nav svg').count(),1);
 assert.equal(await page.locator('#titleStats [data-stat="visited"] b').textContent(),'124');
 await page.evaluate(()=>document.getElementById('setOverlay').classList.add('show'));
 await page.locator('[data-cvs-mode="dark"]').click();
 assert.equal(await theme(),'dark');
 const dark=await colors();
 if(targetStyle==='classic')assert.ok(dark.header.includes('rgb(36, 106, 89)'),JSON.stringify(dark));
 else if(targetStyle==='glass')assert.ok(dark.header.includes('rgb(32, 60, 55)'),JSON.stringify(dark));
 else {assert.equal(dark.headerColor,'rgb(36, 91, 79)');assert.equal(dark.nav,'rgb(36, 63, 56)');assert.notEqual(dark.nav,dark.body);assert.notEqual(dark.active,dark.nav);}
 assert.notEqual(dark.history,light.history);assert.notEqual(dark.secondary,light.secondary);
 if(targetStyle==='classic')assert.equal(dark.report,dark.history);else assert.equal(dark.report,dark.sync);
 assert.notEqual(dark.card,dark.body);
 assert.equal(await page.evaluate(()=>localStorage.getItem('PT_CVS_APPEARANCE_V1')),'dark');
 const f=page.frameLocator('#reportTest');
 await f.locator('html[data-cvs-theme="dark"]').waitFor({state:'attached'});
 assert.equal(await f.locator('html').getAttribute('data-cvs-style'),targetStyle);
 const reportFrame=page.frames().find(frame=>frame.url().includes('Tools/Report.html'));
 assert.ok(reportFrame);
 // Check actual SKU option text, including rows regenerated by real report code.
 await reportFrame.waitForFunction(()=>document.querySelector('select.skuFlag option[value="focus"]'));
 assert.equal(await reportFrame.locator('select.skuFlag option[value="focus"]').first().textContent(),'⭐');
 assert.equal(await reportFrame.locator('select.skuFlag option[value="skip"]').first().textContent(),'❌');
 const legend=await reportFrame.locator('.skuLegend').textContent();
 assert.ok(legend.includes('⭐')&&legend.includes('❌')&&legend.includes('✅'));
 await reportFrame.evaluate(()=>{
  document.getElementById('skuListAll').insertAdjacentHTML('beforeend','<div id="emojiTest"><select class="skuFlag"><option value="focus">★</option><option value="skip">×</option></select><div class="summaryTopicLabel">⭐ Focus ❌ Skip</div></div>');
 });
 await reportFrame.waitForFunction(()=>document.querySelector('#emojiTest option[value="focus"]').textContent==='⭐');
 assert.equal(await reportFrame.locator('#emojiTest option[value="skip"]').textContent(),'❌');
 assert.equal(await reportFrame.locator('#emojiTest .summaryTopicLabel').textContent(),'⭐ Focus ❌ Skip');

 await page.reload();assert.equal(await theme(),'dark');assert.equal(await page.locator('html').getAttribute('data-cvs-style'),targetStyle);
 await page.waitForFunction(()=>document.querySelector('#btnRefresh svg'));
 await page.evaluate(()=>document.getElementById('btnRefresh').textContent='⟳');
 await page.waitForFunction(()=>document.querySelector('#btnRefresh svg'));
 assert.equal(await page.locator('#btnRefresh svg').count(),1);
 await page.evaluate(()=>document.getElementById('titleStats').textContent='ทั้งหมด 200 | เหลือ 70 | ไปแล้ว 130');
 await page.waitForFunction(()=>document.querySelector('[data-stat="visited"] b')?.textContent==='130');
 // Invoke the actual production counter with controlled fixture stores.
 const counterSource=section('  function routeSummaryPlaces_(){','  var map = null;').replace(/  var map = null;$/, '');
 await page.evaluate(source=>{
  const render=new Function('PLACES','META','$',source+';return renderTopStats;');
  const stores=[{route:'A',visited:true},{route:'A',visited:false},{route:'B',visited:true}];
  const filter=document.getElementById('routeFilter');
  filter.add(new Option('A','A'));filter.add(new Option('B','B'));
  filter.value='A';
  const run=render(stores,{total:3,visited:2,remaining:1},id=>document.getElementById(id));
  run();
  window.testRouteProgress=()=>{filter.value='';run();};
 },counterSource);
 await page.waitForFunction(()=>document.querySelector('.cvs-progress-percent')?.textContent==='50%');
 await page.evaluate(()=>window.testRouteProgress());
 await page.waitForFunction(()=>document.querySelector('.cvs-progress-percent')?.textContent==='67%');
 await page.evaluate(()=>document.getElementById('titleStats').textContent='ทั้งหมด 200 | เหลือ 70 | ไปแล้ว 130');
 await page.waitForFunction(()=>document.querySelector('.cvs-progress-percent')?.textContent==='65%');
 const progress=page.locator('.cvs-visit-progress');
 const track=progress.locator('[role="progressbar"]');
 assert.equal(await track.getAttribute('aria-valuenow'),'65');
 assert.equal(await progress.locator('.cvs-progress-percent').textContent(),'65%');
 if(targetStyle==='classic')assert.equal(await progress.isVisible(),false);
 else assert.equal(await progress.isVisible(),true);
 for(const [total,visited,remaining,expected] of [[196,124,72,'63'],[10,0,10,'0'],[10,10,0,'100'],[0,0,0,'0']]){
  await page.evaluate(([t,v,r])=>document.getElementById('titleStats').textContent='ทั้งหมด '+t+' | เหลือ '+r+' | ไปแล้ว '+v,[total,visited,remaining]);
  await page.waitForFunction(expected=>document.querySelector('.cvs-progress-track')?.getAttribute('aria-valuenow')===expected,expected);
  assert.equal(await progress.locator('.cvs-progress-percent').textContent(),expected+'%');
 }
 await page.evaluate(()=>document.getElementById('titleStats').textContent='ทั้งหมด — | เหลือ — | ไปแล้ว —');
 await page.waitForFunction(()=>document.querySelector('.cvs-progress-percent')?.textContent==='—');
 assert.equal(await track.getAttribute('aria-valuenow'),null);
 await page.evaluate(()=>document.getElementById('titleStats').textContent='ทั้งหมด 196 | เหลือ 72 | ไปแล้ว 124');
 await page.waitForFunction(()=>document.querySelector('.cvs-progress-percent')?.textContent==='63%');

 for(const mode of ['light','dark']){
 await page.evaluate(mode=>CVSAppearance.setMode(mode),mode);
 for(const [width,height] of [[320,568],[320,640],[360,800],[375,667],[390,844],[412,915],[430,932],[720,960],[1280,800]]){

  await page.setViewportSize({width,height});await page.evaluate(()=>setTestMap(true));
  // Every possible refresh status, in both views and with a long sync count.
  for(const mapView of [false,true]){
   await page.evaluate(on=>setTestMap(on),mapView);
   for(const status of ['เหลือ 1234/5678','กำลังโหลด…','กำลังอัปเดท…','ใช้ข้อมูลที่บันทึกไว้','ผิดพลาด','พร้อม']){
    const badge=await page.evaluate(status=>{
     document.getElementById('badgeText').textContent=status;
     document.getElementById('btnSync').textContent='Sync 999';
     const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};};
     const label=document.getElementById('badgeText'),range=document.createRange();
     range.selectNodeContents(label);
     const text=[...range.getClientRects()].map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom}));
     return {text,label:rect(label),badge:rect(document.getElementById('badge')),refresh:rect(document.getElementById('btnRefresh')),sync:rect(document.getElementById('btnSync')),reset:rect(document.getElementById('btnResetAll')),row:rect(document.querySelector('.topbar'))};
    },status);
    const inside=(a,b)=>a.left>=b.left-1&&a.right<=b.right+1&&a.top>=b.top-1&&a.bottom<=b.bottom+1;
    const overlap=(a,b)=>a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5;
    assert.ok(badge.text.length&&badge.text.every(r=>inside(r,badge.badge)&&!overlap(r,badge.refresh)&&!overlap(r,badge.sync)&&!overlap(r,badge.reset)),JSON.stringify({mode,width,height,mapView,status,badge}));
    assert.ok([badge.badge,badge.refresh,badge.sync,badge.reset].every(r=>inside(r,badge.row)),JSON.stringify({mode,width,height,mapView,status,badge}));
   }
   await page.evaluate(()=>{document.getElementById('badgeText').textContent='เหลือ 72/196';document.getElementById('btnSync').textContent='Sync';setTestMap(true);});
  }
  const m=await page.evaluate(()=>{const h=document.querySelector('header').getBoundingClientRect(),q=document.querySelector('.searchrow').getBoundingClientRect();return {header:h.height,gap:h.bottom-q.bottom,pad:parseFloat(getComputedStyle(document.querySelector('header')).paddingBottom),overflow:document.documentElement.scrollWidth>innerWidth,popup:document.querySelector('.leaflet-popup-content').getBoundingClientRect().width};});
  if(width<=720)assert.ok(Math.abs(m.header-height*.25)<1.5,JSON.stringify(m));
  assert.ok(Math.abs(m.gap-m.pad)<2,JSON.stringify(m));
  assert.equal(m.overflow,false,JSON.stringify(m));
  assert.ok(m.popup<=210.5,JSON.stringify(m));
  if(targetStyle!=='classic'){
   const layout=await page.evaluate(()=>{
    const r=s=>document.querySelector(s).getBoundingClientRect();
    return {stats:r('.statsrow').toJSON(),bar:r('.cvs-visit-progress').toJSON(),track:r('.cvs-progress-track').toJSON(),fill:r('.cvs-progress-fill').toJSON(),number:r('[data-stat="visited"] b').toJSON(),label:r('[data-stat="visited"] small').toJSON(),filter:r('.pickrow').toJSON()};
   });
   assert.ok(layout.number.top>=layout.label.bottom-1 && layout.bar.top>=layout.number.bottom-1 && layout.bar.bottom<=layout.filter.top+1 && layout.track.width>100,JSON.stringify({width,height,mode,layout}));
   assert.ok(Math.abs(layout.fill.width/layout.track.width-124/196)<.025,JSON.stringify(layout));
   if(width<=720)assert.ok(await page.locator('#map').evaluate(e=>Math.abs(e.getBoundingClientRect().width-innerWidth)<1));
  }

  assert.equal(await page.locator('.map-h #fitPill,.map-h #mePill').count(),0);
  assert.equal(await page.locator('.map-h #gpsPill').count(),0);
  assert.equal(await page.locator('#mapFabActions #gpsPill').count(),1);
  const measureStack=()=>page.evaluate(()=>{
   const rect=e=>{const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height};};
   const bounds=rect(document.getElementById('map'));
   const buttons=[...document.querySelectorAll('.map-fab-actions button')].map(e=>({...rect(e),id:e.id,icons:e.querySelectorAll('svg').length}));
   const toggle=rect(document.getElementById('mapFabToggle'));
   return {bounds,buttons,toggle};
  });
  const toggle=page.locator('#mapFabToggle');
  const actions=page.locator('#mapFabActions');
  for(const popup of [false,true]){
   await page.evaluate(open=>document.body.classList.toggle('map-popup-open',open),popup);
   assert.equal(await toggle.getAttribute('aria-expanded'),'false');
   assert.equal(await actions.getAttribute('aria-hidden'),'true');
   assert.equal(await actions.evaluate(el=>el.inert),true);
   const collapsed=await measureStack();
   if(targetStyle!=='classic')assert.ok(Math.abs(collapsed.toggle.width-44)<1.5);
   await toggle.click();
   assert.equal(await toggle.getAttribute('aria-expanded'),'true');
   assert.equal(await actions.getAttribute('aria-hidden'),'false');
   assert.equal(await actions.evaluate(el=>el.inert),false);
   await page.waitForFunction(()=>getComputedStyle(document.getElementById('mapFabActions')).transform==='none');
   const {bounds,buttons,toggle:open}=await measureStack();
   assert.deepEqual(buttons.map(b=>b.id),['fitPill','mePill','gpsPill','mapHistoryFab']);
   assert.ok(buttons.every(b=>b.icons===1&&b.width>=44&&b.height>=40&&b.top>=bounds.top-1&&b.bottom<=bounds.bottom+1&&b.left>=bounds.left-1&&b.right<=bounds.right+1),JSON.stringify({width,height,mode,popup,bounds,buttons}));
   assert.ok(buttons[0].bottom<buttons[1].top&&buttons[1].bottom<buttons[2].top&&buttons[2].bottom<buttons[3].top&&buttons[3].bottom<open.top);
   assert.ok(buttons.every(b=>Math.abs(b.right-open.right)<1.5));
   assert.ok(Math.abs(open.bottom-collapsed.toggle.bottom)<1&&Math.abs(open.right-collapsed.toggle.right)<1&&Math.abs(open.width-44)<1.5);
   await page.waitForFunction(()=>getComputedStyle(document.querySelector('#mapFabToggle svg')).transform==='matrix(-1, 0, 0, -1, 0, 0)');
   await toggle.click();
   assert.equal(await toggle.getAttribute('aria-expanded'),'false');
   await page.waitForFunction(()=>getComputedStyle(document.getElementById('mapFabActions')).visibility==='hidden');
  }
  await page.evaluate(()=>document.body.classList.remove('map-popup-open'));
 }
 }
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>{setTestMap(true);document.getElementById('testPopup').style.display='none';});
 await page.locator('#mapFabToggle').click();
 for(const id of ['fitPill','mePill','gpsPill','mapHistoryFab']){
  await page.locator('#'+id).click();
  assert.equal(await page.locator('#mapFabToggle').getAttribute('aria-expanded'),'true');
 }
 assert.equal(await page.locator('#gpsFabStatus').textContent(),'GPS: ติดตามอยู่');
 assert.equal(await page.locator('#gpsPill svg').count(),1);
 await page.evaluate(()=>SETTINGS.gpsMode='normal');
 await page.locator('#gpsPill').click();
 assert.equal(await page.locator('#gpsFabStatus').textContent(),'GPS: พร้อม');
 assert.equal(await page.locator('#mapFabToggle').getAttribute('aria-expanded'),'true');
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('#mapFabToggle').getAttribute('aria-expanded'),'false');
 await page.locator('#mapFabToggle').click();
 await page.locator('#map').click({position:{x:10,y:10}});
 assert.equal(await page.locator('#mapFabToggle').getAttribute('aria-expanded'),'false');
 await page.locator('#mapFabToggle').click();
 await page.evaluate(()=>setTestMap(false));
 await page.waitForFunction(()=>document.getElementById('mapFabToggle').getAttribute('aria-expanded')==='false');
 await page.evaluate(()=>setTestMap(true));
 assert.deepEqual(await page.evaluate(()=>fabCalls),{fit:1,me:1,gps:2,history:1});
 if(process.env.CVS_MAP_SCREENSHOT){
  await page.evaluate(()=>document.getElementById('testPopup').style.display='block');
  await page.screenshot({path:process.env.CVS_MAP_SCREENSHOT});
  await page.locator('#mapFabToggle').click();
  await page.waitForFunction(()=>getComputedStyle(document.getElementById('mapFabActions')).transform==='none');
  await page.screenshot({path:process.env.CVS_MAP_SCREENSHOT.replace('.png','-expanded.png')});
  await page.locator('#mapFabToggle').click();
 }

 const branchFrame=page.frames().find(frame=>frame.url().includes('Tools/Report.html'));
 for(const mode of ['light','dark']){
  await page.evaluate(mode=>CVSAppearance.setMode(mode),mode);
  await branchFrame.waitForFunction(mode=>document.documentElement.dataset.cvsTheme===mode,mode);
  for(const width of [320,360,390,430,720]){
   await page.locator('#reportTest').evaluate((el,w)=>el.style.width=w+'px',width);
   const m=await branchFrame.evaluate(()=>{
    const rect=id=>{const r=document.getElementById(id).getBoundingClientRect();return {top:r.top,left:r.left,right:r.right,height:r.height,bottom:r.bottom};};
    return {account:rect('account'),code:rect('branchCode'),name:rect('branchName'),date:rect('reportDate'),area:rect('locationArea'),overflow:document.documentElement.scrollWidth>innerWidth,group:document.getElementById('customerGroup').textContent};
   });
   assert.ok(Math.abs(m.account.top-m.code.top)<1&&m.account.right<m.code.left,JSON.stringify({mode,width,m}));
   assert.ok(m.name.top>=m.account.bottom&&Math.abs(m.name.left-m.account.left)<1&&Math.abs(m.name.right-m.code.right)<1,JSON.stringify(m));
   assert.ok(Math.abs(m.date.top-m.area.top)<1&&m.date.right<m.area.left,JSON.stringify(m));
   assert.ok([m.account,m.code,m.name,m.date,m.area].every(r=>r.height>=40&&r.left>=0&&r.right<=width));
   assert.equal(m.overflow,false,JSON.stringify({width,m}));
  }
 }
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>setTestMap(false));
 if(process.env.CVS_THEME_SCREENSHOT)await page.screenshot({path:process.env.CVS_THEME_SCREENSHOT});
 await page.evaluate(()=>document.getElementById('setOverlay').classList.add('show'));
 await page.locator('[data-cvs-mode="light"]').click();assert.equal(await theme(),'light');
 await page.reload();assert.equal(await theme(),'light');
 await page.evaluate(()=>document.getElementById('setOverlay').classList.add('show'));
 await page.locator('[data-cvs-mode="system"]').click();
 await page.emulateMedia({colorScheme:'dark'});
 await page.waitForFunction(()=>document.documentElement.dataset.cvsTheme==='dark');
 assert.equal(await page.evaluate(()=>localStorage.getItem('PT_CVS_APPEARANCE_V1')),'system');
 const liveFrame=page.frames().find(frame=>frame.url().includes('Tools/Report.html'));
 assert.ok(liveFrame);
 const initialValues=await liveFrame.evaluate(()=>{
  document.getElementById('reportDate').value='2026-11-30';
  document.getElementById('branchCode').value='00019';
  return {date:document.getElementById('reportDate').value,code:document.getElementById('branchCode').value};
 });
 for(const style of ['classic','native','glass']){
  await page.locator('[data-cvs-style-choice="'+style+'"]').click();
  assert.equal(await page.locator('html').getAttribute('data-cvs-style'),style);
  assert.equal(await page.locator('[data-cvs-style-choice="'+style+'"]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(()=>localStorage.getItem('PT_CVS_STYLE_V1')),style);
  await liveFrame.waitForFunction(style=>document.documentElement.dataset.cvsStyle===style,style);
  assert.deepEqual(await liveFrame.evaluate(()=>({date:document.getElementById('reportDate').value,code:document.getElementById('branchCode').value})),initialValues);
  if(style!=='classic'){
   assert.equal(await liveFrame.locator('#btnResetForm').evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
   assert.ok(await page.locator('.bottom-tabs').evaluate(e=>getComputedStyle(e).position==='fixed'));
  }else{
   const c=await colors();assert.ok(c.header.includes('rgb(36, 106, 89)'),JSON.stringify(c));
  }
 }
 await page.emulateMedia({media:'print'});
 const printColors=()=>liveFrame.evaluate(()=>['body','.card','#btnResetForm','#btnSave'].map(s=>{
  const c=getComputedStyle(document.querySelector(s));return [c.backgroundColor,c.color,c.borderRadius,c.borderWidth];
 }));
 const glassPrint=await printColors();
 await page.evaluate(()=>CVSAppearance.setStyle('classic'));
 await liveFrame.waitForFunction(()=>document.documentElement.dataset.cvsStyle==='classic');
 assert.deepEqual(await printColors(),glassPrint);
 await page.evaluate(()=>CVSAppearance.setStyle('glass'));
 await page.emulateMedia({media:'screen'});
 await page.reload();
 assert.equal(await page.locator('html').getAttribute('data-cvs-style'),'glass');
 assert.equal(await theme(),'dark');
 await page.evaluate(()=>CVSAppearance.setStyle('classic'));
 await page.reload();assert.equal(await page.locator('html').getAttribute('data-cvs-style'),'classic');
 assert.deepEqual(errors,[]);
 console.log('CVS appearance browser regression PASS ('+targetStyle+'): route progress rail, actual counter updates, style switching and rollback, theme persistence, iframe sync, report emoji, dynamic icons/stats, expand/collapse FAB, original action callbacks, compact branch fields, 9 viewport sizes in light and dark, full refresh status, four persistent FAB actions');
}finally{await browser.close();server.close();}
