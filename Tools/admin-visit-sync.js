(function(root){
 "use strict";
 const SIGNAL_KEY="PT_CVS_ADMIN_EXPIRY_SYNC_V1";
 const RECOVERY_KEY="PT_CVS_ADMIN_SYNC_RECOVERY_V2";
 const TTL=30*60*1000, WAIT_LIMIT=16*60*1000;
 let leaving=false, running=false;
 root.addEventListener?.("pagehide",()=>{leaving=true;});
 root.addEventListener?.("pageshow",()=>{leaving=false;});
 function count(n){return Number.isFinite(Number(n))?Math.max(0,Math.floor(Number(n))):0;}
 function notify(teamId){
  if(!teamId)return;
  try{root.localStorage.setItem(SIGNAL_KEY,JSON.stringify({teamId:String(teamId),at:Date.now(),nonce:Math.random().toString(36).slice(2)}));}catch(_){}
 }
 function recovery(){
  try{
   const x=JSON.parse(root.sessionStorage.getItem(RECOVERY_KEY)||"null");
   return x?.active===true && Date.now()-Number(x.at)>=0 && Date.now()-Number(x.at)<TTL ? x:null;
  }catch(_){return null;}
 }
 function checkpoint(totals){
  try{root.sessionStorage.setItem(RECOVERY_KEY,JSON.stringify({active:true,at:Date.now(),totals}));}catch(_){}
 }
 function clearRecovery(){try{root.sessionStorage.removeItem(RECOVERY_KEY);}catch(_){}}
 function locked(error){return error?.status===409 && (error.code==="SYNC_ALREADY_RUNNING" || error.message==="SYNC_ALREADY_RUNNING");}
 const defaultSleep=ms=>new Promise(resolve=>root.setTimeout(resolve,ms));
 async function run(syncNow,onProgress=function(){},maxRounds=400,options={}){
  if(running)throw Error("ADMIN_SYNC_IN_PROGRESS");
  running=true;
  const limit=Math.max(1,Math.min(400,count(maxRounds)||1));
  const recovered=options.resume?recovery():null;
  const totals={processed:0,storesChanged:0,resolved:0,queued:0,rounds:0,remaining:null,reason:"",teamId:"",...(recovered?.totals||{})};
  totals.reason="";
  const sleep=options.sleep||defaultSleep, history=options.history;
  let result=null, busyRechecks=0, attempts=0, waitStarted=null, waitPolls=0;
  const report=phase=>{checkpoint(totals);onProgress({...totals,phase});};
  async function waitUnlock(afterConflict=false){
   if(waitStarted===null)waitStarted=Date.now();
   if(afterConflict)await sleep(1500);
   for(;;){
    if(Date.now()-waitStarted>=WAIT_LIMIT || ++waitPolls>200)throw Error("SYNC_WAIT_TIMEOUT");
    report("WAIT_LOCK");
    if(typeof history==="function"){
     const state=await history();
     if(!state?.syncState || state.syncState.active===false)return;
    }else{await sleep(5000);return;}
    await sleep(5000);
   }
  }
  try{
   checkpoint(totals);
   if(recovered && typeof history==="function")await waitUnlock();
   while(attempts<limit){
    checkpoint(totals);
    try{result=await syncNow(true);}
    catch(error){if(!locked(error))throw error;await waitUnlock(true);continue;}
    if(!result||result.ok!==true)throw Error("SYNC_FAILED");
    waitStarted=null;waitPolls=0;attempts++;totals.rounds++;
    totals.processed+=count(result.outbound?.processed);
    totals.storesChanged+=count(result.inbound?.storesChanged);
    totals.resolved+=count(result.reportConfigLww?.resolved);
    const e=result.visitExpiry;
    const fp=result.fieldPolicy;
    if(fp&&(count(fp.remaining)||count(fp.unresolved)||count(fp.managedPending)||(count(fp.resolved)&&e?.deferred))){
     if(e?.teamId)totals.teamId=e.teamId;
     totals.queued+=count(e?.queued);
     totals.remaining=e?Math.max(0,count(e.eligible)-count(e.queued)):null;
     if(count(fp.resolved)>0 && (count(fp.remaining)||count(fp.managedPending)||e?.deferred) &&
        !count(fp.unmanagedPending)&&!count(result.reportConfigLww?.unresolved)&&attempts<limit){
      report("RECHECK_OUTBOX");continue;
     }
     totals.reason=count(fp.unresolved)?"FIELD_POLICY_UNVERIFIED":"FIELD_POLICY_PENDING";
     break;
    }
    if(!e){if(totals.teamId)totals.reason="POLICY_CHANGED";break;}
    if(e.mode!=="ON"){if(totals.teamId)totals.reason="POLICY_CHANGED";break;}
    if(e.error){totals.reason=e.error;break;}
    if(!e.teamId || (totals.teamId&&totals.teamId!==e.teamId)){totals.reason="POLICY_CHANGED";break;}
    totals.teamId=e.teamId;
    const queued=count(e.queued);
    totals.queued+=queued;
    totals.remaining=Math.max(0,count(e.eligible)-queued);
    checkpoint(totals);
    // The expiry decision is made BEFORE processOutbox. If that round
    // drained the queue, re-read fresh upstream state instead of stopping.
    if(e.deferred==="OUTBOX_BUSY" && !count(result.pending) &&
       !count(result.reportConfigLww?.unresolved) &&
       (e.teamId==="ALL" || !count(result.conflicts))){
     if(++busyRechecks>3){totals.reason="OUTBOX_BUSY";break;}
     if(attempts>=limit){totals.reason="ROUND_LIMIT";break;}
     report("RECHECK_OUTBOX");await sleep(300);continue;
    }
    busyRechecks=0;
    if(e.deferred){totals.reason=e.deferred;break;}
    if(count(result.pending)||(e.teamId!=="ALL" && count(result.conflicts))||count(result.reportConfigLww?.unresolved)){
     totals.reason="SYNC_PENDING_OR_CONFLICT";break;
    }
    if(queued>count(result.outbound?.processed)){totals.reason="PROJECTION_UNCONFIRMED";break;}
    // Always verify the final continuous batch against a subsequent fresh
    // inbound snapshot. A queued count is not itself proof of completion.
    if(queued>0 && e.continuous===true){
     if(attempts>=limit){totals.reason="ROUND_LIMIT";break;}
     report(totals.remaining?"RUNNING":"VERIFY_FINAL");continue;
    }
    if(e.teamId==="ALL" && e.availableRemaining===0 && totals.remaining){
     totals.reason="TEAMS_BLOCKED";break;
    }
    if(!totals.remaining){
     if(count(e.blocked)||count(e.versionMismatch)||count(e.invalidDate)||count(e.futureDate))
      totals.reason="SKIPPED_UNVERIFIED";
     break;
    }
    if(!queued){totals.reason="NO_PROGRESS";break;}
    totals.reason="PILOT_LIMIT";break;
   }
   return {...result,adminExpiry:totals};
  }catch(error){
   error.adminExpiry={...totals,reason:"SYNC_REQUEST_FAILED"};
   throw error;
  }finally{
   if(!leaving)clearRecovery();
   notify(totals.teamId || (recovered?"ALL":""));
   running=false;
  }
 }
 root.CVSAdminExpiry={run,SIGNAL_KEY,RECOVERY_KEY,recovery,clearRecovery};
})(typeof window!=="undefined"?window:globalThis);
