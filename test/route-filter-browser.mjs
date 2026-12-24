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
const section=(a,b)=>{const i=index.indexOf(a),j=index.indexOf(b,i);assert.ok(i>=0&&j>i,a);return index.slice(i,j);};
const fixture='<!doctype html><html lang="th" data-cvs-view="main"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script src="/Tools/cvs-appearance.js"></script>'+section('<style>','</style>')+'</style><link rel="stylesheet" href="/Tools/cvs-appearance.css"></head><body>'+section('<header>','</header>')+'</header>'+section('<main>','</main>')+'</main>'+section('<nav class="bottom-tabs"','</nav>')+'</nav><script>'+
 'var $=id=>document.getElementById(id); var CURRENT_SHEET="S1", ROUTE_FILTER_SHEET="", ROUTE_FILTER_SETTINGS_KEY="PT_GBKK_ROUTE_FILTER_V1";'+
 'var PLACES=Array.from({length:12},(_,i)=>({id:String(i+1),name:"Store "+(i+1),route:String(i+1),visited:i%2===0})); PLACES.push({id:"13",name:"Unassigned",route:"",visited:false}); var META={total:13,remaining:7,visited:6}; var currentLatLng=null; var changes=0;'+
 'var supDistricts=[];function closeSheetDrop_(){} function sheetDropIsOpen_(){return false} function updateFixedHeights(){}'+
 section('  function escapeHtml(s){','  function getTodayYMD(){')+
 section('  function openSortDrop_(){','  function cacheKey_(')+
 section('  function selectedRouteValues_(){','  var map = null;')+
 section('  function lastVisitedKey_(v){','  function showToast(msg){')+
 section('  function filteredPlaces(includeVisited){','  function renderHeader(){')+
 'if(!localStorage.getItem(ROUTE_FILTER_SETTINGS_KEY))localStorage.setItem(ROUTE_FILTER_SETTINGS_KEY,JSON.stringify({S1:"3",S2:["2","4"]})); renderRouteFilter_(); renderTopStats(); $('+"'routeFilter'"+').addEventListener("change",()=>{changes++;renderTopStats();});'+
 'window.layout=()=>{document.body.classList.add("map-open"); document.getElementById("pageMap").classList.add("active"); document.getElementById("pageList").classList.remove("active"); document.documentElement.style.setProperty("--hdrH",document.querySelector("header").offsetHeight+"px");document.documentElement.style.setProperty("--tabsH",document.querySelector(".bottom-tabs").offsetHeight+"px");};layout();'+
 'window.state=()=>({applied:selectedRouteValues_(),draft:ROUTE_FILTER_DRAFT,changes,all:routeSummaryPlaces_().map(p=>p.id),list:filteredPlaces(false).map(p=>p.id),map:filteredPlaces(true).map(p=>p.id),saved:JSON.parse(localStorage.getItem(ROUTE_FILTER_SETTINGS_KEY))});'+
 'window.switchSheet=s=>{closeRouteDrop_();closeSortDrop_();supDistricts=[];CURRENT_SHEET=s;restoreHeaderChoice_();ROUTE_FILTER_SHEET="";renderSortList_();renderRouteFilter_();};'+
 'window.addEventListener("keydown",e=>{if(e.key==="Escape"){if(sortDropIsOpen_())closeSortDrop_();else if(routeDropIsOpen_())closeRouteDrop_();}});'+
 '</script></body></html>';
