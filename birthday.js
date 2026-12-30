/* Birthday postcard for Owner and Staff. Names only come from get_todays_birthdays(). */
(function(){
 'use strict';
 const CARD='/birthday-card-v1.jpg';
 let list=[],tomorrow=[],checking=false,lastCheck=0,lastUser='',stopFireworks=null,entryPending=true;
 const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok'}).format(new Date());
 const user=()=>{try{return currentUser&&currentUser.id?currentUser:null}catch(e){return null}};
 const tr=(en,th,my)=>{let l='en';try{l=lang}catch(e){}return l==='th'?th:l==='my'?my:en};
 const signature=()=>list.concat(tomorrow).map(x=>x.staff_id).join(',');
 // One postcard display per scheduled Bangkok-time entry window and Staff account.
 let hiddenAt=0;
 const currentWindow=()=>{const p=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());const h=Number(p.find(x=>x.type==='hour')?.value||0),m=Number(p.find(x=>x.type==='minute')?.value||0),t=h*60+m;return t>=17*60?'17':t>=12*60?'12':t>=9*60?'09':null};
 const windowKey=(id,slot)=>'pdk-birthday-shown:'+id+':'+today()+':'+slot;
 const alreadyShown=(id,slot)=>{try{return localStorage.getItem(windowKey(id,slot))==='1'}catch(e){return false}};
 const markShown=(id,slot)=>{try{localStorage.setItem(windowKey(id,slot),'1')}catch(e){}};
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};

 const CSS=`
 #pdkBirthday{position:fixed;inset:0;z-index:2147482000;overflow-y:auto;background:rgba(3,10,24,.95);padding:14px 10px calc(20px + env(safe-area-inset-bottom));box-sizing:border-box}
 #pdkBirthday canvas{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2}
 #pdkBirthday .pbd-wrap{max-width:860px;min-height:100%;margin:0 auto;display:flex;flex-direction:column;justify-content:center;gap:12px}
 #pdkBirthday .pbd-title{margin:0;text-align:center;color:#ffe08a;font-size:20px;line-height:1.5;font-weight:900;text-shadow:0 2px 10px #000}
 #pdkBirthday .pbd-card{display:block;width:100%;height:auto;border-radius:14px;box-shadow:0 14px 45px #000b,0 0 30px #f2c86c66;animation:pbdIn .8s cubic-bezier(.2,.8,.2,1) both}
 #pdkBirthday .pbd-hint{margin:-4px 0 0;text-align:center;color:#c8d8e8;font-size:12px}
 #pdkBirthday.pbd-zoom .pbd-card{position:fixed;left:50%;top:50%;z-index:1;width:min(96vh,144vw);max-width:none;transform:translate(-50%,-50%) rotate(90deg);animation:none}
 #pdkBirthday.pbd-zoom .pbd-close,#pdkBirthday.pbd-zoom .pbd-title,#pdkBirthday.pbd-zoom .pbd-hint{visibility:hidden}
 #pdkBirthday .pbd-close{width:100%;min-height:50px;border:0;border-radius:14px;background:#e4b65c;color:#17283a;font-size:16px;font-weight:900;cursor:pointer;position:relative;z-index:3}
 @media(orientation:landscape){#pdkBirthday .pbd-card{max-width:min(100%,105vh);margin:0 auto}#pdkBirthday.pbd-zoom .pbd-card{width:min(96vw,144vh);transform:translate(-50%,-50%);margin:0}}
 #pdkBirthday .pbd-actions{display:flex;flex-wrap:wrap;gap:8px;position:relative;z-index:3}
 #pdkBirthday .pbd-actions button{flex:1 1 30%;min-height:46px;margin:0;padding:6px 8px;border:1px solid #f4d88e;border-radius:12px;background:#17395a;color:#fff;font-size:14px;font-weight:800;cursor:pointer}
 #pdkBirthday .pbd-actions button.pbd-wish{flex-basis:100%;background:linear-gradient(135deg,#e0457b,#b4236a);border-color:#ffb3cf}
 #pdkBirthday .pbd-actions button:disabled{opacity:.75;cursor:default}
 #pdkBirthday.pbd-zoom .pbd-actions{visibility:hidden}
 #pdkBirthdayNote{position:fixed;left:10px;right:10px;top:calc(10px + env(safe-area-inset-top));z-index:9500;display:flex;align-items:center;gap:8px;padding:10px 12px;border:1px solid #f4d88e;border-radius:14px;background:#102b43;color:#fff;font-size:14px;font-weight:800;line-height:1.45;box-shadow:0 8px 22px #000a;max-width:560px;margin:0 auto}
 #pdkBirthdayNote span{flex:1}
 #pdkBirthdayNote button{width:36px;min-width:36px;height:36px;min-height:36px;margin:0;padding:0;border:0;border-radius:10px;background:#ffffff22;color:#fff;font-size:18px}
 #pdkBirthdayChip{position:fixed;right:10px;bottom:calc(92px + env(safe-area-inset-bottom));z-index:9000;width:52px;height:52px;border:2px solid #f4d88e;border-radius:50%;background:#102b43;font-size:25px;padding:0;box-shadow:0 6px 18px #0009;cursor:pointer}
 @keyframes pbdIn{from{opacity:0;transform:translateY(60px) scale(.85)}to{opacity:1;transform:none}}
 @media(prefers-reduced-motion:reduce){#pdkBirthday .pbd-card{animation:none}}`;

 function card(name){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  const add=(tag,attrs)=>{const n=document.createElementNS(ns,tag);for(const k in attrs)n.setAttribute(k,attrs[k]);svg.appendChild(n);return n};
  svg.setAttribute('viewBox','0 0 1536 1024');svg.setAttribute('class','pbd-card');svg.setAttribute('role','img');svg.setAttribute('aria-label','Happy Birthday '+name);
  add('image',{href:CARD,width:1536,height:1024});
  add('rect',{x:812,y:446,width:646,height:54,rx:14,fill:'#fdf7ee'});
  const text=add('text',{x:1135,y:486,'text-anchor':'middle','font-size':40,'font-family':'Poppins,Arial,"Noto Sans Thai","Noto Sans Myanmar",sans-serif',fill:'#14245c'});
  text.textContent='Dear ';
  const who=document.createElementNS(ns,'tspan');who.setAttribute('fill','#0b3fb5');who.setAttribute('font-weight','800');who.textContent=name;text.append(who,',');
  if(name.length>22){text.setAttribute('textLength','600');text.setAttribute('lengthAdjust','spacingAndGlyphs')}
  return svg;
 }

 // Same artwork as on screen, drawn to a JPEG so it can be saved or shared.
 function picture(name){
  return new Promise((resolve,reject)=>{
   const img=new Image();
   img.onerror=()=>reject(new Error('Card image could not load'));
   img.onload=()=>{
    const c=document.createElement('canvas');c.width=1536;c.height=1024;const g=c.getContext('2d');
    g.drawImage(img,0,0,1536,1024);
    g.fillStyle='#fdf7ee';g.fillRect(812,446,646,54);
    const parts=[['Dear ','400','#14245c'],[name,'800','#0b3fb5'],[',','400','#14245c']];
    const font=(w,s)=>w+' '+s+'px Poppins,Arial,"Noto Sans Thai","Noto Sans Myanmar",sans-serif';
    const width=s=>parts.reduce((sum,p)=>{g.font=font(p[1],s);return sum+g.measureText(p[0]).width},0);
    let size=40;while(size>22&&width(size)>620)size-=2;
    let x=1135-width(size)/2;
    parts.forEach(p=>{g.font=font(p[1],size);g.fillStyle=p[2];g.fillText(p[0],x,486);x+=g.measureText(p[0]).width});
    c.toBlob(b=>b?resolve(b):reject(new Error('Card image could not be made')),'image/jpeg',.92);
   };
   img.src=CARD;
  });
 }

 const fileName=name=>'Happy Birthday '+String(name).replace(/[^\p{L}\p{M}\p{N} ]/gu,'').trim()+'.jpg';
 const wishKey=person=>'pdk-birthday-wish:'+lastUser+':'+person.staff_id+':'+today();

 async function sendWish(person,button){
  button.disabled=true;button.textContent=tr('Sending…','กำลังส่ง…','ပို့နေပါတယ်…');
  try{
   const body='🎂 Happy Birthday, '+person.display_name+'! 🎉 สุขสันต์วันเกิด · မွေးနေ့မှာ ပျော်ရွှင်ပါစေ';
   const {data,error}=await sb.from('team_chat_messages').insert({sender_id:user().id,recipient_id:person.chat_user_id,body}).select('id').single();
   if(error)throw error;
   try{localStorage.setItem(wishKey(person),'1')}catch(e){}
   button.textContent=tr('✓ Wish sent','✓ ส่งคำอวยพรแล้ว','✓ ဆုတောင်း ပို့ပြီးပါပြီ');
   if(data&&data.id)sb.functions.invoke('notify-staff-login',{body:{action:'chat_message',message_id:data.id}}).catch(e=>console.warn('Wish notification failed:',e.message||e));
  }catch(e){
   console.warn('Birthday wish failed:',e.message||e);
   button.disabled=false;button.textContent=tr('Could not send. Try again','ส่งไม่ได้ ลองอีกครั้ง','မပို့ရပါ၊ ထပ်နှိပ်ပါ');
  }
 }

 function actions(person){
  const box=el('div','pbd-actions'),name=person.display_name;
  const button=(text,cls)=>{const b=el('button',cls,text);b.type='button';box.appendChild(b);return b};
  if(!person.is_me&&person.chat_user_id&&person.chat_user_id!==lastUser){
   const wish=button(tr('💬 Send Happy Birthday','💬 ส่งคำอวยพร','💬 Happy Birthday ပို့မယ်'),'pbd-wish');
   let sent=false;try{sent=!!localStorage.getItem(wishKey(person))}catch(e){}
   if(sent){wish.disabled=true;wish.textContent=tr('✓ Wish sent','✓ ส่งคำอวยพรแล้ว','✓ ဆုတောင်း ပို့ပြီးပါပြီ')}
   else wish.onclick=()=>sendWish(person,wish);
  }
  // Prepare the picture early: phones only allow sharing straight after a tap.
  let blob=null;const ready=picture(name).then(b=>blob=b).catch(e=>{console.warn(e.message||e);return null});
  const save=button(tr('⬇ Save','⬇ บันทึก','⬇ သိမ်းမယ်'));
  save.onclick=async()=>{
   const b=blob||await ready;if(!b){save.textContent=tr('Could not save','บันทึกไม่ได้','မသိမ်းရပါ');return}
   const url=URL.createObjectURL(b),a=el('a');a.href=url;a.download=fileName(name);document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);
   save.textContent=tr('✓ Saved','✓ บันทึกแล้ว','✓ သိမ်းပြီး');
  };
  if(navigator.share&&navigator.canShare){
   const share=button(tr('↗ Share','↗ แชร์','↗ ပို့မယ်'));
   share.onclick=async()=>{
    const b=blob||await ready;if(!b)return;
    const file=new File([b],fileName(name),{type:'image/jpeg'});
    try{if(navigator.canShare({files:[file]}))await navigator.share({files:[file]});else save.click()}
    catch(e){if(e.name!=='AbortError')save.click()}
   };
  }
  return box;
 }

 function note(){
  const old=document.getElementById('pdkBirthdayNote');old&&old.remove();
  if(!tomorrow.length)return;
  const names=tomorrow.map(x=>x.display_name).join(', ');
  const box=el('div');box.id='pdkBirthdayNote';box.setAttribute('data-no-translate','');
  const x=el('button',null,'×');x.type='button';x.setAttribute('aria-label','Close');x.onclick=()=>box.remove();
  box.append(el('span',null,tr("🎈 Tomorrow is "+names+"'s birthday",'🎈 พรุ่งนี้เป็นวันเกิดของ '+names,'🎈 မနက်ဖြန် '+names+' ရဲ့ မွေးနေ့ပါ')),x);
  document.body.appendChild(box);
 }

 function fireworks(canvas){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return ()=>{};
  const g=canvas.getContext('2d');let parts=[],rockets=[],frame=0,id=0,w=0,h=0;
  const colors=['#ffd166','#ff4d6d','#4cc9f0','#80ed99','#c77dff','#ff9e00','#ffffff'];
  const size=()=>{w=canvas.width=innerWidth;h=canvas.height=innerHeight};
  size();addEventListener('resize',size);
  const launch=()=>rockets.push({x:w*(.12+Math.random()*.76),y:h,vy:-(Math.sqrt(2*.12*h*(.55+Math.random()*.3))),c:colors[Math.random()*colors.length|0]});
  const burst=r=>{for(let i=0;i<56;i++){const a=Math.PI*2*i/56,v=1.2+Math.random()*3;parts.push({x:r.x,y:r.y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:1,c:r.c})}};
  const tick=()=>{
   if(frame++%32===0)launch();
   g.globalCompositeOperation='destination-out';g.fillStyle='rgba(0,0,0,.22)';g.fillRect(0,0,w,h);
   g.globalCompositeOperation='lighter';
   rockets=rockets.filter(r=>{r.y+=r.vy;r.vy+=.12;g.fillStyle=r.c;g.fillRect(r.x-1.5,r.y,3,9);if(r.vy>=-1){burst(r);return false}return true});
   parts=parts.filter(p=>{p.x+=p.vx;p.y+=p.vy;p.vy+=.035;p.vx*=.985;p.life-=.013;if(p.life<=0)return false;g.globalAlpha=p.life;g.fillStyle=p.c;g.beginPath();g.arc(p.x,p.y,2.2,0,7);g.fill();g.globalAlpha=1;return true});
   id=requestAnimationFrame(tick);
  };
  launch();launch();tick();
  return ()=>{cancelAnimationFrame(id);removeEventListener('resize',size)};
 }

 function close(){
  const n=document.getElementById('pdkBirthday');if(!n)return;
  if(stopFireworks)stopFireworks();stopFireworks=null;n.remove();
 }

 function open(){
  if(!list.length||document.getElementById('pdkBirthday'))return;
  const root=el('div');root.id='pdkBirthday';root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('data-no-translate','');
  const canvas=el('canvas'),wrap=el('div','pbd-wrap');
  list.forEach(person=>{
   const name=person.display_name,title=person.is_me
    ?tr('🎂 Happy Birthday to you, '+name+'! 🎉','🎂 สุขสันต์วันเกิด '+name+'! 🎉','🎂 '+name+' ရေ မွေးနေ့မှာ ပျော်ရွှင်ပါစေ! 🎉')
    :tr('🎂 Today is '+name+"'s birthday! 🎉",'🎂 วันนี้เป็นวันเกิดของ '+name+'! 🎉','🎂 ဒီနေ့ '+name+' ရဲ့ မွေးနေ့ပါ! 🎉');
   const svg=card(name);
   svg.addEventListener('click',()=>root.classList.toggle('pbd-zoom'));
   wrap.append(el('h2','pbd-title',title),svg,actions(person));
  });
  const btn=el('button','pbd-close',tr('Close','ปิด','ပိတ်မယ်'));btn.type='button';btn.onclick=close;
  wrap.append(el('p','pbd-hint',tr('Tap the card to enlarge','แตะการ์ดเพื่อขยาย','ကတ်ကို နှိပ်ရင် အကြီးကြည့်ရပါမယ်')),btn);
  root.append(canvas,wrap);document.body.appendChild(root);
  stopFireworks=fireworks(canvas);
 }

 function chip(){
  let b=document.getElementById('pdkBirthdayChip');
  if(!list.length){b&&b.remove();return}
  if(b)return;
  b=el('button',null,'🎂');b.id='pdkBirthdayChip';b.type='button';b.setAttribute('aria-label','Birthday card');b.onclick=open;document.body.appendChild(b);
 }

 function reset(){list=[];tomorrow=[];document.getElementById('pdkBirthdayNote')?.remove();const n=document.getElementById('pdkBirthday');if(n){if(stopFireworks)stopFireworks();stopFireworks=null;n.remove()}chip()}

 async function check(force){
  const u=user();
  if(!u){if(lastUser){lastUser='';reset()}return}
  if(checking||(!force&&u.id===lastUser&&Date.now()-lastCheck<600000))return;
  checking=true;
  try{
   let {data,error}=await sb.rpc('get_birthday_overview');
   if(error)({data,error}=await sb.rpc('get_todays_birthdays'));
   if(error)throw error;
   lastUser=u.id;lastCheck=Date.now();
   const rows=(Array.isArray(data)?data:[]).filter(x=>x&&x.display_name);
   const next=rows.filter(x=>x.day!=='tomorrow'),soon=rows.filter(x=>x.day==='tomorrow');
   if(!next.length&&!soon.length){reset();return}
   list=next;tomorrow=soon;chip();
   note();
   const slot=currentWindow();
   if(entryPending&&slot&&!alreadyShown(u.id,slot)){markShown(u.id,slot);open()}
   entryPending=false;
  }catch(e){lastCheck=Date.now();lastUser=u.id;console.warn('Birthday check failed:',e.message||e)}
  finally{checking=false}
 }

 const style=el('style');style.textContent=CSS;document.head.appendChild(style);
 let day=today();
 setInterval(()=>{const d=today();if(d!==day){day=d;reset();check(true)}else check(false)},3000);
 // A fresh page load or a return after a meaningful absence counts as an entry.
 // Reopening within the same scheduled window never repeats the postcard.
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){hiddenAt=Date.now();return}
  if(hiddenAt&&Date.now()-hiddenAt>=60000){entryPending=true;check(true)}else check(false);
  hiddenAt=0;
 });
 window.addEventListener('pageshow',()=>{entryPending=true;check(true)});
})();
