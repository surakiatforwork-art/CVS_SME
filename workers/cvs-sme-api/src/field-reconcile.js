// V2 reconciliation is opt-in until the paired bridge and live preflight are verified.
// An authoritative field is projected from the current committed D1 row, never
// from a historical outbox payload. Other mutable fields require verified LWW.
export const FIELD_POLICY="D1_AUTHORITY_V2";
export const policyEnabled=env=>env.FIELD_CONFLICT_POLICY===FIELD_POLICY;
export const ownedField=f=>f==="noted"||f==="visit";
const cfg={
 noted:{version:"noted_version",shadow:"sheet_noted_version",actions:["saveNoted"],value:r=>String(r.noted??"")},
 visit:{version:"visit_version",shadow:"sheet_visit_version",actions:["markVisited","expireVisit"],value:r=>({visited:Number(r.visited),date:String(r.last_visited_date??"")})},
 route:{version:"route_version",shadow:"sheet_route_version",actions:["updateRoute"],value:r=>String(r.route??"")},
 location:{version:"location_version",shadow:"sheet_location_version",actions:["updateLocation"],value:r=>String(r.location_raw??"")}
};
const fields=Object.keys(cfg);
const rawValue=(raw,f)=>f==="visit"?{visited:[true,1,"1","true","yes","y","done","visited"].includes(typeof raw.visited==="string"?raw.visited.trim().toLowerCase():raw.visited)?1:0,date:String(raw.lastVisitedDate??"")}:String(f==="location"?raw.locationRaw??raw.location??"":raw[f]??"");
const canonical=(f,v)=>f==="visit"?v.visited+"|"+v.date:v;
const q=(db,sql,...args)=>db.prepare(sql).bind(...args);
const validTime=(t,now)=>Number.isFinite(t)&&t>0&&t<=now+60000;
const actionsFor=f=>cfg[f].actions;
const key=(team,id)=>JSON.stringify([team,id]);
const validDate=d=>d===""||(/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+"T00:00:00Z"))&&new Date(d+"T00:00:00Z").toISOString().slice(0,10)===d);
function valid(f,v){
 if(f==="visit")return [0,1].includes(v.visited)&&validDate(v.date)&&(!v.visited||v.date!=="");
 return typeof v==="string" && v===v.trim() && !v.startsWith("=") && v.length<=45000;
}
function payload(j){try{return JSON.parse(j.payload_json||"{}");}catch{return {};}}
export async function planFieldReconciliation(snapshot,rows,jobs,hashVersion,now=Date.now()){
 const index=new Map(rows.filter(r=>Number(r.source_active)===1).map(r=>[key(r.team_id,r.store_id),r]));
 const byRow=new Map(),resetJobs=new Map();
 for(const j of jobs){
  if(j.action==="resetVisitedAll"){
   if(!resetJobs.has(j.team_id))resetJobs.set(j.team_id,[]);
   resetJobs.get(j.team_id).push(j);continue;
  }
  const k=key(j.team_id,j.store_id);
  if(!byRow.has(k))byRow.set(k,[]);
  byRow.get(k).push(j);
 }
 const plans=[],unresolved=[],matchedTeams=new Map();
 for(const team of snapshot.teams||[]){
  const teamId=String(team.teamId||team.sheet),seen=new Set();let visitMatch=true;
  for(const raw of team.stores||[]){
   const id=String(raw.id??raw.store_id??"");
   if(!id||seen.has(id))throw Error("RECONCILE_DUPLICATE_STORE");
   seen.add(id);
   const local=index.get(key(teamId,id));if(!local){visitMatch=false;continue;}
   for(const field of fields){
    const c=cfg[field],localValue=c.value(local),sheetValue=rawValue(raw,field);
    const js=(byRow.get(key(teamId,id))||[]).filter(j=>c.actions.includes(j.action));
    if(!js.length&&String(local[c.shadow])===String(local[c.version])&&canonical(field,localValue)===canonical(field,sheetValue))continue;
    const target=await hashVersion(canonical(field,localValue)),base=await hashVersion(canonical(field,sheetValue));
    if(field==="visit"&&target!==base)visitMatch=false;
    if(!ownedField(field)&&!js.length&&String(local[c.shadow])===String(local[c.version]))continue;
    if(!valid(field,localValue)||!valid(field,sheetValue)||target!==local[c.version]||js.some(j=>j.status==="processing")){
     if(target!==base||js.length)unresolved.push({teamId,id,field,reason:"UNVERIFIED_LOCAL_OR_PROCESSING"});
     if(field==="visit")visitMatch=false;continue;
    }
    const basePlan={teamId,id,field,localValue,sheetValue,targetVersion:target,baseVersion:base,jobIds:js.map(j=>Number(j.id)),shadow:String(local[c.shadow]??"")};
    if(target===base){if(js.length||basePlan.shadow!==base)plans.push({...basePlan,winner:"equal"});continue;}
    if(ownedField(field)){plans.push({...basePlan,winner:"d1"});continue;}
    // A D1 timestamp must belong to a job for this exact current value.
    const latest=js.filter(j=>payload(j).targetVersion===target).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))||Number(b.id)-Number(a.id))[0];
    const meta=raw.fieldMeta?.[field],st=Date.parse(meta?.changedAt||""),dt=Date.parse(latest?.created_at||"");
    if(latest&&meta?.version===base&&validTime(st,now)&&validTime(dt,now)&&st!==dt){
     plans.push({...basePlan,winner:dt>st?"d1":"sheets",d1ChangedAt:latest.created_at,sheetChangedAt:meta.changedAt});continue;
    }
    // No concurrent source change: the pending D1 edit still has the observed
    // source version as its base (including chains of unsent local edits).
    const unchanged=latest&&validTime(dt,now)&&base===String(local[c.shadow])&&
      js.some(j=>payload(j).baseVersion===base)&&!(meta?.version===base&&validTime(st,now)&&st>=dt);
    if(unchanged){plans.push({...basePlan,winner:"d1",d1ChangedAt:latest.created_at});continue;}
    unresolved.push({teamId,id,field,reason:"LWW_TIME_UNVERIFIED",targetVersion:target,jobIds:js.filter(j=>["pending","error"].includes(j.status)).map(j=>Number(j.id))});
   }
  }
  // Never close a wildcard reset if any active D1 row was missing from snapshot.
  if(rows.some(r=>r.team_id===teamId&&Number(r.source_active)===1&&!seen.has(String(r.store_id))))visitMatch=false;
  matchedTeams.set(teamId,visitMatch&&seen.size>0);
 }
 for(const j of jobs){
  if(j.action==="resetVisitedAll")continue;
  const field=fields.find(f=>cfg[f].actions.includes(j.action));
  if(field&&!index.has(key(j.team_id,j.store_id)))unresolved.push({teamId:j.team_id,id:j.store_id,field,reason:"MISSING_ACTIVE_STORE"});
 }
 return {plans,unresolved,resetJobs:[...resetJobs].map(([teamId,js])=>({teamId,jobIds:js.filter(j=>j.status!=="processing").map(j=>Number(j.id)),matched:matchedTeams.get(teamId)===true&&!js.some(j=>j.status==="processing")}))};
}
// Audit before projection. A failed/ambiguous bridge response never acknowledges
// anything. A newer D1 value during the bridge call retains its own pending jobs.
export function assertReconcileSnapshot(env,snapshot){
 const allowed=String(env.ALLOWED_TEAMS||"").split(",").map(x=>x.trim()).filter(Boolean);
 const seen=new Set((snapshot.teams||[]).map(t=>String(t.teamId||t.sheet)));
 if(snapshot.complete!==true||snapshot.fieldReconcileVersion!==1||!allowed.length||
    snapshot.teams.length!==seen.size||seen.size!==allowed.length||allowed.some(t=>!seen.has(t))||
    snapshot.teams.some(t=>t.fieldReconcileReady!==true))throw Error("FIELD_RECONCILE_BRIDGE_NOT_READY");
}
export async function reconcileFields(env,snapshot,bridgeCall,hashVersion){
 assertReconcileSnapshot(env,snapshot);
 const owner="field-policy:"+crypto.randomUUID(),now=new Date();
 const claim=await q(env.DB,"UPDATE sync_leases SET owner=?,lease_until=?,updated_at=? WHERE name='outbox' AND lease_until<=?",owner,new Date(now.getTime()+120000).toISOString(),now.toISOString(),now.toISOString()).run();
 if(Number(claim?.meta?.changes||0)!==1)throw Error("FIELD_POLICY_OUTBOX_LOCKED");
 try{
  // Reconcile an abandoned old projection from its fresh readback, not replay.
  await q(env.DB,"UPDATE sync_outbox SET status='error',last_error=COALESCE(last_error,'STALE_PROCESSING'),next_attempt_at=?,updated_at=? WHERE status='processing' AND updated_at<?",now.toISOString(),now.toISOString(),new Date(now.getTime()-120000).toISOString()).run();
  return await reconcileLocked(env,snapshot,bridgeCall,hashVersion);
 }finally{
  await q(env.DB,"UPDATE sync_leases SET owner='',lease_until='1970-01-01T00:00:00.000Z',updated_at=? WHERE name='outbox' AND owner=?",new Date().toISOString(),owner).run();
 }
}
async function reconcileLocked(env,snapshot,bridgeCall,hashVersion){
 const allowed=String(env.ALLOWED_TEAMS||"").split(",").map(x=>x.trim()).filter(Boolean);
 assertReconcileSnapshot(env,snapshot);
 const db=env.DB,now=new Date().toISOString();
 const {results:rows=[]}=await q(db,"SELECT * FROM stores WHERE source_active=1 AND team_id IN (SELECT value FROM json_each(?))",JSON.stringify(allowed)).all();
 const {results:jobs=[]}=await q(db,"SELECT id,action,team_id,store_id,status,created_at,payload_json FROM sync_outbox WHERE status!='done' AND team_id IN (SELECT value FROM json_each(?))",JSON.stringify(allowed)).all();
 const plan=await planFieldReconciliation(snapshot,rows,jobs,hashVersion);
 // Unknown clocks are not permission to overwrite. Preserve the original jobs
 // and mark only the captured unresolved active jobs as durable conflicts.
 for(const u of plan.unresolved.filter(x=>x.jobIds?.length).slice(0,5)){
  const c=cfg[u.field];
  await q(db,"UPDATE sync_outbox SET status='dead',last_error='LWW_TIME_UNVERIFIED',updated_at=? WHERE team_id=? AND store_id=? AND id IN (SELECT value FROM json_each(?)) AND status IN ('pending','error') AND EXISTS(SELECT 1 FROM stores WHERE team_id=? AND store_id=? AND "+c.version+"=?)",now,u.teamId,u.id,JSON.stringify(u.jobIds),u.teamId,u.id,u.targetVersion).run();
 }
 const safe=plan.plans.filter(p=>p.winner!=="d1");
 const pending=plan.plans.filter(p=>p.winner==="d1").sort((a,b)=>
   Math.min(...(a.jobIds.length?a.jobIds:[Number.MAX_SAFE_INTEGER]))-
   Math.min(...(b.jobIds.length?b.jobIds:[Number.MAX_SAFE_INTEGER])));
 // Equal and Sheets-newer decisions can be applied to D1 only when its version
 // still matches the plan. For Sheets winner preserve the verified timestamp.
 let resolved=0,projected=0,resetResolved=0;
 async function ack(p,appliedVersion){
  const c=cfg[p.field],params=[p.teamId,p.id,p.targetVersion,p.shadow];
  const guard="team_id=? AND store_id=? AND source_active=1 AND "+c.version+"=? AND "+c.shadow+"=?";
  const at=new Date().toISOString();
  const stmts=[];
  if(p.winner==="sheets"){
   const col=p.field==="route"?"route":"location_raw";
   let extra="",args=[];
   if(p.field==="location"){
    const m=String(p.sheetValue).match(/^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/);
    const lat=m?Number(m[1]):null,lng=m?Number(m[2]):null;
    if(lat===null||lng===null||Math.abs(lat)>90||Math.abs(lng)>180)return false;
    extra=",lat=?,lng=?";args=[lat,lng];
   }
   stmts.push(q(db,"UPDATE stores SET "+col+"=?,"+c.version+"=?,"+c.shadow+"=?,updated_at=?"+extra+" WHERE "+guard,p.sheetValue,p.baseVersion,p.baseVersion,at,...args,...params));
  }else{
   stmts.push(q(db,"UPDATE stores SET "+c.shadow+"=? WHERE "+guard,appliedVersion,...params));
  }
  const final=p.winner==="sheets"?p.baseVersion:p.targetVersion;
  const guardFinal="EXISTS(SELECT 1 FROM stores WHERE team_id=? AND store_id=? AND source_active=1 AND "+c.version+"=? AND "+c.shadow+"=?)";
  stmts.push(q(db,"UPDATE sync_outbox SET status='done',last_error='FIELD_POLICY_VERIFIED',updated_at=? WHERE team_id=? AND store_id=? AND action IN (SELECT value FROM json_each(?)) AND id IN (SELECT value FROM json_each(?)) AND status IN ('pending','error','dead') AND "+guardFinal,at,p.teamId,p.id,JSON.stringify(actionsFor(p.field)),JSON.stringify(p.jobIds),p.teamId,p.id,final,final));
  stmts.push(q(db,"INSERT INTO audit_events(event_type,origin,team_id,store_id,payload_json,created_at) SELECT 'field_policy_verified','sync_reconcile',?,?,?,? WHERE "+guardFinal,p.teamId,p.id,JSON.stringify({...p,appliedVersion}),at,p.teamId,p.id,final,final));
  const result=await db.batch(stmts);
  return Number(result[0]?.meta?.changes||0)===1;
 }
 // Cap local and outbound work per cycle; durable current state and the next
 // fresh snapshot provide recovery even when the response is lost.
 const localBatch=safe.slice(0,5);
 for(const p of localBatch){if(await ack(p,p.baseVersion))resolved++;}
 const team=pending[0]?.teamId;
 const batch=pending.filter(p=>p.teamId===team).slice(0,5-localBatch.length);
 if(batch.length){
  const current=[];
  for(const p of batch){
   const c=cfg[p.field];
   const row=await q(db,"SELECT "+c.version+" AS version FROM stores WHERE team_id=? AND store_id=? AND source_active=1",p.teamId,p.id).first();
   if(row?.version===p.targetVersion)current.push(p);
  }
  if(current.length){
   const requestId="field-policy:"+crypto.randomUUID();
   await db.batch(current.map(p=>q(db,"INSERT INTO audit_events(event_type,origin,team_id,store_id,request_id,payload_json,created_at) VALUES('field_policy_intent','sync_reconcile',?,?,?,?,?)",p.teamId,p.id,requestId,JSON.stringify(p),now)));
   const response=await bridgeCall(env,"projectCanonicalFields",{sheet:team,targets:current.map(p=>({id:p.id,field:p.field,value:p.localValue,baseVersion:p.baseVersion,targetVersion:p.targetVersion,changedAt:p.d1ChangedAt||""}))},requestId);
   if(response?.ok!==true||!Array.isArray(response.results)||response.results.length!==current.length)throw Error("FIELD_POLICY_READBACK_INVALID");
   for(let i=0;i<current.length;i++){
    const p=current[i],r=response.results[i];
    if(!r||r.id!==p.id||r.field!==p.field||!["applied","already"].includes(r.status)||r.version!==p.targetVersion||await hashVersion(canonical(p.field,r.value))!==p.targetVersion)continue;
    if(await ack(p,r.version)){resolved++;projected++;}
   }
  }
 }
 // Old team resets are never replayed. Close only after a subsequent fresh
 // snapshot matched every active row and the D1 versions still match shadows.
 for(const r of plan.resetJobs.filter(x=>x.matched&&x.jobIds.length)){
  const current=rows.filter(x=>x.team_id===r.teamId).map(x=>({id:x.store_id,v:x.visit_version}));
  const guard="NOT EXISTS(SELECT 1 FROM stores WHERE team_id=? AND source_active=1 AND visit_version<>sheet_visit_version) AND (SELECT COUNT(*) FROM stores WHERE team_id=? AND source_active=1)=? AND (SELECT COUNT(*) FROM stores s JOIN json_each(?) j ON s.store_id=json_extract(j.value,'$.id') AND s.visit_version=json_extract(j.value,'$.v') WHERE s.team_id=? AND s.source_active=1)=?";
  const params=[r.teamId,r.teamId,current.length,JSON.stringify(current),r.teamId,current.length];
  const result=await db.batch([
   q(db,"INSERT INTO audit_events(event_type,origin,team_id,payload_json,created_at) SELECT 'field_policy_reset_verified','sync_reconcile',?,?,? WHERE "+guard,r.teamId,JSON.stringify(r),now,...params),
   q(db,"UPDATE sync_outbox SET status='done',last_error='FIELD_POLICY_VERIFIED',updated_at=? WHERE team_id=? AND action='resetVisitedAll' AND status IN ('pending','error','dead') AND id IN (SELECT value FROM json_each(?)) AND "+guard,now,r.teamId,JSON.stringify(r.jobIds),...params)
  ]);
  resetResolved+=Number(result[1]?.meta?.changes||0);
 }
 const resetPending=plan.resetJobs.filter(x=>!x.matched).length;
 return {resolved:resolved+resetResolved,projected,remaining:Math.max(0,plan.plans.length-resolved)+resetPending,unresolved:plan.unresolved.length,resetPending};
}