const server=createServer((req,res)=>{const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/'){res.setHeader('content-type','text/html; charset=utf-8');res.end(fixture);return;}
 if(!['/Tools/cvs-appearance.css','/Tools/cvs-appearance.js'].includes(path)){res.writeHead(404);res.end();return;}
 res.setHeader('content-type',path.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8');res.end(readFileSync(join(root,path.slice(1))));});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true});
const origin='http://127.0.0.1:'+server.address().port;
let checks=0;
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 await page.goto(origin);
 const state=()=>page.evaluate(()=>window.state());
 const clickRoute=async n=>page.locator('#routeList input[value="'+n+'"]').click();
 const open=()=>page.locator('#routeBtn').click();
 assert.deepEqual((await state()).applied,['3']);
 const sorted=await page.evaluate(()=>{
   const original=PLACES;
   try{
     PLACES=['2026-12-12','', '2026-12-23','01/12/2026','invalid'].map((lastVisitedDate,i)=>({id:String(i+1),route:'3',visited:i===2,lastVisitedDate}));
     PLACES[2].account='7-ELEVEN';PLACES[2].lastVisitedAt='2026-12-23T05:00:00Z';
     PLACES.push({id:'99',route:'3',visited:true,account:'MINI BIG C',lastVisitedDate:'2026-12-23',lastVisitedAt:'2026-12-23T06:00:00Z'},
       {id:'8',route:'3',visited:true,account:'7-ELEVEN',lastVisitedDate:'2026-12-23',lastVisitedAt:'2026-12-23T05:30:00Z'});
     PLACES.push({id:'6',route:'4',visited:true,lastVisitedDate:'2026-12-24'});
     return ['last_new','old_new','default'].map(mode=>{
       setSortMode_(mode,false);
       return filteredPlaces(true).map(p=>p.id);
     });
   }finally{PLACES=original;setSortMode_('default',false);}
 });
 assert.deepEqual(sorted,[['99','8','3','1','4','2','5'],['2','5','4','1','3','8','99'],['1','2','3','4','5','99','8']]);checks++;
 await open(); await clickRoute(5); await clickRoute(6);
 assert.deepEqual((await state()).applied,['3']);assert.equal((await state()).changes,0);assert.deepEqual((await state()).draft,['3','5','6']);
 await page.locator('#routeApply').click();
 let s=await state();assert.deepEqual(s.applied,['3','5','6']);assert.deepEqual(s.map,['3','5','6']);assert.deepEqual(s.list,['6']);assert.equal(s.changes,1);assert.deepEqual(s.saved.S1,['3','5','6']);assert.deepEqual(s.saved.S2,['2','4']);checks++;
 await open();await clickRoute(3);await page.locator('#routeBtn').click();assert.deepEqual((await state()).applied,['3','5','6']);
 await open();assert.deepEqual((await state()).draft,['3','5','6']);await clickRoute(7);await page.locator('#q').click();assert.deepEqual((await state()).applied,['3','5','6']);checks++;
 await open();await page.locator('#routeClear').click();assert.equal((await state()).changes,1);assert.deepEqual((await state()).draft,[]);await page.locator('#routeApply').click();s=await state();assert.equal(s.map.length,13);assert.equal(s.list.length,7);assert.equal(s.changes,2);assert.deepEqual(s.saved.S1,[]);checks++;
 await page.evaluate(()=>switchSheet('S2'));assert.deepEqual((await state()).applied,['2','4']);await open();await clickRoute(6);await page.evaluate(()=>switchSheet('S1'));assert.equal(await page.locator('#routeDrop').isVisible(),false);assert.deepEqual((await state()).applied,[]);checks++;
 await open();await clickRoute(2);await clickRoute(4);await page.locator('#routeApply').click();
 await page.evaluate(()=>{PLACES=PLACES.filter(p=>p.route!=='2');renderRouteFilter_();});assert.deepEqual((await state()).applied,['4']);checks++;
 await page.evaluate(()=>{$('q').value='Store 4';});assert.deepEqual((await state()).map,['4']);await page.evaluate(()=>{$('q').value='Unassigned';});assert.deepEqual((await state()).map,[]);await page.evaluate(()=>{$('q').value='';});checks++;
 for(const style of ['native','glass','classic']){
  for(const mode of ['light','dark']){
   await page.evaluate(([s,m])=>{document.documentElement.setAttribute('data-cvs-style',s);CVSAppearance.setMode(m);},[style,mode]);
   for(const [width,height] of [[320,568],[360,800],[390,844],[430,932],[720,960],[1280,800]]){
    await page.setViewportSize({width,height});await page.evaluate(()=>layout());
    for(const id of ['sheetLabel','sortLabel','routeLabel']){
      const visible=await page.locator('#'+id).evaluate(el=>{
        const box=el.getBoundingClientRect();
        return !!el.textContent.trim() && box.width>0 && box.height>0 && getComputedStyle(el).visibility==='visible';
      });
      assert.ok(visible,id+' hidden: '+style+' '+mode+' '+width);
    }
    const geometry=()=>page.evaluate(()=>{const h=document.querySelector('header').getBoundingClientRect(),d=$('routeDrop').getBoundingClientRect(),a=$('routeApply').getBoundingClientRect(),t=document.querySelector('.bottom-tabs').getBoundingClientRect(),g=$('routeList').getBoundingClientRect();return {header:h.height,drop:d.toJSON(),apply:a.toJSON(),tabs:t.top,grid:g.toJSON(),cols:getComputedStyle($('routeList')).gridTemplateColumns,scroll:document.documentElement.scrollWidth,inner:innerWidth};});
    const before=await geometry();await open();const after=await geometry();
    assert.equal(after.header,before.header,JSON.stringify({style,mode,width,height,before,after}));
    if(width<=720)assert.ok(Math.abs(after.header-height*.25)<=2,JSON.stringify({style,mode,width,height,after}));
    assert.ok(after.drop.left>=-1&&after.drop.right<=width+1&&after.apply.bottom<=after.tabs+1&&after.grid.height>0,JSON.stringify({style,mode,width,height,after}));
    assert.equal(after.cols.split(' ').length,2);
    assert.ok(after.scroll<=width+1);
    await page.locator('#routeClear').click();await page.locator('#routeApply').click();checks++;
   }
  }
 }
 await page.setViewportSize({width:320,height:568});await page.evaluate(()=>layout());
 await open();await clickRoute(12);await page.locator('#routeApply').click();
 assert.deepEqual((await state()).applied,['12']);
 await page.waitForFunction(()=>document.querySelector('#titleStats [data-stat="total"] b')?.textContent==='1'&&document.querySelector('#titleStats [data-stat="remaining"] b')?.textContent==='1');
 await page.reload();assert.deepEqual((await state()).applied,['12']);assert.equal((await state()).changes,0);
 await open();await clickRoute(11);await page.keyboard.press('Escape');assert.deepEqual((await state()).applied,['12']);
 checks++;
 await page.evaluate(()=>{
   PLACES.forEach((p,i)=>p.district='CVSE'+(19+i%10));
   switchSheet('sup@40');
 });
 const openDistrict=()=>page.locator('#sortBtn').click();
 const district=n=>page.locator('#supZones input[value="CVSE'+n+'"]');
 assert.equal(await page.locator('#sortLabel').textContent(),'ทุกเขต');
 assert.equal(await page.locator('#routeLabel').textContent(),'ทุก Route');
 await openDistrict();await district(20).check();await district(22).check();
 assert.equal((await state()).map.length,13,'draft must not filter');
 await page.locator('#supDistrictApply').click();
 assert.deepEqual((await state()).map,['2','4','12']);
 assert.equal(await page.locator('#sortLabel').textContent(),'2 เขต');
 await page.evaluate(()=>{switchSheet('S1');setSortMode_('old_new',true);renderSortList_();renderSortList_();});
 await page.waitForTimeout(100);
 assert.equal(await page.locator('#sortBtn svg[data-icon="sort"]').count(),1);
 await page.evaluate(()=>switchSheet('sup@41'));
 assert.equal(await page.locator('#sortLabel').textContent(),'ทุกเขต');
 await page.evaluate(()=>switchSheet('S1'));
 assert.equal(await page.locator('#sortMode').inputValue(),'old_new');
 await page.evaluate(()=>switchSheet('sup@40'));
 assert.equal(await page.locator('#sortBtn svg[data-icon="sort"]').count(),0);
 assert.deepEqual((await state()).map,['2','4','12']);
 await open(); assert.equal(await page.locator('#supZones').isVisible(),false);
 await clickRoute(2);await page.locator('#routeApply').click();
 assert.deepEqual((await state()).map,['2']);assert.deepEqual((await state()).all,['2']);
 await open();await page.locator('#routeClear').click();await page.locator('#routeApply').click();
 assert.deepEqual((await state()).map,['2','4','12'],'route clear preserves district');
 await open();await clickRoute(4);await page.locator('#routeApply').click();
 await openDistrict();await page.locator('#supDistrictClear').click();await page.keyboard.press('Escape');
 assert.equal(await page.locator('#sortLabel').textContent(),'2 เขต','escape discards draft');
 await openDistrict();await page.locator('#supDistrictClear').click();await page.locator('#supDistrictApply').click();
 assert.deepEqual((await state()).map,['4'],'district clear preserves route');
 await open();await page.locator('#routeClear').click();await page.locator('#routeApply').click();
 assert.equal((await state()).map.length,13);
 checks++;
 for(const style of ['native','glass','classic'])for(const mode of ['light','dark']){
   await page.evaluate(([s,m])=>{document.documentElement.setAttribute('data-cvs-style',s);CVSAppearance.setMode(m);},[style,mode]);
   for(const [width,height] of [[320,568],[360,800],[390,844],[430,932],[720,960],[1280,800]]){
     await page.setViewportSize({width,height});await page.evaluate(()=>layout());
     const before=await page.locator('header').boundingBox();
     await openDistrict();
     const g=await page.evaluate(()=>({drop:$('sortDrop').getBoundingClientRect().toJSON(),grid:$('supZones').getBoundingClientRect().toJSON(),apply:$('supDistrictApply').getBoundingClientRect().toJSON(),tabs:document.querySelector('.bottom-tabs').getBoundingClientRect().top,cols:getComputedStyle($('supZones')).gridTemplateColumns}));
     const after=await page.locator('header').boundingBox();
     assert.equal(after.height,before.height);
     assert.ok(g.drop.left>=-1&&g.drop.right<=width+1&&g.apply.bottom<=g.tabs+1&&g.grid.height>0,JSON.stringify({style,mode,width,height,g}));
     assert.equal(g.cols.split(' ').length,2);
     await page.locator('#supDistrictApply').click();checks++;
   }
 }
 await page.evaluate(()=>switchSheet('S1'));await page.locator('#sortBtn').click();
 assert.equal(await page.locator('#sortList').isVisible(),true);
 assert.equal(await page.locator('#supDistrictPanel').isVisible(),false);
 await page.locator('#sortList button[data-sort="last_new"]').click();
 assert.equal(await page.locator('#sortLabel').textContent(),'ล่าสุด-เก่ากว่า');
 checks++;
 assert.deepEqual(errors,[]);
 console.log('PASS route filter: '+checks+' logic/layout groups (72 viewport/theme/style combinations)');
}finally{await browser.close();await new Promise(r=>server.close(r));}
