import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {supervisorStatements} from '../src/supervisor-registry.js';
const db=new DatabaseSync(':memory:');
const dir=new URL('../migrations/',import.meta.url);
for(const f of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(f,dir),'utf8'));
const teams=['CVSE19','CVSE20'].map((name,i)=>({name,teamId:'stable'+i}));
for(const t of teams) db.prepare('INSERT INTO teams(team_id,name,source_sheet,active,updated_at) VALUES(?,?,?,1,?)').run(t.teamId,t.name,t.name,'now');
const adapter={prepare(sql){const stmt=db.prepare(sql);return {bind:(...args)=>()=>stmt.run(...args),run:()=>stmt.run()}}};
const p={sourceSheetId:'40',name:'Sup : นัท',districts:teams.map(t=>t.name)};
const snapshot={supervisorVersion:1,inventory:[{...p,state:'ignored',reason:'SUPERVISOR'}],supervisors:[p]};
function sync(){for(const q of supervisorStatements(adapter,snapshot,teams)) typeof q==='function'?q():q.run();}
sync();sync();
assert.equal(db.prepare('SELECT count(*) n FROM supervisor_teams').get().n,2);
for(const t of teams) db.prepare("INSERT INTO supervisor_store_state(supervisor_id,team_id,store_id,updated_at) VALUES('40',?,'1','now')").run(t.teamId);
p.districts=['CVSE99'];sync();
assert.equal(db.prepare('SELECT count(*) n FROM supervisor_teams').get().n,0);
assert.equal(db.prepare('SELECT auth_version FROM supervisors').get().auth_version,2);
assert.equal(db.prepare('SELECT count(*) n FROM supervisor_store_state').get().n,2);
assert.throws(()=>supervisorStatements(adapter,{},teams));
console.log('Supervisor registry PASS');
import {supervisorApi} from '../src/index.js';
p.districts=['CVSE19','CVSE20'];sync();
for(const t of teams) db.prepare(`INSERT INTO stores(team_id,store_id,name,master_version,noted_version,route_version,location_version,visit_version,updated_at,visited,noted)
 VALUES(?,'1','demo','a','a','a','a','a','now',?,'employee')`).run(t.teamId,t.teamId==='stable0'?0:1);
const env={SESSION_SECRET:crypto.randomUUID(),ENABLE_ADMIN_MUTATIONS:'1',DB:{
 prepare(sql){
  const stmt=db.prepare(sql);
  return {bind:(...args)=>({first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})})};
 },batch:queries=>queries.map(q=>q.run())
}};

import {getStores} from '../src/index.js';
db.exec("UPDATE stores SET last_visited_date='2026-12-23' WHERE team_id='stable0'");
const visitEvent=db.prepare("INSERT INTO audit_events(event_type,origin,team_id,store_id,payload_json,created_at) VALUES(?,'worker_api',?,'1',?,?)");
for(const [kind,team,day,hour] of [['visit','stable0','23','04'],['visit','stable0','23','05'],['noted','stable0','23','06'],['visit','stable1','23','07'],['visit','stable0','22','08']]){
 visitEvent.run(kind,team,JSON.stringify({lastVisitedDate:'2026-12-'+day}),'2026-12-23T'+hour+':00:00Z');
}
const readVisits=await (await getStores(env,'stable0')).json();
assert.equal(readVisits.stores[0].lastVisitedAt,'2026-12-23T05:00:00Z');
db.exec("UPDATE stores SET last_visited_date='' WHERE team_id='stable0'");
console.log('Visit time selection PASS');
async function call(action,body,role='user',requestId=crypto.randomUUID()){
 const path='/v1/supervisors/40/'+action;
 const req=new Request('https://example.invalid'+path,{method:'POST',body:JSON.stringify(body),headers:{'content-type':'application/json','Idempotency-Key':requestId}});
 return (await supervisorApi(req,env,path,{ok:true,role})).json();
}
const code=crypto.randomUUID();
assert.equal((await call('password',{code})).ok,false);
assert.equal((await call('password',{code},'admin')).ok,true);
assert.equal((await call('login',{code:'wrong'})).ok,false);
const {token}=await call('login',{code});
const {stores}=await call('stores',{token});
assert.equal(new Set(stores.map(r=>r.id)).size,2);
assert.deepEqual(stores.map(r=>[r.employeeVisited,r.visited,r.noted]),[[false,false,''],[true,false,'']]);
const identity={token,teamId:'stable0',storeId:'1',baseVersion:'0'};
assert.equal((await call('route',{...identity,value:'8',baseVersion:'a'})).ok,true);
assert.equal((await call('location',{...identity,lat:13.7,lng:100.5,baseVersion:'a'})).ok,true);
assert.equal(db.prepare("SELECT route FROM stores WHERE team_id='stable0'").get().route,'8');
assert.equal(db.prepare("SELECT lat FROM stores WHERE team_id='stable0'").get().lat,13.7);
assert.equal(db.prepare("SELECT route FROM stores WHERE team_id='stable1'").get().route,'');
const employeeBeforeVisit=db.prepare("SELECT visited,last_visited_date,visit_version,noted FROM stores WHERE team_id='stable0'").get();
assert.equal(employeeBeforeVisit.visited,0);
for(let i=0;i<2;i++)assert.equal((await call('visits',identity,'user','same-retry')).ok,true);
assert.equal(db.prepare("SELECT visit_version FROM supervisor_store_state WHERE team_id='stable0'").get().visit_version,1);
assert.equal((await call('noted',{...identity,noted:'sup'})).ok,true);
assert.equal((await call('noted',{...identity,noted:'stale'})).ok,false);
assert.equal((await call('visits',{...identity,teamId:'other'})).ok,false);
assert.deepEqual((await call('stores',{token})).stores.map(r=>[r.visited,r.noted]),[[true,'sup'],[false,'']]);
// A Sup visit while the source employee is unvisited must leave the
// employee's flag, date, version and report intact.
assert.deepEqual(db.prepare("SELECT visited,last_visited_date,visit_version,noted FROM stores WHERE team_id='stable0'").get(),
  employeeBeforeVisit);
