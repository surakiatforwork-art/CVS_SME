// Phase 2: bounded, per-store CAS writes; a single bridge call projects a prefix.
import {expiryPolicy, VISIT_EXPIRY_SELECT, summarizeVisitExpiry, eligibleVisitRows, supportedExpiryTeam, scanExpiryTeams, aggregateExpiry} from "./visit-expiry.js";
export const AUTO_ACTION="expireVisit";
export const MAX_BATCH=8;
const pending="('pending','error','processing')";
const failFar="9999-12-31T23:59:59.999Z";
const changes=r=>Number(r?.meta?.changes||0);
const q=(db,sql,...args)=>db.prepare(sql).bind(...args);

// Evaluate only after the normal fresh inbound reconciliation succeeds.
// Require every member of the latest batch to have a completed projection
// and a matching source shadow. A genuine later visit is not a stale revert.
export async function verifyPreviousExpiryBatch(env,teamId){
 const row=await q(env.DB,
  "SELECT COUNT(*) AS n,COALESCE(SUM(CASE WHEN o.status='done' AND s.source_active=1 AND s.visit_version=s.sheet_visit_version AND ((s.visited=0 AND s.last_visited_date=json_extract(a.payload_json,'$.before.lastVisitedDate') AND s.visit_version=json_extract(a.payload_json,'$.after.visitVersion')) OR s.last_visited_date>json_extract(a.payload_json,'$.before.lastVisitedDate')) THEN 1 ELSE 0 END),0) AS verified FROM audit_events a LEFT JOIN stores s ON s.team_id=a.team_id AND s.store_id=a.store_id LEFT JOIN sync_outbox o ON o.team_id=a.team_id AND o.request_id=a.request_id AND o.action='expireVisit' WHERE a.team_id=? AND a.event_type='visit_expired' AND a.origin='scheduled_expiry' AND a.created_at=(SELECT MAX(created_at) FROM audit_events WHERE team_id=? AND event_type='visit_expired' AND origin='scheduled_expiry')",
  teamId,teamId).first();
 return {previousBatch:Number(row?.n||0),verified:Number(row?.verified||0)};
}

