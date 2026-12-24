import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const html=readFileSync(resolve(root,'index.html'),'utf8');
const css=readFileSync(resolve(root,'Tools/cvs-appearance.css'),'utf8');
const js=readFileSync(resolve(root,'Tools/cvs-appearance.js'),'utf8');
const rule=/\/\* Marker popup: distinguish the enabled visit action from its surface\.[\s\S]*?\n\}/;
assert.equal((css.match(new RegExp(rule.source,'g'))||[]).length,1);
const old=css.replace(rule,'');
const inline=html.match(/<style>([\s\S]*?)<\/style>/)[1];
const start=html.indexOf('      var navHtml =');
const fragment=html.slice(start,html.indexOf('      var id=String(p.id);',start));
function popup(visited){
 const ctx={CURRENT_SHEET:'TEST-A',p:{id:'fixture',account:'7-ELEVEN',number:'00497',name:'7-ELEVEN สาขาตัวอย่าง',visited,lastVisitedDate:'2026-12-06'},link:true,hasActiveRouteFor_:()=>false,escapeHtml:String,formatLastVisited:String,window:{}};
 ctx.readMarkerState=p=>({kind:p.visited?"visited":"unvisited"});vm.createContext(ctx);vm.runInContext(html.slice(html.indexOf('  function isSupStore_('),html.indexOf('  function renderList(){'))+fragment,ctx);
 return '<div class="leaflet-popup cvs-store-popup"><div class="leaflet-popup-content-wrapper"><div class="leaflet-popup-content">'+ctx.popup+'</div></div></div>';
}
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 for(const width of [320,390,430]){
  await page.setViewportSize({width,height:844});
  for(const style of ['native','glass','classic'])for(const theme of ['light','dark']){
   const results=[];
   for(const sheet of [old,css]){
    await page.setContent('<!doctype html><html lang="th" data-cvs-view="main"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>.leaflet-popup-content-wrapper{padding:1px;border-radius:12px;text-align:left}.leaflet-popup-content{font:13px/1.3 "Helvetica Neue",Arial,sans-serif}</style><style>'+inline+'</style><style>'+sheet+'</style><style>body{display:grid;justify-content:center;gap:20px;padding:20px}.leaflet-popup{position:relative;width:max-content}</style><body>'+popup(false)+popup(true)+'<button class="a-btn a-done" type="button">ไปแล้ว</button><button class="map-link map-done" type="button">outside popup</button><div id="list"><div class="item"><button class="a-btn a-done">Visit</button></div><div class="item is-visited"><button class="a-btn a-done" disabled>Visit</button></div></div></body></html>');
    await page.addScriptTag({content:js});
    await page.evaluate(([s,t])=>{CVSAppearance.setStyle(s);CVSAppearance.setMode(t);},[style,theme]);
    await page.waitForTimeout(30);
    results.push(await page.evaluate(()=>{
      const buttons=[...document.querySelectorAll('.map-popup-body button,body > button')];
      const measure=b=>{const c=getComputedStyle(b),r=b.getBoundingClientRect();return {text:b.textContent,disabled:b.disabled,bg:c.backgroundColor,fg:c.color,opacity:c.opacity,pointer:c.pointerEvents,border:c.borderColor,width:r.width,height:r.height,scroll:b.scrollWidth,client:b.clientWidth};};
      const colors=getComputedStyle(document.documentElement);
      const rgb=v=>{const el=document.createElement('span');el.style.color=v;document.body.append(el);const c=getComputedStyle(el).color;el.remove();return c;};
      return {list:measure(document.querySelector('#list .a-done')),rows:[...document.querySelectorAll('#list .item')].map(n=>getComputedStyle(n).backgroundColor),buttons:buttons.map(measure),accent:rgb(colors.getPropertyValue('--cvs-accent')),onAccent:rgb(colors.getPropertyValue('--cvs-on-accent')),surface:getComputedStyle(document.querySelector('.leaflet-popup-content-wrapper')).backgroundColor};
    }));
   }
   const a=results[0],b=results[1];
   assert.equal(b.list.bg,b.accent);assert.equal(b.list.fg,b.onAccent);assert.notEqual(b.rows[0],b.rows[1]);
   const enabled=b.buttons.findIndex(x=>x.text.includes('ไปแล้ว')&&!x.disabled),disabled=b.buttons.findIndex(x=>x.text.includes('ไปแล้ว')&&x.disabled); // copy, nav, report, done, edit-route, edit-location
   for(let i=0;i<b.buttons.length;i++){
    if(i!==enabled)assert.deepEqual(b.buttons[i],a.buttons[i],JSON.stringify({width,style,theme,i}));
    else{
     for(const k of ['width','height','text','disabled','opacity','pointer','scroll','client'])assert.equal(b.buttons[i][k],a.buttons[i][k],JSON.stringify({width,style,theme,k}));
     assert.equal(b.buttons[i].bg,b.accent);
     assert.equal(b.buttons[i].fg,b.onAccent);
     assert.notEqual(b.buttons[i].bg,b.surface);
     assert.equal(b.buttons[i].disabled,false);
    }
   }
   assert.equal(b.buttons[disabled].disabled,true);
   assert.equal(b.buttons[disabled].pointer,'none');
   assert.equal(b.buttons[disabled].opacity,'0.6');
   assert.ok(b.buttons[enabled].scroll<=b.buttons[enabled].client+1);
   console.log(width+' '+style+' '+theme+': active '+b.buttons[enabled].bg+'; disabled unchanged; other actions unchanged');
  }
 }
 console.log('Marker visit button regression PASS (18 viewport/style/theme combinations; both visit states; isolated CSS)');
}finally{await browser.close();}
