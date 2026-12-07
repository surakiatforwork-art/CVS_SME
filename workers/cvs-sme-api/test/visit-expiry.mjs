import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {bangkokCalendarDate,expiryPolicy,observeVisitExpiry,summarizeVisitExpiry} from "../src/visit-expiry.js";
const enabled={VISIT_EXPIRY_MODE:"DRY_RUN",VISIT_EXPIRY_TEAM:"CVSE20",VISIT_EXPIRY_DAYS:"3"};
assert.equal(expiryPolicy({...enabled,VISIT_EXPIRY_MODE:"ON"}).mode,"ON");
assert.equal(expiryPolicy({...enabled,VISIT_EXPIRY_TEAM:"CVSE25"}).teamId,"CVSE25");
assert.equal(expiryPolicy({...enabled,VISIT_EXPIRY_TEAM:"CVSE25",ALLOWED_TEAMS:"CVSE20"}),null);
const policy=expiryPolicy(enabled), now=new Date("2026-12-09T17:00:00Z");
assert.equal(bangkokCalendarDate(new Date("2026-12-09T16:59:59Z")),"2026-12-09");
assert.equal(bangkokCalendarDate(now),"2026-12-10");
for(const env of [{},{...enabled,VISIT_EXPIRY_MODE:"OFF"},{...enabled,VISIT_EXPIRY_MODE:"INVALID"},{...enabled,VISIT_EXPIRY_TEAM:"UNKNOWN_TEAM"},{...enabled,VISIT_EXPIRY_TEAM:"CVSE20,DB_GBKK2"},{...enabled,VISIT_EXPIRY_DAYS:"0"},{...enabled,VISIT_EXPIRY_DAYS:"3.5"},{...enabled,VISIT_EXPIRY_DAYS:"31"}]){
 assert.equal(expiryPolicy(env),null);assert.equal(await observeVisitExpiry({...env,DB:{prepare(){throw Error("must not query");}}},now),null);
}
const db=new DatabaseSync(":memory:");
db.exec(readFileSync(new URL("../migrations/0001_init.sql",import.meta.url),"utf8"));
db.exec(readFileSync(new URL("../migrations/0003_backend_rework.sql",import.meta.url),"utf8"));
const putTeam=db.prepare("INSERT INTO teams(team_id,name,source_sheet,active,updated_at) VALUES(?,?,?,1,'x')");
for(const team of ["CVSE20","OTHER_FIXTURE"])putTeam.run(team,team,team);
const put=db.prepare("INSERT INTO stores(team_id,store_id,name,visited,last_visited_date,master_version,noted_version,route_version,location_version,visit_version,sheet_visit_version,source_active,updated_at) VALUES(?,?,?, ?,?,'m','n','r','l',?,?,?,'x')");
const row=(id,date,{team="CVSE20",visited=1,v="v",shadow="v",active=1}={})=>put.run(team,id,id,visited,date,v,shadow,active);
row("due","2026-12-07");row("overdue","2026-11-30");row("warning","2026-12-08");
row("today","2026-12-10");row("bad","2026-02-30");row("missing","");row("future","2026-12-11");
row("mismatch","2026-12-07",{shadow:"old"});row("blocked","2026-12-07");
row("donejob","2026-12-07");row("never","2026-12-07",{visited:0});
row("inactive","2026-12-07",{active:0});row("other","2026-12-01",{team:"OTHER_FIXTURE"});
const job=db.prepare("INSERT INTO sync_outbox(action,team_id,store_id,request_id,payload_json,status,next_attempt_at,created_at,updated_at) VALUES(?,?,?,?,'{}',?,'x','x','x')");
job.run("markVisited","CVSE20","blocked","one","pending");
job.run("markVisited","CVSE20","donejob","two","done");
job.run("saveNoted","CVSE20","due","three","pending");
job.run("resetVisitedAll","OTHER_FIXTURE",null,"four","pending");
const snap=()=>JSON.stringify(db.prepare("SELECT * FROM stores ORDER BY team_id,store_id").all());
const jobs=()=>JSON.stringify(db.prepare("SELECT * FROM sync_outbox ORDER BY id").all());
const before=snap(),beforeJobs=jobs();let queries=0;
const env={...enabled,DB:{prepare(sql){queries++;assert.match(sql,/^\s*SELECT\b/i);return {bind(team){assert.equal(team,"CVSE20");return {async all(){return {results:db.prepare(sql).all(team)}}}}}}}};
const result=await observeVisitExpiry(env,now);
assert.deepEqual(result,{mode:"DRY_RUN",teamId:"CVSE20",asOf:"2026-12-10",expiryDays:3,examined:10,eligible:3,notDue:2,invalidDate:2,futureDate:1,blocked:1,versionMismatch:1});
assert.deepEqual(await observeVisitExpiry(env,now),result);
assert.equal(snap(),before);assert.equal(jobs(),beforeJobs);assert.equal(queries,2);
job.run("resetVisitedAll","CVSE20",null,"five","processing");
assert.equal((await observeVisitExpiry(env,now)).eligible,0);
for(const [date,time,expected] of [["2024-02-28","2024-03-02T01:00:00Z",1],["2026-12-30","2027-01-02T01:00:00Z",1],["2026-12-07","2026-12-09T16:59:59Z",0]]){
 assert.equal(summarizeVisitExpiry([{last_visited_date:date,blocked:0,visit_version:"v",sheet_visit_version:"v"}],policy,new Date(time)).eligible,expected);
}
db.close();
console.log("visit-expiry PASS: strict scope, OFF/ON rejection, calendar boundaries, invalid/future dates, actual SQLite SELECT, blocked jobs, version divergence, repeat and zero writes");
