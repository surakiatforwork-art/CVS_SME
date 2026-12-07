import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {createHash} from "node:crypto";
import worker from "../src/index.js";
import {bangkokCalendarDate} from "../src/visit-expiry.js";
const db=new DatabaseSync(":memory:");
const dir=new URL("../migrations/",import.meta.url);
for(const f of readdirSync(dir).filter(x=>x.endsWith(".sql")).sort())db.exec(readFileSync(new URL(f,dir),"utf8"));
const DB={prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this},async all(){return {results:db.prepare(sql).all(...this.args)}},async first(){return db.prepare(sql).get(...this.args)},async run(){return {meta:{changes:Number(db.prepare(sql).run(...this.args).changes)}}}}},async batch(stmts){db.exec("BEGIN");try{const r=stmts.map(s=>({meta:{changes:Number(db.prepare(s.sql).run(...s.args).changes)}}));db.exec("COMMIT");return r}catch(e){db.exec("ROLLBACK");throw e}}};
const hash=s=>createHash("sha256").update(s).digest("base64url").slice(0,32);
const date=n=>bangkokCalendarDate(new Date(Date.now()-n*86400000));
const store=(id,age)=>({id,name:"Store "+id,locationRaw:"13.7,100.5",account:"LAWSON",number:id,account_name:"Branch",noted:"do not change",route:"5",visited:true,lastVisitedDate:date(age)});
const teams=[{teamId:"CVSE20",name:"CVSE20",stores:[store("01",5),store("02",3),store("03",2),store("04",0)]},{teamId:"OTHER_FIXTURE",name:"OTHER_FIXTURE",stores:[store("01",7)]}];
const env={DB,SERVICE_API_TOKEN:"fixture-service-token",SHEET_SYNC_SECRET:"test-only-sheet",BRIDGE_URL:"https://bridge.test",BRIDGE_SECRET:"test-only-bridge",SESSION_SECRET:"test-only-session",ADMIN_ACCESS_CODE:"test-only-admin",ENABLE_ADMIN_MUTATIONS:"1",ALLOWED_TEAMS:"CVSE20,OTHER_FIXTURE",ALLOWED_REPORT_ACCOUNTS:"LAWSON",VISIT_EXPIRY_MODE:"ON",VISIT_EXPIRY_TEAM:"CVSE20",VISIT_EXPIRY_DAYS:"3",VISIT_EXPIRY_BATCH_SIZE:"5"};
let capable=false,actions=[],expiryCount=0;
const original=globalThis.fetch;
globalThis.fetch=async (_url,opts)=>{
 const body=JSON.parse(opts.body);actions.push(body.action);
 if(body.action==="getFreshSheetSnapshot")return new Response(JSON.stringify({complete:true,generatedAt:new Date().toISOString(),...(capable?{visitExpiryBatchVersion:1}:{}),teams,reportConfigSets:[]}),{status:200});
 if(body.action==="expireVisitsBatch"){
  assert.ok(["CVSE20","CVSE25"].includes(body.params.sheet));expiryCount++;
  return new Response(JSON.stringify({ok:true,results:body.params.targets.map(t=>{
   const p=teams.find(team=>team.teamId===body.params.sheet).stores.find(s=>s.id===t.id);
   assert.ok(p);assert.equal(t.baseVersion,hash((p.visited?1:0)+"|"+p.lastVisitedDate));
   p.visited=false;return {id:p.id,status:"applied",visited:false,lastVisitedDate:p.lastVisitedDate,visitVersion:hash("0|"+p.lastVisitedDate)};
  })}),{status:200});
 }
 if(body.action==="markVisited"){
  const t=body.params,p=teams[0].stores.find(s=>s.id===t.id);
  assert.equal(t.sheet,"CVSE20");
  assert.equal(t.baseVersion,hash((p.visited?1:0)+"|"+p.lastVisitedDate));
  p.visited=true;p.lastVisitedDate=date(0);
  assert.equal(t.targetVersion,hash("1|"+p.lastVisitedDate));
  return new Response(JSON.stringify({ok:true,visited:true,lastVisitedDate:p.lastVisitedDate,visitVersion:t.targetVersion}),{status:200});
 }
 throw Error("Unexpected bridge action "+body.action);
};
async function cycle(){
 let waiting;await worker.scheduled({scheduledTime:Date.parse("2026-12-10T02:00:00Z")},env,{waitUntil(p){waiting=p}});
 const res=await waiting;assert.equal(res.ok,true,JSON.stringify(res));return res;
}
async function manual(token,force=true,expect=200){
 const response=await worker.fetch(new Request("https://api.test/internal/sync",{
  method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+token},
  body:JSON.stringify({force})
 }),env,{waitUntil(){}});
 const body=await response.json();assert.equal(response.status,expect,JSON.stringify(body));return body;
}
try{
 const login=await worker.fetch(new Request("https://api.test/auth/login",{
   method:"POST",headers:{"content-type":"application/json"},
   body:JSON.stringify({code:"test-only-admin"})
 }),env,{waitUntil(){}});
 assert.equal(login.status,200);
 const token=(await login.json()).token;
 assert.ok(token);
 // Existing endpoint remains admin-only.
 assert.equal((await manual("fixture-service-token",true,403)).error,"ADMIN_REQUIRED");
 // Read-only history exposes the actual lock, not stale running rows.
 const history=async(credential,expected=200)=>{
  const response=await worker.fetch(new Request("https://api.test/internal/sync-history",{headers:{authorization:"Bearer "+credential}}),env,{waitUntil(){}});
  assert.equal(response.status,expected);
  return response.json();
 };
 assert.equal((await history("fixture-service-token",403)).error,"ADMIN_REQUIRED");
 assert.equal((await history(token)).syncState.active,false);
 // A second click cannot enter while the existing sync lease is held.
 db.prepare("UPDATE sync_leases SET owner='fixture-lock',lease_until='9999-12-31T23:59:59.000Z' WHERE name='sync-cycle'").run();
 assert.equal((await manual(token,true,409)).error,"SYNC_ALREADY_RUNNING");
 assert.equal((await history(token)).syncState.active,true);
 db.prepare("UPDATE sync_leases SET owner='',lease_until='1970-01-01T00:00:00.000Z' WHERE name='sync-cycle'").run();
 assert.equal((await history(token)).syncState.active,false);
 const r=await manual(token);
 assert.equal(r.visitExpiry.deferred,"BRIDGE_NOT_READY");assert.equal(expiryCount,0);
 capable=true;
 const r2=await manual(token);
 assert.equal(r2.trigger,"manual");
 assert.equal(r2.visitExpiry.queued,2,JSON.stringify(r2));assert.equal(r2.outbound.processed,2);
 assert.equal(expiryCount,1);assert.equal(r2.pending,0);
 const rows=db.prepare("SELECT * FROM stores ORDER BY team_id,store_id").all();
 assert.deepEqual(rows.map(x=>[x.team_id,x.store_id,x.visited]),[["CVSE20","01",0],["CVSE20","02",0],["CVSE20","03",1],["CVSE20","04",1],["OTHER_FIXTURE","01",1]]);
 assert.ok(rows.every(x=>x.visit_version===x.sheet_visit_version && x.noted==="do not change"&&x.route==="5"));
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE event_type='visit_expired' AND team_id='CVSE20'").get().n,2);
 // Continuous mode must verify the previous batch after an actual fresh
 // snapshot. A stale Sheet reversal must block further automatic writes.
 env.VISIT_EXPIRY_PILOT_BUDGET="CONTINUOUS";
 teams[0].stores[0].visited=true;
 const stale=await manual(token);
 assert.equal(stale.visitExpiry.deferred,"PREVIOUS_BATCH_UNVERIFIED",JSON.stringify(stale));
 assert.equal(stale.visitExpiry.previousBatch,2);
 assert.equal(stale.visitExpiry.verified,1);
 assert.equal(expiryCount,1);
 teams[0].stores[0].visited=false;
 const restored=await manual(token);
 assert.equal(restored.visitExpiry.verified,2);
 assert.equal(restored.visitExpiry.queued,0);
 const before=JSON.stringify(db.prepare("SELECT * FROM stores ORDER BY team_id,store_id").all());
 const r3=await manual(token);assert.equal(r3.visitExpiry.queued,0);assert.equal(expiryCount,1);
 assert.equal(JSON.stringify(db.prepare("SELECT * FROM stores ORDER BY team_id,store_id").all()),before);
 // Verify the real public API can revisit an expired store and the normal
 // outbox projects it using the new reset version. No real data/network used.
 const headers={authorization:"Bearer fixture-service-token","content-type":"application/json","Idempotency-Key":"fixture-revisit-01"};
 const api=async(path,method="GET")=>{
  const response=await worker.fetch(new Request("https://api.test"+path,{method,headers,...(method==="POST"?{body:"{}"}:{})}),env,{waitUntil(){}});
  const body=await response.json();assert.equal(response.status,200,JSON.stringify(body));return body;
 };
 const path="/v1/teams/CVSE20/stores";
 const initial=await api(path);
 assert.equal(initial.visited,2);assert.equal(initial.remaining,2);
 assert.equal(initial.stores.find(x=>x.id==="01").visited,false);
 assert.equal(initial.stores.find(x=>x.id==="01").visitExpiryDays,3);
 const visited=await api(path+"/01/visits","POST");
 assert.equal(visited.visited,true);assert.equal(visited.lastVisitedDate,date(0));
 const retry=await api(path+"/01/visits","POST");assert.deepEqual(retry,visited);
 const updated=await api(path);assert.equal(updated.visited,3);assert.equal(updated.remaining,1);
 const r4=await cycle();
 assert.equal(r4.visitExpiry.queued,0);assert.equal(r4.outbound.processed,1);
 assert.equal(r4.visitExpiry.deferred,"OUTBOX_BUSY");assert.equal(r4.pending,0);
 assert.equal(teams[0].stores[0].visited,true);assert.equal(teams[0].stores[0].lastVisitedDate,date(0));
 const revisited=db.prepare("SELECT * FROM stores WHERE team_id='CVSE20' AND store_id='01'").get();
 assert.equal(revisited.visited,1);assert.equal(revisited.visit_version,revisited.sheet_visit_version);
 assert.equal(revisited.noted,"do not change");
 const r5=await cycle();assert.equal(r5.visitExpiry.queued,0);assert.equal(r5.visitExpiry.eligible,0);assert.equal(r5.visitExpiry.deferred,undefined);
 assert.equal(expiryCount,1);
 // Forced manual Sync must not override the backend feature switch/scope.
 env.VISIT_EXPIRY_MODE="OFF";
 assert.equal((await manual(token)).visitExpiry,undefined);
 env.VISIT_EXPIRY_MODE="ON";env.VISIT_EXPIRY_TEAM="OTHER_FIXTURE";
 assert.equal((await manual(token)).visitExpiry,undefined);
 assert.equal(expiryCount,1);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE event_type='visit_expired'").get().n,2);
 assert.equal(db.prepare("SELECT visited FROM stores WHERE team_id='OTHER_FIXTURE' AND store_id='01'").get().visited,1);

 // Full rollout: all configured teams are examined, but each cycle creates
 // at most one bounded batch. The same store ID in another team is distinct.
 env.VISIT_EXPIRY_TEAM="ALL";env.ALLOWED_TEAMS="CVSE20,CVSE25,OTHER_FIXTURE";
 teams.push({teamId:"CVSE25",name:"CVSE25",stores:[store("01",6),store("02",0)]});
 teams[0].stores.push(store("05",6));
 const all1=await manual(token);
 assert.equal(all1.visitExpiry.teamId,"ALL");
 assert.equal(all1.visitExpiry.eligible,2);
 assert.equal(all1.visitExpiry.queued,1);
 assert.equal(all1.visitExpiry.batchTeamId,"CVSE25");
 assert.equal(all1.visitExpiry.teams.length,2);
 assert.equal(all1.visitExpiry.availableRemaining,1);
 assert.equal(teams.at(-1).stores[0].visited,false);
 assert.equal(teams[0].stores.at(-1).visited,true);
 // Stale source on one team blocks that team, not the next healthy team.
 teams.at(-1).stores[0].visited=true;
 const all2=await manual(token);
 assert.equal(all2.visitExpiry.teams.find(t=>t.teamId==="CVSE25").deferred,"PREVIOUS_BATCH_UNVERIFIED");
 assert.equal(all2.visitExpiry.batchTeamId,"CVSE20");
 assert.equal(all2.visitExpiry.queued,1);
 assert.equal(teams[0].stores.at(-1).visited,false);
 const all3=await cycle();
 assert.equal(all3.visitExpiry.deferred,"TEAMS_BLOCKED");
 assert.equal(all3.visitExpiry.queued,0);
 teams.at(-1).stores[0].visited=false;
 const all4=await cycle();assert.equal(all4.visitExpiry.eligible,0);assert.equal(all4.visitExpiry.queued,0);
 const otherPayload=await api("/v1/teams/CVSE25/stores");
 assert.ok(otherPayload.stores.every(x=>x.visitExpiryDays===3));
 assert.equal(db.prepare("SELECT visited FROM stores WHERE team_id='OTHER_FIXTURE' AND store_id='01'").get().visited,1);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM audit_events WHERE event_type='visit_expired'").get().n,4);
 console.log("visit-expiry-cycle PASS: admin forced reset, auth/lease, repeat clicks, OFF/scope, scheduled reconciliation, real fixture API revisit/idempotency, normal projection, counters, no unrelated store writes");
}finally{globalThis.fetch=original;db.close();}
