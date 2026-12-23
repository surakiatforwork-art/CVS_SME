import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const leaflet=process.env.LEAFLET_DIST||resolve(root,'node_modules/leaflet/dist');
const html=fs.readFileSync(resolve(root,'index.html'),'utf8');
const origin='http://localhost:8494';
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:390,height:844}});
const errors=[],reads=[],writes=[];
page.on('pageerror',e=>errors.push(String(e)));
page.on('dialog',d=>d.dismiss());
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const row=(i,team='TEST-A')=>({id:String(i),name:team+' Store '+i,lat:13.7+i*.0002,lng:100.5+i*.0001,account:'7-ELEVEN',number:String(i),account_name:team+' Branch '+i,route:String(i%3+1),visited:false,lastVisitedDate:'2026-12-05',visitExpiryDays:3,noted:JSON.stringify({note:'saved '+team+' '+i,skuChecks:{sku1:true}}),visitVersion:'vv'+i,notedVersion:'nv'+i,routeVersion:'rv'+i,locationVersion:'lv'+i});
const copy=x=>JSON.parse(JSON.stringify(x));
const storeDb=new Map([['TEST-A',Array.from({length:191},(_,i)=>row(i+1))],['TEST-B',[row(1,'TEST-B'),row(2,'TEST-B')]]]);
const teams=['TEST-A','TEST-B'];
let leafRelease,leafHold=new Promise(r=>leafRelease=r),storeHold=null,storeReadFailures=new Set(),reportHold=null;
const cfg={ok:true,account:'7-ELEVEN',version:'config-v1',items:[{kind:'sku',id:'sku1',active:true,sort:1,data:{label:'SKU fixture',pk:3}}]};
await page.addInitScript(()=>{
 if(window!==window.top)return;
 window.fixtureGps={next:0,watches:new Map(),callbacks:new Map(),clears:[],reads:0};
 Object.defineProperty(navigator,'geolocation',{configurable:true,value:{
  getCurrentPosition(success){fixtureGps.reads++;queueMicrotask(()=>success({coords:{latitude:13.7,longitude:100.5}}));},
  watchPosition(success,error){const id=++fixtureGps.next;fixtureGps.watches.set(id,{success,error});fixtureGps.callbacks.set(id,{success,error});return id;},
  clearWatch(id){fixtureGps.clears.push(id);fixtureGps.watches.delete(id);}
 }});
});
await page.route('**/*',async r=>{
 const req=r.request(),url=new URL(req.url());
 const fill=(data,status=200)=>r.fulfill({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(data)});
 if(url.hostname.endsWith('.workers.dev')){
  if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,PUT,POST,OPTIONS','Access-Control-Allow-Headers':'authorization,content-type,idempotency-key'}});
  if(req.method()!=='GET'){writes.push({url:url.pathname,method:req.method()});return fill({ok:false,error:'Fixture mutation blocked'},409)}
  if(url.pathname==='/v1/teams'){reads.push('teams');return fill({ok:true,defaultTeamId:'TEST-A',teams:teams.map(id=>({id}))})}
  const m=url.pathname.match(/^\/v1\/teams\/([^/]+)\/stores$/);
  if(m){
   const team=decodeURIComponent(m[1]),stores=copy(storeDb.get(team)),visited=stores.filter(p=>p.visited).length;
   reads.push(team);
   const data={ok:true,teamId:team,stores,total:stores.length,visited,remaining:stores.length-visited,revision:'same-revision'};
   if(storeHold&&storeHold.team===team){const h=storeHold;storeHold=null;await h.wait}
   if(storeReadFailures.has(team))return fill({ok:false,error:'fixture read failure'},503);
   return fill(data);
  }
  if(url.pathname.startsWith('/v1/report-config/'))return fill(cfg);
  return fill({ok:false,error:'unexpected fixture endpoint'},404);
 }
 if(url.hostname==='cdn.jsdelivr.net'&&url.pathname.includes('/leaflet@1.9.4/dist/')){
  const f=url.pathname.split('/dist/')[1];if(f==='leaflet.js')await leafHold;
  try{return r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'image/png',body:fs.readFileSync(resolve(leaflet,f))})}catch{return r.fulfill({status:404,body:''})}
 }
 if(url.hostname.endsWith('tile.openstreetmap.org'))return r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK1sAAAAASUVORK5CYII=','base64')});
 if(url.origin!==origin)return r.abort();
 if(url.pathname==='/'||url.pathname==='/index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
 if(url.pathname==='/Tools/worker-auth.js')return r.fulfill({contentType:'text/javascript',body:'window.PTWorkerAuth={workerUrl:"https://fixture.workers.dev",getAuthorization:()=>Promise.resolve("Fixture"),clearSession:()=>{}};window.__PT_WORKER_PILOT__={mode:"worker",getAuthorization:()=>Promise.resolve("Fixture"),clearAuthorization:()=>{}};'});
 if(url.pathname.startsWith('/Tools/')){
  if(url.pathname==='/Tools/Report.html'&&reportHold){const h=reportHold;reportHold=null;await h}
  try{return r.fulfill({contentType:url.pathname.endsWith('.js')?'text/javascript; charset=utf-8':url.pathname.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8',body:fs.readFileSync(resolve(root,url.pathname.slice(1)))})}catch{return r.fulfill({status:404,body:''})}
 }
 return r.fulfill({status:404,body:''});
});
const wait=fn=>page.waitForFunction(fn);
const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const evalLoad=opts=>page.evaluate(o=>loadPlaces(o),opts);
const cdp=await page.context().newCDPSession(page);
async function heap(){await settle();await cdp.send('HeapProfiler.collectGarbage');await cdp.send('HeapProfiler.collectGarbage');const usage=await cdp.send('Runtime.getHeapUsage');const counts=await cdp.send('Memory.getDOMCounters');return {heap:Math.round(usage.usedSize/1024),nodes:counts.nodes,documents:counts.documents,listeners:counts.jsEventListeners};}
try{
 // Deferred Leaflet is deliberately held. Full real main page must receive store data first.
 await page.goto(origin+'/#list',{waitUntil:'commit'});
 await wait(()=>typeof PLACES!=='undefined'&&PLACES.length===191);
 assert.equal(await page.evaluate(()=>!!window.L),false,'data ready while Leaflet download held');
 assert.equal(await page.locator('#list .item').count(),191);
 await page.evaluate(()=>setPage('map'));
 assert.equal(await page.evaluate(()=>map===null),true);
 leafRelease();await page.waitForLoadState('load');
 await wait(()=>!!window.L&&markerById.size===191);
 await page.evaluate(()=>setPage('list'));
 // Cache read/write: exact payload match never writes, even if ts changes.
 const cacheResult=await page.evaluate(()=>{
  const key=cacheKey_(CURRENT_SHEET),first=localStorage.getItem(key),payload=JSON.parse(first).payload;
  let n=0;const original=setLocalStorageRecover_;
  setLocalStorageRecover_=function(...args){n++;return original(...args)};
  cacheWrite_(payload,CURRENT_SHEET);
  const unchanged=localStorage.getItem(key)===first;
  payload.places[0].noted='changed same revision';cacheWrite_(payload,CURRENT_SHEET);
  const changed=JSON.parse(localStorage.getItem(key)).payload.places[0].noted;
  localStorage.removeItem(key);cacheWrite_(payload,CURRENT_SHEET);
  setLocalStorageRecover_=original;
  return {n,unchanged,changed,restored:!!localStorage.getItem(key)};
 });
 assert.deepEqual(cacheResult,{n:2,unchanged:true,changed:'changed same revision',restored:true});
 // Force refresh does not temporarily restore older cache over current PLACES.
 await page.evaluate(()=>{PLACES[0].noted='newer local memory'});
 let release;storeHold={team:'TEST-A',wait:new Promise(r=>release=r)};
 await page.evaluate(()=>{window.fixtureRefresh=loadPlaces({force:true})});
 await wait(()=>PLACES[0].noted==='newer local memory');
 release();assert.equal(await page.evaluate(()=>fixtureRefresh),true);
 // Unchanged route/counter UI nodes survive verification, data references remain fresh.
 await settle();
 await page.evaluate(()=>{window.prevRoute=$('routeFilter').options[1];window.prevStats=$('titleStats').querySelector('.cvs-stat');window.prevStore=PLACES[0]});
 assert.equal(await evalLoad({silent:true}),true);await settle();
 assert.equal(await page.evaluate(()=>prevRoute===$('routeFilter').options[1]&&prevStats===$('titleStats').querySelector('.cvs-stat')&&prevStore!==PLACES[0]),true);
 // Old response after newer response cannot overwrite fresh snapshot even if rev equal.
 const originalA=copy(storeDb.get('TEST-A'));
 let releaseOld;storeHold={team:'TEST-A',wait:new Promise(r=>releaseOld=r)};
 const count=reads.length;
 await page.evaluate(()=>{window.oldRead=loadPlaces({silent:true})});
 while(reads.length===count)await delay(10);
 storeDb.get('TEST-A')[0].name='Fresh from D1';storeDb.get('TEST-A')[0].visited=true;
 assert.equal(await evalLoad({silent:true}),true);
 releaseOld();assert.equal(await page.evaluate(()=>oldRead),false);
 assert.equal(await page.evaluate(()=>PLACES[0].name),'Fresh from D1');
 assert.equal(await page.evaluate(()=>PLACES[0].visited),true);
 // Backend client versions use the same stale-response safety; fake fetch only.
 const versionProbe=await page.evaluate(async()=>{
  const nativeFetch=window.fetch;let resolveOld,reads=0,bases=[];
  try{
   window.fetch=async(url,init)=>{
    const method=init.method;
    if(method==='GET'){
     const n=++reads;
     if(n===1)await new Promise(r=>resolveOld=r);
     return {ok:true,status:200,json:async()=>({ok:true,teamId:'TEAM',stores:[{id:'1',notedVersion:n===1?'old':'fresh'}]})};
    }
    bases.push(JSON.parse(init.body).baseVersion);
    return {ok:true,status:200,json:async()=>({ok:true,version:'saved'})};
   };
   const client=PTBackendClient.create({mode:'worker',workerUrl:'https://fixture.invalid',getAuthorization:()=>Promise.resolve('fixture')});
   const old=client.getPlaces('TEAM');
   while(!resolveOld)await Promise.resolve();
   await client.getPlaces('TEAM');
   resolveOld();let rejected=false;try{await old}catch(e){rejected=e.message.includes('Stale store response')}
   await client.saveNoted('1','fixture','TEAM','fixture-id');
   return {bases,rejected};
  }finally{window.fetch=nativeFetch;}
 });
 assert.deepEqual(versionProbe,{bases:['fresh'],rejected:true});
 // Cache/outbox overlay remains unchanged for both visit and report fields.
 const pending=await page.evaluate(()=>{
  const v=JSON.stringify([{id:'2',sheetName:'TEST-A',createdAt:1,requestId:'test-visit'}]);
  const n=JSON.stringify([{id:'3',sheetName:'TEST-A',noted:'pending noted',createdAt:1,requestId:'test-noted'}]);
  localStorage.setItem(VISIT_OUTBOX_KEY,v);localStorage.setItem(NOTED_OUTBOX_KEY,n);
  const r=applyNotedOutboxToResult_(applyVisitOutboxToResult_({total:PLACES.length,places:PLACES},'TEST-A'),'TEST-A');
  localStorage.removeItem(VISIT_OUTBOX_KEY);localStorage.removeItem(NOTED_OUTBOX_KEY);
  return {visit:r.places[1].visited,note:r.places[2].noted};
 });
 assert.deepEqual(pending,{visit:true,note:'pending noted'});
 // Switch from populated map to uncached B: no old list, popup or store markers during failed read.
 await page.evaluate(()=>{setPage('map')});await wait(()=>markerById.size===191);
 await page.evaluate(()=>{markerById.get('1').openPopup();cacheRemove_('TEST-B')});
 storeReadFailures.add('TEST-B');let releaseB;storeHold={team:'TEST-B',wait:new Promise(r=>releaseB=r)};
 await page.evaluate(()=>{setSelectedSheet_('TEST-B',true);window.switchRead=loadPlaces({force:true})});
 assert.equal(await page.evaluate(()=>PLACES.length===0&&markerById.size===0&&placesLayer.getLayers().length===0),true);
 releaseB();assert.equal(await page.evaluate(()=>switchRead),false);
 assert.equal(await page.evaluate(()=>PLACES.length===0&&markerById.size===0),true);
 storeReadFailures.delete('TEST-B');assert.equal(await evalLoad({force:true}),true);assert.equal(await page.evaluate(()=>PLACES[0].name),'TEST-B Store 1');
 await page.evaluate(()=>{setSelectedSheet_('TEST-A',true);window.switchBack=loadPlaces({force:true})});
 assert.equal(await page.evaluate(()=>switchBack),true);
 // Scope confirms; no mutation sent even on affirmative if sheet switched.
 await page.evaluate(()=>{
  const original=openModal;
  openModal=()=>new Promise(r=>window.confirmTest=r);
  window.resetTest=onResetAll();setSelectedSheet_('TEST-B',true);confirmTest(true);
  window.resetTest.finally(()=>openModal=original);
 });
 await page.evaluate(()=>resetTest);assert.equal(writes.length,0);
 await evalLoad({force:true});
 // GPS repeated start/stop/errors: no leaked watch, late callbacks ignored.
 const gps=await page.evaluate(()=>{
  startRealtimeGPS_();const a=gpsWatchId;startRealtimeGPS_();
  fixtureGps.callbacks.get(a).success({coords:{latitude:13.71,longitude:100.51}});
  stopRealtimeGPS_();const original={...currentLatLng};
  fixtureGps.callbacks.get(a).success({coords:{latitude:13.8,longitude:100.8}});
  const ignored=original.lat===currentLatLng.lat;
  startRealtimeGPS_();const b=gpsWatchId;fixtureGps.callbacks.get(b).error({code:2});
  const noLeak=fixtureGps.watches.size===0;
  startRealtimeGPS_();const c=gpsWatchId;fixtureGps.callbacks.get(b).error({code:2});
  const oldErrorIgnored=gpsWatchId===c;
  setPage('list');fixtureGps.callbacks.get(c).success({coords:{latitude:13.74,longitude:100.54}});
  const hiddenSnap=gpsMarkerAnimation===null&&currentMarker.getLatLng().lat===13.74;
  stopRealtimeGPS_();
  return {ignored,noLeak,oldErrorIgnored,hiddenSnap,active:fixtureGps.watches.size};
 });
 assert.deepEqual(gps,{ignored:true,noLeak:true,oldErrorIgnored:true,hiddenSnap:true,active:0});
 // Exercise the actual FAB bindings with the real GPS mode and local setting code.
 await page.evaluate(()=>setPage('map'));
 const holdFab=async id=>{
  const r=await page.locator('#'+id).boundingBox();
  const point={x:r.x+r.width/2,y:r.y+r.height/2};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
  await delay(570);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 };
 await holdFab('mePill');
 assert.equal(await page.evaluate(()=>SETTINGS.gpsMode==='realtime'&&loadSettings_().gpsMode==='realtime'&&fixtureGps.watches.size===1&&$('mePill').classList.contains('is-tracking')),true);
 const activeWatch=await page.evaluate(()=>gpsWatchId);
 await holdFab('fitPill');
 assert.equal(await page.evaluate(id=>SETTINGS.gpsMode==='normal'&&loadSettings_().gpsMode==='normal'&&fixtureGps.watches.size===0&&fixtureGps.clears.includes(id)&&!$('mePill').classList.contains('is-tracking'),activeWatch),true);
 console.log('Actual touch-hold GPS shortcuts PASS: persisted setting, real watch lifecycle, status color');

 // Close/reopen while actual iframe document is still loading: only current report receives prefill.
 let releaseReport;reportHold=new Promise(r=>releaseReport=r);
 await page.evaluate(()=>openReport(PLACES[0]));
 await page.evaluate(()=>{closeReport();openReport(PLACES[1])});
 releaseReport();await wait(()=>REPORT_PREFILL_ACKED);
 assert.equal(await page.frameLocator('#repFrame').locator('#note').inputValue(),'saved TEST-B 2');
 assert.equal(await page.evaluate(()=>$('repFrame').onload===null),true);
 // Warm and run GC-based lifecycle stress. Do not assert a specific heap reduction.
 await page.evaluate(()=>closeReport());
 const before=await heap();
 for(let i=0;i<25;i++){
  await page.evaluate(()=>{setPage('map');renderMap();markerById.get('1').openPopup();map.closePopup();openReport(PLACES[0])});
  await wait(()=>REPORT_PREFILL_ACKED);
  await page.evaluate(()=>{closeReport();setPage('list');renderList()});
 }
 const after=await heap();
 // Isolate map and report lifetimes in a second and third block.
 for(let i=0;i<40;i++){
  await page.evaluate(()=>{setPage('map');renderMap();markerById.get('1').openPopup();map.closePopup();setPage('list')});
 }
 const afterMap=await heap();
 for(let i=0;i<40;i++){
  await page.evaluate(()=>openReport(PLACES[0]));await wait(()=>REPORT_PREFILL_ACKED);await page.evaluate(()=>closeReport());
 }
 const afterReport=await heap();
 console.log('Phase3B isolated GC metrics '+JSON.stringify({after,afterMap,afterReport,mapCycles:40,reportCycles:40}));
 console.log('Phase3B lifecycle GC metrics '+JSON.stringify({before,after,cycles:25}));
 assert.equal(await page.evaluate(()=>document.querySelectorAll('#repFrame').length===1&&markerById.size===2&&fixtureGps.watches.size===0),true);
 // Stress the actual full-page Leaflet DOM + appearance observer under
 // CPU throttling, including a wide Sup viewport with all 2,064 fixture stores.
 await page.evaluate(()=>setPage('map'));await settle();await delay(100);
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 const supStress=await page.evaluate(async()=>{
  const frames=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  CURRENT_SHEET='sup@40';supDistricts=[];$('q').value='';$('routeFilter').selectedIndex=0;
  PLACES=Array.from({length:2064},(_,i)=>({
    id:'synthetic-'+i,sourceId:String(i),district:'CVSE20',name:'Fixture Store '+i,
    account:'7-ELEVEN',number:String(i),lat:13.7+Math.floor(i/48)*.0002,lng:100.5+(i%48)*.0002,
    route:'1',visited:false
  }));
  META={total:2064,visited:0,remaining:2064};mapState.userInteracted=true;mapState.autoFitted=true;
  map.setView([13.704,100.504],11,{animate:false});
  const samples=[];let start=performance.now();renderMap();await frames();
  samples.push(+(performance.now()-start).toFixed(1));
  const wide=markerById.size;
  const firstNotice=$('supMapDensityNotice').textContent;
  const store=PLACES.find(p=>!markerById.has(p.id));
  renderMap(false,store.id);const pin=markerById.get(store.id);
  pin.openPopup();await frames();
  const popupActions=!!document.querySelector('.map-report .cvs-icon');
  let kept=true,max=wide;
  for(let i=0;i<5;i++){
    map.panBy([i%2?30:-30,0],{animate:false});
    await new Promise(r=>setTimeout(r,120));
    start=performance.now();renderMap();await frames();
    samples.push(+(performance.now()-start).toFixed(1));
    kept=kept&&pin.isPopupOpen()&&markerById.get(store.id)===pin;
    max=Math.max(max,markerById.size);
  }
  map.closePopup();
  // Actual Sup list access remains complete. On map, no hidden list rebuild.
  renderList();const deferred=gpsListDeferred_;
  // Restore fixture sheet before leaving, so no live or supervisor backend call occurs.
  return {wide,max,kept,popupActions,deferred,total:PLACES.length,firstNotice,samples};
 });
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
 assert.equal(supStress.wide,160);assert.equal(supStress.max,160);
 assert.equal(supStress.total,2064);assert.equal(supStress.kept,true);
 assert.equal(supStress.popupActions,true);assert.equal(supStress.deferred,true);
 assert.ok(supStress.firstNotice.includes('160/2064'));
 console.log('Sup full-page 4x CPU stress PASS '+JSON.stringify(supStress));
 // Visit labels must use distinct data for employee and Sup in the real UI.
 await page.evaluate(()=>{
  PLACES=Array.from({length:4},(_,i)=>({...PLACES[i],id:'status-'+i,sourceId:String(i+1),name:'Test Store '+i,
    route:'3',district:'CVSE20',employeeVisited:!!(i&1),visited:!!(i&2),
    employeeLastVisitedDate:'2026-12-20',lastVisitedDate:'2026-12-22'}));
  META={total:4,visited:2,remaining:2};
  map.setView([13.7,100.5],15,{animate:false});renderMap();
 });
 const verifyCells=async(scope,employee,sup)=>{
   const cells=scope.locator('.sup-visit-cell');
   assert.equal(await cells.count(),2);
   assert.equal(await cells.nth(0).locator('.sup-visit-role').textContent(),'พนักงาน');
   assert.equal(await cells.nth(1).locator('.sup-visit-role').textContent(),'Sup');
   assert.equal(await cells.nth(0).locator('.sup-visit-badge').textContent(),employee?'ไปแล้ว':'ยังไม่ไป');
   assert.equal(await cells.nth(1).locator('.sup-visit-badge').textContent(),sup?'ไปแล้ว':'ยังไม่ไป');
   assert.equal(await cells.nth(0).locator('.sup-visit-date').textContent(),'ล่าสุด 2026-12-20');
   assert.equal(await cells.nth(1).locator('.sup-visit-date').textContent(),'ล่าสุด 2026-12-22');
   assert.equal(await cells.nth(0).locator('.sup-visit-badge').evaluate(e=>e.classList.contains('is-visited')),employee);
   assert.equal(await cells.nth(1).locator('.sup-visit-badge').evaluate(e=>e.classList.contains('is-visited')),sup);
   const g=await cells.evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
   assert.ok(Math.abs(g[0].width-g[1].width)<=1 && Math.abs(g[0].top-g[1].top)<=1 && g[0].right<=g[1].left);
   assert.equal(await scope.locator('.sup-store-meta').textContent(),'CVSE20Route 3');
 };
 for(const [width,height] of [[320,640],[390,844],[430,932]]){
   await page.setViewportSize({width,height});
   for(const mode of ['light','dark']){
     await page.evaluate(m=>{CVSAppearance.setMode(m);map.invalidateSize();},mode);
     for(let i=0;i<4;i++){
       await page.evaluate(i=>markerById.get('status-'+i).openPopup(),i);await settle();
       const popup=page.locator('.map-popup-body[data-id="status-'+i+'"]').last();
       await verifyCells(popup,!!(i&1),!!(i&2));
       assert.equal(await popup.locator('.map-report').count(),1);
       await page.evaluate(()=>map.closePopup());
     }
     await page.evaluate(()=>setPage('list'));await settle();
     assert.equal(await page.locator('#list .item').count(),2,'original unvisited-list behavior');
     await verifyCells(page.locator('#list .item[data-id="status-0"]'),false,false);
     await verifyCells(page.locator('#list .item[data-id="status-1"]'),true,false);
     await page.evaluate(()=>setPage('map'));await delay(100);
   }
 }
 console.log('Sup visit status UI PASS: all 4 status combinations, separate dates, list, popup, 3 viewports / 2 themes');

 assert.deepEqual(errors,[]);
 assert.equal(writes.length,0);
 console.log('Phase3B full-page browser PASS: deferred startup, exact cache writes, stale refresh guard, route/stat reuse, latest response, pending overlays, uncached sheet failure, scoped reset, GPS lifecycle, report iframe race, 25 cycles; zero writes');
}finally{leafRelease();await browser.close()}