// One bounded projection batch per cycle across all teams. Rotate by last
// successful intent; a blocked team does not starve the other teams.
async function queueAllTeams(env,policy,now,hashVersion,bridgeReady){
 const teams=await scanExpiryTeams(env,policy,now),summary=aggregateExpiry(policy,teams);
 if(!bridgeReady)return {...summary,deferred:"BRIDGE_NOT_READY"};
 if(!policy.continuous)return {...summary,deferred:"ALL_REQUIRES_CONTINUOUS"};
 const busy=await q(env.DB,"SELECT 1 AS busy FROM sync_outbox WHERE status IN "+pending+
   (env.registryIds?" AND (team_id IS NULL OR team_id='' OR team_id IN (SELECT value FROM json_each(?)))":"")+" LIMIT 1",
   ...(env.registryIds?[JSON.stringify(env.registryIds)]:[])).first();
 if(busy)return {...summary,deferred:"OUTBOX_BUSY"};
 // One grouped query for the latest batch gates of every configured team.
 const {results=[]}=await q(env.DB,
  "WITH latest AS (SELECT team_id,MAX(created_at) AS at FROM audit_events WHERE event_type='visit_expired' AND origin='scheduled_expiry' AND team_id IN (SELECT value FROM json_each(?)) GROUP BY team_id) SELECT a.team_id,MAX(a.created_at) AS last_at,COUNT(*) AS n,COALESCE(SUM(CASE WHEN o.status='done' AND s.source_active=1 AND s.visit_version=s.sheet_visit_version AND ((s.visited=0 AND s.last_visited_date=json_extract(a.payload_json,'$.before.lastVisitedDate') AND s.visit_version=json_extract(a.payload_json,'$.after.visitVersion')) OR s.last_visited_date>json_extract(a.payload_json,'$.before.lastVisitedDate')) THEN 1 ELSE 0 END),0) AS verified FROM latest l JOIN audit_events a ON a.team_id=l.team_id AND a.created_at=l.at AND a.event_type='visit_expired' AND a.origin='scheduled_expiry' LEFT JOIN stores s ON s.team_id=a.team_id AND s.store_id=a.store_id LEFT JOIN sync_outbox o ON o.team_id=a.team_id AND o.request_id=a.request_id AND o.action='expireVisit' GROUP BY a.team_id",
  JSON.stringify(policy.teamIds)).all();
 const gates=new Map(results.map(r=>[r.team_id,r]));
 const dead=await q(env.DB,"SELECT DISTINCT team_id FROM sync_outbox WHERE action='expireVisit' AND status='dead' AND team_id IN (SELECT value FROM json_each(?))",JSON.stringify(policy.teamIds)).all();
 const blocked=new Set((dead.results||[]).map(r=>r.team_id));
 const candidates=[];
 for(const t of teams){
  const g=gates.get(t.teamId);
  if(blocked.has(t.teamId))t.deferred="EXPIRY_CONFLICT";
  else if(g && Number(g.n)!==Number(g.verified))t.deferred="PREVIOUS_BATCH_UNVERIFIED";
  if(t.eligible>0 && !t.deferred)candidates.push(t);
 }
 candidates.sort((a,b)=>String(gates.get(a.teamId)?.last_at||"").localeCompare(String(gates.get(b.teamId)?.last_at||"")) || a.teamId.localeCompare(b.teamId));
 if(!candidates.length){
  if(summary.eligible>0 || teams.some(t=>t.deferred))summary.deferred="TEAMS_BLOCKED";
  return summary;
 }
 const chosen=candidates[0];
 const batch=await queueExpiredVisits({...env,VISIT_EXPIRY_TEAM:chosen.teamId},now,hashVersion,bridgeReady);
 Object.assign(chosen,batch);
 summary.queued=Number(batch?.queued||0);
 summary.batchTeamId=chosen.teamId;
 if(batch?.deferred)summary.deferred=batch.deferred;
 // The browser continues through unblocked teams; the aggregate remaining
 // count also includes teams that need review.
 summary.availableRemaining=Math.max(0,teams.filter(t=>!t.deferred).reduce((n,t)=>n+t.eligible,0)-summary.queued);
 return summary;
}

