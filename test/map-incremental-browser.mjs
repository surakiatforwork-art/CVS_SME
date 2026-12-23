import fs from 'node:fs';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const dist=(process.env.LEAFLET_DIST||dirname(require.resolve('leaflet'))).replace(/\\/g,'/')+'/';
const html=fs.readFileSync(root+'/index.html','utf8');
const candidate=html.slice(html.indexOf('  function renderMap(forceFull, focusId){'),html.indexOf('  function removeMarkerById_('));
const supStatus=html.slice(html.indexOf('  // Display only: employee and supervisor visit flags/dates are distinct.'),html.indexOf('  var gpsListDeferred_ = false;'));
assert.ok(candidate.includes('_cvsRenderModel'));
const original=candidate.replace('function renderMap(forceFull, focusId){','function renderMapLegacy(forceFull, focusId){').replace('var reuse=forceFull!==true','var reuse=false && forceFull!==true').replaceAll('renderMap._previous','renderMapLegacy._previous');
const icon='data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="25" height="41"><rect width="25" height="41" fill="#2f8df4"/></svg>').toString('base64');
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.route('**/*',r=>r.abort());
 await page.setContent('<meta charset="utf-8"><style>'+fs.readFileSync(dist+'leaflet.css','utf8')+'#map{width:370px;height:580px}</style><section id="pageMap" class="active"><div id="map"></div><div id="supMapDensityNotice" hidden></div></section>');
 await page.addScriptTag({content:fs.readFileSync(dist+'leaflet.js','utf8')});
 await page.addScriptTag({content:fs.readFileSync(root+'/Tools/visit-expiry-ui.js','utf8')});
 await page.addScriptTag({content:'var PLACES=[],CURRENT_SHEET="TEST-A",map=L.map("map",{zoomAnimation:false,fadeAnimation:false}).setView([13.7,100.5],12),placesLayer=L.layerGroup().addTo(map),markerById=new Map(),MAP_MARKER_RENDERER={mode:"dom"},MAP_VIEWPORT_MARKERS={enabled:false,padding:.25},mapState={userInteracted:true,autoFitted:true},currentLatLng=null,placesCanvasRenderer=null;L.Icon.Default.imagePath="";L.Icon.Default.mergeOptions({iconUrl:'+JSON.stringify(icon)+',iconRetinaUrl:'+JSON.stringify(icon)+',shadowUrl:null});function filteredPlaces(){return PLACES.slice()}function hasLatLng_(p){return p.lat!=null&&p.lng!=null}function getOpenLink(p){return "https://example.invalid/"}function escapeHtml(s){return String(s)}function hasActiveRouteFor_(p){return !!p.active}function formatLastVisited(s){return String(s||"-")}function refreshReportConfigCache_(a){window.lastAccount=a}\n'+original+'\n'+supStatus+'\n'+candidate});
 const test=await page.evaluate(()=>{
  const ok=(x,msg)=>{if(!x)throw Error(msg);};
  const day=n=>new Date(Date.now()+7*3600000-n*86400000).toISOString().slice(0,10);
  // Deterministic warning preferences; no browser storage needed.
  const state=CVSVisitExpiryUI.markerState;
  let prefs={warningDays:1,color:'yellow'};
  CVSVisitExpiryUI.markerState=(p)=>state(p,new Date(),prefs);
  const createReader=CVSVisitExpiryUI.createMarkerStateReader;
  CVSVisitExpiryUI.createMarkerStateReader=()=>createReader(new Date(),prefs);
  const row=(i)=>({id:String(i),name:'ร้าน '+i,lat:13.7+i*.0001,lng:100.5+i*.0001,visited:i%3===0,account:'A',lastVisitedDate:day(i%5),visitExpiryDays:3});
  const models=()=>Array.from(markerById,([id,m])=>({id,lat:m.getLatLng().lat,lng:m.getLatLng().lng,popup:m.getPopup().getContent(),icon:m.options.icon.options.className||'',url:m.options.icon.options.iconUrl}));
  const eq=(a,b)=>ok(JSON.stringify(a)===JSON.stringify(b),'model parity');
  PLACES=Array.from({length:191},(_,i)=>row(i+1));renderMapLegacy();
  const initial=models();renderMap();eq(initial,models());
  let refs=Array.from(markerById.values());renderMap();ok(refs.every((m,i)=>m===Array.from(markerById.values())[i]),'identical reuse');
  const first=markerById.get('1');first.openPopup();ok(first.isPopupOpen(),'popup open');
  for(let i=0;i<3;i++){renderMap();ok(first.isPopupOpen(),'same pin after repeated refresh');}
  const second=markerById.get('2');
  second.openPopup();
  PLACES[0].visited=true;
  renderMap();
  ok(second.isPopupOpen()&&!first.isPopupOpen(),'other pin during save');
  PLACES[1].visited=true;
  PLACES[1].name='Updated store';
  renderMap();
  ok(second.isPopupOpen()&&second.getPopup().getContent().includes('Updated store'),'live popup update');
  PLACES.reverse();renderMap();
  ok(markerById.get('2').isPopupOpen(),'same store after reorder');
  map.closePopup();renderMap();
  ok(!markerById.get('2').isPopupOpen(),'manual close sticks');
  markerById.get('2').openPopup();
  PLACES=PLACES.filter(p=>p.id!=='2');renderMap();
  ok(!document.querySelector('.leaflet-popup'),'filtered store closes');
  PLACES=Array.from({length:191},(_,i)=>row(i+1));renderMap();
  markerById.get('1').openPopup();CURRENT_SHEET='OTHER';renderMap();
  ok(!markerById.get('1').isPopupOpen(),'no cross sheet popup');
  CURRENT_SHEET='TEST-A';renderMap();

  const compareMutation=mutate=>{
   mutate();renderMap();const a=models();renderMapLegacy();eq(a,models());renderMap();
  };
  compareMutation(()=>{PLACES[0].visited=true;PLACES[0].lastVisitedDate=day(0);});
  compareMutation(()=>{PLACES[0].visited=true;PLACES[0].lastVisitedDate=day(2);});
  compareMutation(()=>{prefs={warningDays:1,color:'orange'};});
  compareMutation(()=>{PLACES[0].visited=false;});
  compareMutation(()=>{PLACES[0].lat+=.01;PLACES[0].name='ใหม่';PLACES[0].active=true;});
  compareMutation(()=>{PLACES=PLACES.map(p=>({...p,account:p.id==='1'?'NEW':p.account}));});
  markerById.get('1').openPopup();ok(window.lastAccount==='NEW','latest account callback');map.closePopup();
  compareMutation(()=>{PLACES.reverse();});
  compareMutation(()=>{PLACES=PLACES.slice(3);});
  compareMutation(()=>{CURRENT_SHEET='TEST-B';PLACES=PLACES.map(p=>({...p,name:'B '+p.id}));});
  const removed=PLACES[0].id;placesLayer.removeLayer(markerById.get(removed));markerById.delete(removed);renderMap();ok(markerById.has(removed),'restore removed marker');
  compareMutation(()=>{PLACES=[];});
  compareMutation(()=>{PLACES=Array.from({length:191},(_,i)=>row(i+1));});
  // Same marker IDs in another sheet must not be reused.
  let old=markerById.get('1');CURRENT_SHEET='TEST-C';renderMap();
  ok(markerById.get('1')!==old,'cross-sheet rebuild');
  // A one-off update failure must fall back to a complete render.
  old=markerById.get('1');old.setLatLng=()=>{throw Error('fixture incremental error');};
  PLACES[0].lat+=.002;renderMap();ok(markerById.get('1')!==old,'incremental error fallback');
  ok(markerById.get('1').getLatLng().lat===PLACES[0].lat,'fallback latest position');
  // The runtime escape hatch is tested independently of storage availability.
  const previous=markerById.get('1');renderMap(true);
  ok(markerById.get('1')!==previous,'explicit full path');
  MAP_VIEWPORT_MARKERS.enabled=true;renderMap();MAP_VIEWPORT_MARKERS.enabled=false;renderMap();
  ok(markerById.size===PLACES.length,'viewport transition');
  // 2,064 synthetic stores in a geographic grid; no real data or tile requests.
  PLACES=Array.from({length:2064},(_,i)=>({...row(i+1),lat:13.4+Math.floor(i/48)*.014,lng:100.1+(i%48)*.014}));
  map.setView([13.7,100.4],14);
  CURRENT_SHEET='TEST-BENCH';let t=performance.now();renderMap(true);
  const legacyMs=+(performance.now()-t).toFixed(1),legacyCount=markerById.size;
  CURRENT_SHEET='sup@40';t=performance.now();renderMap();
  const firstMs=+(performance.now()-t).toFixed(1),viewportCount=markerById.size;
  ok(legacyCount===2064&&viewportCount>0&&viewportCount<legacyCount,'Sup viewport subset');
  const visible=()=>PLACES.filter(p=>map.getBounds().pad(.25).contains([p.lat,p.lng])).map(p=>p.id);
  eq([...markerById.keys()].sort(),visible().sort());
  const retained=new Map(markerById);
  let open=[...markerById.values()][0];open.openPopup();
  map.panBy([50,0],{animate:false});t=performance.now();renderMap();
  const panMs=+(performance.now()-t).toFixed(1);
  const overlap=[...markerById].filter(([id,m])=>retained.has(id));
  ok(overlap.length>0&&overlap.every(([id,m])=>m===retained.get(id)),'viewport overlap preserves identity');
  ok(open.isPopupOpen(),'viewport movement preserves open popup');
  map.closePopup();renderMap();eq([...markerById.keys()].sort(),visible().sort());
  // Wide zoom must never recreate 2,064 DOM markers; data remains intact.
  map.setView([13.7,100.4],8);t=performance.now();renderMap();
  const wideMs=+(performance.now()-t).toFixed(1),wideCount=markerById.size;
  ok(wideCount===160 && PLACES.length===2064,'wide viewport bounded, data intact');
  ok(!document.getElementById('supMapDensityNotice').hidden,'explicit density notice');
  ok(document.getElementById('supMapDensityNotice').textContent.includes('160/2064'),'counts accurate');
  const spread=[...markerById.values()].map(m=>m.getLatLng());
  ok(Math.max(...spread.map(p=>p.lat))-Math.min(...spread.map(p=>p.lat))>.5,'pins geographically spread');
  // A requested store that is not in the sample must still be rendered and kept open.
  const focus=PLACES.find(p=>!markerById.has(p.id));
  ok(!!focus,'unsampled fixture exists');renderMap(false,focus.id);
  const focused=markerById.get(focus.id);ok(!!focused&&markerById.size<=160,'explicit focus included within cap');
  focused.openPopup();renderMap();ok(markerById.get(focus.id)===focused&&focused.isPopupOpen(),'focused popup survives cap');
  map.closePopup();renderMap();
  map.setView([13.7,100.4],14);renderMap();ok(markerById.size<160,'zoom back shows density-free subset');
  ok(document.getElementById('supMapDensityNotice').hidden,'notice disappears when not limited');
  const marker=markerById.values().next().value;
  const id=[...markerById.keys()][0];marker.openPopup();
  PLACES=PLACES.filter(p=>p.id!==id);renderMap();ok(!markerById.has(id)&&!marker.isPopupOpen(),'filter removes opened store');
  CURRENT_SHEET='sup@41';renderMap();ok(![...markerById.values()].includes(marker),'Sup sheet isolation');
  // Worst case: 2,064 pins all geographically close, even at maximum zoom.
  PLACES=Array.from({length:2064},(_,i)=>({...row(i+1),lat:13.7+Math.floor(i/48)*.000001,lng:100.4+(i%48)*.000001}));
  map.setView([13.7,100.4],19);t=performance.now();renderMap();
  const denseMs=+(performance.now()-t).toFixed(1),denseCount=markerById.size;
  ok(denseCount===160,'dense location also bounded');
  const hidden=document.getElementById('pageMap');
  hidden.classList.remove('active');const refsBefore=new Map(markerById);
  PLACES=[];renderMap();ok(markerById.size===refsBefore.size,'hidden map does not rebuild');
  hidden.classList.add('active');renderMap();ok(markerById.size===0,'visible map catches up');
  ok(document.getElementById('supMapDensityNotice').hidden,'no stale density notice');
  return {supBenchmark:{legacyCount,viewportCount,legacyMs,firstMs,panMs,overlap:overlap.length,wideCount,wideMs,denseCount,denseMs},parity:'PASS',cases:'identical, popup persistence and dismissal, visit, warning, color, reset, position, title, nav, account, reorder, filter, sheet switch, removed marker, empty/reload'};
 });
 console.log(JSON.stringify(test));
}finally{await browser.close();}
