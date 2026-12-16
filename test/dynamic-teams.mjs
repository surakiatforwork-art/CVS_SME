import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const elements={sheetSearch:{value:'new'},sheetList:{}};
const ctx=vm.createContext({applyProjectTitle_(){},SELECTED_SHEET_KEY:"selected",CURRENT_SHEET:"", $:k=>elements[k],escapeHtml:x=>x.replaceAll('<','&lt;'),localStorage:{getItem:()=> 'deleted'},
  apiGetSheets:async()=>({ok:true,sheets:['sheet:8','zone'],labels:{'sheet:8':'New <tab>'},defaultSheet:'gone'}),
  setSelectedSheet_:id=>ctx.CURRENT_SHEET=id});
vm.runInContext(section('var SHEETS = [];','function sheetLabelFor_')+
 html.match(/function sheetLabelFor_.*?\}/)[0]+
 section('function renderSheetList_','function setSelectedSheet_')+
 section('async function bootSheets_','  updateFixedHeights();'),ctx);
await ctx.bootSheets_();
assert.equal(ctx.CURRENT_SHEET,'sheet:8');
ctx.renderSheetList_();
assert.match(elements.sheetList.innerHTML,/New &lt;tab>/);
assert.match(elements.sheetList.innerHTML,/data-sheet="sheet:8"/);
assert.ok(!elements.sheetList.innerHTML.includes('data-sheet="zone"'));
console.log('PASS team labels, escape, search, deleted selection fallback');