export async function queueExpiredVisits(env, now, hashVersion, bridgeReady) {
 const policy=expiryPolicy(env);
 if(!policy || policy.mode!=="ON")return null;
 if(policy.teamId==="ALL")return queueAllTeams(env,policy,now,hashVersion,bridgeReady);
 const {results=[]}=await q(env.DB,VISIT_EXPIRY_SELECT,policy.teamId).all();
 const summary={...summarizeVisitExpiry(results,policy,now),mode:"ON",queued:0};
 if(!bridgeReady)return {...summary,deferred:"BRIDGE_NOT_READY"};
 // No new automated writes while any ordinary or older expiry work is awaiting projection.
 const busy=await q(env.DB,"SELECT 1 AS busy FROM sync_outbox WHERE status IN "+pending+
   (env.registryIds?" AND (team_id IS NULL OR team_id='' OR team_id IN (SELECT value FROM json_each(?)))":"")+" LIMIT 1",
   ...(env.registryIds?[JSON.stringify(env.registryIds)]:[])).first();
 if(busy)return {...summary,deferred:"OUTBOX_BUSY"};
 const dead=await q(env.DB,"SELECT 1 AS blocked FROM sync_outbox WHERE team_id=? AND action='expireVisit' AND status='dead' LIMIT 1",policy.teamId).first();
 if(dead)return {...summary,deferred:"EXPIRY_CONFLICT"};
 const count=policy.continuous?null:await q(env.DB,"SELECT COUNT(*) AS n FROM audit_events WHERE team_id=? AND event_type='visit_expired' AND origin='scheduled_expiry'",policy.teamId).first();
 if(policy.continuous){
  const check=await verifyPreviousExpiryBatch(env,policy.teamId);
  Object.assign(summary,check,{continuous:true});
  if(check.previousBatch!==check.verified)return {...summary,deferred:"PREVIOUS_BATCH_UNVERIFIED"};
 }
 const remaining=policy.continuous?policy.batchSize:Math.max(0,policy.budget-Number(count?.n||0));
 summary.pilotRemaining=policy.continuous?null:remaining;
 if(!remaining)return {...summary,deferred:"PILOT_BUDGET_REACHED"};
 const targets=eligibleVisitRows(results,policy,now).slice(0,Math.min(policy.batchSize,remaining));
 const entries=[],at=now.toISOString();
 for(const row of targets){
  const id=String(row.store_id),date=row.last_visited_date;
  const base=await hashVersion("1|"+date),target=await hashVersion("0|"+date);
  if(row.visit_version!==base || row.sheet_visit_version!==base)continue;
  const requestId="expiry:"+crypto.randomUUID();
  const params={sheet:policy.teamId,id,date,baseVersion:base,targetVersion:target};
  entries.push({requestId,...params});
 }
 if(entries.length){
  // Insert the durable intent only for rows still matching the selected version.
  // All three bulk statements run atomically; use UUIDs to tie updates to those
  // exact intents. Query count is constant rather than proportional to stores.
  const payload=JSON.stringify(entries),ids=JSON.stringify(entries.map(e=>e.requestId));
  const batch=await env.DB.batch([
   q(env.DB,
    "INSERT INTO sync_outbox(action,team_id,store_id,request_id,payload_json,status,attempt_count,next_attempt_at,created_at,updated_at) SELECT 'expireVisit',s.team_id,s.store_id,json_extract(t.value,'$.requestId'),json_remove(t.value,'$.requestId'),'pending',0,?,?,? FROM json_each(?) t JOIN stores s ON s.team_id=? AND s.store_id=json_extract(t.value,'$.id') JOIN teams team ON team.team_id=s.team_id AND team.active=1 WHERE s.source_active=1 AND s.visited=1 AND s.last_visited_date=json_extract(t.value,'$.date') AND s.visit_version=json_extract(t.value,'$.baseVersion') AND s.sheet_visit_version=s.visit_version AND NOT EXISTS(SELECT 1 FROM sync_outbox o WHERE o.team_id=s.team_id AND o.status<>'done' AND (o.action='resetVisitedAll' OR (o.action IN ('markVisited','expireVisit') AND o.store_id=s.store_id)))",
    at,at,at,payload,policy.teamId),
   q(env.DB,
    "WITH targets AS (SELECT store_id,json_extract(payload_json,'$.targetVersion') AS version FROM sync_outbox WHERE team_id=? AND action='expireVisit' AND request_id IN (SELECT value FROM json_each(?))) UPDATE stores SET visited=0,visit_version=(SELECT version FROM targets WHERE targets.store_id=stores.store_id),updated_at=? WHERE team_id=? AND store_id IN (SELECT store_id FROM targets)",
    policy.teamId,ids,at,policy.teamId),
   q(env.DB,
    "INSERT INTO audit_events(event_type,origin,team_id,store_id,request_id,payload_json,created_at) SELECT 'visit_expired','scheduled_expiry',team_id,store_id,request_id,json_object('before',json_object('visited',1,'lastVisitedDate',json_extract(payload_json,'$.date'),'visitVersion',json_extract(payload_json,'$.baseVersion')),'after',json_object('visited',0,'lastVisitedDate',json_extract(payload_json,'$.date'),'visitVersion',json_extract(payload_json,'$.targetVersion'))),? FROM sync_outbox WHERE team_id=? AND action='expireVisit' AND request_id IN (SELECT value FROM json_each(?))",
    at,policy.teamId,ids)
  ]);
  summary.queued=changes(batch[0]);
  summary.pilotRemaining=policy.continuous?null:remaining-summary.queued;
 }
 return summary;
}

