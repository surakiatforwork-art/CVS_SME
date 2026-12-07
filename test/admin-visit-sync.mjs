import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||"playwright");
const js=readFileSync(new URL("../Tools/admin-visit-sync.js",import.meta.url),"utf8");
const index=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const admin=readFileSync(new URL("../Tools/ReportAdmin.html",import.meta.url),"utf8");
assert.ok(admin.includes("CVSAdminExpiry.run(force=>ADMIN_CLIENT.syncNow(force)"));
const fragment=index.slice(index.indexOf("  var ADMIN_EXPIRY_SIGNAL_SEEN_"),index.indexOf("  function setPage(page){"));
assert.ok(fragment.includes("refreshAfterAdminExpiry_"));
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext();
 const a=await context.newPage(),m=await context.newPage();
 await context.route("http://localhost:8431/**",r=>r.fulfill({contentType:"text/html",body:"<!doctype html><meta charset=utf-8>"}));
 await a.goto("http://localhost:8431/admin");await m.goto("http://localhost:8431/map");
 await a.addScriptTag({content:js});
 await m.addScriptTag({content:"var CURRENT_SHEET='DB_GBKK4',PENDING=new Map(),AUTO_REFRESH_PROMISE=null,REFRESH_PROMISE=null,refreshes=0;function autoRefreshPlaces_(){refreshes++;return Promise.resolve();}\n"+fragment+"\nwindow.addEventListener('storage',e=>{if(e.key==='PT_CVS_ADMIN_EXPIRY_SYNC_V1')refreshAfterAdminExpiry_()});"});
 const result=await a.evaluate(async()=>{
  let left=86,calls=0;const progress=[];
  const r=await CVSAdminExpiry.run(async force=>{
   if(!force)throw Error("not forced");
   calls++;const eligible=left,queued=Math.min(5,left);left-=queued;
   return {ok:true,visitExpiry:{mode:"ON",teamId:"DB_GBKK4",eligible,queued,continuous:true},outbound:{processed:queued},pending:0,conflicts:0};
  },p=>progress.push(p));
  return {r:r.adminExpiry,calls,left,progress};
 });
 assert.equal(result.calls,19);assert.equal(result.left,0);assert.equal(result.r.queued,86);assert.equal(result.r.remaining,0);assert.equal(result.r.reason,"");assert.equal(result.progress.length,18);
 await m.waitForFunction(()=>refreshes===1);
 await m.evaluate(()=>refreshAfterAdminExpiry_());assert.equal(await m.evaluate(()=>refreshes),1);
 const cases=await a.evaluate(async()=>{
  const base={ok:true,visitExpiry:{mode:"ON",teamId:"DB_GBKK4",eligible:20,queued:5,continuous:true},outbound:{processed:5},pending:0,conflicts:0};
  const inputs=[{...base,pending:1,visitExpiry:{...base.visitExpiry,deferred:"OUTBOX_BUSY",queued:0}},{...base,pending:1},{...base,visitExpiry:{...base.visitExpiry,continuous:false}},{...base,visitExpiry:{...base.visitExpiry,queued:0}},{...base,outbound:{processed:0}},{ok:true},{...base,visitExpiry:{...base.visitExpiry,eligible:0,queued:0,blocked:1}}];
  const out=[];
  for(const input of inputs){let calls=0;const r=await CVSAdminExpiry.run(async()=>{calls++;return input;});out.push([calls,r.adminExpiry.reason]);}
  let calls=0;try{await CVSAdminExpiry.run(async()=>{if(++calls===2)throw Error("network lost");return base;});}catch(e){out.push([calls,e.adminExpiry.reason,e.adminExpiry.queued]);}
  const cap=await CVSAdminExpiry.run(async()=>base,()=>{},2);out.push([cap.adminExpiry.rounds,cap.adminExpiry.reason]);
  return out;
 });
 assert.deepEqual(cases,[[1,"OUTBOX_BUSY"],[1,"SYNC_PENDING_OR_CONFLICT"],[1,"PILOT_LIMIT"],[1,"NO_PROGRESS"],[1,"PROJECTION_UNCONFIRMED"],[1,""],[1,"SKIPPED_UNVERIFIED"],[2,"SYNC_REQUEST_FAILED",5],[2,"ROUND_LIMIT"]]);
 await m.evaluate(()=>{CURRENT_SHEET="OTHER";PENDING.clear();refreshes=0;ADMIN_EXPIRY_SIGNAL_SEEN_="";refreshAfterAdminExpiry_();});
 assert.equal(await m.evaluate(()=>refreshes),0);
 await m.evaluate(()=>{CURRENT_SHEET="DB_GBKK4";PENDING.set("1",true);refreshAfterAdminExpiry_();});
 assert.equal(await m.evaluate(()=>refreshes),0);
 await m.evaluate(()=>{PENDING.clear();refreshAfterAdminExpiry_();});
 assert.equal(await m.evaluate(()=>refreshes),1);
 const all=await a.evaluate(async()=>{
  let n=0;
  return (await CVSAdminExpiry.run(async()=>{
   n++;
   return {ok:true,visitExpiry:{mode:"ON",teamId:"ALL",continuous:true,eligible:n===1?7:n===2?2:0,queued:n===1?5:n===2?2:0,availableRemaining:n===1?2:0},outbound:{processed:n===1?5:n===2?2:0},pending:0,conflicts:1};
  })).adminExpiry;
 });
 assert.equal(all.queued,7);assert.equal(all.rounds,3);assert.equal(all.remaining,0);
 await m.waitForFunction(()=>refreshes===2);
 await m.evaluate(()=>{CURRENT_SHEET="OTHER";refreshAfterAdminExpiry_();});
 const recovered=await a.evaluate(async()=>{
  let calls=0,polls=0;
  const phases=[];
  const e={mode:"ON",teamId:"ALL",continuous:true,eligible:2,queued:0};
  const r=await CVSAdminExpiry.run(async()=>{
   calls++;
   if(calls===1)throw Object.assign(Error("SYNC_ALREADY_RUNNING"),{status:409,code:"SYNC_ALREADY_RUNNING"});
   if(calls===2)return {ok:true,visitExpiry:{...e,deferred:"OUTBOX_BUSY"},pending:0,outbound:{processed:5}};
   if(calls===3)return {ok:true,visitExpiry:{...e,queued:2},pending:0,outbound:{processed:2}};
   return {ok:true,visitExpiry:{...e,eligible:0},pending:0,outbound:{processed:0}};
  },p=>phases.push(p.phase),10,{history:async()=>({syncState:{active:++polls<3}}),sleep:async()=>{}});
  return {calls,polls,phases,totals:r.adminExpiry,cleared:!CVSAdminExpiry.recovery()};
 });
 assert.deepEqual([recovered.calls,recovered.polls,recovered.totals.queued,recovered.totals.remaining,recovered.totals.reason,recovered.cleared],[4,3,2,0,"",true]);
 assert.ok(recovered.phases.includes("WAIT_LOCK")&&recovered.phases.includes("RECHECK_OUTBOX")&&recovered.phases.includes("VERIFY_FINAL"));
 const stuck=await a.evaluate(async()=>{
  let calls=0;
  const r=await CVSAdminExpiry.run(async()=>{calls++;return {ok:true,visitExpiry:{mode:"ON",teamId:"ALL",continuous:true,eligible:10,queued:0,deferred:"OUTBOX_BUSY"},outbound:{processed:0},pending:0};},()=>{},10,{sleep:async()=>{}});
  return [calls,r.adminExpiry.reason];
 });
 assert.deepEqual(stuck,[4,"OUTBOX_BUSY"]);
 // Reload the real browser while the second request is in flight. The new
 // document resumes only its own session marker, never the abandoned request.
 const reload=await context.newPage();
 let requests=0,historyPolls=0;
 await reload.route("http://localhost:8432/**",async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==="/sync"){
   requests++;
   if(requests===2){await new Promise(resolve=>setTimeout(resolve,1500));await route.fulfill({json:{ok:true,visitExpiry:{mode:"ON",teamId:"ALL",eligible:1,queued:1,continuous:true},outbound:{processed:1},pending:0}}).catch(()=>{});return;}
   const n=requests===1?5:requests===3?1:0;
   await route.fulfill({json:{ok:true,visitExpiry:{mode:"ON",teamId:"ALL",eligible:requests===1?6:n,queued:n,continuous:true},outbound:{processed:n},pending:0}});return;
  }
  if(path==="/history"){historyPolls++;await route.fulfill({json:{syncState:{active:historyPolls<2}}});return;}
  const script='<script>'+js+'</script><script>const resume=performance.getEntriesByType("navigation")[0].type==="reload"&&!!CVSAdminExpiry.recovery();window.begin=()=>CVSAdminExpiry.run(()=>fetch("/sync",{method:"POST"}).then(r=>r.json()),()=>{},20,{resume,history:()=>fetch("/history").then(r=>r.json()),sleep:()=>Promise.resolve()}).then(r=>window.completed=r.adminExpiry);if(resume)begin();</script>';
  await route.fulfill({contentType:"text/html",body:'<!doctype html>'+script});
 });
 await reload.goto("http://localhost:8432/");
 await reload.evaluate(()=>{begin();});
 await reload.waitForFunction(()=>CVSAdminExpiry.recovery()?.totals?.queued===5);
 await reload.reload();
 await reload.waitForFunction(()=>window.completed?.remaining===0);
 assert.equal(await reload.evaluate(()=>window.completed.queued),6);
 assert.equal(await reload.evaluate(()=>CVSAdminExpiry.recovery()),null);
 assert.equal(historyPolls,2);
 // A received signal while a read is already in flight must trigger a fresh read.
 await m.evaluate(()=>{CURRENT_SHEET="DB_GBKK4";PENDING.clear();ADMIN_EXPIRY_SIGNAL_SEEN_="";refreshes=0;AUTO_REFRESH_PROMISE=new Promise(r=>window.endOldRead=()=>{AUTO_REFRESH_PROMISE=null;r(true);});refreshAfterAdminExpiry_();});
 assert.equal(await m.evaluate(()=>refreshes),0);
 await m.evaluate(()=>endOldRead());
 await m.waitForFunction(()=>refreshes===1);
 await m.evaluate(()=>{ADMIN_EXPIRY_SIGNAL_SEEN_="";autoRefreshPlaces_=()=>{refreshes++;return Promise.resolve(false);};refreshAfterAdminExpiry_();});
 assert.equal(await m.evaluate(()=>ADMIN_EXPIRY_SIGNAL_SEEN_),"");
 await m.evaluate(()=>{autoRefreshPlaces_=()=>{refreshes++;return Promise.resolve(true);};refreshAfterAdminExpiry_();});
 await m.waitForFunction(()=>!!ADMIN_EXPIRY_SIGNAL_SEEN_);
 console.log("sync recovery PASS: 409 wait, cleared outbox recheck, final confirmation, bounded busy, real browser reload, cache race/failure");
 console.log("admin expiry sync PASS: 86 eligible/18 bounded batches + final verification, no duplicate click, blocked/pending/pilot/no-progress/failed projection/error/limit, cross-tab scope and pending protection");
}finally{await browser.close();}
