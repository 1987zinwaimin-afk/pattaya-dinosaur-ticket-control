/* Upgraded to Pro: shared helpers. Payment logic stays in index.html / staff.html. */
(function(){
 'use strict';
 const tr=(en,th,my)=>{let l='en';try{l=lang}catch(e){}return l==='th'?th:l==='my'?my:en};
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};

 function zoom(src){
  const box=el('div','pro-zoom'),img=el('img');img.src=src;img.alt='';box.appendChild(img);box.onclick=()=>box.remove();document.body.appendChild(box);
 }

 // One payment request. Returns the card and the box the action buttons go into.
 function payCard(p){
  const card=el('div','pay-card');card.dataset.status=p.status;
  const top=el('div','pay-top'),who=el('div','pay-who',p.staff_name);who.appendChild(el('small',null,'ID '+p.staff_id));
  const status={pending:tr('Waiting','รอตรวจ','စစ်ရန်'),approved:tr('Approved','อนุมัติ','လက်ခံပြီး'),rejected:tr('Rejected','ปฏิเสธ','ပယ်ပြီး')}[p.status]||p.status;
  top.append(who,el('span','pay-badge '+p.status,status));
  const amount=el('div','pay-amount',p.amount);if(p.plan)amount.appendChild(el('small',null,p.plan==='yearly'?tr('Yearly','รายปี','၁ နှစ်'):tr('Monthly','รายเดือน','၁ လ')));
  const date=el('span','pay-date',new Date(p.submitted_at).toLocaleString('en-GB',{timeZone:'Asia/Bangkok',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}));
  const actions=el('div','actions');
  card.append(top,amount,date,actions);
  return {card,actions};
 }

 // Splits the Owner sheet into Requests, Subscription and Pro tabs without changing its controls.
 function ownerTabs(overlay){
  const content=overlay.querySelector('#ownerSharedProManagerContent'),sub=overlay.querySelector('#ownerStaffSubscriptionPanel'),pro=overlay.querySelector('#ownerStaffProSettings');
  if(!content||!sub||!pro)return;
  const requests=el('div','pro-pane');
  const lists=[['#ownerStaffProPayments',tr('⭐ Pro payments','⭐ การชำระ Pro','⭐ Pro ငွေပေးချေမှု')],['#ownerStaffSubscriptionPayments',tr('💳 Monthly fee payments','💳 ค่าบริการรายเดือน','💳 လစဉ်ကြေး ပေးချေမှု')]];
  lists.forEach(([sel,title])=>{const n=overlay.querySelector(sel);if(n){n.classList.remove('subtle');requests.append(el('h4','pro-group',title),n)}});
  const panes=[requests,el('div','pro-pane'),el('div','pro-pane')];panes[1].appendChild(sub);panes[2].appendChild(pro);
  const tabs=el('div','pro-tabs');tabs.setAttribute('role','tablist');
  const names=[['📥',tr('Requests','คำขอ','တောင်းဆိုမှု')],['📅',tr('Subscription','ค่ารายเดือน','လစဉ်ကြေး')],['⭐',tr('Pro prices','ราคา Pro','Pro ဈေး')]];
  const count=el('span','pro-count');count.hidden=true;
  const buttons=names.map(([icon,label],i)=>{
   const b=el('button');b.type='button';b.setAttribute('role','tab');
   const first=el('span',null,icon+' ');if(i===0)first.appendChild(count);
   b.append(first,el('span',null,label));
   b.onclick=()=>show(i);tabs.appendChild(b);return b;
  });
  const show=i=>{panes.forEach((p,j)=>{p.hidden=j!==i;buttons[j].setAttribute('aria-selected',String(j===i))})};
  content.append(tabs,...panes);show(0);
  new MutationObserver(()=>{const n=requests.querySelectorAll('.pay-card[data-status=pending]').length;count.textContent=n;count.hidden=!n}).observe(requests,{childList:true,subtree:true});
  // Results of Approve/Reject are written inside other tabs, so repeat them where the Owner is.
  let toast=null,timer=0;
  ['#ownerStaffSubscriptionSaveResult','#ownerStaffProStatus'].forEach(sel=>{
   const n=overlay.querySelector(sel);if(!n)return;
   new MutationObserver(()=>{
    const text=n.textContent.trim();if(requests.hidden||!/approved|rejected|review|failed|could not/i.test(text))return;
    toast&&toast.remove();toast=el('div','pro-toast',text);toast.setAttribute('role','status');overlay.appendChild(toast);
    clearTimeout(timer);timer=setTimeout(()=>toast&&toast.remove(),5000);
   }).observe(n,{childList:true,characterData:true,subtree:true});
  });
  const qr=overlay.querySelector('#ownerStaffSubscriptionQrPreview');if(qr)qr.addEventListener('click',()=>zoom(qr.src));
 }

 window.PDKProUI={tr,el,zoom,payCard,ownerTabs};
})();
