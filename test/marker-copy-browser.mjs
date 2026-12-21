import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const index=readFileSync(new URL('../index.html',import.meta.url),'utf8').replace(/\r\n/g,'\n');
const section=(a,b)=>{const start=index.indexOf(a),end=index.indexOf(b,start);assert.ok(start>=0&&end>start,[a,b]);return index.slice(start,end);};
const settings=section('var SETTINGS = loadSettings_();','  var SHEETS = []');
const copy=section('  function normalizeStoreCopyFields_','  async function legacyApiUpdateRoute');
const handler=section("  document.addEventListener('click', async function(ev){\n    var btn = ev.target && ev.target.closest ? ev.target.closest('.map-copy-store')","  document.addEventListener('pointerdown', function(ev){");
const html=section('<div id="setOverlay"','<div id="routeEditOverlay"');
const browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||undefined});
try{
 const page=await browser.newPage();

 await page.route('http://localhost:8422/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><button id="sbSettings">Settings</button>'+html+'<button class="map-copy-store" data-id="a">Copy</button><script>const SETTINGS_KEY="PT_GBKK4_SETTINGS_V1";var $=id=>document.getElementById(id);var map=null;var PLACES=[{id:"a",account:"7-ELEVEN",number:"01234",account_name:"สาขาทดสอบ",name:"7-ELEVEN 01234 สาขาทดสอบ"}];function closeSidebar(){}function clearWebRoute_(){}function applyGpsMode_(){}function showToast(t){window.lastToast=t;}Object.defineProperty(navigator,"clipboard",{value:{writeText:async t=>{window.copied=t;}}});'+copy+settings+handler+'</script>'}));
 await page.goto('http://localhost:8422/');
 assert.deepEqual(await page.evaluate(()=>SETTINGS.storeCopyFields),{account:true,number:true,name:true});
 await page.evaluate(()=>localStorage.setItem(SETTINGS_KEY,JSON.stringify({navPriority:'latLngFirst',showWebRoute:false,gpsMode:'realtime',saveAndVisit:true})));
 await page.reload();
 assert.deepEqual(await page.evaluate(()=>SETTINGS.storeCopyFields),{account:true,number:true,name:true});
 await page.locator('#sbSettings').click();
 const fields=['Account','Number','Name'];
 const values=['7-ELEVEN','01234','สาขาทดสอบ'];
 for(let mask=1;mask<8;mask++){
  await page.evaluate(mask=>{['Account','Number','Name'].forEach((f,i)=>{const e=document.getElementById('copyStore'+f);e.checked=!!(mask&(1<<i));e.dispatchEvent(new Event('change'));});},mask);
  assert.equal(await page.locator('#setSave').isEnabled(),true);
  await page.locator('#setSave').click();
  await page.locator('.map-copy-store').click();
  assert.equal(await page.evaluate(()=>window.copied),values.filter((_,i)=>mask&(1<<i)).join(' '));
  await page.reload();
  await page.locator('#sbSettings').click();
  for(let i=0;i<3;i++)assert.equal(await page.locator('#copyStore'+fields[i]).isChecked(),!!(mask&(1<<i)));
 }
 await page.evaluate(()=>{['Account','Number','Name'].forEach(f=>{const e=document.getElementById('copyStore'+f);e.checked=false;e.dispatchEvent(new Event('change'));});});
 assert.equal(await page.locator('#setSave').isEnabled(),false);
 await page.locator('#setCancel').click();
 await page.locator('#sbSettings').click();
 for(const f of fields)assert.equal(await page.locator('#copyStore'+f).isChecked(),true);
 assert.equal(await page.evaluate(()=>storeCopyText_({account:'A',number:'01',name:'A 01 Composite'},{account:false,number:false,name:true})), '');
 assert.deepEqual(await page.evaluate(()=>({navPriority:SETTINGS.navPriority,showWebRoute:SETTINGS.showWebRoute,gpsMode:SETTINGS.gpsMode,saveAndVisit:SETTINGS.saveAndVisit})),{navPriority:'latLngFirst',showWebRoute:false,gpsMode:'realtime',saveAndVisit:true});
 assert.equal(await page.locator('#ghostPushReport').isChecked(),false);
 await page.locator('#ghostPushReport').check();
 await page.locator('#setSave').click();
 assert.equal(await page.evaluate(()=>SETTINGS.ghostPushReport),true);
 await page.locator('#sbSettings').click();
 assert.equal(await page.locator('#ghostPushReport').isChecked(),true);
 await page.locator('#ghostPushReport').uncheck();
 await page.locator('#setCancel').click();
 assert.equal(await page.evaluate(()=>SETTINGS.ghostPushReport),true);
 await page.locator('#sbSettings').click();
 assert.equal(await page.locator('#ghostPushReport').isChecked(),true);
 await page.locator('#ghostPushReport').uncheck();
 await page.locator('#setSave').click();
 assert.equal(await page.evaluate(()=>SETTINGS.ghostPushReport),false);
 console.log('Ghost Push Settings UI PASS: default, save, reopen, cancel, disable');
 console.log('Marker copy regression PASS: all 7 field combinations, migration, persistence, cancel, empty selection, independent fields, original clipboard handler');
}finally{await browser.close();}
