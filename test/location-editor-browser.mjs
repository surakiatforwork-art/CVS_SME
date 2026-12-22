import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const part=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const browser=await chromium.launch();
try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(4000);
  page.on('pageerror',e=>console.error(e));
  await page.setContent(part('<style>','</style>')+'</style>'+part('<div id="locationEditOverlay"','<script'));
  await page.evaluate(()=>{
    window.$=id=>document.getElementById(id);
    Object.assign(window,{locationEditMap:null,locationEditMarker:null,locationEditSaving:false,locationEditPlace:null,
      editorPlaceLabel_:()=> 'Store',hasLatLng_:p=>p.lat!=null,currentLatLng:null,map:null});
    Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(ok,fail,options){
      window.gps={ok,fail,options};
    }}});
    window.L={map:()=>({on(){},invalidateSize(){},getZoom:()=>16,setView:p=>window.center=p,fitBounds:p=>window.bounds=p}),
      tileLayer:()=>({addTo(){}}),marker:()=>({addTo(){return this},on(){},setLatLng:p=>window.pin=p}),
      circleMarker:()=>({addTo(){return this},remove(){}})};
  });
  await page.addScriptTag({content:part('  function parseEditorLatLng_', '  async function saveLocationEditor_')});
  const open=async()=>{await page.evaluate(()=>openLocationEditor({lat:13,lng:100}));await page.waitForFunction(()=>!$('editMe').disabled)};
  const value=()=>page.inputValue('#locationEditInput');
  const found=()=>page.evaluate(()=>gps.ok({coords:{latitude:14,longitude:101,accuracy:5}}));
  await open();
  await page.click('#editMe');
  assert.equal(await page.evaluate(()=>gps.options.enableHighAccuracy),true);
  await found();
  assert.equal(await value(),'14.000000, 101.000000');
  assert.deepEqual(await page.evaluate(()=>pin),[14,101]);
  await page.fill('#locationEditInput','15,102');
  await page.click('#editFit');
  await found();
  assert.deepEqual(await page.evaluate(()=>bounds),[[13,100],[14,101]]);
  assert.equal(await value(),'15,102');
  for(const code of [1,2,3]){
    await page.click('#editMe');
    await page.evaluate(code=>gps.fail({code}),code);
    assert.equal(await value(),'15,102');
  }
  await page.click('#editMe');
  await page.fill('#locationEditInput','16,103');
  await found();
  assert.equal(await value(),'16,103');
  await page.click('#editMe');
  await page.evaluate(()=>closeLocationEditor());
  await open();
  await found();
  assert.equal(await value(),'13.000000, 100.000000');
  console.log('Location editor PASS: GPS, fit original, errors, manual edit, stale callback');
}finally{await browser.close()}
