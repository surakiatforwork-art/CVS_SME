import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const index=readFileSync(join(root,'index.html'),'utf8').replace(/\r\n/g,'\n');
const section=(a,b)=>index.slice(index.indexOf(a),index.indexOf(b,index.indexOf(a)));
const overlay=section('<div id="repOverlay"','<div id="historyOverlay"');
const ghostBridge=section('  window.PTGhostPushEnabled =','  function attachCopyHistoryHookOnce(){');
const logic=section('  function reportRequestCurrent_','  function openReportHistory()');
const realHelpers=section('  function reportNotedDefaults_','  function reportRequestCurrent_');
const fixture=`<!doctype html><meta charset="utf-8"><style>#repFrame{width:100%;height:76vh;border:0}body{margin:0} .rep-frame-loader{display:none}</style>${overlay}<script src="/Tools/cvs-ghost-push.js"></script><script>
var $=id=>document.getElementById(id);
var CURRENT_SHEET='TEAM-A', REPORT_OPEN_REQUEST_ID=0, REPORT_SESSION=null, REPORT_CTX=null, REPORT_PREFILL_ACKED=false;
var REPORT_FRAME_READY=false, REPORT_TRIMMED=false, REPORT_EMBED_PATCHED=false, REPORT_COPY_HOOKED=false;
var CONFIG={REPORT_PATH:'Tools/Report.html'};
var config={ok:true,version:1,items:[
{kind:'sku',id:'sku1',active:true,sort:2,data:{label:'SKU 1',pk:3,formSort:1,category:'Group B'}},
{kind:'sku',id:'sku2',active:true,sort:1,data:{label:'SKU 2',pk:3,formSort:2,category:'Group A'}},
{kind:'summary',id:'summary1',active:true,sort:1,data:{label:'Summary 1'}},
{kind:'promotion',id:'promo1',active:true,sort:1,data:{label:'Promo 1'}},
{kind:'promotion',id:'promo2',active:true,sort:2,data:{label:'Promo 2'}}]};
var A={id:'A',name:'A',account:'7-ELEVEN',number:'1',account_name:'A',noted:JSON.stringify({note:'saved A',issue:'saved issue',skuChecks:{sku1:true},orderQuantities:{sku1:6,sku2:9},summarySelections:{summary1:true},promotionMediaSelections:{promo1:true},reportDateISO:'2001-01-01'})};
var B={id:'B',name:'B',account:'7-ELEVEN',number:'2',account_name:'B',noted:JSON.stringify({note:'saved B',skuChecks:{sku2:true}})};
A.lat=13.8;A.lng=100.4;B.lat=13.9;B.lng=100.5;
var SETTINGS={ghostPushReport:false,saveAndVisit:false},ghostCommits=[],ghostNavigations=[],ghostClipboard=[],ghostCommitOK=true;
var localPlaces=[A,B], remotePlaces=[A,B], pending={}, configOK=true, remoteOK=true, hold=null, messages=[], seq=0, reads=0;
function getReportSession_(){return REPORT_SESSION;}
function buildReportSession_(p,s){return {token:'token'+(++seq),placeId:p.id,sheetName:s,account:p.account,branchCode:p.number,branchName:p.account_name};}
function payloadMatchesPlaceContext_(s,p){return s.account===p.account && s.branchCode===p.number && s.branchName===p.account_name;}
function getPlacesSnapshotForSheet_(s){return s===CURRENT_SHEET?localPlaces:[];}
function applyNotedOutboxToResult_(r,s){return {places:r.places.map(p=>pending[s+'|'+p.id]?{...p,noted:pending[s+'|'+p.id]}:p)};}
function refreshReportConfigCache_(){return Promise.resolve({verified:configOK,result:config});}
function readReportConfigCache_(){return {result:config};}
function apiGetPlaces(s){reads++;if(hold)return hold;return Promise.resolve({ok:remoteOK,places:remotePlaces});}
function updateLocalNotedState_(id,noted,s){if(s===CURRENT_SHEET)localPlaces=localPlaces.map(p=>p.id===id?{...p,noted}:p);}
function getReportWin(){return $('repFrame').contentWindow;}
function getReportDoc(){return $('repFrame').contentDocument;}
function sleep_(ms){return new Promise(r=>setTimeout(r,5));}
function showToast(m){messages.push(m);}
function tryTrimReportUI(){} function patchReportEmbedStorageOnce(){} function attachCopyHistoryHookOnce(){} function unlockReportFields_(){}
function resolveSafeReportCopyContext_(report){const s=REPORT_SESSION;return s&&report.reportToken===s.token&&report.placeId===s.placeId&&report.sheetName===s.sheetName&&payloadMatchesPlaceContext_(report,localPlaces.find(p=>p.id===s.placeId))?s:null;}
window.PTCommitReportCopy=payload=>{ghostCommits.push({payload,visit:SETTINGS.saveAndVisit});return ghostCommitOK;};
${ghostBridge}
${realHelpers}
${logic}
function handleReportSavedMessage_(){window.saveCalls=(window.saveCalls||0)+1;return ghostCommitOK;}
${section("  window.addEventListener('message', function(ev){\n    var msg = ev && ev.data;",'  function tryTrimReportUI()')}
</script>`;
const server=createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/'){res.setHeader('content-type','text/html; charset=utf-8');res.end(fixture);return;}
 if(!path.startsWith('/Tools/')){res.writeHead(404);res.end();return;}
 try{res.setHeader('content-type',path.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8');let body=readFileSync(join(root,path.slice(1)));if(path==='/Tools/Report.html')body=body.toString().replace('window.top.location.href=url;', 'window.parent.ghostNavigations.push(window.parent.document.body.classList.contains("rep-open")?"still-open":url);');res.end(body);}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||undefined});
const page=await browser.newPage({viewport:{width:390,height:844},userAgent:"Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile"});
const errors=[];
await page.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{if(window.parent.ghostCopyFail)throw Error('denied');window.parent.ghostClipboard.push(text)}}});document.execCommand=()=>false;});
page.on('pageerror',e=>{errors.push(String(e));console.error(e)});
page.on('console',m=>{if(m.type()==='warning'||m.type()==='error')console.log('Browser:',m.text())});
page.setDefaultTimeout(10000);
const origin='http://127.0.0.1:'+server.address().port;
await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
let cases=0;
try{
 await page.goto(origin);
 await page.evaluate(()=>openReport(A));
 await page.waitForFunction(()=>REPORT_PREFILL_ACKED&&!$('repRefresh').disabled);
 const f=page.frameLocator('#repFrame');
 const value=id=>f.locator('#'+id).inputValue();
 const check=async(sel,expected)=>assert.equal(await f.locator(sel).isChecked(),expected,sel);
 const refresh=async()=>{await page.locator('#repRefresh').click();await page.waitForFunction(()=>!$('repRefresh').disabled);};
 const sku1='[data-sku-id="sku1"]',sku2='[data-sku-id="sku2"]';
 assert.ok((await page.locator('#repSub').textContent()).startsWith('[A] A'));
 assert.equal(await value('note'),'saved A');
 await check(sku1+' [data-role="check"]',true);
 await check(sku1+' [data-role="order-check"]',true);
 assert.equal(await f.locator(sku1).getAttribute('data-order-quantity'),'6');
 await check('[data-summary-id="summary1"]',true);
 await check('[data-promotion-media-id="promo1"]',true);
 assert.notEqual(await value('reportDate'),'2001-01-01'); cases++;
 // Independent ordering in actual embedded Report.html: move rows without touching values.
 const rows=()=>f.locator('.skuRow:not([hidden])').evaluateAll(nodes=>nodes.map(n=>n.dataset.skuId));
 const previewText=()=>f.locator('#preview').textContent();
 assert.equal(await f.locator('#skuFormOrder').isVisible(),true);
 assert.equal(await f.locator('#reportCopyOrder').isVisible(),true);
 const grouped=await previewText();
 assert.ok(grouped.indexOf('Group A')<grouped.indexOf('Group B'));
 assert.deepEqual(await rows(),['sku1','sku2']);
 await page.evaluate(()=>{getReportWin().testSkuNode=getReportDoc().querySelector('[data-sku-id="sku1"]');});
 await f.locator('#skuFormOrderGrouped').evaluate(el=>el.scrollIntoView({block:'center'}));await f.locator('#skuFormOrderGrouped').click();
 assert.deepEqual(await rows(),['sku2','sku1']);
 assert.equal(await previewText(),grouped);
 assert.ok(await page.evaluate(()=>getReportWin().testSkuNode===getReportDoc().querySelector('[data-sku-id="sku1"]')));
 await check(sku1+' [data-role="check"]',true);
 assert.equal(await f.locator(sku1).getAttribute('data-order-quantity'),'6');
 await f.locator('#reportCopyOrderSlip').evaluate(el=>el.scrollIntoView({block:'center'}));await f.locator('#reportCopyOrderSlip').click();
 const flat=await previewText();
 assert.ok(flat.indexOf('SKU 1 :')<flat.indexOf('SKU 2 :')&&!flat.includes('Group A'));
 assert.deepEqual(await rows(),['sku2','sku1']);
 await f.locator('#skuFormOrderSlip').evaluate(el=>el.scrollIntoView({block:'center'}));await f.locator('#skuFormOrderSlip').click();
 assert.deepEqual(await rows(),['sku1','sku2']);assert.equal(await previewText(),flat);
 assert.equal(await value('note'),'saved A');
 assert.equal(await page.evaluate(()=>localStorage.getItem('PT_REPORT_7ELEVEN_FORM_ORDER_V1')),'slip');
 assert.equal(await page.evaluate(()=>localStorage.getItem('PT_REPORT_DIRECT_7ELEVEN_COPY_ORDER_V1')),'slip');
 await f.locator('#skuFormOrderGrouped').evaluate(el=>el.scrollIntoView({block:'center'}));await f.locator('#skuFormOrderGrouped').click();
 cases++;
 console.log('Independent Report Popup order PASS: row identity, checks, quantity, preview, draft and preferences');
 await f.locator('#reportDate').fill('2026-11-30');
 await f.locator('#note').fill('unsaved draft');
 await f.locator(sku1+' [data-role="check"]').uncheck();
 await f.locator(sku2+' [data-role="check"]').check();
 await f.locator('[data-promotion-media-id="promo2"]').check();
 await refresh();
 assert.equal(await value('note'),'saved A');
 assert.equal(await value('reportDate'),'2026-11-30');
 await check(sku1+' [data-role="check"]',true);
 await check(sku2+' [data-role="check"]',false);
 await check('[data-promotion-media-id="promo2"]',false);cases++;
 await page.evaluate(()=>{pending['TEAM-A|A']=JSON.stringify({note:'pending save',promotionMediaSelections:{promo2:true}})});
 await refresh();assert.equal(await value('note'),'pending save');
 await check('[data-promotion-media-id="promo2"]',true);
 await check('[data-promotion-media-id="promo1"]',false);
 assert.ok(await page.evaluate(()=>pending['TEAM-A|A']));cases++;
 await page.evaluate(()=>{delete pending['TEAM-A|A'];remotePlaces=[{...A,noted:JSON.stringify({note:'new backend note',promotionMediaSelections:{promo3:true,retired:true}})},B];config={...config,version:2,items:[...config.items,{kind:'promotion',id:'promo3',active:true,sort:3,data:{label:'New promotion'}}]};});
 await refresh();assert.equal(await value('note'),'new backend note');
 await check('[data-promotion-media-id="promo3"]',true);
 assert.ok(await page.evaluate(()=>messages.some(m=>m.includes('1'))));cases++;
 await f.locator('#note').fill('keep me on failure');
 await page.evaluate(()=>{configOK=false;reads=0});
 await refresh();assert.equal(await value('note'),'keep me on failure');
 assert.equal(await page.evaluate(()=>reads),3);assert.equal(await value('reportDate'),'2026-11-30');cases++;
 await page.evaluate(()=>{configOK=true;remoteOK=false});
 await refresh();assert.equal(await value('note'),'keep me on failure');cases++;
 await page.evaluate(()=>{remoteOK=true;remotePlaces=[{...A,noted:JSON.stringify({note:'fresh A'})},B];hold=new Promise(r=>window.releaseOld=r);refreshReport_()});
 await page.evaluate(()=>{closeReport();openReport(B)});
 await page.waitForFunction(()=>REPORT_PREFILL_ACKED&&!$('repRefresh').disabled);
 assert.equal(await value('note'),'saved B');
 await page.evaluate(()=>{releaseOld({ok:true,places:remotePlaces});hold=null});
 await page.waitForTimeout(100);
 assert.equal(await value('note'),'saved B');cases++;
 await page.evaluate(()=>{remotePlaces=[{...B,noted:null}];});
 await refresh();
 await check(sku2+' [data-role="check"]',false);
 await check('[data-promotion-media-id="promo3"]',false);cases++;
 await f.locator('#note').fill('rollback draft');
 await page.evaluate(()=>{remotePlaces=[{...B,account:'WRONG',noted:'wrong store'}]});
 await refresh();assert.equal(await value('note'),'rollback draft');cases++;
 // Direct transaction failure must restore the previous draft, not report success.
 await page.evaluate(()=>{const w=getReportWin();const r=REPORT_OPEN_REQUEST_ID+1;try{w.__PT_APPLY_PREFILL({placeId:'B',sheetName:'TEAM-A',reportToken:REPORT_SESSION.token,prefillRequestId:r,account:'NOT AN ACCOUNT',branchCode:'2',branchName:'B',noted:{note:'bad'},reportConfig:config});throw new Error('should fail')}catch(e){if(e.message==='should fail')throw e}});
 assert.equal(await value('note'),'rollback draft');assert.equal(await value('reportDate'),'2026-11-30');cases++;

 // Config changes: exact ID intersection, regardless of label/order.
 await page.evaluate(()=>{
   closeReport();
   configOK=true;remoteOK=true;
   const noted={note:'fixture unchanged',skuChecks:{sku1:true,sku2:true,retiredSku:true},orderQuantities:{sku1:6,sku2:9,retiredSku:3},summarySelections:{summary1:true,retiredSummary:true},promotionMediaSelections:{promo1:true,promo2:true,retiredPromo:true}};
   A={...A,noted:JSON.stringify(noted)};localPlaces=[A,B];remotePlaces=[A,B];
   config={ok:true,version:3,items:[
    {kind:'sku',id:'newSku',active:true,sort:1,data:{label:'SKU 1',pk:3}},
    {kind:'sku',id:'sku1',active:true,sort:2,data:{label:'Replacement product',pk:3,barcode:'1234567890123'}},
    {kind:'sku',id:'sku2',active:false,sort:3,data:{label:'Disabled product',pk:3}},
    {kind:'summary',id:'newSummary',active:true,sort:1,data:{label:'Summary 1'}},
    {kind:'summary',id:'summary1',active:true,sort:2,data:{label:'Replacement summary'}},
    {kind:'promotion',id:'newPromo',active:true,sort:1,data:{label:'Promo 1'}},
    {kind:'promotion',id:'promo1',active:true,sort:2,data:{label:'Replacement promotion'}},
    {kind:'promotion',id:'promo2',active:false,sort:3,data:{label:'Disabled promotion'}}
   ]};
   openReport(A);
 });
 await page.waitForFunction(()=>REPORT_PREFILL_ACKED&&!$('repRefresh').disabled);
 for(const sel of [sku1+' [data-role="check"]',sku1+' [data-role="order-check"]','[data-summary-id="summary1"]','[data-promotion-media-id="promo1"]'])await check(sel,true);
 assert.equal(await f.locator(sku1).getAttribute('data-order-quantity'),'6');
 for(const sel of ['[data-sku-id="newSku"] [data-role="check"]','[data-sku-id="newSku"] [data-role="order-check"]','[data-summary-id="newSummary"]','[data-promotion-media-id="newPromo"]'])await check(sel,false);
 for(const sel of [sku2,'[data-sku-id="retiredSku"]','[data-summary-id="retiredSummary"]','[data-promotion-media-id="retiredPromo"]','[data-promotion-media-id="promo2"]'])assert.equal(await f.locator(sel).count(),0,sel);
 assert.equal(await value('note'),'fixture unchanged');cases++;
 console.log('Config intersection PASS: rename/replacement under same ID inherits old data; same label new ID remains unchecked; removed/disabled excluded.');
 await page.evaluate(()=>{config={ok:true,version:4,items:config.items.map(x=>({...x,active:false}))}});
 await refresh();
 assert.equal(await f.locator('[data-sku-id]').count(),0);
 assert.equal(await f.locator('[data-summary-id]').count(),0);
 assert.equal(await f.locator('[data-promotion-media-id]').count(),0);
 cases++;
 await page.evaluate(()=>{config={ok:true,version:5,items:[]}});
 await refresh();
 const counts=await page.evaluate(()=>{const d=getReportDoc();return [d.querySelectorAll('[data-sku-id]').length,d.querySelectorAll('[data-summary-id]').length,d.querySelectorAll('[data-promotion-media-id]').length]});
 assert.ok(counts.some(n=>n>0),'empty config falls back to builtins');
 console.log('Empty config fallback detected:',JSON.stringify(counts));cases++;
 // Ghost Push uses the same copy handler and report text; no external app is opened in the test.
 await page.evaluate(()=>{config={ok:true,version:6,items:[{kind:'sku',id:'sku1',active:true,sort:1,data:{label:'SKU 1'}}]}});await refresh();
 assert.equal(await f.locator('#btnCopyOnly').textContent(),'COPY');
 await page.evaluate(()=>{SETTINGS.ghostPushReport=true;getReportWin().__PT_SYNC_GHOST_PUSH();});
 assert.equal(await f.locator('#btnCopyOnly').textContent(),'Ghost Push');
 await f.locator('#note').fill('Ghost test & ภาษาไทย # +');
 const expected=await f.locator('#preview').textContent();
 await f.locator('#btnCopyOnly').click();
 await page.waitForFunction(()=>ghostNavigations.length===1);
 const isOpen=()=>page.evaluate(()=>document.getElementById('repOverlay').classList.contains('show'));
 const reopen=async()=>{assert.equal(await isOpen(),false);await page.evaluate(()=>openReport(A));await page.waitForFunction(()=>REPORT_PREFILL_ACKED&&!$('repRefresh').disabled);};
 await reopen();
 let state=await page.evaluate(()=>({c:ghostCommits,n:ghostNavigations,b:ghostClipboard}));
 assert.equal(state.c.length,1);assert.equal(state.c[0].visit,false);assert.equal(state.n.length,1);assert.equal(state.b.length,1);const q=new URL(state.n[0].split("#")[0]).searchParams;assert.equal(state.b[0],expected);assert.ok(q.get("lat") && q.get("lng"));
 assert.equal(new URL(state.n[0].split('#')[0]).searchParams.get('text'),expected);
 assert.equal(state.c[0].payload.reportText,expected);
 await page.evaluate(()=>{SETTINGS.saveAndVisit=true;});
 await f.locator('#note').fill('x'.repeat(7000));await f.locator('#btnCopyOnly').click();
 await page.waitForFunction(()=>ghostNavigations.length===2);
 state=await page.evaluate(()=>({c:ghostCommits,n:ghostNavigations,b:ghostClipboard}));
 assert.equal(state.c.length,2);assert.equal(state.c[1].visit,true);const q2=new URL(state.n[1].split("#")[0]).searchParams;assert.equal(state.b[1],state.c[1].payload.reportText);assert.ok(q2.get("lat") && q2.get("lng"));
 assert.equal(new URL(state.n[1].split('#')[0]).searchParams.has('text'),false);
 await reopen();
 await page.evaluate(()=>{ghostCopyFail=true;});
 await f.locator('#btnCopyOnly').click();
 await page.waitForFunction(()=>!getReportDoc().getElementById('btnCopyOnly').disabled);
 assert.equal(await page.evaluate(()=>ghostCommits.length),2);
 await page.evaluate(()=>{ghostCopyFail=false;localPlaces.find(p=>p.id===REPORT_SESSION.placeId).lat=null;});
 await f.locator('#note').fill('short');await f.locator('#btnCopyOnly').click();
 assert.equal(await page.evaluate(()=>ghostCommits.length),2);
 await page.evaluate(()=>{localPlaces.find(p=>p.id===REPORT_SESSION.placeId).lat=13.8;ghostCommitOK=false;});
 await f.locator('#btnCopyOnly').click();
 assert.equal(await page.evaluate(()=>ghostNavigations.length),2);
 await page.evaluate(()=>{SETTINGS.ghostPushReport=false;getReportWin().__PT_SYNC_GHOST_PUSH();});
 assert.equal(await f.locator('#btnCopyOnly').textContent(),'COPY');
 assert.equal(await isOpen(),true);
 await f.locator('#btnCopyOnly').click();
 assert.equal(await isOpen(),true);
 await page.evaluate(()=>{ghostCommitOK=true;});
 await f.locator('#btnCopyOnly').click();
 await reopen();
 await page.evaluate(()=>{getReportWin().open=()=>{window.lineClosed=!$('repOverlay').classList.contains('show')};});
 await f.locator('#btnCopy').click();
 assert.equal(await page.evaluate(()=>window.lineClosed),true);
 await reopen();
 await page.evaluate(()=>{ghostCommitOK=false;});
 await f.locator('#btnSave').click();
 await page.waitForFunction(()=>window.saveCalls===1);
 assert.equal(await isOpen(),true);
 await page.evaluate(()=>{ghostCommitOK=true;});
 await f.locator('#btnSave').click();
 await page.waitForFunction(()=>!$('repOverlay').classList.contains('show'));
 const beforeSup=await page.evaluate(()=>localStorage.getItem('PT_REPORT_HISTORY_V1'));
 await page.evaluate(()=>{
   CURRENT_SHEET='sup@40';
   window.employeeA=A;
   A={...A,id:encodeURIComponent(JSON.stringify(['CVSE20',A.id])),sourceId:A.id,district:'CVSE20',name:'7-ELEVEN Fixture Sup Store'};
   localPlaces=[A,B];remotePlaces=[A,B];
   window.sheetLabelFor_=()=> 'Sup : นัท';
   openReport(A);
 });
 await page.waitForFunction(()=>REPORT_PREFILL_ACKED&&!$('repRefresh').disabled);
 assert.equal((await f.locator('#preview').textContent()).split('\n')[1],'Sup : นัท');
 const supHeader=await page.locator('#repSub').textContent();
 assert.ok(supHeader.startsWith('[A] 7-ELEVEN Fixture Sup Store'));
 assert.ok(!supHeader.includes('%5B'));
 assert.equal(await page.locator('#repSub').getAttribute('title'),supHeader);
 assert.ok(await page.evaluate(()=>REPORT_SESSION.placeId===A.id),'internal store identity unchanged');
 console.log('Sup title displays source ID and shop name, not encoded key');
 assert.equal(await f.locator('#skuFormOrderGrouped').getAttribute('aria-pressed'),'true');
 assert.equal(await f.locator('#reportCopyOrderSlip').getAttribute('aria-pressed'),'true');
 console.log('Order preferences persisted across new Sup Report iframe');

 await f.locator('#btnSave').click();
 await page.waitForFunction(()=>!$('repOverlay').classList.contains('show'));
 assert.equal(await page.evaluate(()=>localStorage.getItem('PT_REPORT_HISTORY_V1')),beforeSup);
 assert.ok(await page.evaluate(()=>localStorage.getItem('PT_REPORT_HISTORY_V1:sup@40')));
 await page.evaluate(()=>{CURRENT_SHEET='TEAM-A';A=window.employeeA;localPlaces=[A,B];remotePlaces=[A,B];openReport(A);});
 await page.waitForFunction(()=>REPORT_PREFILL_ACKED&&!$('repRefresh').disabled);
 assert.equal((await f.locator('#preview').textContent()).split('\n')[1],'TEAM-A');
 await page.evaluate(()=>{
   closeReport();
   A={...A,account:'CJ MORE'};localPlaces=[A,B];remotePlaces=[A,B];openReport(A);
 });
 await page.waitForFunction(()=>REPORT_PREFILL_ACKED&&!$('repRefresh').disabled);
 assert.equal(await f.locator('#skuFormOrder').isVisible(),false);
 assert.equal(await f.locator('#reportCopyOrder').isVisible(),false);
 cases++;
 console.log('Sup report label and history isolation PASS');
 console.log('Auto-close PASS: Copy, LINE, SAVE and failure paths');
 console.log('Ghost Push popup PASS: toggle, exact text, visit setting, long text fallback, clipboard denial, missing coordinates, save failure');
 assert.deepEqual(errors,[]);
 console.log('Report refresh browser regression PASS: '+cases+' scenarios');
}finally{await browser.close();server.close();}
