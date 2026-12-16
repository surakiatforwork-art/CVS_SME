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

Object.assign(env,{TEAM_DISCOVERY_MODE:"DYNAMIC",TEAM_SPREADSHEET_ID:"book",FIELD_CONFLICT_POLICY:"D1_AUTHORITY_V2",VISIT_EXPIRY_TEAM:"ALL"});
const make=(name,id)=>({name,teamId:name,sourceSheetId:String(id),fieldReconcileReady:true,stores:[store("01",0)]});
let active=Array.from({length:21},(_,i)=>make("team"+i,i)),extra=[],tick=Date.now(),writes=[];
globalThis.fetch=async(_,opts)=>{
 const {action,params}=JSON.parse(opts.body);
 if(action==="projectCanonicalFields"){
   writes.push(params);
   return Response.json({ok:true,results:params.targets.map(t=>({...t,status:"applied",version:t.targetVersion}))});
 }
 assert.equal(action,"getDynamicSheetSnapshot");
 return Response.json({complete:true,teamDiscoveryVersion:1,fieldReconcileVersion:1,visitExpiryBatchVersion:1,
  spreadsheetId:"book",generatedAt:new Date(++tick).toISOString(),teams:active,reportConfigSets:[],
  inventory:[...active.map(({name,sourceSheetId})=>({name,sourceSheetId,state:"eligible"})),...extra]});
};
const api=(path,token="fixture-service-token",body)=>worker.fetch(new Request("https://api.test/"+path,{
 method:body?"POST":"GET",headers:{"content-type":"application/json",authorization:"Bearer "+token},
 body:body?JSON.stringify(body):undefined}),env,{waitUntil(){}});
const token=(await (await api("auth/login","",{code:"test-only-admin"})).json()).token;
const cycle=async()=>{
 const res=await (await api("internal/sync",token,{force:false})).json();
 assert.equal(res.ok,true,JSON.stringify(res));
 return res.inbound.registry;
};
const row=()=>db.prepare("SELECT * FROM teams WHERE team_id='team0'").get();
assert.equal((await cycle()).eligible,21);
assert.equal(row().source_sheet_id,"0");
active[0]=make("New name",0);
await cycle();
assert.equal(row().name,"New name");
assert.equal((await api("v1/teams/team0/stores",token)).status,200);
active.shift();
await cycle();assert.equal(row().missing_count,1);
extra=[{name:"New name",sourceSheetId:"0",state:"hidden"}];
await cycle();assert.equal(row().missing_count,0);
extra=[];await cycle();await cycle();assert.equal(row().active,0);
assert.equal((await api("v1/teams/team0/stores",token)).status,403);
active.push(make("team0",98));await cycle();
assert.equal(db.prepare("SELECT team_id FROM teams WHERE source_sheet_id='98'").get().team_id,"sheet:98");
active.push(make("Restored",0));await cycle();assert.equal(row().active,1);
active.at(-1).stores[0].noted="changed on Sheet";await cycle();
assert.equal(writes.at(-1)?.sheet,"Restored");
assert.equal(writes.at(-1)?.sourceSheetId,"0");
assert.equal(writes.at(-1)?.spreadsheetId,"book");
console.log("PASS dynamic sync, 21 teams, rename, quarantine, consecutive missing, authorization, reuse, restore and gid projection");
