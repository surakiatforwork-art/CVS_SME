import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||"playwright");
const index=readFileSync(new URL("../index.html",import.meta.url),"utf8").replace(/\r\n/g,"\n");
const ui=readFileSync(new URL("../Tools/visit-expiry-ui.js",import.meta.url),"utf8");
const section=(a,b)=>{const x=index.indexOf(a),y=index.indexOf(b,x+1);assert.ok(x>=0&&y>x);return index.slice(x,y);};
const functions=[
 section("  function selectedRouteValues_(){","  var map = null;"),
 section("  function filteredPlaces(includeVisited){","  function renderRouteFilter_(){"),
 section("  function applyOptimisticVisited_(placeId){","  function rollbackOptimisticVisited_(placeId){"),
 section("  function handleReportSavedMessage_(payload){","  function renderFromCacheIfAny_"),
 section("  async function confirmAndMarkVisited(place){","  $('list').addEventListener")
].join("\n");
const fixture='<!doctype html><meta charset="utf-8"><input id="q"><select id="routeFilter"><option value=""></option><option value="5">5</option></select><select id="sortMode"><option value="default"></option></select><div id="titleStats"></div><div id="badgeText"></div><script>'+ui+'\n'+functions+'\n'+"\nvar $=id=>document.getElementById(id), CURRENT_SHEET=\"DB_GBKK4\", currentLatLng=null,map=null;\nvar META={total:3,visited:2,remaining:1,rev:\"test\"};\nvar PENDING=new Map(), SETTINGS={saveAndVisit:true}, commits=[], reports=0;\nvar PLACES=[{id:\"A\",name:\"Fixture A\",route:\"5\",visited:false,lastVisitedDate:\"2026-12-04\",visitExpiryDays:3},{id:\"B\",name:\"Fixture B\",route:\"5\",visited:true,lastVisitedDate:\"2026-12-05\",visitExpiryDays:3},{id:\"C\",name:\"Fixture C\",route:\"6\",visited:true,lastVisitedDate:\"2026-12-07\",visitExpiryDays:3}];\nfunction todayYmdLocal_(){return \"2026-12-07\";}\nfunction persistCurrentPlacesCache_(){}\nfunction renderList(){renderTopStats();}\nfunction openModal(){return Promise.resolve(true);}\nfunction showToast(){}\nfunction commitVisited_(id,sheet){commits.push({id,sheet});PENDING.delete(id);return true;}\nfunction resolveSafeReportCopyContext_(p){return {sheetName:CURRENT_SHEET,placeId:p.id};}\nfunction persistReportNotedFromPayload_(){reports++;return true;}\n"+'</script>';
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 await page.route("http://localhost:8427/**",r=>r.fulfill({contentType:"text/html; charset=utf-8",body:fixture}));
 await page.goto("http://localhost:8427/");
 const before=await page.evaluate(()=>{
  renderTopStats();
  return {list:filteredPlaces().map(p=>p.id),stats:$("titleStats").textContent,kind:CVSVisitExpiryUI.markerState(PLACES[0],new Date("2026-12-07T13:00:00Z")).kind};
 });
 assert.deepEqual(before,{list:["A"],stats:"ทั้งหมด 3 | เหลือ 1 | ไปแล้ว 2",kind:"unvisited"});
 await page.evaluate(async()=>{await confirmAndMarkVisited(PLACES[0]);});
 const after=await page.evaluate(()=>({list:filteredPlaces().map(p=>p.id),stats:$("titleStats").textContent,kind:CVSVisitExpiryUI.markerState(PLACES[0],new Date("2026-12-07T13:00:00Z")).kind,date:PLACES[0].lastVisitedDate,commits}));
 assert.deepEqual(after,{list:[],stats:"ทั้งหมด 3 | เหลือ 0 | ไปแล้ว 3",kind:"visited",date:"2026-12-07",commits:[{id:"A",sheet:"DB_GBKK4"}]});
 await page.evaluate(()=>{PLACES[0].visited=false;PLACES[0].lastVisitedDate="2026-12-04";META.visited=2;META.remaining=1;});
 assert.equal(await page.evaluate(()=>handleReportSavedMessage_({id:"A"})),true);
 assert.deepEqual(await page.evaluate(()=>({reports,commits,visited:PLACES[0].visited,remaining:META.remaining})),{reports:1,commits:[{id:"A",sheet:"DB_GBKK4"},{id:"A",sheet:"DB_GBKK4"}],visited:true,remaining:0});
 const sup=await page.evaluate(async()=>{
  CURRENT_SHEET='sup@40';
  const id=encodeURIComponent(JSON.stringify(['stable-fixture','126']));
  PLACES=[{id,sourceId:'126',name:'Fixture Sup',district:'CVSE20',route:'5',visited:false,employeeVisited:false,employeeLastVisitedDate:'2026-12-01'}];
  META={total:1,visited:0,remaining:1};commits=[];
  let prompt='';openModal=opts=>{prompt=opts.body;return Promise.resolve(true)};
  await confirmAndMarkVisited(PLACES[0]);
  const manual={...PLACES[0]},manualCommit=commits[0];
  PLACES[0].visited=false;META.visited=0;META.remaining=1;
  const saved=handleReportSavedMessage_({id});
  return {prompt,manual,manualCommit,saved,saveCommit:commits[1],employeeAfterSave:PLACES[0].employeeVisited,employeeDate:PLACES[0].employeeLastVisitedDate};
 });
 assert.ok(sup.prompt.includes('[126] Fixture Sup')&&sup.prompt.includes('ไม่เปลี่ยนสถานะพนักงาน'));
 assert.equal(sup.manual.visited,true);assert.equal(sup.manual.employeeVisited,false);
 assert.equal(sup.manual.employeeLastVisitedDate,'2026-12-01');
 assert.equal(sup.manualCommit.sheet,'sup@40');assert.equal(sup.saveCommit.sheet,'sup@40');
 assert.equal(sup.saved,true);assert.equal(sup.employeeAfterSave,false);assert.equal(sup.employeeDate,'2026-12-01');
 console.log('Sup normal and SAVE+visit target isolation PASS (mock outbox)');
 console.log("visit-expiry-revisit-browser PASS: real list/filter/stats functions, marker state, normal visit and SAVE+visit gates after actual visited=0 fixture");
}finally{await browser.close();}
