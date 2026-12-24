import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const root=new URL('../',import.meta.url);
const html=fs.readFileSync(new URL('index.html',root),'utf8').replace(/\r\n/g,'\n');
const old=execFileSync('git',['show','before-frontend-phase2-20261208:index.html'],{cwd:root,encoding:'utf8'}).replace(/\r\n/g,'\n');
const ui=fs.readFileSync(new URL('Tools/visit-expiry-ui.js',root),'utf8');
const originalUI=execFileSync('git',['show','before-frontend-phase2-20261208:Tools/visit-expiry-ui.js'],{cwd:root,encoding:'utf8'});
const appearance=fs.readFileSync(new URL('Tools/cvs-appearance.js',root),'utf8');
const cut=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x);assert.ok(x>=0&&y>x,a);return s.slice(x,y);};
const list=cut(html,'  // Display only: employee and supervisor visit flags/dates are distinct.','  function fitFrameNow(');
const before=cut(old,'  function renderList(){','  function fitFrameNow(').replace('function renderList(){','function renderListLegacy(){');
const gps=cut(html,'  function applyGpsPosition_(','  function stopRealtimeGPS_(');
const setPage=cut(html,'  function setPage(page){','  function syncPageFromHash(');
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 // localhost synthetic fixture, all requests intercepted. No production.
 await page.route('**/*',r=>r.request().url().startsWith('http://localhost:8491/')?r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="th" data-cvs-view="main"><meta charset="utf-8"><body><div id="pageList" class="active"><div id="list"></div></div><div id="pageMap"></div><div id="tabList"></div><div id="tabMap"></div><div id="gpsFabStatus"></div><select id="sortMode"><option value="nearest">nearest</option></select></body></html>'}):r.abort());
 await page.goto('http://localhost:8491/');
 await page.addScriptTag({content:originalUI+'\nwindow.originalState=CVSVisitExpiryUI.markerState;\n'+ui+'\n'+appearance});
 await page.addScriptTag({content:
 'var PLACES=[],CURRENT_SHEET="TEST-A",META={total:0,remaining:0},map=null,currentLatLng=null,activeWebRoute=null,lastRealtimeRenderAt=0,gpsMarkerAnimation=null,currentMarker=null,headerCalls=0,mapCalls=0,routeCalls=0,resetCalls=0,sortCalls=0;function $(id){return document.getElementById(id)}function renderHeader(){headerCalls++}function filteredPlaces(include){sortCalls++;return PLACES.filter(p=>include||!p.visited)}function hasLatLng_(p){return p.lat!=null&&p.lng!=null}function formatLastVisited(s){return s||"-"}function escapeHtml(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function onResetAll(){resetCalls++}function haversineKm(a,b){return Math.abs(a.lat-b.lat)*111}function setCurrentLocation(lat,lng){currentLatLng={lat,lng}}function updateActiveWebRoute_(){routeCalls++}function renderMap(){mapCalls++}function initMap(){}function updateFixedHeights(){}function refreshAfterAdminExpiry_(){}function hideStoreNamePeek_(){}var storeApps_={cancel(){}};\n'+list+before+gps+setPage});
 const result=await page.evaluate(async()=>{
  const ok=(v,m)=>{if(!v)throw Error(m);};
  const eq=(a,b,m)=>ok(JSON.stringify(a)===JSON.stringify(b),m);
  const tick=()=>Promise.resolve().then(()=>Promise.resolve());
  const mk=i=>({id:String(i),name:'ร้าน '+i+' <&>',lat:13.7+i/10000,lng:100.5,lastVisitedDate:'2026-12-06',visited:false});
  const rows=()=>([...$('list').children].map(n=>n.outerHTML));
  const refs=()=>new Map([...$('list').children].map(n=>[n.dataset.id,n]));
  const load=()=>{META.total=PLACES.length;META.remaining=PLACES.filter(p=>!p.visited).length;};
  PLACES=Array.from({length:191},(_,i)=>mk(i+1));load();renderList();await tick();
  let originals=rows();let ref=refs();
  renderList();await tick();eq(rows(),originals,'unchanged markup');ok(ref.get('1')===refs().get('1'),'no-op identity');
  PLACES[0].visited=true;load();renderList();await tick();ok(refs().get('1').matches('.is-visited')&&refs().get('1').querySelector('.a-done').disabled&&ref.get('2')===refs().get('2'),'visit retains disabled row');
  PLACES[0].visited=false;load();renderList();await tick();ok(ref.get('2')===refs().get('2')&&!refs().get('1').querySelector('.a-done').disabled,'rollback enables row');
  PLACES[2].name='เปลี่ยนชื่อ';PLACES[2].lat=null;PLACES[2].lastVisitedDate='2026-12-01';renderList();await tick();
  ok(ref.get('3')!==refs().get('3')&&ref.get('2')===refs().get('2'),'changed row replaced only');
  PLACES.reverse();renderList();await tick();ok(ref.get('2')===refs().get('2'),'reorder keeps unchanged node');
  ok([...refs().keys()][0]==='191','order');
  const oldProjection=()=>[...$('list').children].map(n=>{const c=n.cloneNode(true);for(const a of ['data-app-sheet','data-app-account','data-app-number'])c.removeAttribute(a);const h=c.querySelector('.cvs-store-app-heading');if(h){ok(h.querySelectorAll('.cvs-store-app-button').length===2,'new app actions');h.replaceWith(h.querySelector('.name'));}return c.outerHTML;});
  let expected=oldProjection();renderListLegacy();await tick();eq(oldProjection(),expected,'legacy HTML equivalence after observer, excluding only new store app actions');
  renderList();await tick();ok(refs().size===191,'external DOM replacement full fallback');
  ref=refs();CURRENT_SHEET='TEST-B';PLACES=PLACES.map(p=>({...p}));renderList();await tick();ok(ref.get('2')!==refs().get('2'),'cross-sheet recreate');
  // Simulate loading/error markup outside renderList: metadata must fail closed.
  $('list').innerHTML='<div>loading</div>';renderList();await tick();ok(refs().size===191,'recover loading markup');
  ref=refs();localStorage.setItem('PT_CVS_LIST_RENDER_V2','legacy');renderList();await tick();ok(ref.get('2')!==refs().get('2'),'local legacy escape hatch');
  localStorage.removeItem('PT_CVS_LIST_RENDER_V2');
  PLACES.push({...PLACES[0]});load();renderList();await tick();ok($('list').children.length===192,'duplicate IDs safe original render');
  PLACES.pop();load();renderList();await tick();
  PLACES.forEach(p=>p.visited=true);load();renderList();await tick();ok($('list').querySelectorAll('.is-visited .a-done:disabled').length===191,'all visited rows visible');$('btnResetInside').click();ok(resetCalls===1,'completed reset button');
  PLACES=[];load();renderList();await tick();ok($('list').children.length===1,'empty');
  // GPS nearest: only hidden-list work is deferred; GPS/map/navigation run unchanged.
  PLACES=[mk(1),mk(2)];load();map={invalidateSize(){}};activeWebRoute={};renderList();await tick();
  $('pageMap').classList.add('active');$('pageList').classList.remove('active');
  let n=sortCalls,m=mapCalls,r=routeCalls;
  applyGpsPosition_({coords:{latitude:13.7,longitude:100.5}},true);
  ok(sortCalls===n&&gpsListDeferred_&&mapCalls===m+1&&routeCalls===r+1,'hidden list deferred; map and route live');
  setPage('list');ok(sortCalls===n+1&&!gpsListDeferred_,'catch up when list opened');
  lastRealtimeRenderAt=0;applyGpsPosition_({coords:{latitude:13.71,longitude:100.5}},true);
  ok(sortCalls===n+2&&!gpsListDeferred_,'visible list GPS immediate');
  $('pageMap').classList.add('active');lastRealtimeRenderAt=0;applyGpsPosition_({coords:{latitude:13.72,longitude:100.5}},false);
  ok(sortCalls===n+3,'manual GPS immediate');
  // Supervisor's hidden store list must not rebuild on map-mode refresh.
  CURRENT_SHEET='sup@40';$('pageMap').classList.add('active');$('pageList').classList.remove('active');
  PLACES=Array.from({length:2064},(_,i)=>mk(i+1));load();
  const prevCount=$('list').children.length;renderList();
  ok(gpsListDeferred_&&$('list').children.length===prevCount,'Sup hidden list deferred');
  setPage('list');await tick();ok(!gpsListDeferred_&&$('list').children.length===2064,'Sup list catches up');
  CURRENT_SHEET='TEST-A';
  // Full exact policy equivalence against Phase 1; across Bangkok midnight.
  let checks=0;
  const nowCases=['2026-12-09T16:59:59.999Z','2026-12-09T17:00:00Z','2026-12-10T17:00:00Z','2027-01-01T00:00:00Z'];
  const dates=['2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11','2026-02-30','',null,'2026-12-07T00:00:00Z'];
  for(const time of nowCases)for(const lead of [0,1,2])for(const color of ['yellow','orange','violet','invalid']){
   const now=new Date(time),prefs={warningDays:lead,color},reader=CVSVisitExpiryUI.createMarkerStateReader(now,prefs);
   for(const visited of [false,true])for(const d of dates)for(const limit of [0,1,2,3,30,31,null]){
    const p={visited,lastVisitedDate:d,visitExpiryDays:limit};eq(reader(p),originalState(p,now,prefs),'marker batch policy parity');checks++;
   }
  }
  return {checks,list:'PASS',gps:'PASS',marker:'PASS'};
 });
 console.log(JSON.stringify(result));
 // Warm benchmarks (synthetic data, CPU throttle only, no tiles/network).
 const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 const perf=await page.evaluate(async()=>{
  const median=a=>{a.sort((a,b)=>a-b);return +a[Math.floor(a.length/2)].toFixed(3);};
  const out=[];
  for(const n of [120,191,364]){
   PLACES=Array.from({length:n},(_,i)=>({id:String(i),name:'ร้าน '+i,lat:13.7+i*.0001,lng:100.5,lastVisitedDate:'2026-12-'+String(1+i%8).padStart(2,'0'),visitExpiryDays:3,visited:false}));
   META.total=n;META.remaining=n;
   const flush=async()=>{await Promise.resolve();await Promise.resolve();document.getElementById('list').offsetHeight;};
   renderList();await flush();
   let legacy=[],incremental=[],change=[],oldState=[],batchState=[];
   const prefs={warningDays:1,color:'yellow'},now=new Date('2026-12-10T01:00:00Z'),places=PLACES.map(p=>({...p,visited:true}));
   for(let i=0;i<12;i++){
    let t=performance.now();renderListLegacy();await flush();legacy.push(performance.now()-t);
    renderList();await flush();t=performance.now();renderList();await flush();incremental.push(performance.now()-t);
    PLACES[i].name+=' x';t=performance.now();renderList();await flush();change.push(performance.now()-t);
    t=performance.now();places.forEach(p=>originalState(p,now,prefs));oldState.push(performance.now()-t);
    t=performance.now();const reader=CVSVisitExpiryUI.createMarkerStateReader(now,prefs);places.forEach(reader);batchState.push(performance.now()-t);
   }
   out.push({n,listLegacy:median(legacy),listSame:median(incremental),listOneChanged:median(change),markerLegacy:median(oldState),markerBatch:median(batchState)});
  }return out;
 });
 console.log('PHASE2_BENCHMARK '+JSON.stringify(perf));
 console.log('Frontend performance Phase 2 PASS');
}finally{await browser.close();}
