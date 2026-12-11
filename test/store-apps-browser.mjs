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
 if(url.pathname==='/Tools/cvs-store-apps.js')return r.fulfill({contentType:'text/javascript; charset=utf-8',body:fs.readFileSync(resolve(root,'Tools/cvs-store-apps.js'),'utf8')+ '\nwindow.appCalls=[]; const originalApps=window.CVSStoreApps; window.CVSStoreApps={...originalApps,create:o=>originalApps.create({...o,isAndroid:()=>true,navigate:url=>appCalls.push({url,activation:navigator.userActivation.isActive})})};'});
 if(url.pathname.startsWith('/Tools/')){
  if(url.pathname==='/Tools/Report.html'&&reportHold){const h=reportHold;reportHold=null;await h}
  try{return r.fulfill({contentType:url.pathname.endsWith('.js')?'text/javascript; charset=utf-8':url.pathname.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8',body:fs.readFileSync(resolve(root,url.pathname.slice(1)))})}catch{return r.fulfill({status:404,body:''})}
 }
 return r.fulfill({status:404,body:''});
});

leafRelease();
const sleep=ms=>page.waitForTimeout(ms);
const assertCall=async(app,account,code,name)=>{
 const calls=await page.evaluate(()=>window.appCalls);
 const c=calls.at(-1);assert.ok(c,'app dispatched');
 const [raw,fragment]=c.url.split('#Intent;');
 const u=new URL(raw);
 assert.equal(u.hostname,'branch');assert.equal(u.searchParams.get('account'),account);assert.equal(u.searchParams.get('branchCode'),code);assert.equal(u.searchParams.get('shopName'),name);
 assert.equal(u.searchParams.get('source'),html.includes("source: 'phantom-cvs'")?'phantom-cvs':'sme-cvs');
 assert.equal(u.searchParams.get('v'),'1');assert.match(u.searchParams.get('requestId'),/^[A-Za-z0-9_-]{8,80}$/);
 assert.equal(fragment,app==='ghostshift'?'scheme=ghostshift;package=com.phantom.ghostshift;end':'scheme=imagekeeper;package=com.branchphotovault;end');
 assert.equal(c.activation,true,'synchronous trusted user activation');
 return u.searchParams.get('requestId');
};
const count=()=>page.evaluate(()=>appCalls.length);
let checks=0;
try{
 await page.goto(origin+'/#list');await page.waitForFunction(()=>PLACES.length===191);
 await page.evaluate(()=>{PLACES[0].account_name="ทดสอบ & # / + ? '";PLACES[0].number="497";PLACES[0].name="ชื่อร้านตัวอย่างยาวมากสำหรับการทดสอบบนหน้าจอมือถือ 00497";PLACES[1].number="497";PLACES[1].account="TOPS DAILY";PLACES[1].account_name="อีก Account";renderList()});
 let item=page.locator('#list .item[data-id="1"]');
 assert.equal(await item.locator('.cvs-store-app-button').count(),2);
 assert.equal(await item.locator('.actions [data-act]').count(),3);
 await item.locator('[data-act="ghostshift"]').click();
 const id1=await assertCall('ghostshift','7-ELEVEN','00497',"ทดสอบ & # / + ? '");
 await item.locator('[data-act="keeper"]').click();
 await assertCall('keeper','7-ELEVEN','00497',"ทดสอบ & # / + ? '");checks++;
 await page.locator('#list .item[data-id="2"] [data-act="keeper"]').click();
 await assertCall('keeper','TOPS DAILY','497','อีก Account');checks++;
 await item.locator('[data-act="ghostshift"]').click();
 const id2=await assertCall('ghostshift','7-ELEVEN','00497',"ทดสอบ & # / + ? '");assert.notEqual(id1,id2);checks++;
 await sleep(800);let n=await count();await item.locator('[data-act="keeper"]').dblclick();assert.equal(await count(),n+1,'double click dedupe');checks++;
 const before=await page.evaluate(()=>JSON.stringify(PLACES));
 await page.evaluate(()=>{window.oldCalls=[];navigateToPlace_=p=>oldCalls.push('nav:'+p.id);openReport=p=>oldCalls.push('report:'+p.id);confirmAndMarkVisited=p=>oldCalls.push('done:'+p.id);openRouteEditor=p=>oldCalls.push('route:'+p.id);openLocationEditor=p=>oldCalls.push('location:'+p.id);});
 for(const act of ['nav','report','done'])await item.locator('[data-act="'+act+'"]').click();
 assert.deepEqual(await page.evaluate(()=>oldCalls),['nav:1','report:1','done:1']);checks++;
 await page.evaluate(()=>setPage('map'));await page.waitForFunction(()=>markerById.size===191);
 const open=async()=>{await page.evaluate(()=>{map.closePopup();markerById.get('1').openPopup()});await page.locator('.map-popup-body[data-id="1"]').waitFor();await sleep(350)};
 await open();
 const popup=page.locator('.map-popup-body[data-id="1"]');
 const point=async()=>{const b=await popup.locator('.map-report').boundingBox();assert.ok(b);return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}};
 const hold=async()=>{let p=await point();await page.mouse.move(p.x,p.y);await page.mouse.down();assert.equal(await page.locator('.cvs-app-wheel.show').count(),1);return p};
 const move=async(p,dx,dy)=>page.mouse.move(p.x+dx,p.y+dy,{steps:5});
 const selection=()=>page.locator('.cvs-app-wheel').getAttribute('data-selection');
 n=await count();let p=await hold();assert.equal(await count(),n);await move(p,-65,0);assert.equal(await selection(),'ghostshift');assert.equal(await count(),n);await page.mouse.up();await assertCall('ghostshift','7-ELEVEN','00497',"ทดสอบ & # / + ? '");assert.equal(await count(),n+1);checks++;
 await sleep(800);p=await hold();await move(p,65,0);assert.equal(await selection(),'keeper');await page.mouse.up();await assertCall('keeper','7-ELEVEN','00497',"ทดสอบ & # / + ? '");checks++;
 n=await count();p=await hold();await move(p,-70,0);await move(p,0,0);assert.equal(await selection(),'none');await page.mouse.up();assert.equal(await count(),n);checks++;
 p=await hold();await move(p,0,-75);await page.mouse.up();assert.equal(await count(),n);checks++;
 const reportCount=()=>page.evaluate(()=>oldCalls.filter(x=>x==='report:1').length);
 let reports=await reportCount();
 p=await hold();await move(p,0,65);assert.equal(await selection(),'cancel');await page.mouse.up();assert.equal(await count(),n);assert.equal(await reportCount(),reports);checks++;
 p=await hold();await move(p,60,0);await move(p,0,0);await page.mouse.up();assert.equal(await reportCount(),reports);assert.equal(await count(),n);checks++;
 p=await point();await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.up();assert.equal(await page.locator('.cvs-app-wheel.show').count(),0);assert.equal(await count(),n);assert.equal(await reportCount(),++reports);checks++;
 await open();await popup.locator('.map-report').focus();await page.keyboard.press('Enter');assert.equal(await reportCount(),++reports);checks++;
 await open();const nameBox=await popup.locator('.map-store-name').boundingBox();await page.mouse.move(nameBox.x+nameBox.width/2,nameBox.y+nameBox.height/2);await page.mouse.down();await sleep(250);assert.equal(await page.locator('#storeNamePeek.show').count(),1);assert.equal(await page.locator('.cvs-app-wheel.show').count(),0);await page.mouse.up();assert.equal(await page.locator('#storeNamePeek.show').count(),0);assert.equal(await count(),n);assert.equal(await reportCount(),reports);checks++;
 await open();
 p=await hold();await move(p,-65,0);await page.evaluate(()=>map.closePopup());await page.mouse.up();assert.equal(await count(),n);assert.equal(await page.locator('.cvs-app-wheel.show').count(),0);assert.equal(await page.evaluate(()=>map.dragging.enabled()),true);checks++;
 await open();p=await hold();await move(p,65,0);await page.evaluate(()=>{window.savedSheet=CURRENT_SHEET;CURRENT_SHEET='TEST-B'});await page.mouse.up();assert.equal(await count(),n);await page.evaluate(()=>{CURRENT_SHEET=savedSheet});checks++;
 await open();p=await hold();await move(p,65,0);await page.evaluate(()=>{PLACES[0].number='00001'});await page.mouse.up();assert.equal(await count(),n);await page.evaluate(()=>{PLACES[0].number='497'});checks++;
 // Existing popup actions must work without triggering the wheel.
 for(const [cls,expect] of [['map-nav','nav:1'],['map-report','report:1'],['map-done','done:1'],['map-edit-route','route:1'],['map-edit-location','location:1']]){
  await open();await popup.locator('.'+cls).click();assert.equal(await page.evaluate(()=>oldCalls.at(-1)),expect);assert.equal(await page.locator('.cvs-app-wheel.show').count(),0);
 }assert.equal(await count(),n);checks++;
 // Actual Chromium touch input via CDP, not synthetic pointer event dispatch.
 await open();const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 const touch=async(type,pts)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map((q,i)=>({x:q.x,y:q.y,id:i}))});
 p=await point();await touch('touchStart',[p]);assert.equal(await page.locator('.cvs-app-wheel.show').count(),1);await touch('touchMove',[{x:p.x-70,y:p.y}]);assert.equal(await selection(),'ghostshift');assert.equal(await count(),n);await touch('touchEnd',[]);await sleep(100);assert.equal(await count(),n+1);await assertCall('ghostshift','7-ELEVEN','00497',"ทดสอบ & # / + ? '");checks++;
 await sleep(800);p=await point();await touch('touchStart',[p]);await touch('touchMove',[{x:p.x+70,y:p.y}]);assert.equal(await selection(),'keeper');await touch('touchEnd',[]);await sleep(100);assert.equal(await count(),n+2);await assertCall('keeper','7-ELEVEN','00497',"ทดสอบ & # / + ? '");checks++;
 n=await count();p=await point();await touch('touchStart',[p]);await touch('touchMove',[{x:p.x-70,y:p.y}]);await touch('touchStart',[{x:p.x-70,y:p.y},{x:p.x+60,y:p.y+30}]);await touch('touchEnd',[]);await sleep(100);assert.equal(await count(),n);assert.equal(await page.locator('.cvs-app-wheel.show').count(),0);checks++;
 await open();p=await point();await touch('touchStart',[p]);await touch('touchMove',[{x:p.x+70,y:p.y}]);await touch('touchCancel',[]);await sleep(100);assert.equal(await count(),n);assert.equal(await page.locator('.cvs-app-wheel.show').count(),0);checks++;
 await open();let rt=await reportCount();p=await point();await touch('touchStart',[p]);await touch('touchMove',[{x:p.x,y:p.y+70}]);assert.equal(await selection(),'cancel');await touch('touchEnd',[]);await sleep(100);assert.equal(await count(),n);assert.equal(await reportCount(),rt);checks++;
 await open();p=await point();await touch('touchStart',[p]);await touch('touchEnd',[]);await sleep(100);assert.equal(await reportCount(),rt+1);assert.equal(await count(),n);checks++;
 await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false});
 // Responsive bounds with real page, native/dark and compact width.
 for(const theme of ['light','dark'])for(const width of [320,360,390,430]){
  await page.setViewportSize({width,height:800});await page.evaluate(t=>document.documentElement.setAttribute('data-cvs-theme',t),theme);
  await page.evaluate(()=>setPage('list'));await sleep(100);
  const b=await item.boundingBox(),buttons=await item.locator('.cvs-store-app-buttons').boundingBox();assert.ok(buttons.x+buttons.width<=b.x+b.width+1);assert.ok(buttons.height>=44);
  await page.evaluate(()=>setPage('map'));await sleep(100);await open();p=await hold();await sleep(200);
  const wheel=await page.locator('.cvs-app-wheel').boundingBox();assert.ok(wheel.x>=0&&wheel.y>=0&&wheel.x+wheel.width<=width+1&&wheel.y+wheel.height<=801,JSON.stringify(wheel));
  const hdr=await page.locator('header').boundingBox();assert.ok(Math.abs(hdr.height-200)<=2,'header 25%: '+hdr.height);
  await page.mouse.up();checks++;
 }
 assert.equal(await count(),n);assert.equal(await page.evaluate(()=>JSON.stringify(PLACES)),before,'no data mutation');
 assert.deepEqual(writes,[],'no backend writes');assert.deepEqual(errors,[],'no JS errors');
 console.log('CVS Deep Link browser PASS: '+checks+' scenarios; mouse + actual Chromium touch, safe cancel, payload identity, legacy controls, responsive 25% header, no writes.');
}finally{await browser.close();}
