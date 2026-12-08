// Display policy only. Never changes visited, cache data, counters or APIs.
(function(root){
 "use strict";
 const KEY="PT_CVS_VISIT_MARKER_V1";
 const colors={yellow:"#eab308",orange:"#f97316",violet:"#a78bfa"};
 function normalize(value){
  const v=value||{},days=Number(v.warningDays);
  return {warningDays:[0,1,2].includes(days)?days:1,color:Object.hasOwn(colors,v.color)?v.color:"yellow"};
 }
 function read(){try{return normalize(JSON.parse(root.localStorage.getItem(KEY)||"null"));}catch(_){return normalize(null);}}
 function write(value){const v=normalize(value);try{root.localStorage.setItem(KEY,JSON.stringify(v));}catch(_){}return v;}
 function dateNumber(value){
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const ms=Date.parse(value+"T00:00:00Z");
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value?ms/86400000:null;
 }
 function today(now){
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Bangkok",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return p.year+"-"+p.month+"-"+p.day;
 }
 function policyDays(place){
  const n=Number(place&&place.visitExpiryDays);
  return Number.isInteger(n)&&n>=1&&n<=30?n:0;
 }
 // Both the single-row API and render-local reader use the same policy.
 function markerStateWithContext(place,prefs,day,lastDay){
  if(!place||!place.visited)return {kind:"unvisited"};
  const limit=policyDays(place);
  if(!limit||prefs.warningDays===0)return {kind:"visited"};
  const last=lastDay(place.lastVisitedDate);
  if(last===null)return {kind:"visited"};
  const age=day()-last;
  const lead=Math.min(prefs.warningDays,Math.max(0,limit-1));
  if(age<1 || (age<limit && age<limit-lead))return {kind:"visited"};
  return {kind:"warning",color:colors[prefs.color],overdue:age>=limit};
 }
 function markerState(place,now=new Date(),settings=read()){
  return markerStateWithContext(place,normalize(settings),()=>dateNumber(today(now)),dateNumber);
 }
 // Short-lived, render-local snapshot only. No data is cached across renders.
 // Fresh settings and Bangkok date are used next render, even across midnight.
 function createMarkerStateReader(now=new Date(),settings=read()){
  const prefs=normalize(settings), dates=new Map();
  let day;
  const getDay=()=>{if(day===undefined)day=dateNumber(today(now));return day;};
  const getLast=value=>{
   if(typeof value!=="string")return null;
   if(!dates.has(value))dates.set(value,dateNumber(value));
   return dates.get(value);
  };
  return place=>markerStateWithContext(place,prefs,getDay,getLast);
 }
 function pinSvg(color){
  if(!Object.values(colors).includes(color))color=colors.yellow;
  const path="M12.5 1C6 1 1 6.2 1 13.1C1 22 9.1 35.8 12.5 40C15.9 35.8 24 22 24 13.1C24 6.2 19 1 12.5 1Z";
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 41"><defs><clipPath id="p"><path d="'+path+'"/></clipPath></defs><path d="'+path+'" fill="#8c9298" stroke="#60666c" stroke-width="1"/><path d="M-4 22L28 5L29 15L-3 32Z" fill="'+color+'" clip-path="url(#p)"/><path d="'+path+'" fill="none" stroke="#60666c" stroke-width="1"/><circle cx="12.5" cy="12.6" r="4.5" fill="#fff"/></svg>';
 }
 function icon(L,color){
  return L.icon({iconUrl:"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(pinSvg(color)),iconSize:[25,41],iconAnchor:[12,41],popupAnchor:[1,-34],tooltipAnchor:[16,-28],className:"marker-visit-warning"});
 }
 function loadControls(places){
  const card=document.getElementById("visitMarkerSettings");
  if(!card)return;
  const days=Array.isArray(places)?places.reduce((n,p)=>Math.max(n,policyDays(p)),0):0;
  card.hidden=!days;
  if(!days)return;
  const prefs=read();
  document.getElementById("visitWarningDays").value=String(prefs.warningDays);
  document.getElementById("visitWarningColor").value=prefs.color;
  document.getElementById("visitExpiryPolicyText").textContent="ระบบรีเซ็ตข้อมูลจริงหลังผ่าน "+days+" วัน (เวลาไทย) ตามรอบ Sync";
  document.getElementById("visitWarningPreview").src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(pinSvg(colors[prefs.color]));
 }
 function saveControls(){
  const card=document.getElementById("visitMarkerSettings");
  if(!card||card.hidden)return;
  write({warningDays:document.getElementById("visitWarningDays").value,color:document.getElementById("visitWarningColor").value});
 }
 function bindControls(){
  const color=document.getElementById("visitWarningColor");
  if(color)color.addEventListener("change",()=>{
   document.getElementById("visitWarningPreview").src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(pinSvg(colors[color.value]));
  });
 }
 if(root.document)document.addEventListener("DOMContentLoaded",bindControls);
 root.CVSVisitExpiryUI={normalize,read,write,markerState,createMarkerStateReader,pinSvg,icon,loadControls,saveControls};
})(typeof window!=="undefined"?window:globalThis);
