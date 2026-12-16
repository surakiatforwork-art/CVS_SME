// Shared visit expiry policy and observation. This module only reads.
const DAY_MS = 86400000;
export const PILOT_TEAM = "CVSE20";
export const SUPPORTED_TEAMS = Object.freeze(["CVSE25", "CVSE20", "CVSE19", "CVSE21", "CVSE22", "CVSE23", "CVSE26", "CVSE27", "CVES27_raw", "CVSE29", "CVSE30", "CVSE24", "CVSE28"]);
export function supportedExpiryTeam(team){return SUPPORTED_TEAMS.includes(team);}

export const VISIT_EXPIRY_SELECT = [
 "SELECT s.store_id, s.last_visited_date, s.visit_version, s.sheet_visit_version,",
 "       EXISTS (SELECT 1 FROM sync_outbox o",
 "          WHERE o.team_id=s.team_id AND o.status<>'done'",
 "            AND (o.action='resetVisitedAll'",
 "              OR (o.action IN ('markVisited','expireVisit') AND o.store_id=s.store_id))) AS blocked",
 "  FROM stores s JOIN teams t ON t.team_id=s.team_id",
 " WHERE s.team_id=? AND t.active=1 AND s.source_active=1 AND s.visited=1",
 " ORDER BY s.store_id"
].join("\n");

export function bangkokCalendarDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone:"Asia/Bangkok",year:"numeric",month:"2-digit",day:"2-digit"
  }).formatToParts(now);
  const p = Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return p.year+"-"+p.month+"-"+p.day;
}
function dayNumber(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms=Date.parse(value+"T00:00:00.000Z");
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0,10)!==value) return null;
  return ms/DAY_MS;
}
export function expiryPolicy(env) {
  if (!["DRY_RUN","ON"].includes(env.VISIT_EXPIRY_MODE)) return null;
  // ALL is an explicit selection of the project allowlist, never arbitrary sheets.
  const teamId=String(env.VISIT_EXPIRY_TEAM||"");
  const allowed=env.registryIds || SUPPORTED_TEAMS.filter(t=>!env.ALLOWED_TEAMS || String(env.ALLOWED_TEAMS).split(",").map(x=>x.trim()).includes(t));
  const teamIds=teamId==="ALL"?allowed:allowed.filter(t=>t===teamId);
  if(!teamIds.length)return null;
  const raw=String(env.VISIT_EXPIRY_DAYS ?? "3");
  if (!/^\d+$/.test(raw)) return null;
  const days=Number(raw);
  if (!Number.isSafeInteger(days) || days<1 || days>30) return null;
  const mode=env.VISIT_EXPIRY_MODE;
  const batchSize=Number(env.VISIT_EXPIRY_BATCH_SIZE ?? "5");
  if(mode==="ON" && (!Number.isInteger(batchSize) || batchSize<1 || batchSize>8))return null;
  const rawBudget=String(env.VISIT_EXPIRY_PILOT_BUDGET ?? "5");
  const continuous=rawBudget==="CONTINUOUS";
  const budget=continuous?0:Number(rawBudget);
  if(mode==="ON" && !continuous && (!Number.isInteger(budget) || budget<1 || budget>5000))return null;
  return {teamId,teamIds,days,mode,batchSize,budget,continuous};
}
export function summarizeVisitExpiry(rows, policy, now = new Date()) {
  const today=bangkokCalendarDate(now);
  const todayDay=dayNumber(today);
  const summary={mode:policy.mode||"DRY_RUN",teamId:policy.teamId,asOf:today,expiryDays:policy.days,
    examined:0,eligible:0,notDue:0,invalidDate:0,futureDate:0,blocked:0,versionMismatch:0};
  for (const row of rows) {
    summary.examined++;
    const day=dayNumber(row.last_visited_date);
    if(day===null){summary.invalidDate++;continue;}
    const age=todayDay-day;
    if(age<0){summary.futureDate++;continue;}
    if(age<policy.days){summary.notDue++;continue;}
    if(Number(row.blocked)!==0){summary.blocked++;continue;}
    // A divergence could represent a write not yet projected to Sheets.
    if(!row.visit_version || row.visit_version!==row.sheet_visit_version){
      summary.versionMismatch++;continue;
    }
    summary.eligible++;
  }
  return summary;
}
export function eligibleVisitRows(rows,policy,now=new Date()){
  const today=dayNumber(bangkokCalendarDate(now));
  return rows.filter(row=>{
    const day=dayNumber(row.last_visited_date);
    return day!==null && today-day>=policy.days && Number(row.blocked)===0 &&
      row.visit_version && row.visit_version===row.sheet_visit_version;
  });
}
export async function scanExpiryTeams(env,policy,now=new Date()){
  const {results=[]}=await env.DB.prepare(VISIT_EXPIRY_SELECT.replace("SELECT s.store_id","SELECT s.team_id, s.store_id").replace("s.team_id=?","s.team_id IN (SELECT value FROM json_each(?))")).bind(JSON.stringify(policy.teamIds)).all();
  return policy.teamIds.map(teamId=>summarizeVisitExpiry(results.filter(r=>r.team_id===teamId),{...policy,teamId},now));
}
export function aggregateExpiry(policy,teams){
  const sum={mode:policy.mode,teamId:"ALL",teamIds:policy.teamIds,teams,continuous:policy.continuous,expiryDays:policy.days,queued:0};
  for(const k of ["examined","eligible","notDue","invalidDate","futureDate","blocked","versionMismatch"])sum[k]=teams.reduce((n,t)=>n+Number(t[k]||0),0);
  return sum;
}
export async function observeVisitExpiry(env, now = new Date()) {
  const policy=expiryPolicy(env);
  if(!policy || policy.mode!=="DRY_RUN") return null;
  if(policy.teamId==="ALL")return aggregateExpiry(policy,await scanExpiryTeams(env,policy,now));
  const {results=[]}=await env.DB.prepare(VISIT_EXPIRY_SELECT).bind(policy.teamId).all();
  return summarizeVisitExpiry(results,policy,now);
}
