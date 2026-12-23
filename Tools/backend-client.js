(function(root){
  'use strict';

  // The static frontend must never contain a Worker service token. A future
  // authenticated pilot can provide a short-lived authorization header in memory.
  function create(options){
    options = options || {};
    var legacy = options.legacy || {};
    var workerUrl = String(options.workerUrl || '').replace(/\/+$/, '');
    var getAuthorization = options.getAuthorization;
    var versions = Object.create(null);
    var configVersions = Object.create(null);
    var storeReadSequence = 0;
    var acceptedStoreSequence = Object.create(null);

    function workerReady(){
      return options.mode === 'worker' && workerUrl && typeof getAuthorization === 'function';
    }

    function storeKey(teamId, storeId){
      return String(teamId || '') + '|' + String(storeId || '');
    }

    function rememberVersions(teamId, stores){
      (stores || []).forEach(function(store){
        versions[storeKey(teamId, store.id)] = {
          noted: String(store.notedVersion || ''),
          route: String(store.routeVersion || ''),
          location: String(store.locationVersion || ''),
          visit: String(store.visitVersion || '')
        };
      });
    }

    async function request(path, init, retried){
      if(!workerReady()) throw new Error('Worker requires browser-safe authentication');
      var authorization = await getAuthorization();
      if(!authorization || typeof authorization !== 'string') {
        throw new Error('Worker authentication is unavailable');
      }
      var headers = Object.assign({ Accept:'application/json', Authorization:authorization }, init.headers || {});
      var teamMatch=path.match(/^\/v1\/teams\/([^/]+)\//);
      var district=teamMatch&&decodeURIComponent(teamMatch[1]);
      var ticket=district&&typeof localStorage!=='undefined'&&localStorage.getItem(deviceKey(district));
      if(ticket)headers['X-District-Token']=ticket;
      var response = await fetch(workerUrl + path, Object.assign({}, init, { headers:headers }));
      var body;
      try { body = await response.json(); }
      catch(_) { throw new Error('Worker returned invalid JSON'); }
      if((response.status === 401 || (response.status === 403 && body && body.error === 'Forbidden')) &&
          !retried && typeof options.clearAuthorization === 'function'){
        options.clearAuthorization();
        return request(path, init, true);
      }
      if(!response.ok || !body || body.ok === false) {
        var error = new Error((body && (body.message || body.error)) || ('Worker HTTP ' + response.status));
        error.code = body && body.error;
        if(district && error.code==='DISTRICT_LOCKED' && localStorage.getItem(deviceKey(district))===(ticket||null)){
          localStorage.removeItem(deviceKey(district));
          root.dispatchEvent(new CustomEvent('sup-locked',{detail:district}));
        }
        error.status = response.status;
        error.response = body;
        throw error;
      }
      return body;
    }

    function getVersion(teamId, storeId, field){
      var entry = versions[storeKey(teamId, storeId)];
      return entry && entry[field] || '';
    }

    function rememberVersion(teamId, storeId, field, version){
      acceptedStoreSequence[String(teamId || '')] = ++storeReadSequence;
      var key = storeKey(teamId, storeId);
      versions[key] = versions[key] || {};
      versions[key][field] = String(version || '');
    }

    async function workerTeams(){
      var result = await request('/v1/teams', { method:'GET' });
      (result.supervisors||[]).forEach(function(s){result.teams.push({id:'sup@'+s.id,name:s.name,locked:s.locked!==0});});
      return {
        ok:true,
        locks:Object.fromEntries(result.teams.map(t=>[t.id,!!t.locked])),
        defaultSheet:result.defaultTeamId || '',
        labels:Object.fromEntries((result.teams || []).map(function(t){ return [t.id,t.name || t.id]; })),
        sheets:(result.teams || []).map(function(team){ return team.id; })
      };
    }

    function supervisor(sheet){return /^sup@\d+$/.test(sheet);}
    function deviceKey(sheet){return 'cvs.device.'+workerUrl+'.'+sheet;}
    async function supervisorCall(sheet,action,data,requestId){
      if(!workerReady()||!supervisor(sheet))throw Error('Invalid supervisor');
      var key=deviceKey(sheet);
      var token=localStorage.getItem(key);
      var path='/v1/supervisors/'+sheet.slice(4)+'/'+action;
      if(action!=='login'&&!token)throw Object.assign(Error('กรุณาใส่รหัส Sup'),{code:'SUPERVISOR_LOCKED'});
      try{
        var result=await workerMutation(path,'POST',Object.assign({},data,{token:action==='login'?undefined:token}),requestId);
        if(action==='login')localStorage.setItem(key,result.token);
        if(action==='logout')localStorage.removeItem(key);
        return result;
      }catch(e){
        if(e.code==='SUPERVISOR_LOCKED'&&localStorage.getItem(key)===token){
          localStorage.removeItem(key);
          if(action!=='login')root.dispatchEvent(new CustomEvent('sup-locked',{detail:sheet}));
        }
        throw e;
      }
    }
    async function supervisorChange(sheet,id,action,body,req){
      var pair=JSON.parse(decodeURIComponent(id));
      var field=action==='visits'?'visit':action;
      var baseVersion=getVersion(sheet,id,field);
      if(!baseVersion)throw Error('กรุณาโหลดข้อมูล Sup อีกครั้ง');
      var result=await supervisorCall(sheet,action,Object.assign({},body,{teamId:pair[0],storeId:pair[1],baseVersion:baseVersion}),req);
      rememberVersion(sheet,id,field,action==='visits'?result.visitVersion:result.version);
      return result;
    }

    async function workerPlaces(sheetName){
      var key = String(sheetName || ''), ticket = ++storeReadSequence;
      var teamId = encodeURIComponent(key);
      var result;
      if(supervisor(key)){
        result=await supervisorCall(key,'stores');
        result.teamId=key;
        result.total=result.stores.length;
        result.visited=result.stores.filter(function(r){return r.visited;}).length;
        result.remaining=result.total-result.visited;
      }else result = await request('/v1/teams/' + teamId + '/stores', { method:'GET' });
      if(String(result.teamId || '') !== key) throw new Error('Store response team mismatch');
      // A delayed GET cannot replace versions learned from a newer GET or confirmed write.
      if(ticket <= (acceptedStoreSequence[key] || 0))throw new Error('Stale store response; retry with current data');
      acceptedStoreSequence[key] = ticket;
      rememberVersions(key, result.stores || []);
      return {
        ok:true,
        schemaVersion:result.schemaVersion || 3,
        rev:result.revision || '',
        total:Number(result.total || 0),
        visited:Number(result.visited || 0),
        remaining:Number(result.remaining || 0),
        places:result.stores || []
      };
    }

    async function workerReportConfig(account){
      var key = String(account || '').trim();
      var result = await request('/v1/report-config/' + encodeURIComponent(key), {method:'GET'});
      configVersions[key] = String(result.version || '');
      return result;
    }

    async function workerMutation(path, method, body, requestId){
      var headers = { 'content-type':'application/json' };
      if(requestId) headers['Idempotency-Key'] = requestId;
      return request(path, { method:method, headers:headers, body:JSON.stringify(body || {}) });
    }

    async function workerSaveReportConfig(account, items, requestId, baseVersion){
      var key = String(account || '').trim();
      var version = baseVersion === undefined || baseVersion === null ? configVersions[key] : String(baseVersion);
      if(version === undefined || version === null) version = '';
      var result = await workerMutation('/v1/report-config/' + encodeURIComponent(key), 'PUT', {
        items:items || [],
        baseVersion:String(version)
      }, requestId);
      configVersions[key] = String(result.version || '');
      return result;
    }

    return {
      syncNow:function(force){
        return request('/internal/sync', {
          method:'POST', headers:{'content-type':'application/json'},
          body:JSON.stringify({force:force === true})
        });
      },
      syncHistory:function(){ return request('/internal/sync-history',{method:'GET'}); },
      access:function(data){return workerMutation('/v1/access','POST',data);},
      districtCall:async function(key,action,data){
        const storage=deviceKey(key);
        const result=await workerMutation('/v1/access','POST',{key,action,code:data?.code,token:action==='logout'?localStorage.getItem(storage):undefined});
        if(action==='login')localStorage.setItem(storage,result.token);
        if(action==='logout')localStorage.removeItem(storage);
        return result;
      },
      supervisorCall:supervisorCall,
      hasSupervisorDevice:function(sheet){return !!localStorage.getItem(deviceKey(sheet));},
      mode:function(){ return workerReady() ? 'worker' : 'apps-script'; },
      listTeams:function(){ return workerReady() ? workerTeams() : legacy.listTeams(); },
      getPlaces:function(sheetName){ return workerReady() ? workerPlaces(sheetName) : legacy.getPlaces(sheetName); },
      getReportConfig:function(account){
        if(!workerReady()) return legacy.getReportConfig(account);
        return workerReportConfig(account);
      },
      saveReportConfig:function(account, items, requestId, baseVersion){
        if(!workerReady()) return legacy.saveReportConfig(account, items, requestId, baseVersion);
        return workerSaveReportConfig(account, items, requestId, baseVersion);
      },
      markVisited:async function(id, sheetName, requestId){
        if(supervisor(sheetName))return supervisorChange(sheetName,id,'visits',{},requestId);
        if(!workerReady()) return legacy.markVisited(id, sheetName, requestId);
        var result = await workerMutation('/v1/teams/' + encodeURIComponent(sheetName) + '/stores/' + encodeURIComponent(id) + '/visits', 'POST', {}, requestId);
        rememberVersion(sheetName, id, 'visit', result.visitVersion);
        return result;
      },
      resetVisits:async function(sheetName, requestId){
        if(supervisor(sheetName))return supervisorCall(sheetName,'reset',{},requestId);
        if(!workerReady()) return legacy.resetVisits(sheetName, requestId);
        var result = await workerMutation('/v1/teams/' + encodeURIComponent(sheetName) + '/visits/reset', 'POST', {}, requestId);
        acceptedStoreSequence[String(sheetName || '')] = ++storeReadSequence;
        return result;
      },
      saveNoted:async function(id, noted, sheetName, requestId){
        if(supervisor(sheetName))return supervisorChange(sheetName,id,'noted',{noted:noted},requestId);
        if(!workerReady()) return legacy.saveNoted(id, noted, sheetName, requestId);
        var baseVersion = getVersion(sheetName, id, 'noted');
        if(!baseVersion) throw new Error('Missing noted version; refresh this sheet before retrying');
        var result = await workerMutation('/v1/teams/' + encodeURIComponent(sheetName) + '/stores/' + encodeURIComponent(id) + '/noted', 'PUT', { noted:noted, baseVersion:baseVersion }, requestId);
        rememberVersion(sheetName, id, 'noted', result.version);
        return result;
      },
      updateRoute:async function(id, route, sheetName, requestId){
        if(supervisor(sheetName))return supervisorChange(sheetName,id,'route',{value:route},requestId);
        if(!workerReady()) return legacy.updateRoute(id, route, sheetName, requestId);
        var baseVersion = getVersion(sheetName, id, 'route');
        if(!baseVersion) throw new Error('Missing route version; refresh this sheet before retrying');
        var result = await workerMutation('/v1/teams/' + encodeURIComponent(sheetName) + '/stores/' + encodeURIComponent(id) + '/route', 'PATCH', { value:route, baseVersion:baseVersion }, requestId);
        rememberVersion(sheetName, id, 'route', result.version);
        return result;
      },
      updateLocation:async function(id, lat, lng, sheetName, requestId){
        if(supervisor(sheetName))return supervisorChange(sheetName,id,'location',{lat:lat,lng:lng},requestId);
        if(!workerReady()) return legacy.updateLocation(id, lat, lng, sheetName, requestId);
        var baseVersion = getVersion(sheetName, id, 'location');
        if(!baseVersion) throw new Error('Missing location version; refresh this sheet before retrying');
        var result = await workerMutation('/v1/teams/' + encodeURIComponent(sheetName) + '/stores/' + encodeURIComponent(id) + '/location', 'PATCH', { lat:lat, lng:lng, baseVersion:baseVersion }, requestId);
        rememberVersion(sheetName, id, 'location', result.version);
        return result;
      }
    };
  }

  root.PTBackendClient = { create:create };
})(window);
