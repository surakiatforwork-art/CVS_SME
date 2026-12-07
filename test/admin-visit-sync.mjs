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
 assert.equal(result.calls,18);assert.equal(result.left,0);assert.equal(result.r.queued,86);assert.equal(result.r.remaining,0);assert.equal(result.r.reason,"");assert.equal(result.progress.length,17);
 await m.waitForFunction(()=>refreshes===1);
 await m.evaluate(()=>refreshAfterAdminExpiry_());assert.equal(await m.evaluate(()=>refreshes),1);
 const cases=await a.evaluate(async()=>{
  const base={ok:true,visitExpiry:{mode:"ON",teamId:"DB_GBKK4",eligible:20,queued:5,continuous:true},outbound:{processed:5},pending:0,conflicts:0};
  const inputs=[{...base,visitExpiry:{...base.visitExpiry,deferred:"OUTBOX_BUSY",queued:0}},{...base,pending:1},{...base,visitExpiry:{...base.visitExpiry,continuous:false}},{...base,visitExpiry:{...base.visitExpiry,queued:0}},{...base,outbound:{processed:0}},{ok:true},{...base,visitExpiry:{...base.visitExpiry,eligible:5,blocked:1}}];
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
   return {ok:true,visitExpiry:{mode:"ON",teamId:"ALL",continuous:true,eligible:n===1?7:2,queued:n===1?5:2,availableRemaining:n===1?2:0},outbound:{processed:n===1?5:2},pending:0,conflicts:1};
  })).adminExpiry;
 });
 assert.equal(all.queued,7);assert.equal(all.rounds,2);assert.equal(all.remaining,0);
 await m.waitForFunction(()=>refreshes===2);
 await m.evaluate(()=>{CURRENT_SHEET="OTHER";refreshAfterAdminExpiry_();});
 console.log("admin expiry sync PASS: 86 eligible/18 bounded rounds, no duplicate click, blocked/pending/pilot/no-progress/failed projection/error/limit, cross-tab scope and pending protection");
}finally{await browser.close();}
