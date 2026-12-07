const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {createHash}=require("node:crypto");
const vm=require("node:vm");
const hash=s=>createHash("sha256").update(s).digest("base64url").slice(0,32);
const old="2026-12-07",today="2026-12-10";
const header=["id","visited","lastVisitedDate","noted","route","name","location"];
const rows=[header,["01",1,old,"keep1","5","A","13,100"],["02",1,today,"keep2","6","B","13,100"],["03",0,old,"keep3","7","C","13,100"],["04",1,old,"keep4","8","D","13,100"]];
let writes=[],sheetCalls=[],flushes=0,meta=[],revs=0,locks=0;
const sheet={getLastRow:()=>rows.length,getLastColumn:()=>header.length,getRange(r,c,n=1,m=1){return {
 getValue:()=>rows[r-1]?.[c-1],
 getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>rows[r-1+i]?.[c-1+j])),
 setValue(v){assert.equal(c,2);rows[r-1][c-1]=v;writes.push([r,c,v])}
}}};
const ctx={console,Date,JSON,Math,Number,String,Object,Array,Set,Map,Error,isFinite,
 Utilities:{formatDate:()=>today,Charset:{UTF_8:"UTF_8"},DigestAlgorithm:{SHA_256:"SHA_256"},computeDigest:(_,s)=>[...createHash("sha256").update(s).digest()],base64EncodeWebSafe:v=>Buffer.from(v).toString("base64url")},
 SpreadsheetApp:{flush(){flushes++}},LockService:{getScriptLock:()=>({tryLock(){locks++;return true},releaseLock(){}})}};
vm.createContext(ctx);
vm.runInContext(readFileSync(require("node:path").join(__dirname,"../Code.js"),"utf8"),ctx);
ctx.sheet_=name=>{sheetCalls.push(name);assert.equal(name,"CVSE20");return sheet};
ctx.recordFieldTime_=(...args)=>meta.push(args);
ctx.bumpRev_=()=>++revs;
const target=id=>({sheet:"CVSE20",id,date:old,baseVersion:hash("1|"+old),targetVersion:hash("0|"+old)});
const apply=(sheet,targets)=>ctx.runMutation_("expireVisitsBatch",{sheet,targets},"test");
assert.equal(ctx.isMutation_("expireVisitsBatch"),true);
assert.equal(apply("OTHER_FIXTURE",[target("01")]).error,"EXPIRY_SCOPE_REJECTED");
assert.equal(apply("CVSE20",[target("01"),target("01")]).error,"EXPIRY_INVALID_TARGET");
assert.equal(apply("CVSE20",[{...target("01"),targetVersion:"bad"}]).error,"EXPIRY_INVALID_TARGET");
assert.equal(sheetCalls.length,0);
const before=JSON.parse(JSON.stringify(rows));
let res=apply("CVSE20",["01","02","03","missing"].map(target));
assert.equal(res.ok,true);
assert.deepEqual(Array.from(res.results,r=>r.status),["applied","conflict","already","missing"]);
assert.deepEqual(writes,[[2,2,0]]);
assert.equal(rows[1][2],old);assert.deepEqual(rows[1].slice(2),before[1].slice(2));
assert.deepEqual(rows.slice(2),before.slice(2));
assert.equal(meta.length,1);assert.equal(revs,1);assert.equal(flushes,1);
res=apply("CVSE20",["01","02","03","missing"].map(target));
assert.deepEqual(Array.from(res.results,r=>r.status),["already","conflict","already","missing"]);
assert.equal(writes.length,1);
// A new visit between retries changes the version; the old expiry cannot erase it.
rows[1][1]=1;rows[1][2]=today;
res=apply("CVSE20",[target("01")]);
assert.equal(res.results[0].status,"conflict");assert.equal(rows[1][1],1);assert.equal(writes.length,1);
assert.ok(locks>=5);
console.log("bridge expiry PASS: signed mutation dispatch/lock path, strict scope, CAS, partial success, retry, newer visit, readback, unchanged other fields");
