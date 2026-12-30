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

 // Owner panel wording, written in English by index.html, shown in the chosen language: [English, Thai, Burmese].
 const WORDS=[
  ['SUBSCRIPTION ACTIVE','ใช้งานอยู่','သုံးနေဆဲ'],['SUBSCRIPTION EXPIRED','หมดอายุแล้ว','သက်တမ်းကုန်ပြီ'],['NOT ACTIVATED','ยังไม่เปิดใช้','မဖွင့်ရသေးပါ'],['No active days','ไม่มีวันคงเหลือ','ကျန်ရက် မရှိပါ'],
  ['START DATE','วันเริ่ม','စရက်'],['EXPIRY DATE','วันหมดอายุ','ကုန်ရက်'],['Not activated','ยังไม่เปิดใช้','မဖွင့်ရသေးပါ'],
  ['All Normal Staff accounts share this subscription. Dates and times are shown in Thailand time (UTC+7). Manual Staff Website Access Control remains a separate switch.','พนักงานทุกบัญชีใช้ร่วมกัน เวลาเป็นเวลาไทย การเปิด-ปิดเว็บพนักงานเป็นสวิตช์แยกต่างหาก','Staff အကောင့်အားလုံး မျှသုံးပါတယ်။ အချိန်က ထိုင်းစံတော်ချိန်ပါ။ Staff website ဖွင့်/ပိတ် ခလုတ်က သပ်သပ်ပါ။'],
  ['🗓️ Owner Date Control','🗓️ กำหนดวันเอง','🗓️ ရက်စွဲ ကိုယ်တိုင်သတ်မှတ်'],
  ['Set the exact dates that the shared Staff subscription should cover. The expiry date remains valid through the end of that day (Thailand time).','เลือกวันเริ่มและวันหมดอายุ ใช้ได้ถึงสิ้นวันหมดอายุ (เวลาไทย)','စရက်နဲ့ ကုန်ရက် ရွေးပါ။ ကုန်ရက် ညသန်းခေါင်အထိ သုံးလို့ရပါတယ် (ထိုင်းအချိန်)။'],
  ['Save Subscription Dates','บันทึกวันที่','ရက်စွဲ သိမ်းမယ်'],['Saving dates…','กำลังบันทึก…','သိမ်းနေပါတယ်…'],['Saving…','กำลังบันทึก…','သိမ်းနေပါတယ်…'],
  ['Currency / ငွေကြေး','สกุลเงิน','ငွေကြေး'],['Pro Currency / ငွေကြေး','สกุลเงิน','ငွေကြေး'],['Monthly fee','ค่ารายเดือน','လစဉ်ကြေး'],['Bank QR image','รูป Bank QR','Bank QR ပုံ'],
  ['Choose a new image to replace the currently saved Bank QR. The replacement becomes active only after you press Save fee and Bank QR.','เลือกรูปใหม่เพื่อเปลี่ยน QR แล้วกดบันทึก','QR ပြောင်းချင်ရင် ပုံအသစ်ရွေးပြီး “သိမ်းမယ်” ကို နှိပ်ပါ။'],
  ['Replace Bank QR','เปลี่ยน Bank QR','Bank QR ပြောင်းမယ်'],['Save fee and Bank QR','บันทึกค่าบริการและ QR','ကြေးနဲ့ QR သိမ်းမယ်'],
  ['Pro Monthly · 1 month','ราคา Pro 1 เดือน','Pro ၁ လ ဈေး'],['Pro Yearly Discount · Annual discount (%)','ส่วนลดรายปี (%)','တစ်နှစ်စာ လျှော့ဈေး (%)'],['Pro Yearly · 1 year (calculated)','ราคา Pro 1 ปี (คำนวณให้)','Pro ၁ နှစ် ဈေး (အလိုလို တွက်)'],['Save Pro Prices','บันทึกราคา Pro','Pro ဈေး သိမ်းမယ်'],
  ['Set the yearly discount percentage. The 1-year price is calculated from 12 monthly payments.','ราคา 1 ปี คิดจาก 12 เดือนแล้วหักส่วนลด','၁ နှစ်ဈေးကို ၁၂ လစာကနေ လျှော့ဈေးနှုတ်ပြီး တွက်ပါတယ်။'],
  ['Shared Pro is not active.','ยังไม่ได้เปิด Pro','Pro မဖွင့်ရသေးပါ။'],['Loading Shared Pro status…','กำลังโหลด…','ဖွင့်နေပါတယ်…'],['Loading subscription…','กำลังโหลด…','ဖွင့်နေပါတယ်…'],['Loading payment requests…','กำลังโหลด…','ဖွင့်နေပါတယ်…'],
  ['No payment requests yet.','ยังไม่มีคำขอ','တောင်းဆိုမှု မရှိသေးပါ။'],['No Pro payment requests yet.','ยังไม่มีคำขอ','တောင်းဆိုမှု မရှိသေးပါ။'],
  ['✓ Approve · 1 month','✓ อนุมัติ · 1 เดือน','✓ လက်ခံ · ၁ လ'],['✓ Approve · 1 year','✓ อนุมัติ · 1 ปี','✓ လက်ခံ · ၁ နှစ်'],['✕ Reject','✕ ปฏิเสธ','✕ ပယ်မယ်'],
  ['Payment approved. All Staff access has been reactivated.','อนุมัติแล้ว พนักงานทุกคนใช้ได้','လက်ခံပြီးပါပြီ။ Staff အားလုံး ပြန်သုံးလို့ရပါပြီ။'],['Payment rejected.','ปฏิเสธแล้ว','ပယ်ပြီးပါပြီ။'],
  ['Payment approved. Shared Staff Pro has been activated/extended for all Staff accounts.','อนุมัติแล้ว เปิด Pro ให้ทุกบัญชี','လက်ခံပြီးပါပြီ။ Staff အားလုံးအတွက် Pro ဖွင့်ပေးပြီးပါပြီ။'],['Payment request rejected.','ปฏิเสธคำขอแล้ว','တောင်းဆိုမှုကို ပယ်ပြီးပါပြီ။'],
  ['Subscription dates saved successfully. Staff coverage now follows the selected dates.','บันทึกวันที่แล้ว','ရက်စွဲ သိမ်းပြီးပါပြီ။'],['Pro prices saved. All Staff accounts will now see the updated prices.','บันทึกราคา Pro แล้ว','Pro ဈေး သိမ်းပြီးပါပြီ။'],
  ['Saved and verified. The previous Bank QR has been replaced in the active subscription record; Staff now receive only the new QR.','บันทึกค่าบริการและ QR แล้ว','ကြေးနဲ့ QR သိမ်းပြီးပါပြီ။'],
  ['Bank QR image is ready. Press Save fee and Bank QR to store it.','รูปพร้อมแล้ว กดบันทึก','QR ပုံ အဆင်သင့်ပါပြီ။ “သိမ်းမယ်” ကို နှိပ်ပါ။']
 ];
 function localize(rootNode){
  let l='en';try{l=lang}catch(e){}const i=l==='th'?1:l==='my'?2:0;if(!i)return;
  const map=new Map(WORDS.map(w=>[w[0],w[i]]));
  const change=text=>{
   const key=text.trim();if(!key)return text;
   let out=map.get(key),m;
   if(out==null&&(m=key.match(/^(\d+) days? remaining$/)))out=i===1?'เหลือ '+m[1]+' วัน':m[1]+' ရက် ကျန်';
   if(out==null&&(m=key.match(/^Shared Pro active until (.+) Thailand time\.$/)))out=i===1?'Pro ใช้ได้ถึง '+m[1]:'Pro သက်တမ်း '+m[1]+' အထိ';
   if(out==null&&/ \(Thailand time\)$/.test(key))out=key.replace(' (Thailand time)','');
   return out==null?text:text.replace(key,out);
  };
  const run=()=>{const walk=document.createTreeWalker(rootNode,NodeFilter.SHOW_TEXT);for(let n=walk.nextNode();n;n=walk.nextNode()){const next=change(n.nodeValue);if(next!==n.nodeValue)n.nodeValue=next}};
  run();new MutationObserver(run).observe(rootNode,{childList:true,characterData:true,subtree:true});
 }

 // Puts a run of form fields, first to last, into one card.
 function group(first,last){
  if(!first||!last||first.parentNode!==last.parentNode)return;
  const card=el('div','pro-card');first.before(card);
  for(let n=first;n;){const next=n.nextSibling;card.appendChild(n);if(n===last)break;n=next}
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
  const q=sel=>overlay.querySelector(sel);
  group(q('label[for=ownerStaffSubscriptionCurrency]'),q('#ownerStaffSubscriptionSaveResult'));
  group(q('label[for=ownerStaffProCurrency]'),q('#ownerStaffProSaveResult'));
  const replace=q('#ownerStaffSubscriptionReplaceQr');if(replace){replace.classList.remove('gold');replace.classList.add('pro-btn','pro-ghost')}
  new MutationObserver(()=>{const n=requests.querySelectorAll('.pay-card[data-status=pending]').length;count.textContent=n;count.hidden=!n}).observe(requests,{childList:true,subtree:true});
  // Results of Approve/Reject are written inside other tabs, so repeat them where the Owner is.
  let toast=null,timer=0;
  ['#ownerStaffSubscriptionSaveResult','#ownerStaffProStatus'].forEach(sel=>{
   const n=overlay.querySelector(sel);if(!n)return;
   new MutationObserver(()=>{
    const text=n.textContent.trim();if(requests.hidden||!/approved|rejected|review|failed|could not|อนุมัติ|ปฏิเสธ|လက်ခံပြီး|ပယ်/i.test(text))return;
    toast&&toast.remove();toast=el('div','pro-toast',text);toast.setAttribute('role','status');overlay.appendChild(toast);
    clearTimeout(timer);timer=setTimeout(()=>toast&&toast.remove(),5000);
   }).observe(n,{childList:true,characterData:true,subtree:true});
  });
  localize(overlay.querySelector('.pro-body'));
  const qr=overlay.querySelector('#ownerStaffSubscriptionQrPreview');if(qr)qr.addEventListener('click',()=>zoom(qr.src));
 }

 window.PDKProUI={tr,el,zoom,payCard,ownerTabs};
})();
