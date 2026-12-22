// Only a complete, validated discovery may replace supervisor assignments.
export function supervisorStatements(db,snapshot,teams){
  if(snapshot.supervisorVersion!==1 || !Array.isArray(snapshot.supervisors))
    throw Error('SUPERVISOR_DISCOVERY_REQUIRED');
  const districts=new Map(teams.map(t=>[t.name,t.teamId]));
  const inventory=new Map(snapshot.inventory.map(i=>[i.sourceSheetId,i]));
  const seen=new Set(), assignments=[], profiles=[];
  for(const p of snapshot.supervisors){
    const item=inventory.get(p.sourceSheetId);
    if(!item || item.state!=='ignored' || item.reason!=='SUPERVISOR' ||
       item.name!==p.name || !/^Sup : \S/.test(p.name) || seen.has(p.sourceSheetId))
      throw Error('SUPERVISOR_INVALID');
    seen.add(p.sourceSheetId);
    if(!Array.isArray(p.districts)||!p.districts.length ||
       new Set(p.districts).size!==p.districts.length ||
       !p.districts.every(n=>districts.has(n))) continue;
    profiles.push({id:p.sourceSheetId,name:p.name});
    for(const n of p.districts) assignments.push({id:p.sourceSheetId,team:districts.get(n)});
  }
  const data=JSON.stringify(profiles);
  return [
    db.prepare("UPDATE supervisors SET active=0,auth_version=auth_version+1 WHERE active=1 AND id NOT IN (SELECT value->>'id' FROM json_each(?))").bind(data),
    db.prepare("INSERT INTO supervisors(id,name,active) SELECT value->>'id',value->>'name',1 FROM json_each(?) WHERE true ON CONFLICT(id) DO UPDATE SET name=excluded.name,active=1").bind(data),
    db.prepare("DELETE FROM supervisor_teams"),
    db.prepare("INSERT INTO supervisor_teams(supervisor_id,team_id) SELECT value->>'id',value->>'team' FROM json_each(?)").bind(JSON.stringify(assignments))
  ];
}
