import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const current=readFileSync(resolve(root,'index.html'),'utf8');
const before=process.env.MAP_LAYOUT_BASELINE ? execFileSync('git',['show',process.env.MAP_LAYOUT_BASELINE+':index.html'],{cwd:root,encoding:'utf8'}) : null;
const part=(html,a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a))+b.length);
const fixture=(html,compact,map)=>`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>.leaflet-popup-content-wrapper{padding:1px;border-radius:12px}.leaflet-popup-content{line-height:1.3;font-size:13px}.leaflet-popup-content-wrapper{text-align:left}.leaflet-popup{position:absolute}</style>
${part(html,'<style>','</style>')}
<body class="${map?'map-open':''}">${part(html,'<header>','</header>')}${part(html,'<main>','</main>')}${part(html,'<nav class="bottom-tabs"','</nav>')}
<div class="leaflet-popup ${compact?'cvs-store-popup':''}" style="position:fixed;left:12px;top:250px"><div class="leaflet-popup-content-wrapper"><div class="leaflet-popup-content"><div class="map-popup-body"><div class="map-store-title"><span class="map-store-name">7-ELEVEN test store long title</span><button class="map-copy-store">⧉</button></div><div style="font-size:12px;margin-top:4px">ล่าสุด: 2026-12-07</div><div class="map-actions"><button class="map-link map-nav">นำทาง</button><button class="map-link map-report">Report</button><button class="map-link map-done">เข้าแล้ว</button></div><div class="map-edit-actions"><button class="map-link map-edit">ปรับ Route</button><button class="map-link map-edit">ปรับ Location</button></div></div></div></div></div>
<script>document.getElementById('pageList').classList.toggle('active',${!map});document.getElementById('pageMap').classList.toggle('active',${map});document.getElementById('badgeText').textContent='เหลือ 72/196';document.getElementById('sheetLabel').textContent='CVSE 20';document.documentElement.style.setProperty('--hdrH',document.querySelector('header').offsetHeight+'px');document.documentElement.style.setProperty('--tabsH',document.querySelector('.bottom-tabs').offsetHeight+'px');</script>`;
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage();
 const measure=async(html,compact,map)=>{
  await page.setContent(fixture(html,compact,map));
  return page.evaluate(()=>{
   const rect=s=>document.querySelector(s).getBoundingClientRect();
   const header=rect('header'),search=rect('.searchrow'),popup=rect('.leaflet-popup-content-wrapper'),tabs=rect('.bottom-tabs'),main=rect('main'),mapRect=rect('#map');
   return {header:header.height,rows:[...document.querySelectorAll('header > .hdr')].map(x=>{const r=x.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height}}),controls:[...document.querySelectorAll('header .menu-btn,header .btn-map,header .badge,header .sheetbtn,header .search,header .tstats')].map(x=>{const r=x.getBoundingClientRect(),parent=x.closest('.hdr').getBoundingClientRect();return {height:r.height,top:r.top,bottom:r.bottom,rowTop:parent.top,rowBottom:parent.bottom}}),gap:header.bottom-search.bottom,padding:parseFloat(getComputedStyle(document.querySelector('header')).paddingBottom),popupWidth:popup.width,popupHeight:popup.height,mapHeight:mapRect.height,mainBottom:main.bottom,tabsTop:tabs.top,buttons:[...document.querySelectorAll('.map-popup-body button')].map(x=>({text:x.textContent,width:x.clientWidth,scroll:x.scrollWidth,height:x.getBoundingClientRect().height})),overflow:document.documentElement.scrollWidth>innerWidth,wide:[...document.querySelectorAll("header,header *")].filter(x=>x.getBoundingClientRect().right>innerWidth).map(x=>[x.id,x.className,x.getBoundingClientRect().right])};
  });
 };
 for(const [width,height] of [[320,640],[360,800],[390,844],[430,932],[720,960],[1280,800]]){
  await page.setViewportSize({width,height});
  const old=before?await measure(before,false,true):null,now=await measure(current,true,true);
  assert.ok(Math.abs(now.gap-now.padding)<1.5,JSON.stringify({width,height,now}));
  assert.ok(now.popupWidth<=234 && now.popupHeight<=170,JSON.stringify(now));
  if(old) assert.ok(now.popupWidth<old.popupWidth && now.popupHeight<old.popupHeight,JSON.stringify({old,now}));
  if(width<=720){assert.ok(Math.abs(now.header-height*.25)<1.5,JSON.stringify(now));assert.ok(now.controls.every(c=>c.top>=c.rowTop-1&&c.bottom<=c.rowBottom+1),JSON.stringify(now));assert.ok(now.rows.every(r=>r.height>0));}
  assert.ok(Math.abs(now.mainBottom-now.tabsTop)<2,JSON.stringify({width,height,now}));
  assert.ok(now.buttons.every(b=>b.scroll<=b.width+1 && b.height>=30),JSON.stringify(now.buttons));
  assert.equal(now.overflow,false,JSON.stringify(now));
  const newList=await measure(current,true,false);
  if(before){const oldList=await measure(before,false,false);assert.equal(oldList.header,newList.header);}
  console.log(width+'x'+height+': header '+now.header.toFixed(0)+'px, gap '+now.gap.toFixed(0)+'px, popup '+now.popupWidth.toFixed(0)+'x'+now.popupHeight.toFixed(0)+'px, map '+now.mapHeight.toFixed(0)+'px');
 }
 console.log('Map layout regression PASS (6 viewports; list header unchanged)');
}finally{await browser.close();}
