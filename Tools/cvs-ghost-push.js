/* Ghost Push transport. No network calls or store mutations. */
(function(root){
  'use strict';
  const limit=6000;
  const string=v=>String(v==null?'':v);
  const account=v=>{const k=string(v).trim().toUpperCase();return ({BIGCMINI:'MINI BIG C','LOTUS GO FRESH':"LOTUS'S GO FRESH"})[k]||k;};
  const code=(v,a)=>{const k=string(v).trim();return a==='7-ELEVEN'&&/^\d{1,5}$/.test(k)?k.padStart(5,'0'):k;};
  function matches(place,report){
    const a=account(report.account);
    return a!==''&&account(place.account)===a&&code(place.number,a)!==''&&code(place.number,a)===code(report.branchCode,a)&&string(place.account_name).trim()!==''&&string(place.account_name).trim()===string(report.branchName).trim();
  }
  function findStore(places,report){
    const id=string(report.placeId).trim();
    const rows=(Array.isArray(places)?places:[]).filter(p=>p&&(id?string(p.id)===id:matches(p,report)));
    return rows.length===1&&matches(rows[0],report)?rows[0]:null;
  }
  function coordinates(p){
    if(!p)return null;
    let lat=p.lat,lng=p.lng;
    if(lat==null&&lng==null&&typeof p.location==='string'){
      const parts=p.location.split(',');if(parts.length!==2)return null;[lat,lng]=parts;
    }
    if(lat==null||lng==null||!string(lat).trim()||!string(lng).trim()||typeof lat==='boolean'||typeof lng==='boolean')return null;
    lat=Number(lat);lng=Number(lng);
    return Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lng)&&Math.abs(lng)<=180?{lat,lng}:null;
  }
  function prepare(source,report,place,isAndroid){
    if(!isAndroid)return {error:'Ghost Push ใช้งานบน Android เท่านั้น'};
    if(!place||!matches(place,report))return {error:'ไม่พบข้อมูลร้านที่ตรงกับรายงาน'};
    const xy=coordinates(place);
    if(!xy)return {error:'ร้านนี้ไม่มีพิกัดที่ถูกต้อง'};
    const text=string(report.reportText),date=string(report.reportDateISO);
    if(!text.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!['phantom-cvs','sme-cvs'].includes(source))return {error:'ข้อมูลรายงานหรือวันที่ไม่ครบ'};
    const a=account(report.account);
    const fields=[['lat',xy.lat],['lng',xy.lng],['account',a],['branchCode',code(report.branchCode,a)],['shopName',string(report.branchName)],['date',date]];
    function url(withText){
      const params=[['v','1'],['source',source],...(withText?[['text',text]]:[]),...fields];
      return 'intent://push?'+params.map(([k,v])=>k+'='+encodeURIComponent(v)).join('&')+'#Intent;scheme=ghostpush;package=com.phantom.ghostpush;end';
    }
    try{
      const clipboardText=text+"\n\n"+xy.lat+","+xy.lng;
      let result=url(true);
      if(result.length<=limit)return {url:result,fallback:false,clipboardText};
      result=url(false);
      return result.length<=limit?{url:result,fallback:true,clipboardText}:{error:'ข้อมูลร้านยาวเกินขนาด Deep Link'};
    }catch(_){return {error:'ข้อมูลรายงานมีอักขระที่ไม่รองรับ'};}
  }
  const api=Object.freeze({prepare,findStore,coordinates});
  if(typeof module==='object'&&module.exports)module.exports=api;else root.CVSGhostPush=api;
})(typeof window==='undefined'?globalThis:window);
