/* CVS store context v1: UI-only, no store writes or network requests. */
(function(global){
  'use strict';
  const targets=Object.freeze({ghostshift:{scheme:'ghostshift',pkg:'com.phantom.ghostshift',label:'GhostShift'},keeper:{scheme:'imagekeeper',pkg:'com.branchphotovault',label:'Keeper'}});
  const accounts=new Set(['7-ELEVEN','CJ MORE',"LOTUS'S GO FRESH",'MINI BIG C','TOPS','TOPS DAILY','JIFFY','LAWSON']);
  const aliases={'CJ':'CJ MORE','LOTUS GO FRESH':"LOTUS'S GO FRESH",'BIGCMINI':'MINI BIG C'};
  const str=v=>String(v==null?'':v).trim();
  const validText=s=>s.length<=512&&!/[\x00-\x1f\x7f-\x9f\ufffd]/.test(s);
  function context(place,sheet){
    if(!place)return null;
    let account=str(place.account).toUpperCase();account=aliases[account]||account;
    let code=str(place.number),name=str(place.account_name);
    if(account==='7-ELEVEN'&&/^\d{1,5}$/.test(code))code=code.padStart(5,'0');
    if(!accounts.has(account)||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(code)||/^0+$/.test(code)||account==='7-ELEVEN'&&!/^\d{5}$/.test(code)||!validText(name))return null;
    return Object.freeze({id:str(place.id),sheet:str(sheet),account,branchCode:code,shopName:name});
  }
  function intent(app,ctx,source,id){
    if(!Object.prototype.hasOwnProperty.call(targets,app)||!ctx||!['phantom-cvs','sme-cvs'].includes(source)||!/^[A-Za-z0-9_-]{8,80}$/.test(id))return null;
    const t=targets[app];
    try{
      const q=[['v','1'],['source',source],['requestId',id],['account',ctx.account],['branchCode',ctx.branchCode],['shopName',ctx.shopName]].map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
      if(t.scheme.length+10+q.length>4096)return null;
      return 'intent://branch?'+q+'#Intent;scheme='+t.scheme+';package='+t.pkg+';end';
    }catch(e){return null;}
  }
  function direction(dx,dy){if(dy>=40&&dy>=Math.abs(dx))return 'cancel';return Math.abs(dx)>=40&&Math.abs(dx)>Math.abs(dy)?(dx<0?'ghostshift':'keeper'):null;}
  const camera='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="3"/><path d="m8 6 2-3h4l2 3"/><circle cx="12" cy="13" r="4"/></svg>';
  const images='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="3" width="15" height="15" rx="3"/><path d="M3 7v12a2 2 0 0 0 2 2h12M7 15l4-4 3 3 3-3 4 4"/><circle cx="11" cy="7" r="1"/></svg>';
  function create(options){
    let active=null,last=null,overlay=null;
    const suppressed=new Map();
    const notify=options.notify||(()=>{});
    const getSheet=options.getSheet,getPlaces=options.getPlaces;
    function unique(id){const hits=getPlaces().filter(p=>str(p.id)===str(id));return hits.length===1?hits[0]:null;}
    function fromNode(node,place){
      if(!node||!node.isConnected||!place||str(node.dataset.id)!==str(place.id)||str(node.dataset.appSheet)!==str(getSheet())||str(node.dataset.appAccount)!==str(place.account)||str(node.dataset.appNumber)!==str(place.number))return null;
      const c=context(place,getSheet());
      return c&&c.id&&c.sheet?c:null;
    }
    function reportIdentity(node,place){
      if(!node||!node.isConnected||!place||str(node.dataset.id)!==str(place.id)||str(node.dataset.appSheet)!==str(getSheet())||str(node.dataset.appAccount)!==str(place.account)||str(node.dataset.appNumber)!==str(place.number))return null;
      return {id:str(place.id),sheet:str(getSheet()),account:str(place.account),number:str(place.number),name:str(place.account_name)};
    }
    function freshReport(a){
      const p=unique(a.identity.id),now=reportIdentity(a.node,p);
      return now&&Object.keys(now).every(k=>now[k]===a.identity[k])?p:null;
    }
    function fresh(snapshot){
      if(!snapshot||snapshot.sheet!==str(getSheet()))return null;
      const c=context(unique(snapshot.id),getSheet());
      return c&&c.account===snapshot.account&&c.branchCode===snapshot.branchCode&&c.shopName===snapshot.shopName?c:null;
    }
    function launch(app,snapshot){
      const c=fresh(snapshot),t=targets[app];
      if(!c||!t){notify('ข้อมูลสาขาเปลี่ยนหรือไม่ถูกต้อง กรุณาเลือกใหม่');return false;}
      if(!(options.isAndroid||(()=>/Android/i.test(navigator.userAgent)))()){notify('เปิดแอปนี้จาก CVS บน Android');return false;}
      const key=JSON.stringify([app,c.sheet,c.id,c.account,c.branchCode]),now=Date.now();
      if(last&&last.key===key&&now-last.time<750)return false;
      let id;
      try{id=crypto.randomUUID?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');}catch(e){notify('ไม่สามารถสร้างรหัสคำขอ');return false;}
      const url=intent(app,c,options.source,id);
      if(!url){notify('ข้อมูลสาขาไม่รองรับ Deep Link');return false;}
      last={key,time:now};
      try{
        // Keep navigation in the original trusted click/pointerup handler; no await or timer.
        (options.navigate||(u=>{global.location.href=u;}))(url);
        return true;
      }catch(e){notify('เปิด '+t.label+' ไม่สำเร็จ');return false;}
    }
    function ensure(){
      if(overlay)return overlay;
      overlay=document.createElement('div');overlay.className='cvs-app-wheel';overlay.setAttribute('aria-hidden','true');
      overlay.innerHTML='<div class="cvs-wheel-disc"><div class="cvs-wheel-half cvs-wheel-ghost">'+camera+'<b>GhostShift</b><span>←</span></div><div class="cvs-wheel-half cvs-wheel-keeper">'+images+'<b>Keeper</b><span>→</span></div><div class="cvs-wheel-store"><strong></strong><small></small></div><div class="cvs-wheel-dead"></div><div class="cvs-wheel-knob"></div><div class="cvs-wheel-hint">↓ ยกเลิก</div></div>';
      document.body.appendChild(overlay);return overlay;
    }
    function display(a){
      const el=ensure(),disc=el.firstElementChild;
      const size=Math.min(220,Math.max(160,Math.min(innerWidth,innerHeight)-20)),radius=size/2;
      const x=Math.max(radius+6,Math.min(innerWidth-radius-6,a.x));
      const y=Math.max(radius+6,Math.min(innerHeight-radius-6,a.y));
      el.style.setProperty('--cvs-wheel-size',size+'px');el.style.left=x+'px';el.style.top=y+'px';
      disc.querySelector('strong').textContent=a.identity.account+' · '+a.identity.number;
      disc.querySelector('small').textContent=a.identity.name;
      el.dataset.selection='none';el.classList.add('show');a.shown=true;
      draw(0,0);
    }
    function draw(dx,dy){
      if(!overlay)return;
      const selected=direction(dx,dy),max=(overlay.offsetWidth||220)*.26,len=Math.hypot(dx,dy),k=len>max?max/len:1;
      overlay.dataset.selection=selected||'none';
      overlay.style.setProperty('--cvs-wheel-x',dx*k+'px');overlay.style.setProperty('--cvs-wheel-y',dy*k+'px');
      overlay.querySelector('.cvs-wheel-hint').textContent=selected==='cancel'?'ปล่อยเพื่อยกเลิก':selected?'ปล่อยเพื่อเปิด '+targets[selected].label:'↓ ยกเลิก';
    }
    function cancel(){
      const a=active;active=null;
      if(overlay){overlay.classList.remove('show');overlay.dataset.selection='none';}
      if(!a)return;
      // Suppress the compatibility click even when the gesture is cancelled.
      suppressed.set(a.id,{button:a.button,time:Date.now()});
      if(a.button.hasPointerCapture&&a.button.hasPointerCapture(a.id))try{a.button.releasePointerCapture(a.id);}catch(e){}
      a.restore.forEach(h=>{try{h.enable();}catch(e){}});
    }
    function start(ev,node,button,place){
      if(active){cancel();return false;}
      if(ev.button!==0||ev.isPrimary===false)return false;
      const identity=reportIdentity(node,place);
      if(!identity)return false;
      const a={id:ev.pointerId,node,button,identity,ctx:fromNode(node,place),x:ev.clientX,y:ev.clientY,maxTravel:0,shown:false,restore:[]};active=a;
      try{button.setPointerCapture(ev.pointerId);}catch(e){cancel();return false;}
      const map=options.getMap&&options.getMap();
      for(const h of [map&&map.dragging,map&&map.touchZoom]){
        if(h&&h.enabled&&h.enabled()){h.disable();a.restore.push(h);}
      }
      display(a);
      return true;
    }
    function move(ev){
      const a=active;if(!a||ev.pointerId!==a.id)return;
      if(!freshReport(a)||!a.button.isConnected){cancel();return;}
      const dx=ev.clientX-a.x,dy=ev.clientY-a.y;
      a.maxTravel=Math.max(a.maxTravel,Math.hypot(dx,dy));
      draw(dx,dy);
      if(ev.cancelable)ev.preventDefault();ev.stopPropagation();
    }
    function end(ev){
      const a=active;if(!a||ev.pointerId!==a.id)return;
      const dx=ev.clientX-a.x,dy=ev.clientY-a.y;
      a.maxTravel=Math.max(a.maxTravel,Math.hypot(dx,dy));
      const p=a.button.isConnected?freshReport(a):null;
      const d=direction(dx,dy);
      if(ev.cancelable)ev.preventDefault();ev.stopPropagation();
      cancel();
      if(!p)return;
      if(d==='ghostshift'||d==='keeper')launch(d,a.ctx);
      else if(a.maxTravel<=12 && typeof options.report==='function')options.report(p);
      // All other movement, including down, up, short drag and return-to-center, cancels.
    }
    // Keep suppression across cancellation and a second finger; clear only on a new
    // primary press with the same pointer ID. Keyboard/assistive clicks remain native.
    document.addEventListener('pointerdown',ev=>{
      for(const [id,entry] of suppressed)if(Date.now()-entry.time>2000)suppressed.delete(id);
      if(active&&ev.pointerId!==active.id){cancel();return;}
      if(ev.isPrimary!==false)suppressed.delete(ev.pointerId);
    },true);
    document.addEventListener('pointermove',move,true);
    document.addEventListener('pointerup',end,true);
    document.addEventListener('pointercancel',ev=>{if(active&&ev.pointerId===active.id)cancel();},true);
    document.addEventListener('lostpointercapture',ev=>{if(active&&ev.pointerId===active.id)cancel();},true);
    document.addEventListener('touchcancel',cancel,true);
    document.addEventListener('touchend',()=>{if(active)cancel();},true);
    document.addEventListener('click',ev=>{
      if(ev.detail===0)return;
      const target=ev.target&&ev.target.closest&&ev.target.closest('.map-report');
      if(!target)return;
      const entry=suppressed.get(ev.pointerId);
      const match=entry&&entry.button===target&&Date.now()-entry.time<2000 ||
        [...suppressed.values()].some(v=>v.button===target&&Date.now()-v.time<2000);
      if(match){ev.preventDefault();ev.stopImmediatePropagation();}
    },true);
    document.addEventListener('keydown',ev=>{if(ev.key==='Escape')cancel();},true);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
    global.addEventListener('blur',cancel);global.addEventListener('resize',cancel);global.addEventListener('pagehide',cancel);
    return {start,cancel,launchFromNode:(app,node,place)=>launch(app,fromNode(node,place))};
  }
  global.CVSStoreApps=Object.freeze({create,context,intent,direction});
})(window);
