// Pure registry planner: no SQL, network, or state mutation.
const states = new Set(['eligible','ignored','internal','hidden','invalid']);
const nonempty = x => typeof x==='string' && x.trim()===x && x.length>0;
const sheetId = x => typeof x==='string' && /^\d+$/.test(x);

export function validateDiscovery(snapshot,expectedSpreadsheetId) {
  if (!nonempty(expectedSpreadsheetId) || snapshot?.complete!==true ||
      snapshot.teamDiscoveryVersion!==1 || snapshot.fieldReconcileVersion!==1 ||
      snapshot.spreadsheetId!==expectedSpreadsheetId ||
      !Array.isArray(snapshot.inventory) || !snapshot.inventory.length ||
      !Array.isArray(snapshot.teams) || !Number.isFinite(Date.parse(snapshot.generatedAt)))
    throw Error('DYNAMIC_SNAPSHOT_INVALID');
  const ids=new Set(), names=new Set(), eligible=new Map();
  for(const item of snapshot.inventory) {
    if(!sheetId(item?.sourceSheetId)||!nonempty(item.name)||!states.has(item.state)||
       ids.has(item.sourceSheetId)||names.has(item.name)) throw Error('DYNAMIC_INVENTORY_INVALID');
    ids.add(item.sourceSheetId); names.add(item.name);
    if(item.state==='eligible') eligible.set(item.sourceSheetId,item.name);
  }
  const seen=new Set();
  for(const team of snapshot.teams) {
    if(!eligible.has(team?.sourceSheetId)||eligible.get(team.sourceSheetId)!==team.name||
       team.teamId!==team.name||seen.has(team.sourceSheetId)||team.fieldReconcileReady!==true||
       !Array.isArray(team.stores)||team.stores.length>5000) throw Error('DYNAMIC_TEAM_INVALID');
    seen.add(team.sourceSheetId);
    const stores=new Set();
    for(const store of team.stores) {
      if(!nonempty(store?.id)||!nonempty(store.name)||stores.has(store.id))
        throw Error('DYNAMIC_STORE_INVALID');
      stores.add(store.id);
    }
  }
  if(seen.size!==eligible.size) throw Error('DYNAMIC_SNAPSHOT_INCOMPLETE');
  return true;
}

// Existing IDs never change. A different Sheet ID never inherits old history.
export function planTeamRegistry(snapshot,rows,expectedSpreadsheetId,{missingThreshold=2}={}) {
  validateDiscovery(snapshot,expectedSpreadsheetId);
  if(!Number.isInteger(missingThreshold)||missingThreshold<2) throw Error('INVALID_THRESHOLD');
  const reserved=new Set(), bySource=new Map(), byUnboundName=new Map();
  for(const r of rows) {
    if(!nonempty(r.team_id)||reserved.has(r.team_id)) throw Error('REGISTRY_DUPLICATE_TEAM');
    reserved.add(r.team_id);
    if(r.source_sheet_id!=null) {
      if(!sheetId(String(r.source_sheet_id))||bySource.has(String(r.source_sheet_id)))
        throw Error('REGISTRY_DUPLICATE_SOURCE');
      bySource.set(String(r.source_sheet_id),r);
    } else if(Number(r.active)===1) {
      const name=r.source_sheet||r.team_id;
      if(byUnboundName.has(name)) throw Error('REGISTRY_DUPLICATE_LEGACY_NAME');
      byUnboundName.set(name,r);
    }
  }
  const inventory=new Map(snapshot.inventory.map(x=>[x.sourceSheetId,x]));
  const matched=new Set(), changes=[];
  const result=[];
  const now=snapshot.generatedAt;
  for(const t of snapshot.teams) {
    const prior=bySource.get(t.sourceSheetId)||byUnboundName.get(t.name);
    if(prior && matched.has(prior.team_id)) throw Error('REGISTRY_AMBIGUOUS_MATCH');
    let id=prior?.team_id||t.name;
    if(!prior && (reserved.has(id)||!/^([A-Za-z0-9_-]{1,70})$/.test(id)||id==='ALL'||id in Object.prototype)) {
      id='sheet:'+t.sourceSheetId;
      if(reserved.has(id)) throw Error('REGISTRY_ID_COLLISION');
    }
    reserved.add(id); matched.add(id);
    const kind=!prior?'ADD':Number(prior.active)!==1?'REACTIVATE':
      (prior.source_sheet||prior.team_id)!==t.name?'RENAME':prior.source_sheet_id==null?'BIND':'KEEP';
    changes.push({kind,team_id:id,name:t.name,source_sheet:t.name,source_sheet_id:t.sourceSheetId,
      active:1,first_seen_at:prior?.first_seen_at||now,last_seen_at:now,
      missing_count:0,missing_observed_at:null,deactivated_at:null});
    const stores=t.stores.map(({legacyMeta,fieldMeta,...store})=>({...store,
      fieldMeta:{...(kind==='BIND'?legacyMeta:{}),...fieldMeta}}));
    result.push({...t,stores,teamId:id,sourceSheet:t.name});
  }
  for(const r of rows) {
    if(matched.has(r.team_id)) continue;
    const item=r.source_sheet_id==null
      ? snapshot.inventory.find(x=>x.name===(r.source_sheet||r.team_id))
      : inventory.get(String(r.source_sheet_id));
    // Hidden/invalid/excluded known tab is quarantined, not mistaken for deletion.
    if(item) {
      changes.push({kind:'QUARANTINE',team_id:r.team_id,reason:item.state,missing_count:0,missing_observed_at:null});
      continue;
    }
    // Retries of the exact same snapshot do not advance the counter.
    if(Number(r.active)!==1) continue;
    const fresh=!r.missing_observed_at||Date.parse(now)>Date.parse(r.missing_observed_at);
    const count=Number(r.missing_count||0)+(fresh?1:0);
    changes.push({kind:count>=missingThreshold?'DEACTIVATE':'MISSING',
      team_id:r.team_id,active:count>=missingThreshold?0:1,missing_count:count,
      missing_observed_at:fresh?now:r.missing_observed_at,
      deactivated_at:count>=missingThreshold?now:null});
  }
  return {teams:result,changes};
}

export function registryStatements(db,changes,now){
  const data=JSON.stringify(changes);
  return [
    db.prepare(`INSERT INTO teams(team_id,name,source_sheet,source_sheet_id,active,updated_at,first_seen_at,last_seen_at)
      SELECT value->>'team_id',value->>'name',value->>'source_sheet',value->>'source_sheet_id',1,?,
        value->>'first_seen_at',value->>'last_seen_at' FROM json_each(?)
      WHERE value->>'kind' IN ('ADD','BIND','RENAME','REACTIVATE','KEEP')
      ON CONFLICT(team_id) DO UPDATE SET name=excluded.name,source_sheet=excluded.source_sheet,
        source_sheet_id=excluded.source_sheet_id,active=1,updated_at=excluded.updated_at,
        first_seen_at=excluded.first_seen_at,last_seen_at=excluded.last_seen_at,
        missing_count=0,missing_observed_at=NULL,deactivated_at=NULL`).bind(now,data),
    db.prepare(`UPDATE teams SET active=COALESCE(j.value->>'active',teams.active),
      missing_count=j.value->>'missing_count',missing_observed_at=j.value->>'missing_observed_at',
      deactivated_at=COALESCE(j.value->>'deactivated_at',teams.deactivated_at),updated_at=?
      FROM json_each(?) j WHERE teams.team_id=j.value->>'team_id'
      AND j.value->>'kind' IN ('MISSING','DEACTIVATE','QUARANTINE')`).bind(now,data)
  ];
}
