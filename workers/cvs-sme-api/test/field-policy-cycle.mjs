import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {createHash,randomUUID} from "node:crypto";
import vm from "node:vm";
import worker from "../src/index.js";
import {FIELD_POLICY} from "../src/field-reconcile.js";
import {bangkokCalendarDate} from "../src/visit-expiry.js";
const db=new DatabaseSync(":memory:");
const dir=new URL("../migrations/",import.meta.url);
for(const f of readdirSync(dir).filter(x=>x.endsWith(".sql")).sort())db.exec(readFileSync(new URL(f,dir),"utf8"));
let beforeBatch=null;
const DB={prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this},async all(){return {results:db.prepare(sql).all(...this.args)}},async first(){return db.prepare(sql).get(...this.args)},async run(){return {meta:{changes:Number(db.prepare(sql).run(...this.args).changes)}}}}},async batch(stmts){
 if(beforeBatch&&stmts.some(x=>x.sql.includes("INSERT INTO stores("))){const f=beforeBatch;beforeBatch=null;await f();}
 db.exec("BEGIN");try{const r=stmts.map(s=>({meta:{changes:Number(db.prepare(s.sql).run(...s.args).changes)}}));db.exec("COMMIT");return r}catch(e){db.exec("ROLLBACK");throw e}
}};
const hash=s=>createHash("sha256").update(String(s)).digest("base64url").slice(0,32);
const date=n=>bangkokCalendarDate(new Date(Date.now()-n*86400000));
const ms=n=>new Date(Date.now()+n*60000).toISOString();
const config=JSON.parse(readFileSync(new URL("../wrangler.jsonc",import.meta.url),"utf8"));
const allowed=config.vars.ALLOWED_TEAMS.split(",");
const team=allowed[0],other=allowed[1];
const bridgeDir=config.name==="cvs-phantom-api"?"cvs-phantom-bridge-dev":"cvs-sme-bridge";
const header=["list","name","location","visited","lastVisitedDate","noted","route","account","number","account_name"];
const row=(id,age=0)=>[id,"Branch "+id,"13.7,100.5",1,date(age),"original note","5","LAWSON",id,"Fixture"];
const sheets=new Map([[team,[header.slice(),row("01",5),row("02",0),row("03",0),row("04",0),row("05",0),row("06",0)]],[other,[header.slice(),row("01",5)]]]);
const names=[team,other], fieldMeta=new Map();
const metaKey=(t,id,f)=>JSON.stringify([t,id,f]);
let calls=[],writes=[],locked=false,bridgeCap=true,readiness=true,loseReply=false,afterProjection=null,formula=null,afterFlush=null,seq=0;
const ctx={console,Date,JSON,Math,Number,String,Object,Array,Set,Map,Error,isFinite,
 Utilities:{formatDate:()=>date(0),Charset:{UTF_8:"UTF_8"},DigestAlgorithm:{SHA_256:"SHA_256"},computeDigest:(_,s)=>[...createHash("sha256").update(s).digest()],base64EncodeWebSafe:v=>Buffer.from(v).toString("base64url")},
 SpreadsheetApp:{flush(){if(afterFlush){const f=afterFlush;afterFlush=null;f();}}},
 LockService:{getScriptLock:()=>({tryLock(){assert.equal(locked,false);locked=true;return true},releaseLock(){locked=false}})}};
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL("../../../apps-script/"+bridgeDir+"/Code.js",import.meta.url),"utf8"),ctx);
ctx.sheet_=name=>{
 assert.ok(sheets.has(name));const rows=sheets.get(name);
 return {getName:()=>name,getLastRow:()=>rows.length,getLastColumn:()=>header.length,getRange(r,c,n=1,m=1){return {
 getValue:()=>rows[r-1]?.[c-1],getFormula:()=>formula===name+"|"+r+"|"+c?"=test":"",
 getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>rows[r-1+i]?.[c-1+j])),
 setValue(v){assert.ok(locked,"Bridge mutations must be locked");assert.ok([3,4,5,6,7].includes(c));rows[r-1][c-1]=v;writes.push([name,r,c,v]);}
 };}};
};
ctx.recordFieldTime_=(t,id,f,v,at)=>fieldMeta.set(metaKey(t,id,f),{version:v,changedAt:at});
ctx.bumpRev_=()=>1;
const store=(t,id)=>db.prepare("SELECT * FROM stores WHERE team_id=? AND store_id=?").get(t,id);
const sheet=(t,id)=>sheets.get(t).find(r=>r[0]===id);
function snap(){
 return {complete:true,generatedAt:new Date(Date.now()+ ++seq).toISOString(),visitExpiryBatchVersion:1,...(bridgeCap?{fieldReconcileVersion:1}:{}),teams:names.map(t=>({teamId:t,name:t,fieldReconcileReady:readiness,stores:sheets.get(t).slice(1).map(r=>({id:r[0],name:r[1],locationRaw:ctx.canonicalLocationRaw_(r[2]),visited:!!r[3],lastVisitedDate:r[4],noted:r[5],route:r[6],account:r[7],number:r[8],account_name:r[9],fieldMeta:Object.fromEntries(["noted","visit","route","location"].map(f=>[f,fieldMeta.get(metaKey(t,r[0],f))]).filter(x=>x[1]))}))})),reportConfigSets:[]};
}
const oldFetch=globalThis.fetch;
globalThis.fetch=async(_url,opts)=>{
 const body=JSON.parse(opts.body);calls.push(body.action);
 if(body.action==="getFreshSheetSnapshot")return new Response(JSON.stringify(snap()),{status:200});
 assert.equal(body.action,"projectCanonicalFields","Never replay a legacy mark/reset/noted or expiry payload under V2");
 const out=ctx.runMutation_(body.action,body.params,body.requestId);
 if(afterProjection){const f=afterProjection;afterProjection=null;await f();}
 if(loseReply){loseReply=false;throw Error("fixture lost response after apply");}
 return new Response(JSON.stringify(out),{status:200});
};
const env={DB,SERVICE_API_TOKEN:"fixture-service",SHEET_SYNC_SECRET:"fixture-sheet",BRIDGE_URL:"https://bridge.test",BRIDGE_SECRET:"fixture-bridge",SESSION_SECRET:"fixture-session",ADMIN_ACCESS_CODE:"fixture-admin",ENABLE_ADMIN_MUTATIONS:"1",ALLOWED_TEAMS:names.join(","),ALLOWED_REPORT_ACCOUNTS:"LAWSON",VISIT_EXPIRY_MODE:"OFF",VISIT_EXPIRY_TEAM:"ALL",VISIT_EXPIRY_DAYS:"3",VISIT_EXPIRY_BATCH_SIZE:"5",VISIT_EXPIRY_PILOT_BUDGET:"CONTINUOUS",FIELD_CONFLICT_POLICY:FIELD_POLICY};
async function api(path,method="GET",data={},token="fixture-service",expect=200){
 const res=await worker.fetch(new Request("https://worker.test"+path,{method,headers:{"content-type":"application/json",authorization:"Bearer "+token,"Idempotency-Key":randomUUID()},...(method!=="GET"?{body:JSON.stringify(data)}:{})}),env,{waitUntil(){}});
 const out=await res.json();assert.equal(res.status,expect,JSON.stringify(out));return out;
}
const action=(id,field,method,data,t=team)=>api("/v1/teams/"+t+"/stores/"+id+"/"+field,method,data);
let token;
async function sync(expect=200){const r=await api("/internal/sync","POST",{force:true},token,expect);return r;}
function status(id,act,t=team){return db.prepare("SELECT status FROM sync_outbox WHERE team_id=? AND store_id=? AND action=? ORDER BY id DESC LIMIT 1").get(t,id,act)?.status}
function dead(id,act,t=team){db.prepare("UPDATE sync_outbox SET status='dead',last_error='VERSION_CONFLICT' WHERE team_id=? AND store_id=? AND action=? AND status<>'done'").run(t,id,act)}
function compare(t,id){const r=store(t,id),s=sheet(t,id);assert.equal(r.noted,s[5]);assert.equal(r.visited,s[3]);assert.equal(r.last_visited_date,s[4]);assert.equal(r.noted_version,r.sheet_noted_version);assert.equal(r.visit_version,r.sheet_visit_version);}
try{
 token=(await api("/auth/login","POST",{code:"fixture-admin"})).token;assert.ok(token);
 const init=await sync();assert.equal(init.fieldPolicy.remaining,0);assert.equal(writes.length,0);compare(team,"01");
 // Multiple dead jobs for one note: use latest committed value, not old payload.
 const base=store(team,"01").noted_version;
 await action("01","noted","PUT",{noted:"older local",baseVersion:base});
 await action("01","noted","PUT",{noted:"latest local",baseVersion:store(team,"01").noted_version});
 dead("01","saveNoted");sheet(team,"01")[5]="direct sheet edit";
 fieldMeta.set(metaKey(team,"01","noted"),{version:hash("direct sheet edit"),changedAt:ms(0)});
 const note=await sync();assert.equal(note.fieldPolicy.projected,1);compare(team,"01");assert.equal(sheet(team,"01")[5],"latest local");
 assert.equal(db.prepare("SELECT COUNT(*) n FROM sync_outbox WHERE team_id=? AND store_id='01' AND action='saveNoted' AND status='done'").get(team).n,2);
 assert.equal(sheet(other,"01")[5],"original note");
 // Visited source divergence and yesterday's original date: never compute today.
 sheet(team,"01")[3]=0;sheet(team,"01")[4]=date(1);
 await sync();compare(team,"01");assert.equal(sheet(team,"01")[4],date(5));
 // New D1 write arrives while bridge is sending the previous note. No stale ack.
 await action("02","noted","PUT",{noted:"first note",baseVersion:store(team,"02").noted_version});
 afterProjection=()=>action("02","noted","PUT",{noted:"second note",baseVersion:store(team,"02").noted_version});
 const raced=await sync();assert.equal(raced.fieldPolicy.managedPending,2);
 assert.equal(store(team,"02").noted,"second note");assert.equal(sheet(team,"02")[5],"first note");
 await sync();compare(team,"02");assert.equal(sheet(team,"02")[5],"second note");
 // A concurrent save between snapshot SELECT and UPSERT must remain in D1.
 sheet(team,"03")[6]="9";
 beforeBatch=()=>action("03","noted","PUT",{noted:"saved during inbound",baseVersion:store(team,"03").noted_version});
 await sync();compare(team,"03");assert.equal(store(team,"03").noted,"saved during inbound");assert.equal(store(team,"03").route,"9");
 // Route / location with version-bound true edit time, including dead jobs.
 await action("03","route","PATCH",{value:"10",baseVersion:store(team,"03").route_version});
 dead("03","updateRoute");sheet(team,"03")[6]="11";
 fieldMeta.set(metaKey(team,"03","route"),{version:hash("11"),changedAt:ms(0.25)});
 await sync();assert.equal(store(team,"03").route,"11");assert.equal(status("03","updateRoute"),"done");
 await action("04","location","PATCH",{lat:13.8,lng:100.6,baseVersion:store(team,"04").location_version});
 dead("04","updateLocation");sheet(team,"04")[2]="13.900, 100.700";
 fieldMeta.set(metaKey(team,"04","location"),{version:hash("13.9,100.7"),changedAt:ms(-5)});
 await sync();assert.equal(sheet(team,"04")[2],"13.8,100.6");assert.equal(store(team,"04").location_raw,"13.8,100.6");assert.equal(status("04","updateLocation"),"done");
 // Unknown clock: do not pick either value. No replay from the legacy outbox.
 await action("05","route","PATCH",{value:"12",baseVersion:store(team,"05").route_version});sheet(team,"05")[6]="13";
 const unknown=await sync();assert.equal(unknown.fieldPolicy.unresolved,1);assert.equal(status("05","updateRoute"),"dead");assert.equal(store(team,"05").route,"12");assert.equal(sheet(team,"05")[6],"13");
 fieldMeta.set(metaKey(team,"05","route"),{version:hash("13"),changedAt:ms(0.25)});await sync();assert.equal(store(team,"05").route,"13");
 // Source changed after snapshot, before CAS; no acknowledgement or blind overwrite.
 await action("06","noted","PUT",{noted:"wanted",baseVersion:store(team,"06").noted_version});
 // A lost bridge reply is recovered from an actual fresh readback.
 loseReply=true;await sync(502);assert.equal(sheet(team,"06")[5],"wanted");assert.equal(status("06","saveNoted"),"pending");
 await sync();compare(team,"06");assert.equal(status("06","saveNoted"),"done");
 // Formula-backed cells must not be silently overwritten.
 formula=team+"|7|6";sheet(team,"06")[5]="external formula result";
 let r=await sync();assert.ok(r.fieldPolicy.remaining>0);assert.equal(sheet(team,"06")[5],"external formula result");formula=null;await sync();compare(team,"06");
 // Old team reset is handled per row, preserves dates and closes only after all match.
 const dates=sheets.get(team).slice(1).map(r=>r[4]);
 await api("/v1/teams/"+team+"/visits/reset","POST",{},token);
 db.prepare("UPDATE sync_outbox SET status='dead' WHERE team_id=? AND action='resetVisitedAll' AND status<>'done'").run(team);
 await action("02","visits","POST",{}); // a newer visit after local reset
 for(let i=0;i<5;i++)await sync();
 assert.equal(store(team,"02").visited,1);assert.equal(sheet(team,"02")[3],1);
 for(const id of ["01","03","04","05","06"]){compare(team,id);assert.equal(store(team,id).visited,0);}
 assert.equal(store(team,"01").last_visited_date,dates[0]);assert.equal(sheet(other,"01")[3],1);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM sync_outbox WHERE team_id=? AND action='resetVisitedAll' AND status<>'done'").get(team).n,0);
 // Auto expiry still queues its durable CAS transition and projects it through V2.
 env.VISIT_EXPIRY_MODE="ON";
 const expiry=await sync();assert.equal(expiry.visitExpiry.queued,1,JSON.stringify(expiry));compare(other,"01");assert.equal(store(other,"01").visited,0);assert.equal(store(other,"01").last_visited_date,date(5));
 const final=await sync();assert.equal(final.visitExpiry.queued,0);assert.equal(final.fieldPolicy.remaining,0);
 assert.equal(final.fieldPolicy.managedPending,0);assert.equal(final.conflicts,0);
 // Fail closed on missing schema/capability and never mutate live fixture values.
 const count=writes.length;bridgeCap=false;await sync(502);assert.equal(writes.length,count);bridgeCap=true;
 readiness=false;await sync(502);assert.equal(writes.length,count);readiness=true;
 // Bridge must reject wrong scope, duplicate keys, invalid targets and stale CAS.
 const x={id:"01",field:"noted",value:"bad",baseVersion:hash("not the current base"),targetVersion:hash("bad")};
 assert.equal(ctx.runMutation_("projectCanonicalFields",{sheet:"OTHER_FIXTURE",targets:[x]},"x").ok,false);
 assert.equal(ctx.runMutation_("projectCanonicalFields",{sheet:team,targets:[x,x]},"x").ok,false);
 assert.equal(ctx.runMutation_("projectCanonicalFields",{sheet:team,targets:[x]},"x").results[0].status,"conflict");
 assert.equal(writes.length,count);
 assert.ok(calls.every(a=>["projectCanonicalFields","getFreshSheetSnapshot"].includes(a)));
 assert.ok(db.prepare("SELECT COUNT(*) n FROM audit_events WHERE event_type='field_policy_intent'").get().n>0);
 console.log("field policy V2 PASS: actual Worker/SQLite + real bridge VM, latest D1, old dead jobs, dates, concurrent writes, lost reply, formula protection, verified LWW and unknown clock, reset scope, auto expiry, schema/lock/CAS");
}finally{globalThis.fetch=oldFetch;db.close();}
