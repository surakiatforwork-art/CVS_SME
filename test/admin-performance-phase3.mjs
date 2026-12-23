import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const origin='http://localhost:8493';
const clone=x=>JSON.parse(JSON.stringify(x));
const seed=(account)=>[
 {account,kind:'sku',id:'sku1',sort:1,active:true,data:{label:'SKU 1',pk:3,barcode:'1234567890123',family:'SME',category:'📍สินค้าโฟม SMOOTHE',formSort:1}},
 {account,kind:'summary',id:'sum1',sort:1,active:true,data:{label:'Summary 1'}},
 {account,kind:'summary',id:'sum2',sort:2,active:true,data:{label:'Summary 2'}},
 {account,kind:'promotion',id:'promo1',sort:1,active:true,data:{label:'Promo 1'}}
];
let db=new Map(['7-ELEVEN','CJ MORE','LAWSON'].map(a=>[a,{ok:true,account:a,version:'v-'+a,items:seed(a)}]));
db.set('LAWSON',{ok:true,account:'LAWSON',version:'v-LAWSON',items:[{account:'LAWSON',kind:'promotion',id:'last',sort:1,active:true,data:{label:'Last promo'}}]});
let accessLocked=false;
const receipts=new Map(),puts=[],gets=[];let version=0,hold=null,release=null,loseReply=false,failRead=false,conflict=false,failLoad=false;
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:390,height:844}});
let errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('dialog',d=>d.accept());
const fill=(r,body,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
await page.route('**/*',async r=>{
 const req=r.request(),url=new URL(req.url());
 if(url.origin!==origin)return r.abort();
 if(url.pathname==='/mock/v1/access'){
   const {action,key,code}=req.postDataJSON();
   if(action==='password'){assert.equal(key,'T1');assert.equal(code,'fixture-code');accessLocked=true;}
   return fill(r,{ok:true,items:[{id:'T1',name:'District 1',locked:accessLocked,configured:accessLocked},{id:'sup@40',name:'Sup',locked:true,configured:true}]});
 }
 if(url.pathname==='/Tools/worker-auth.js')return r.fulfill({contentType:'text/javascript',body:'window.PTWorkerAuth={workerUrl:location.origin+"/mock",getAuthorization:()=>Promise.resolve("Fixture"),clearSession:()=>{}}'});
 if(url.pathname==='/mock/internal/sync-history')return fill(r,{ok:true,runs:[],conflicts:[]});
 const m=url.pathname.match(/^\/mock\/v1\/report-config\/(.+)$/);
 if(m){
  const a=decodeURIComponent(m[1]);
  if(req.method()==='GET'){
   gets.push(a);
   if(failRead||failLoad){failRead=false;return fill(r,{ok:false,error:'fixture read failure'},503)}
   return fill(r,db.get(a)||{ok:true,account:a,version:'',items:[]});
  }
  if(req.method()==='PUT'){
   const body=req.postDataJSON(),id=req.headers()['idempotency-key'];
   puts.push({a,body:clone(body),id});
   if(hold)await hold;
   const previous=receipts.get(id);
   if(previous){
    if(JSON.stringify(previous.body)!==JSON.stringify(body))return fill(r,{ok:false,error:'IDEMPOTENCY_CONFLICT'},409);
    return fill(r,previous.result);
   }
   if(conflict||body.baseVersion!==db.get(a)?.version)return fill(r,{ok:false,error:'VERSION_CONFLICT'},409);
   const next={ok:true,account:a,version:'next-'+(++version),items:clone(body.items)};
   // Readback may reorder object keys while retaining identical content.
   next.items=next.items.map(x=>({...x,data:Object.fromEntries(Object.entries(x.data||{}).reverse())}));
   db.set(a,next);
   const result={ok:true,account:a,version:next.version,count:next.items.length};
   receipts.set(id,{body:clone(body),result});
   if(loseReply){loseReply=false;return r.abort('failed')}
   return fill(r,result);
  }
 }
 if(!url.pathname.startsWith('/Tools/'))return r.fulfill({status:404,body:''});
 try{return r.fulfill({contentType:url.pathname.endsWith('.js')?'text/javascript; charset=utf-8':url.pathname.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8',body:fs.readFileSync(resolve(root,url.pathname.slice(1)))})}
 catch{return r.fulfill({status:404,body:''})}
});
const ready=()=>page.waitForFunction(()=>!document.getElementById('toolsFab').disabled&&!document.getElementById('loadingOverlay').classList.contains('open'));
const waitStatus=async(s)=>{await page.waitForFunction(t=>document.getElementById('status').textContent.includes(t),s);await ready()};
const edit=async(id,label)=>{await page.locator('[data-edit="'+id+'"]').click();await page.locator('#label').fill(label);await page.locator('#form button[type="submit"]').click()};
const save=async()=>{if(!await page.locator('#toolsMenu').evaluate(el=>el.classList.contains('open')))await page.locator('#toolsFab').click();await page.locator('#toolSave').click()};
const draft=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('PT_REPORT_ADMIN_DRAFT_V1')||'{}'));
const cache=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('PT_REPORT_CONFIG_CACHE_V1')||'{}'));
try{
 await page.goto(origin+'/Tools/ReportAdmin.html');await ready();
 await page.click('#accessPanel summary');
 await page.waitForFunction(()=>document.querySelector('#accessTarget').options.length===2);
 await page.fill('#accessCode','fixture-code');await page.fill('#accessConfirm','fixture-code');
 await page.click('#accessSave');
 await page.waitForFunction(()=>document.querySelector('#accessStatus').textContent.includes('บันทึกแล้ว'));
 assert.ok(accessLocked);assert.equal(await page.inputValue('#accessCode'),'');
 await page.click('#accessPanel summary');
 await page.locator('[data-kind="summary"]').click();
 await page.evaluate(()=>window.oldCard=document.querySelector('.item[data-id="sum2"]'));
 const g=gets.length;
 await edit('sum1','Renamed summary');
 await waitStatus('บันทึกใน D1 แล้ว');
 assert.equal(puts.length,1);assert.equal(gets.length,g+1);
 assert.equal(puts[0].body.items.find(x=>x.id==='sum1').data.label,'Renamed summary');
 assert.ok(await page.evaluate(()=>window.oldCard===document.querySelector('.item[data-id="sum2"]')));
 assert.equal((await cache())['7-ELEVEN'].version,db.get('7-ELEVEN').version);
 assert.equal(Object.keys(await draft()).length,0);
 await save();await waitStatus('ไม่มีรายการเปลี่ยนแปลง');assert.equal(puts.length,1);
 // Account and mutation controls remain locked until the verified write completes.
 hold=new Promise(r=>release=r);
 await edit('sum1','Held edit');
 await page.waitForFunction(()=>document.getElementById('account').disabled&&document.getElementById('list').inert);
 assert.equal(await page.locator('#account').isDisabled(),true);
 assert.equal(await page.locator('#toolsFab').isDisabled(),true);
 release();hold=null;await waitStatus('บันทึกใน D1 แล้ว');
 assert.equal(db.get('7-ELEVEN').items.find(x=>x.id==='sum1').data.label,'Held edit');
 // Lost response after D1 commit: retry exact request ID AND original base after reload.
 loseReply=true;await edit('sum1','Lost response edit');await waitStatus('บันทึก D1 ไม่สำเร็จ');
 let d=(await draft())['7-ELEVEN'];assert.ok(d.requestId&&d.baseVersion);
 const p=puts.at(-1);assert.equal(d.requestId,p.id);assert.equal(d.baseVersion,p.body.baseVersion);
 assert.equal(await page.locator('#list').evaluate(el=>el.inert),true);
 await page.reload();await ready();
 await page.locator('[data-kind="summary"]').click();
 assert.equal(await page.locator('#list').evaluate(el=>el.inert),true);
 await save();await waitStatus('บันทึกใน D1 แล้ว');
 assert.equal(puts.at(-1).id,p.id);assert.deepEqual(puts.at(-1).body,p.body);
 assert.equal(Object.keys(await draft()).length,0);
 // Readback fails after successful write: preserve draft and same idempotent retry.
 failRead=true;await edit('sum2','Readback failure');await waitStatus('บันทึก D1 ไม่สำเร็จ');
 const readbackPut=puts.at(-1);assert.equal((await draft())['7-ELEVEN'].requestId,readbackPut.id);
 assert.notEqual((await cache())['7-ELEVEN'].version,db.get('7-ELEVEN').version);
 await save();await waitStatus('บันทึกใน D1 แล้ว');
 assert.equal(puts.at(-1).id,readbackPut.id);
 // Conflict cannot overwrite remote; discard only after explicit operator confirmation.
 conflict=true;await edit('sum1','Conflict draft');await waitStatus('บันทึก D1 ไม่สำเร็จ');
 assert.ok((await draft())['7-ELEVEN']);assert.equal(db.get('7-ELEVEN').items.find(x=>x.id==='sum1').data.label,'Lost response edit');
 conflict=false;await page.locator('#discardDraft').click();await waitStatus('พร้อมใช้งาน');
 assert.equal(Object.keys(await draft()).length,0);
 await page.locator('#account').selectOption('CJ MORE');await waitStatus('พร้อมใช้งาน');
 await page.locator('[data-kind="summary"]').click();assert.equal(await page.locator('[data-id="sum1"] .itemTitle').innerText(),'Summary 1');
 // Add uses new ID; rename preserves ID; ordering and toggle are saved only once.
 await page.locator('#toolsFab').click();await page.locator('#toolAdd').click();await page.locator('#label').fill('New summary');await page.locator('#form button[type="submit"]').click();await waitStatus('บันทึกใน D1 แล้ว');
 const added=db.get('CJ MORE').items.find(x=>x.data.label==='New summary');assert.ok(added.id.startsWith('summary_'));assert.equal(added.kind,'summary');
 const count=puts.length;
 await page.locator('[data-id="sum2"] [data-move="-1"]').click();await waitStatus('บันทึกใน D1 แล้ว');assert.equal(puts.length,count+1);
 await page.locator('[data-active-toggle="sum2"]').evaluate(el=>el.click());await waitStatus('บันทึกใน D1 แล้ว');assert.equal(db.get('CJ MORE').items.find(x=>x.id==='sum2').active,false);
 // Last item may be disabled (blank report) but not deleted (server disallows empty sets).
 await page.locator('#account').selectOption('LAWSON');await waitStatus('พร้อมใช้งาน');await page.locator('[data-kind="promotion"]').click();
 await page.locator('[data-edit="last"]').click();const lastCount=puts.length;await page.locator('#remove').click();await waitStatus('รายการสุดท้ายให้ปิดใช้งาน');assert.equal(puts.length,lastCount);
 await page.locator('[data-active-toggle="last"]').evaluate(el=>el.click());await waitStatus('บันทึกใน D1 แล้ว');assert.equal(db.get('LAWSON').items.length,1);assert.equal(db.get('LAWSON').items[0].active,false);
 // Failure to load must not seed/edit a phantom catalog.
 failLoad=true;await page.locator('#account').selectOption('7-ELEVEN');await waitStatus('โหลดไม่สำเร็จ');assert.equal(await page.locator('#list').evaluate(el=>el.inert),true);assert.equal(await page.locator('#toolAdd').isDisabled(),true);
 failLoad=false;await page.locator('#update').click();await waitStatus('พร้อมใช้งาน');

 // An old persisted draft without its base revision cannot silently overwrite a
 // newer remote config. It may be reconciled only if content already matches.
 await page.evaluate(()=>{const old=JSON.parse(localStorage.getItem('PT_REPORT_ADMIN_DRAFT_V1')||'{}');old['7-ELEVEN']={items:[{account:'7-ELEVEN',kind:'summary',id:'old',sort:1,active:true,data:{label:'old draft'}}],requestId:'old-unknown'};localStorage.setItem('PT_REPORT_ADMIN_DRAFT_V1',JSON.stringify(old))});
 await page.reload();await ready();const beforeOld=puts.length;
 await save();await waitStatus('Draft ไม่มี Version ต้นทาง');
 assert.equal(puts.length,beforeOld);assert.ok((await draft())['7-ELEVEN']);
 await page.locator('#discardDraft').click();await waitStatus('พร้อมใช้งาน');
 // Simulate a monthly list with 191 items and measure the DOM work on one edit.
 db.set('7-ELEVEN',{ok:true,account:'7-ELEVEN',version:'large-v',items:Array.from({length:191},(_,i)=>({account:'7-ELEVEN',kind:'summary',id:'large'+i,sort:i+1,active:true,data:{label:'Fixture '+i}}))});
 await page.locator('#update').click();await waitStatus('พร้อมใช้งาน');
 await page.locator('[data-kind="summary"]').click();
 await page.evaluate(()=>window.beforeCards=[...document.querySelectorAll('#list .item')]);
 await edit('large90','Fixture changed');await waitStatus('บันทึกใน D1 แล้ว');
 const reused=await page.evaluate(()=>[...document.querySelectorAll('#list .item')].filter(n=>window.beforeCards.includes(n)).length);
 assert.equal(reused,190);
 console.log('Monthly 191-item list: '+reused+'/191 original card nodes retained after one edit and verified readback');
 assert.deepEqual(errors,[]);
 console.log('Admin browser PASS: real admin and backend client; item ID, incremental cards, no-op SAVE, locks, lost reply reload retry, readback failure, conflict, explicit discard, account scope, add/reorder/toggle, last item, read failure. PUT='+puts.length+' GET='+gets.length);
}finally{await browser.close()}
