/* CVS appearance. Presentation only; report values and outgoing text are untouched. */
(function(){
 'use strict';
 const KEY='PT_CVS_APPEARANCE_V1';
 const STYLE_KEY='PT_CVS_STYLE_V1';
 const styles=['native','glass','classic'];
 let style='native';
 try{const value=localStorage.getItem(STYLE_KEY);if(styles.includes(value))style=value;}catch(_){}
 const root=document.documentElement;
 const media=window.matchMedia('(prefers-color-scheme: dark)');
 const modes=['system','light','dark'];
 let mode='system';
 try{const value=localStorage.getItem(KEY);if(modes.includes(value))mode=value;}catch(_){}
 function apply(){
  root.dataset.cvsTheme=mode==='system'?(media.matches?'dark':'light'):mode;
  root.dataset.cvsPreference=mode;
  root.dataset.cvsStyle=style;
  document.querySelectorAll('[data-cvs-style-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.cvsStyleChoice===style)));
  const themeMeta=document.querySelector('meta[name="theme-color"]');
  if(themeMeta)themeMeta.content=style==='classic'?(root.dataset.cvsTheme==='dark'?'#246a59':'#92dccc'):style==='native'?(root.dataset.cvsTheme==='dark'?'#245b4f':'#acdcca'):(root.dataset.cvsTheme==='dark'?'#203c37':'#dcece6');
  document.querySelectorAll('[data-cvs-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.cvsMode===mode)));
 }
 function setMode(value){
  if(!modes.includes(value))return;
  mode=value;
  try{localStorage.setItem(KEY,mode);}catch(_){}
  apply();
 }
 function setStyle(value){
  if(!styles.includes(value))return;
  style=value;
  try{localStorage.setItem(STYLE_KEY,style);}catch(_){}
  apply();
 }
 apply();
 if(media.addEventListener)media.addEventListener('change',()=>{if(mode==='system')apply();});
 else if(media.addListener)media.addListener(()=>{if(mode==='system')apply();});
 window.addEventListener('storage',e=>{
  if(e.key===STYLE_KEY||e.key===null)style=styles.includes(e.newValue)?e.newValue:'native';
  else if(e.key!==KEY)return;
  if(e.key===KEY||e.key===null)mode=modes.includes(e.newValue)?e.newValue:'system';
  apply();
 });
 window.CVSAppearance={setMode,getMode:()=>mode,setStyle,getStyle:()=>style};
 // Small local vector set, consistent 24px viewBox and stroke; no icon CDN.
 const paths={
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 pin:'<path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
 refresh:'<path d="M20 7v5h-5M4 17v-5h5M6 8a7 7 0 0 1 12-2l2 6M4 12l2 6a7 7 0 0 0 12-2"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="m10 3-.5 2.5-2 .9-2.2-1.1-2 3.4 1.8 1.8v2.9l-1.8 1.8 2 3.4 2.2-1.1 2 .9L10 21h4l.5-2.6 2-.9 2.2 1.1 2-3.4-1.8-1.8v-2.9l1.8-1.8-2-3.4-2.2 1.1-2-.9L14 3Z"/>',
 folder:'<path d="M3 7h7l2 2h9v10H3z"/>',
 route:'<circle cx="6" cy="6" r="2"/><circle cx="18" cy="18" r="2"/><path d="M8 6h8a4 4 0 0 1 0 8H8a2 2 0 0 0 0 4h8"/>',
 sort:'<path d="M7 4v16m-4-4 4 4 4-4M17 20V4m-4 4 4-4 4 4"/>',
 file:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6"/>',
 history:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5M12 7v5l3 2"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/>',
 check:'<path d="m5 12 4 4L19 6"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
 warning:'<path d="M12 3 2 20h20L12 3Zm0 6v5m0 3h.01"/>',
 camera:'<rect x="3" y="6" width="18" height="14" rx="2"/><path d="m8 6 2-3h4l2 3"/><circle cx="12" cy="13" r="3"/>',
 copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
 trash:'<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>',
 star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-3-5.5 3 1-6.2L3 9.6l6.2-.9Z"/>',
 ban:'<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
 promo:'<path d="M3 8h6l11-5v16l-11-5H3zM6 14l2 6h4l-2-6"/>',
 navigation:'<path d="m3 11 18-8-8 18-2-8-8-2Z"/>',
 list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
 map:'<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16"/>',
 store:'<path d="M4 10v11h16V10M3 10l2-6h14l2 6M3 10c0 3 4 3 4 0 0 3 5 3 5 0 0 3 5 3 5 0 0 3 4 3 4 0M9 21v-6h6v6"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
 moon:'<path d="M20 15a8 8 0 0 1-11-11 9 9 0 1 0 11 11Z"/>',
 system:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
 chevron:'<path d="m6 9 6 6 6-6"/>',
 more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
 grip:'<path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/>',
 tools:'<path d="M3 8h18v12H3zM8 8V4h8v4M3 13h18"/>',
 layers:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>'
 };
 function svg(name){
  const el=document.createElementNS('http://www.w3.org/2000/svg','svg');
  el.setAttribute('viewBox','0 0 24 24');el.setAttribute('class','cvs-icon');el.setAttribute('aria-hidden','true');el.dataset.icon=name;
  el.innerHTML=paths[name]||paths.file;return el;
 }
 const fixed={
  '#btnMenu':'menu','#btnResetAll':'trash','#btnRefresh':'refresh','#tabList':'list','#tabMap':'map',
  '.a-nav':'navigation','.a-report':'file','.a-done':'check','.item .name':'store',
  '.map-nav':'navigation','.map-report':'file','.map-done':'check','.map-edit-route':'route','.map-edit-location':'pin','.map-copy-store':'copy',
  '#gpsPill':'pin'
 };
 const iconOnly=new Set(['#btnMenu','#btnResetAll','#btnRefresh','.map-copy-store']);
 const generic='header .title,header .sheetbtn,header .sheetsearch,header .search,.sb-title,.sb-ico,.rep-title,.set-title,.map-popup-body > div[style],.leaflet-popup-content,.item .sub,.center > div,.toast,.sheetitem > span,.label,.skuLegend,.mini,.badge,.pill,.histActions button,#btnResetForm,#btnHistorySummary,#btnSummary,.summaryTopicLabel,.fabSymbol,.dragHandle,.itemTitle,.reorderLabel,.status,.camToggleKnob,#camToggleKnob';
 const glyphs=new Map(Object.entries({'📍':'pin','🔎':'search','🔍':'search','🗂':'folder','🛣':'route','🧾':'file','🧰':'tools','⚙':'settings','📷':'camera','📸':'camera','🗓':'calendar','📅':'calendar','✅':'check','✔':'check','✓':'check','❌':'close','⛔':'ban','⚠':'warning','❗':'warning','⭐':'star','🪧':'promo','📋':'copy','🗑':'trash','♻':'refresh','⏳':'clock','☀':'sun','🎉':'check','🚫':'ban','↕':'sort','▾':'chevron','⋮':'more','☰':'menu','⟳':'refresh','⧉':'copy','≡':'grip'}));
 const glyphPattern=new RegExp([...glyphs.keys()].map(x=>x.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&')).join('|')+'(?:\\uFE0F)?','gu');
 function renderGlyphs(el){
  for(const node of [...el.childNodes]){
   if(node.nodeType!==3)continue;
   const text=node.nodeValue;
   // Report markers are part of the visual vocabulary of the copied report.
   // Preserve the actual emoji rather than replacing them with UI-only SVGs.
   const report=root.dataset.cvsView==='report';
   const matches=[...text.matchAll(glyphPattern)].filter(m=>!report||!['⭐','❌','✅','✔'].includes(m[0].replace(/\uFE0F/g,'')));
   if(!matches.length)continue;
   const frag=document.createDocumentFragment();let start=0;
   for(const m of matches){frag.append(text.slice(start,m.index),svg(glyphs.get(m[0].replace(/\uFE0F/g,''))));start=m.index+m[0].length;}
   frag.append(text.slice(start));node.replaceWith(frag);
  }
 }
 function addFixed(el,sel,name){
  const old=Array.from(el.children).find(x=>x.classList.contains('cvs-icon'));
  if(old)return;
  if(iconOnly.has(sel)){el.replaceChildren(svg(name));return;}
  el.prepend(svg(name),document.createTextNode(' '));
 }
 function renderStats(el){
  if(el.querySelector('.cvs-stat'))return;
  const raw=el.textContent.split('|').map(t=>t.trim());
  if(raw.length!==3)return;
  const entries=raw.map((s,i)=>{
   const item=document.createElement('span');item.className='cvs-stat';item.dataset.stat=['total','remaining','visited'][i];
   const match=s.match(/^(.*?)\s+([^\s]+)$/);
   const label=document.createElement('small');label.textContent=match?match[1]:s;
   const value=document.createElement('b');value.textContent=match?match[2]:'—';item.append(label,value);return item;
  });
  // Display the existing route-scoped totals, not a second visit calculation.
  const counts=entries.map(e=>e.querySelector('b').textContent);
  const valid=counts.every(v=>/^\d+$/.test(v));
  const total=valid?Number(counts[0]):0;
  const visited=valid?Number(counts[2]):0;
  const percent=total>0?Math.max(0,Math.min(100,visited/total*100)):0;
  const progress=document.createElement('span');progress.className='cvs-visit-progress';
  const track=document.createElement('span');track.className='cvs-progress-track';
  track.setAttribute('role','progressbar');
  track.setAttribute('aria-label','ความคืบหน้าการเข้าร้าน');
  track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');
  if(valid){
   track.setAttribute('aria-valuenow',String(Math.round(percent)));
   track.setAttribute('aria-valuetext',counts[2]+' / '+counts[0]+' ร้าน');
  }else track.setAttribute('aria-valuetext','ยังไม่มีข้อมูล');
  const fill=document.createElement('span');fill.className='cvs-progress-fill';
  fill.style.width=percent+'%';track.append(fill);
  const caption=document.createElement('span');caption.className='cvs-progress-percent';
  caption.textContent=valid?Math.round(percent)+'%':'—';
  progress.append(track,caption);
  el.replaceChildren(entries[0],entries[2],entries[1],progress);
 }
 function render(scope){
  if(!scope||scope.nodeType!==1)return;
  const select=(sel)=>[...(scope.matches(sel)?[scope]:[]),...scope.querySelectorAll(sel)];
  for(const el of select('#titleStats'))renderStats(el);
  for(const [sel,name] of Object.entries(fixed))for(const el of select(sel))addFixed(el,sel,name);
  for(const el of select(generic))renderGlyphs(el);
  for(const el of select('select.skuFlag option[value="focus"]'))if(el.textContent!=='⭐')el.textContent='⭐';
  for(const el of select('#defaultFlag option[value="focus"]'))if(el.textContent!=='★')el.textContent='★';
  for(const el of select('select.skuFlag option[value="skip"]'))if(el.textContent!=='❌')el.textContent='❌';
  for(const el of select('#defaultFlag option[value="skip"]'))if(el.textContent!=='×')el.textContent='×';
 }
 function initMapFab(){
  const toggle=document.getElementById('mapFabToggle');
  const actions=document.getElementById('mapFabActions');
  if(!toggle||!actions)return;
  const stack=toggle.closest('.map-fab-stack');
  let expanded=false;
  function setExpanded(next,restoreFocus=false){
   expanded=!!next;
   if(!expanded&&(restoreFocus||actions.contains(document.activeElement)))toggle.focus({preventScroll:true});
   stack.classList.toggle('is-expanded',expanded);
   toggle.setAttribute('aria-expanded',String(expanded));
   toggle.setAttribute('aria-label',expanded?'ย่อเครื่องมือแผนที่':'ขยายเครื่องมือแผนที่');
   actions.inert=!expanded;
   actions.setAttribute('aria-hidden',String(!expanded));
   // Fallback for browsers that do not implement inert.
   actions.querySelectorAll('button').forEach(b=>{b.tabIndex=expanded?0:-1;});
  }
  toggle.addEventListener('click',()=>setExpanded(!expanded));
  document.addEventListener('pointerdown',e=>{if(expanded&&!stack.contains(e.target)&&!e.target.closest('#historyOverlay.show'))setExpanded(false);});
  document.addEventListener('keydown',e=>{
   if(expanded&&e.key==='Escape'&&!document.querySelector('#historyOverlay.show')){e.preventDefault();setExpanded(false,true);}
  });
  new MutationObserver(()=>{
   if(expanded&&!document.body.classList.contains('map-open'))setExpanded(false);
  }).observe(document.body,{attributes:true,attributeFilter:['class']});
  setExpanded(false);
 }
 function init(){
  initMapFab();
  document.querySelectorAll('[data-cvs-style-choice]').forEach(b=>b.addEventListener('click',()=>setStyle(b.dataset.cvsStyleChoice)));
  // Only geometry is remeasured; never reload data or touch report state.
  if(root.dataset.cvsView==='main'&&typeof ResizeObserver==='function'){
   let previous='';
   const observer=new ResizeObserver(()=>{
    const header=document.querySelector('header'),tabs=document.querySelector('.bottom-tabs');
    if(!header||!tabs)return;
    const size=header.offsetHeight+':'+tabs.offsetHeight;
    if(previous===size)return;
    previous=size;
    window.dispatchEvent(new Event('resize'));
   });
   for(const el of document.querySelectorAll('body > header,.bottom-tabs'))observer.observe(el);
  }
  document.querySelectorAll('[data-cvs-mode]').forEach(b=>{
   if(!b.querySelector('.cvs-icon'))b.prepend(svg(b.dataset.cvsMode==='system'?'system':b.dataset.cvsMode==='light'?'sun':'moon'));
   b.addEventListener('click',()=>setMode(b.dataset.cvsMode));
  });
  apply();render(document.body);
  const selectors=Object.keys(fixed).join(',')+','+generic+',#titleStats,select.skuFlag,#defaultFlag';
  const observer=new MutationObserver(records=>{
   const scopes=new Set();
   for(const r of records){
    const target=r.target.nodeType===1?r.target:r.target.parentElement;
    if(target&&target.matches(selectors))scopes.add(target);
    if(r.addedNodes.length>4 && target)scopes.add(target);else for(const node of r.addedNodes)if(node.nodeType===1&&node.tagName.toLowerCase()!=='svg')scopes.add(node);
   }
   for(const el of scopes)if(el.isConnected)render(el);
  });
  observer.observe(document.body,{childList:true,subtree:true,characterData:true});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
