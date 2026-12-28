/* Customer Visits: groups still pending at 18:05 Bangkok time are completed with exit time 18:05.
   Runs while the Owner or Staff site is open; if it was closed, it catches up on the next open
   and still records 18:05 of the entry day. Groups entered at or after 18:05 are left for manual check-out. */
(function(){
  'use strict';
  const TIME='18:05';
  const bkkDay=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok'}).format(new Date(ms));
  const cutoffFor=entryAt=>{const entry=Date.parse(entryAt||'');if(!Number.isFinite(entry))return null;const cut=Date.parse(bkkDay(entry)+'T'+TIME+':00+07:00');return entry<cut?cut:null};
  let busy=false;
  async function run(){
    if(busy||typeof sb==='undefined'||!sb||typeof currentUser==='undefined'||!currentUser)return;
    busy=true;
    try{
      const {data,error}=await sb.from('customer_visit_logs').select('id,entry_at,status').eq('status','pending');
      if(error)throw error;
      let changed=0;
      for(const row of data||[]){
        const cut=cutoffFor(row.entry_at);if(cut===null||Date.now()<cut)continue;
        /* status filter: never overwrite a group somebody has just checked out by hand */
        const result=await sb.from('customer_visit_logs').update({status:'completed',exit_at:new Date(cut).toISOString()}).eq('id',row.id).eq('status','pending');
        if(result.error)throw result.error;
        changed++;
      }
      if(changed){
        if(document.getElementById('staffCvHistory')&&typeof loadStaffCustomerVisits==='function')loadStaffCustomerVisits();
        if(document.getElementById('visitHistory')&&typeof loadCustomerVisits==='function')loadCustomerVisits();
      }
    }catch(e){console.warn('18:05 auto check-out failed:',e&&e.message||e)}
    finally{busy=false}
  }
  window.pdkAutoCheckout=run;
  setInterval(run,30000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')run()});
  setTimeout(run,5000);
})();
