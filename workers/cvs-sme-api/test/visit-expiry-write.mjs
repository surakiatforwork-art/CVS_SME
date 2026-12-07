import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {queueExpiredVisits,projectExpiryPrefix} from "../src/visit-expiry-write.js";
const hash=async s=>createHash("sha256").update(s).digest("base64url").slice(0,32);
const now=new Date("2026-12-10T02:00:00Z"), old="2026-12-07", fresh="2026-12-10";
const base=await hash("1|"+old),target=await hash("0|"+old),newV=await hash("1|"+fresh);
const scope="CVSE20", other="OTHER_FIXTURE";
function fixture(){
 const db=new DatabaseSync(":memory:");
 for(const file of ["0001_init.sql","0002_outbox_lease.sql","0003_backend_rework.sql"])db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
 for(const team of [scope,other])db.prepare("INSERT INTO teams VALUES(?,?,?,1,'x')").run(team,team,team);
 const add=db.prepare("INSERT INTO stores(team_id,store_id,name,visited,last_visited_date,master_version,noted_version,route_version,location_version,visit_version,sheet_visit_version,source_active,updated_at,noted,route) VALUES(?,?,?,1,?,'m','n','r','l',?,?,1,'x','keep','9')");
 for(const id of ["1","2","3","4","5","6","7","8","9","10"])add.run(scope,id,id,old,base,base);
 add.run(other,"1","other",old,base,base);
 add.run(scope,"today","today",fresh,newV,newV);
 const DB={prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this},async all(){return {results:db.prepare(sql).all(...this.args)}},async first(){return db.prepare(sql).get(...this.args)},async run(){return {meta:{changes:Number(db.prepare(sql).run(...this.args).changes)}}}}},async batch(stmts){db.exec("BEGIN");try{const r=[];for(const s of stmts)r.push({meta:{changes:Number(db.prepare(s.sql).run(...s.args).changes)}});db.exec("COMMIT");return r}catch(e){db.exec("ROLLBACK");throw e}}};
 const env={DB,VISIT_EXPIRY_MODE:"ON",VISIT_EXPIRY_TEAM:scope,VISIT_EXPIRY_DAYS:"3",VISIT_EXPIRY_BATCH_SIZE:"5"};
 const stores=()=>db.prepare("SELECT * FROM stores ORDER BY team_id,store_id").all();
 const row=id=>db.prepare("SELECT * FROM stores WHERE team_id=? AND store_id=?").get(scope,id);
 const jobs=()=>db.prepare("SELECT * FROM sync_outbox ORDER BY id").all();
 const audit=()=>db.prepare("SELECT * FROM audit_events ORDER BY id").all();
 const sheet=new Map(stores().filter(r=>r.team_id===scope).map(r=>[r.store_id,{visited:true,lastVisitedDate:r.last_visited_date,visitVersion:r.visit_version}]));
 let calls=0;
 async function bridge(_env,action,p){
  calls++;assert.equal(action,"expireVisitsBatch");assert.equal(p.sheet,scope);assert.ok(p.targets.length<=8);
  const results=p.targets.map(t=>{const r=sheet.get(t.id);if(r.visitVersion===t.targetVersion)return {id:t.id,status:"already",...r};if(r.visitVersion!==t.baseVersion)return {id:t.id,status:"conflict",...r};const n={visited:false,lastVisitedDate:t.date,visitVersion:t.targetVersion};sheet.set(t.id,n);return {id:t.id,status:"applied",...n}});
  return {ok:true,results};
 }
 return {db,env,row,stores,jobs,audit,sheet,bridge,calls:()=>calls};
}
{
 const f=fixture(),before=f.stores();
 assert.equal(await queueExpiredVisits({...f.env,VISIT_EXPIRY_MODE:"OFF"},now,hash,true),null);
 assert.equal(await queueExpiredVisits({...f.env,VISIT_EXPIRY_TEAM:other},now,hash,true),null);
 assert.equal((await queueExpiredVisits(f.env,now,hash,false)).deferred,"BRIDGE_NOT_READY");
 assert.deepEqual(f.stores(),before);
 const result=await queueExpiredVisits(f.env,now,hash,true);
 assert.equal(result.eligible,10);assert.equal(result.queued,5);assert.equal(f.jobs().length,5);assert.equal(f.audit().length,5);
 assert.equal((await queueExpiredVisits(f.env,now,hash,true)).deferred,"OUTBOX_BUSY");
 assert.deepEqual(f.stores().find(r=>r.team_id===other),before.find(r=>r.team_id===other));
 assert.equal(f.row("today").visited,1);
 for(const job of f.jobs()){const r=f.row(job.store_id);assert.equal(r.visited,0);assert.equal(r.last_visited_date,old);assert.equal(r.noted,"keep");assert.equal(r.route,"9");assert.equal(r.visit_version,target);assert.equal(r.sheet_visit_version,base)}
 // A later real D1 visit must survive expiry projection; advance only its Sheet shadow.
 const revisit=f.jobs()[0].store_id;
 f.db.prepare("UPDATE stores SET visited=1,last_visited_date=?,visit_version=? WHERE team_id=? AND store_id=?").run(fresh,newV,scope,revisit);
 // An external Sheet visit must not be erased; no newer D1 write on this store.
 const conflict=f.jobs()[1].store_id;
 f.sheet.set(conflict,{visited:true,lastVisitedDate:fresh,visitVersion:newV});
 const p=await projectExpiryPrefix(f.env,f.jobs()[0],now.toISOString(),false,f.bridge,hash);
 assert.equal(p.processed,4);assert.equal(f.calls(),1);
 assert.equal(f.row(revisit).visited,1);assert.equal(f.row(revisit).visit_version,newV);assert.equal(f.row(revisit).sheet_visit_version,target);
 assert.equal(f.row(conflict).visited,1);assert.equal(f.row(conflict).last_visited_date,fresh);
 assert.equal(f.jobs().find(j=>j.store_id===conflict).status,"dead");
 assert.equal(f.sheet.get(conflict).visited,true);
 assert.ok(f.jobs().filter(j=>j.store_id!==conflict).every(j=>j.status==="done"));
 assert.equal((await queueExpiredVisits(f.env,now,hash,true)).deferred,"EXPIRY_CONFLICT");
 f.db.close();
}
{
 const f=fixture();
 // Race between SELECT and the transactional CAS: a new visit wins.
 const original=f.env.DB.batch;
 f.env.DB.batch=async stmts=>{f.db.prepare("UPDATE stores SET last_visited_date=?,visit_version=? WHERE team_id=? AND store_id='1'").run(fresh,newV,scope);return original(stmts)};
 const r=await queueExpiredVisits(f.env,now,hash,true);
 assert.equal(r.queued,4);assert.equal(f.row("1").visited,1);assert.ok(!f.jobs().some(j=>j.store_id==="1"));assert.equal(f.audit().length,4);
 f.db.close();
}
{
 const f=fixture();
 await queueExpiredVisits(f.env,now,hash,true);
 const first=f.jobs()[0];
 // Bridge completed writes but the network lost its response. Retry uses per-row CAS.
 const lost=async(...args)=>{await f.bridge(...args);throw Error("network lost")};
 const a=await projectExpiryPrefix(f.env,first,now.toISOString(),false,lost,hash);
 assert.equal(a.stop,true);assert.ok(f.jobs().every(j=>j.status==="error"));
 const b=await projectExpiryPrefix({...f.env,VISIT_EXPIRY_MODE:"OFF"},f.jobs()[0],now.toISOString(),true,f.bridge,hash);
 assert.equal(b.processed,5);assert.ok(f.jobs().every(j=>j.status==="done"));
 for(const j of f.jobs())assert.equal(f.row(j.store_id).sheet_visit_version,target);
 assert.equal((await queueExpiredVisits(f.env,now,hash,true)).deferred,"PILOT_BUDGET_REACHED");
 assert.equal(f.audit().length,5);
 f.db.close();
}
{
 const f=fixture();
 await queueExpiredVisits(f.env,now,hash,true);
 const first=f.jobs()[0];
 await projectExpiryPrefix(f.env,first,now.toISOString(),false,f.bridge,hash);
 const continuous={...f.env,VISIT_EXPIRY_PILOT_BUDGET:"CONTINUOUS"};
 const id=first.store_id;
 // Simulate a stale upstream value returning during the next inbound.
 f.db.prepare("UPDATE stores SET visited=1,visit_version=?,sheet_visit_version=? WHERE team_id=? AND store_id=?").run(base,base,scope,id);
 const next=new Date(now.getTime()+3600000);
 const blocked=await queueExpiredVisits(continuous,next,hash,true);
 assert.equal(blocked.deferred,"PREVIOUS_BATCH_UNVERIFIED");assert.equal(blocked.previousBatch,5);assert.equal(blocked.verified,4);
 assert.equal(f.audit().length,5);
 f.db.prepare("UPDATE stores SET visited=0,visit_version=?,sheet_visit_version=? WHERE team_id=? AND store_id=?").run(target,target,scope,id);
 const good=await queueExpiredVisits(continuous,next,hash,true);
 assert.equal(good.verified,5);assert.equal(good.queued,5);assert.equal(f.audit().length,10);
 assert.equal((await queueExpiredVisits(continuous,next,hash,true)).deferred,"OUTBOX_BUSY");
 f.db.close();
}
console.log("visit-expiry-write PASS: real SQLite transaction/CAS, scope, cap, no busy queue, audit, newer D1/Sheet visits, batch, lost response and OFF drain");
