/* Birthday postcard for Owner and Staff. Names only come from get_todays_birthdays(). */
(function(){
 'use strict';
 const CARD='/birthday-card-v1.jpg';
 let list=[],checking=false,lastCheck=0,lastUser='',stopFireworks=null;
 const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok'}).format(new Date());
 const user=()=>{try{return currentUser&&currentUser.id?currentUser:null}catch(e){return null}};
 const tr=(en,th,my)=>{let l='en';try{l=lang}catch(e){}return l==='th'?th:l==='my'?my:en};
 const signature=()=>list.map(x=>x.staff_id).join(',');
 // shown = what has popped up in this visit; a new visit clears it.
 let shown='',hiddenAt=0;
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
   wrap.append(el('h2','pbd-title',title),svg);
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

 function reset(){list=[];shown='';const n=document.getElementById('pdkBirthday');if(n){if(stopFireworks)stopFireworks();stopFireworks=null;n.remove()}chip()}

 async function check(force){
  const u=user();
  if(!u){if(lastUser){lastUser='';reset()}return}
  if(checking||(!force&&u.id===lastUser&&Date.now()-lastCheck<600000))return;
  checking=true;
  try{
   const {data,error}=await sb.rpc('get_todays_birthdays');
   if(error)throw error;
   lastUser=u.id;lastCheck=Date.now();
   const next=(Array.isArray(data)?data:[]).filter(x=>x&&x.display_name);
   if(!next.length){reset();return}
   list=next;chip();
   if(shown!==signature()){shown=signature();open()}
  }catch(e){lastCheck=Date.now();lastUser=u.id;console.warn('Birthday check failed:',e.message||e)}
  finally{checking=false}
 }

 const style=el('style');style.textContent=CSS;document.head.appendChild(style);
 let day=today();
 setInterval(()=>{const d=today();if(d!==day){day=d;reset();check(true)}else check(false)},3000);
 // Coming back to an installed app after a while counts as entering the website again.
 // Short trips away (share sheet, camera) do not.
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){hiddenAt=Date.now();return}
  if(hiddenAt&&Date.now()-hiddenAt>=60000){shown='';check(true)}else check(false);
  hiddenAt=0;
 });
})();