assert.deepEqual((await call('stores',{token})).stores.map(r=>[r.employeeVisited,r.visited]),[[false,true],[true,false]]);
assert.equal(db.prepare("SELECT count(*) n FROM stores WHERE noted='employee' AND visited=1").get().n,1);
console.log('Employee and supervisor visit isolation PASS');
env.VISIT_EXPIRY_MODE='ON';env.VISIT_EXPIRY_TEAM='ALL';env.VISIT_EXPIRY_DAYS='4';
db.exec("UPDATE supervisor_store_state SET last_visited_date='2000-01-01'");
assert.equal((await call('stores',{token})).stores[0].visited,false);
// Exercise the real browser adapter against the in-memory Worker API.
import vm from 'node:vm';
const browserData=new Map();
const browser={window:{dispatchEvent(){}},CustomEvent:class {},
 localStorage:{getItem:k=>browserData.get(k),setItem:(k,v)=>browserData.set(k,v),removeItem:k=>browserData.delete(k)},
 fetch:async(url,init)=>{
   const req=new Request(url,init),path=new URL(url).pathname;
   return supervisorApi(req,env,path,{ok:true,role:'user'});
 }};
vm.runInNewContext(readFileSync(new URL('../../../Tools/backend-client.js',import.meta.url),'utf8'),browser);
const client=()=>browser.window.PTBackendClient.create({mode:'worker',workerUrl:'https://example.invalid',getAuthorization:async()=>'fixture'});
const sheet='sup@40';
await client().supervisorCall(sheet,'login',{code});
assert.ok(!JSON.stringify([...browserData]).includes(code));
const reopened=client();
const view=await reopened.getPlaces(sheet);
assert.equal(view.total,2);
assert.equal(view.places[1].district,'CVSE20');
await reopened.saveNoted(view.places[1].id,'from-browser',sheet,'test-note');
assert.equal(db.prepare("SELECT noted FROM supervisor_store_state WHERE team_id='stable1'").get().noted,'from-browser');
await reopened.updateRoute(view.places[1].id,'12',sheet,'test-route');
assert.equal(db.prepare("SELECT route FROM stores WHERE team_id='stable1'").get().route,'12');
await call('password',{code:crypto.randomUUID()},'admin');
await assert.rejects(reopened.getPlaces(sheet),/SUPERVISOR_LOCKED/);
assert.equal(browserData.size,0);
assert.equal((await call('stores',{token})).ok,false);
assert.equal((await call('login',{code})).ok,false);
console.log('Supervisor auth, combined districts and revocation PASS');

import {accessApi,districtAllowed} from '../src/index.js';
async function access(action,data={},role='admin'){
 const req=new Request('https://example.invalid/v1/access',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,key:'stable0',...data})});
 return (await accessApi(req,env,{ok:true,role})).json();
}
const allowed=(ticket='',id='stable0')=>districtAllowed(new Request('https://example.invalid',{headers:{'X-District-Token':ticket}}),env,id);
assert.ok(await allowed());
assert.equal((await access('password',{code},'user')).ok,false);
assert.ok((await access('password',{code})).ok);
assert.equal(await allowed(),false);
assert.equal((await access('login',{code:'wrong'},'user')).ok,false);
const first=(await access('login',{code},'user')).token;
assert.ok(await allowed(first));
await access('password',{key:'stable1',code});
assert.equal(await allowed(first,'stable1'),false);
await access('revoke');
assert.equal(await allowed(first),false);
const second=(await access('login',{code})).token;
await access('password',{code:crypto.randomUUID()});
assert.equal(await allowed(second),false);
await access('disable');assert.ok(await allowed());
await access('enable');assert.equal(await allowed(),false);
assert.equal((await access('list',{},'user')).ok,false);
console.log('District access PASS');
