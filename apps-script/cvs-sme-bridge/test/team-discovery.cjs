const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ctx=vm.createContext({console,Date,JSON,Math,Number,String,Object,Array,Set,Map,Error,isFinite});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../Code.js'),'utf8'),ctx);
const headers=['list','name','location','google maps','visited','account','number','account_name','lastVisitedDate','route','noted'];
const row=['1','Store','13.9,100.5','',0,'7-ELEVEN','00001','Branch','','1',''];
const make=(id,name,rows,hidden=false)=>({getSheetId:()=>id,getName:()=>name,isSheetHidden:()=>hidden,
getLastRow:()=>rows.length,getLastColumn:()=>Math.max(0,...rows.map(r=>r.length)),
getRange(r,c,n=1,m=1){return {getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>rows[r-1+i]?.[c-1+j]??''))}}});
const good=make(0,'New zone',[headers,row,['2','  ','','',0],['','','','',false]]), empty=make(10,'Empty zone',[headers]);
const broken=make(11,'Broken',[headers,row,['2','','13.7,100.5']]);
const dupe=make(12,'Duplicate',[headers,row,row]);
const hidden=make(13,'Backup',[headers,row],true);
const other=make(14,'Summary',[['total'],[10]]);
const config=make(15,'__REPORT_CONFIG',[['account','kind','id','sort','active','data','updatedAt']],true);
let sheets=[good,empty,broken,dupe,hidden,other,config];
const ss={getId:()=> 'fixture-book',getSheets:()=>sheets,getSheetByName:n=>sheets.find(s=>s.getName()===n)};
ctx.getSpreadsheet_=()=>ss; ctx.fieldMetaIndex_=()=>({});
let s=ctx.dispatch_('getDynamicSheetSnapshot',{},'');
assert.equal(s.complete,true);
assert.deepEqual(Array.from(s.teams,t=>t.name),['New zone']);
assert.equal(s.teams[0].sourceSheetId,'0');
assert.equal(s.teams[0].stores[0].number,'00001');
assert.deepEqual(Array.from(s.inventory,i=>i.state),['eligible','invalid','invalid','invalid','hidden','ignored','internal']);
assert.equal(s.inventory[2].reason,'INCOMPLETE_STORE_ROW');
assert.equal(s.inventory[3].reason,'DUPLICATE_STORE_ID');
sheets=[{...good,getRange(){throw Error('read failed')}},config];
assert.throws(()=>ctx.buildDynamicSheetSnapshot_(),/read failed/);
let calls=0;sheets=[good,config];ss.getSheets=()=>++calls===1?sheets:[config];
assert.throws(()=>ctx.buildDynamicSheetSnapshot_(),/DYNAMIC_INVENTORY_CHANGED/);
console.log('bridge discovery PASS: new/empty, malformed rows, duplicate, hidden/internal/summary, read failure and inventory drift');

assert.throws(()=>ctx.checkedSheet_('New zone',{sourceSheetId:'1',spreadsheetId:'fixture-book'}),/DYNAMIC_SCOPE_CHANGED/);
assert.equal(ctx.checkedSheet_('New zone',{sourceSheetId:'0',spreadsheetId:'fixture-book'}),good);
