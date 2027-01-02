/* Who added how many to each Playing / Entry ticket today, and when. */
(function(){
 'use strict';
 const L=(en,th,my)=>{const l=typeof lang!=='undefined'?lang:'en';return l==='th'?th:l==='my'?my:en};
 const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok'}).format(new Date());
 const clock=v=>new Date(v).toLocaleTimeString('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'});
 const signed=n=>(n>0?'+':'−')+Math.abs(n).toLocaleString();
 const safe=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

 // {ticketId: [{name, total, last, entries:[{delta, at}]}]}
 async function load(client,ids){
  const out={};
  if(!client||!ids.length)return out;
  const {data,error}=await client.from('ticket_quantity_log').select('ticket_id,user_id,staff_name,delta,created_at')
   .eq('business_date',today()).in('ticket_id',ids).order('created_at',{ascending:true}).limit(5000);
  if(error){console.warn('Ticket entry log unavailable',error.message||error);return out}
  for(const r of data||[]){
   const people=out[r.ticket_id]||(out[r.ticket_id]=[]),key=r.staff_name;
   let p=people.find(x=>x.name===key);
   if(!p)people.push(p={name:key,total:0,last:r.created_at,entries:[]});
   p.total+=Number(r.delta)||0;p.last=r.created_at;p.entries.push({delta:Number(r.delta)||0,at:r.created_at});
  }
  return out;
 }

 // Who the tickets still counted belong to. A reduction comes off the same
 // person first; any other excess comes off whoever added most recently.
 function holdings(people,quantity){
  const held=people.map(p=>{let count=0,at='';for(const e of p.entries){if(e.delta>0){count+=e.delta;at=e.at}else count=Math.max(0,count+e.delta)}return {name:p.name,count,at}});
  let extra=held.reduce((s,p)=>s+p.count,0)-Number(quantity||0);
  for(const p of held.slice().sort((a,b)=>new Date(b.at||0)-new Date(a.at||0))){
   if(extra<=0)break;
   const cut=Math.min(p.count,extra);p.count-=cut;extra-=cut;
  }
  return held.filter(p=>p.count>0);
 }

 // Lines printed under a ticket on the Save / Share report image (no +/−).
 function reportLines(people,quantity){
  if(!people||!people.length)return [];
  const held=holdings(people,quantity),unit=L('tickets','ใบ','စောင်');
  const lines=held.map(p=>'👤 '+p.name+'  '+p.count.toLocaleString()+' '+unit+'  ('+clock(p.at)+')');
  const rest=Number(quantity||0)-held.reduce((s,p)=>s+p.count,0);
  if(rest>0&&lines.length)lines.push(L('No record','ไม่มีบันทึก','မှတ်တမ်းမရှိ')+'  '+rest.toLocaleString()+' '+unit);
  return lines;
 }

 window.PDKEntryLog={load,reportLines};

 // Owner screen: show the same breakdown on each ticket card.
 if(!window.PDK_SHOW_ENTRY_LOG)return;
 let cache={},signature='',timer=0,channel=null;
 const cards=()=>[...document.querySelectorAll('#ticketCards article.ticket')]
  .map(card=>({card,id:card.querySelector('[data-qty]')?.dataset.qty})).filter(x=>x.id);
 const active=()=>typeof page!=='undefined'&&(page==='playing'||page==='entry')&&typeof currentRole!=='undefined'&&currentRole==='owner'&&!(typeof backdateEntryDate!=='undefined'&&backdateEntryDate);

 function paint(){
  for(const {card,id} of cards()){
   let box=card.querySelector('.pdk-who');
   const people=(cache[id]||[]);
   if(!people.length){box?.remove();continue}
   const html=people.map(p=>'<details data-name="'+safe(p.name)+'"><summary><span>👤 '+safe(p.name)+'</span><b>'+signed(p.total)+'</b><small>'+clock(p.last)+'</small></summary><ul>'+p.entries.slice().reverse().map(e=>'<li><span>'+clock(e.at)+'</span><b>'+signed(e.delta)+'</b></li>').join('')+'</ul></details>').join('');
   if(!box){box=document.createElement('div');box.className='pdk-who';const row=card.querySelector('.soldrow');row?row.after(box):card.querySelector('.ticket-body')?.append(box)}
   if(box.dataset.html===html)continue;
   const open=new Set([...box.querySelectorAll('details[open]')].map(d=>d.dataset.name));
   box.dataset.html=html;box.innerHTML=html;
   box.querySelectorAll('details').forEach(d=>{if(open.has(d.dataset.name))d.open=true});
  }
 }

 async function refresh(){
  if(!active()||typeof sb==='undefined'||!sb)return;
  const ids=cards().map(x=>x.id);if(!ids.length)return;
  cache=await load(sb,ids);paint();
  if(!channel&&typeof sb.channel==='function'){
   channel=sb.channel('pdk-entry-log').on('postgres_changes',{event:'*',schema:'public',table:'ticket_quantity_log'},()=>schedule(true)).subscribe();
  }
 }
 function schedule(force){if(force)signature='';clearTimeout(timer);timer=setTimeout(refresh,700)}

 new MutationObserver(()=>{
  if(!active()){signature='';return}
  const next=page+'|'+cards().map(x=>x.id+':'+(x.card.querySelector('.soldrow strong')?.textContent||'')).join(',');
  if(next!==signature){signature=next;clearTimeout(timer);timer=setTimeout(refresh,700)}
  paint();
 }).observe(document.body,{childList:true,subtree:true});
})();