export async function projectExpiryPrefix(env, first, due, forceDue, bridgeCall, hashVersion) {
 // OFF stops new writes but intentionally drains already-committed expiry work.
 // Never leapfrog a non-expiry job, a backoff, or a different team.
 const teamId=String(first.team_id||"");
 if(!(env.registryIds?.includes(teamId)??supportedExpiryTeam(teamId)))throw Error("EXPIRY_SCOPE_REJECTED");
 const {results=[]}=await q(env.DB,
   "SELECT id,action,team_id,store_id,request_id,payload_json,attempt_count,next_attempt_at FROM sync_outbox WHERE status IN ('pending','error') ORDER BY id LIMIT ?",MAX_BATCH).all();
 const group=[];
 for(const job of results){
  if(job.action!==AUTO_ACTION || job.team_id!==teamId || (!forceDue && String(job.next_attempt_at||"")>due))break;
  let p;try{p=JSON.parse(job.payload_json);}catch{break;}
  if(p.sheet!==teamId || p.id!==String(job.store_id) || !/^\d{4}-\d{2}-\d{2}$/.test(p.date) ||
    p.baseVersion!==await hashVersion("1|"+p.date) || p.targetVersion!==await hashVersion("0|"+p.date))break;
  group.push({job,p});
 }
 if(!group.length || Number(group[0].job.id)!==Number(first.id))throw Error("EXPIRY_INVALID_PREFIX");
 const at=new Date().toISOString();
 const ids=group.map(x=>Number(x.job.id));
 const claim=await q(env.DB,
  "UPDATE sync_outbox SET status='processing',updated_at=? WHERE id IN (SELECT value FROM json_each(?)) AND status IN ('pending','error') AND (next_attempt_at<=? OR ?=1) RETURNING id",
  at,JSON.stringify(ids),due,forceDue?1:0).all();
 const claimed=new Set((claim.results||[]).map(x=>Number(x.id)));
 const active=group.filter(x=>claimed.has(Number(x.job.id)));
 if(!active.length)return {processed:0,stop:true};
 if(active.length!==group.length){
  await q(env.DB,"UPDATE sync_outbox SET status='pending',updated_at=? WHERE status='processing' AND team_id=? AND action='expireVisit' AND id IN (SELECT value FROM json_each(?))",at,teamId,JSON.stringify(active.map(x=>x.job.id))).run();
  return {processed:0,stop:true};
 }
 const requestId="expiry-batch:"+await hashVersion(active.map(x=>x.job.request_id).join("|"));
 try{
  const reply=await bridgeCall(env,"expireVisitsBatch",{sheet:teamId,targets:active.map(x=>x.p)},requestId);
  if(!reply || reply.ok!==true || !Array.isArray(reply.results) || reply.results.length!==active.length)throw Error("EXPIRY_BRIDGE_REPLY_INVALID");
  const returned=new Map(reply.results.map(x=>[String(x.id),x]));
  const successes=[],conflicts=[];
  for(const {job,p} of active){
   const r=returned.get(p.id);
   if(!r || !["applied","already","conflict","missing"].includes(r.status))throw Error("EXPIRY_BRIDGE_RESULT_INVALID");
   if(r.status==="applied"||r.status==="already"){
    if(r.visitVersion!==p.targetVersion || r.visited!==false || r.lastVisitedDate!==p.date)throw Error("EXPIRY_BRIDGE_READBACK_MISMATCH");
    successes.push({jobId:job.id,id:p.id,base:p.baseVersion,target:p.targetVersion});
   }else{
    const v=r.visited===true?1:r.visited===false?0:null,date=String(r.lastVisitedDate||"");
    const verified=r.status==="conflict" && v!==null && r.visitVersion===await hashVersion(v+"|"+date);
    conflicts.push({jobId:job.id,id:p.id,requestId:job.request_id,base:p.baseVersion,target:p.targetVersion,
      status:r.status,verified,visited:v,date,sourceVersion:r.visitVersion||""});
   }
  }
  const statements=[];
  if(successes.length){
   const payload=JSON.stringify(successes);
   // Advance only the Sheet shadow, including when a newer D1 visit is queued.
   statements.push(q(env.DB,
    "WITH targets AS (SELECT json_extract(value,'$.id') id,json_extract(value,'$.base') base,json_extract(value,'$.target') target FROM json_each(?)) UPDATE stores SET sheet_visit_version=(SELECT target FROM targets WHERE id=stores.store_id) WHERE team_id=? AND EXISTS(SELECT 1 FROM targets WHERE id=stores.store_id AND base=stores.sheet_visit_version)",
    payload,teamId));
   statements.push(q(env.DB,"UPDATE sync_outbox SET status='done',last_error=NULL,updated_at=? WHERE status='processing' AND team_id=? AND action='expireVisit' AND id IN (SELECT json_extract(value,'$.jobId') FROM json_each(?))",at,teamId,payload));
  }
  if(conflicts.length){
   const payload=JSON.stringify(conflicts);
   // Revert an untouched expiry to the verified Sheet state; never overwrite a
   // newer D1 visit. Preserve conflict jobs for review when values disagree.
   statements.push(q(env.DB,
    "WITH targets AS (SELECT json_extract(value,'$.id') id,json_extract(value,'$.base') base,json_extract(value,'$.target') target,json_extract(value,'$.visited') v,json_extract(value,'$.date') date,json_extract(value,'$.sourceVersion') version FROM json_each(?) WHERE json_extract(value,'$.verified')=1) UPDATE stores SET visited=(SELECT v FROM targets WHERE id=stores.store_id),last_visited_date=(SELECT date FROM targets WHERE id=stores.store_id),visit_version=(SELECT version FROM targets WHERE id=stores.store_id),sheet_visit_version=(SELECT version FROM targets WHERE id=stores.store_id),updated_at=? WHERE team_id=? AND source_active=1 AND EXISTS(SELECT 1 FROM targets WHERE id=stores.store_id AND target=stores.visit_version AND base=stores.sheet_visit_version)",
    payload,at,teamId));
   statements.push(q(env.DB,"UPDATE sync_outbox SET status='dead',last_error='EXPIRY_SOURCE_CONFLICT',next_attempt_at=?,updated_at=? WHERE status='processing' AND team_id=? AND action='expireVisit' AND id IN (SELECT json_extract(value,'$.jobId') FROM json_each(?))",failFar,at,teamId,payload));
   statements.push(q(env.DB,"INSERT INTO audit_events(event_type,origin,team_id,store_id,request_id,payload_json,created_at) SELECT 'visit_expiry_conflict','scheduled_expiry',?,json_extract(value,'$.id'),json_extract(value,'$.requestId'),value,? FROM json_each(?)",teamId,at,payload));
  }
  if(statements.length)await env.DB.batch(statements);
  const processed=successes.length;
  return {processed,stop:false};
 }catch(error){
  const t=new Date(),iso=t.toISOString();
  await q(env.DB,"UPDATE sync_outbox SET status=CASE WHEN attempt_count+1>=3 THEN 'dead' ELSE 'error' END,attempt_count=attempt_count+1,last_error='EXPIRY_PROJECTION_FAILED',next_attempt_at=CASE WHEN attempt_count+1>=3 THEN ? ELSE ? END,updated_at=? WHERE status='processing' AND team_id=? AND action='expireVisit' AND id IN (SELECT value FROM json_each(?))",
    failFar,new Date(t.getTime()+60000).toISOString(),iso,teamId,JSON.stringify(active.map(x=>x.job.id))).run();
  return {processed:0,stop:true};
 }
}
