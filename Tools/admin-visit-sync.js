(function(root){
 "use strict";
 const SIGNAL_KEY="PT_CVS_ADMIN_EXPIRY_SYNC_V1";
 function count(n){return Number.isFinite(Number(n))?Math.max(0,Math.floor(Number(n))):0;}
 function notify(teamId){
  if(!teamId)return;
  try{root.localStorage.setItem(SIGNAL_KEY,JSON.stringify({teamId:String(teamId),at:Date.now(),nonce:Math.random().toString(36).slice(2)}));}catch(_){}
 }
 // Keep the original server-side batch, authorization, lease and conflict checks.
 // Do not retry ambiguous failures or spin on a blocked/no-progress result.
 async function run(syncNow,onProgress=function(){},maxRounds=400){
  const limit=Math.max(1,Math.min(400,count(maxRounds)||1));
  const totals={processed:0,storesChanged:0,resolved:0,queued:0,rounds:0,remaining:0,reason:"",teamId:""};
  let result=null;
  try{
   for(let i=0;i<limit;i++){
    result=await syncNow(true);
    if(!result||result.ok!==true)throw Error("SYNC_FAILED");
    totals.rounds++;
    totals.processed+=count(result.outbound?.processed);
    totals.storesChanged+=count(result.inbound?.storesChanged);
    totals.resolved+=count(result.reportConfigLww?.resolved);
    const e=result.visitExpiry;
    if(!e){if(totals.teamId)totals.reason="POLICY_CHANGED";break;}
    if(e.mode!=="ON"){if(totals.teamId)totals.reason="POLICY_CHANGED";break;}
    if(e.error){totals.reason=e.error;break;}
    if(!e.teamId || (totals.teamId&&totals.teamId!==e.teamId)){totals.reason="POLICY_CHANGED";break;}
    totals.teamId=e.teamId;
    const queued=count(e.queued);
    totals.queued+=queued;
    // queued is a D1 transition, not necessarily a completed Sheet projection.
    totals.remaining=Math.max(0,count(e.eligible)-queued);
    if(e.deferred){totals.reason=e.deferred;break;}
    if(count(result.pending)||(e.teamId!=="ALL" && count(result.conflicts))||count(result.reportConfigLww?.unresolved)){
     totals.reason="SYNC_PENDING_OR_CONFLICT";break;
    }
    if(queued>count(result.outbound?.processed)){totals.reason="PROJECTION_UNCONFIRMED";break;}
    if(e.teamId==="ALL" && e.availableRemaining===0 && totals.remaining){
     totals.reason="TEAMS_BLOCKED";break;
    }
    if(!totals.remaining){
     // A non-eligible visited row may still be blocked or have a bad date.
     if(count(e.blocked)||count(e.versionMismatch)||count(e.invalidDate)||count(e.futureDate))
      totals.reason="SKIPPED_UNVERIFIED";
     break;
    }
    if(!queued){totals.reason="NO_PROGRESS";break;}
    // Only automatically continue under the explicitly selected continuous policy.
    if(e.continuous!==true){totals.reason="PILOT_LIMIT";break;}
    if(i+1>=limit){totals.reason="ROUND_LIMIT";break;}
    onProgress({...totals});
   }
   return {...result,adminExpiry:totals};
  }catch(error){
   // The server may have accepted the last request even if its reply was lost.
   // Report partial results, never retry it blindly.
   error.adminExpiry={...totals,reason:"SYNC_REQUEST_FAILED"};
   throw error;
  }finally{notify(totals.teamId);}
 }
 root.CVSAdminExpiry={run,SIGNAL_KEY};
})(typeof window!=="undefined"?window:globalThis);
