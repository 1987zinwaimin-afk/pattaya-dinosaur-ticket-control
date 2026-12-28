const CACHE_NAME='dino-staff-shell-v49';
const APP_SHELL=['/staff-manifest.json','/file_000000006da082119bbf212e4f6fad52.png','/staff-offline.html'];
// v34: activates the latest production app shell and clears older shell caches.
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_SHELL)).catch(()=>{}));self.skipWaiting()});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('dino-staff-shell-')&&key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{
 const req=event.request;if(req.method!=='GET')return;
 const url=new URL(req.url);if(url.origin!==self.location.origin)return;
 if(url.pathname==='/staff.html'&&req.mode==='navigate'){
  event.respondWith(fetch(new Request(req,{cache:'no-cache'})).catch(()=>caches.match('/staff-offline.html').then(hit=>hit||Response.error())));
  return;
 }
 if(req.mode==='navigate'||url.pathname==='/staff-manifest.json'){
  event.respondWith(fetch(new Request(req,{cache:'no-cache'})).then(response=>{if(response.ok&&url.pathname!=='/staff.html'){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put(req,copy))}return response}).catch(()=>caches.match(req).then(hit=>hit||caches.match('/staff-manifest.json'))));
 }
});
self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
  let data={};
  try{data=event.data?event.data.json():{}}
  catch(_){try{data={body:event.data?event.data.text():'A staff member activity was recorded.'}}catch(__){}}
  let title=data.title||(data.event_type==='emergency_alarm'?'🚨 Alarm':data.event_type==='chat_message'?'💬 Team Chat':'Pattaya Dinosaur Kingdom');
  if(data.event_type==='chat_message'){
   // Match the Android emergency-alert card hierarchy: app name, event label, sender and message.
   title='Pattaya Dinosaur Kingdom';
  }
  if(data.event_type==='chat_message'){
   try{
    const openClients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const appClient of openClients){
     const path=new URL(appClient.url).pathname;
     const isOwnerApp=path==='/'||path.endsWith('/index.html');
     const isNormalStaffApp=path.endsWith('/staff.html');
     if(isOwnerApp||isNormalStaffApp)appClient.postMessage({type:'STAFF_CHAT_MESSAGE_VOICE',event_type:'chat_message',sender_name:data.sender_name||'Team member',body:data.body||'New message'});
    }
   }catch(voiceError){console.warn('Could not relay Team Chat notification to open app:',voiceError)}
  }
  if(data.event_type==='emergency_alarm'){
   // Keep the sender's name, but never expose role, department, or Staff ID.
   const rawTitle=String(data.title||title||'').trim();
   const clean=value=>String(value||'').replace(/\s*[·|—-]\s*(?:(?:Owner|Staff|Teen)\b.*|ID\s*[:#-]?.*)$/i,'').trim();
   const parts=rawTitle.split(/\s*[·|—]\s*/).map(part=>part.trim()).filter(Boolean);
   const prefix=(parts[0]||'').replace(/^🚨\s*/,'').trim();
   const supplied=String(data.sender_name||data.display_name||'').trim();
   const senderName=/^Alarm$/i.test(prefix)?clean(parts[1]||supplied):parts.length>1?clean(parts[1]):clean(supplied);
   title=senderName?'🚨 Alarm · '+senderName:'🚨 Alarm';
  }
  const isChat=data.event_type==='chat_message';
  const isAlarm=data.event_type==='emergency_alarm'||data.event_type==='pdk_alarm';
  const chatSender=String(data.sender_name||'Team member').trim().slice(0,80);
  const chatMessage=String(data.body||data.message||'New message').trim().slice(0,220);
  const options={
   body:isChat?'💬 TEAM CHAT\n'+chatSender+': '+chatMessage:(data.body||(isAlarm?'Emergency alarm':'A staff member activity was recorded.')),
   icon:'/notification-logo.svg',
   badge:'/notification-logo.svg',
   tag:data.tag||(isAlarm?'pdk-alarm-'+(data.alarm_id||Date.now()):isChat?'pdk-chat-'+String(data.message_id||Date.now()):'staff-activity-'+Date.now()),
   renotify:true,
   timestamp:Number(data.timestamp)||Date.now(),
   data:{url:data.url||self.location.origin+'/',event_type:data.event_type||'login',message_id:data.message_id||null,alarm_id:data.alarm_id||null},
   vibrate:isAlarm?[1200,300,1200,300,1600,300,1600]:data.event_type==='staff_site_reopened'?[400,150,400,150,800]:isChat?[300,120,300]:[250,100,250],
   silent:false,
   actions:data.event_type==='pdk_alarm'&&data.alarm_id?[{action:'ack',title:'Acknowledge'},{action:'open',title:'Open App'}]:(isAlarm||isChat||data.event_type==='login')?[{action:'open',title:'Open App'}]:[],
   requireInteraction:['emergency_alarm','pdk_alarm','chat_message','login','app_open','staff_site_reopened','owner_test'].includes(data.event_type)
  };
  if(data.event_type==='emergency_alarm'||data.event_type==='pdk_alarm'){
   try{
    const openClients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const appClient of openClients){
     const path=new URL(appClient.url).pathname;
     const isOwnerApp=path==='/'||path.endsWith('/index.html');
     const isNormalStaffApp=path.endsWith('/staff.html');
     if(isOwnerApp||isNormalStaffApp){
      if(data.event_type==='emergency_alarm')appClient.postMessage({type:'STAFF_EMERGENCY_VOICE',event_type:'emergency_alarm',body:options.body});
      appClient.postMessage({type:'PDK_ALARM_OPEN',event_type:data.event_type,alarm_id:data.alarm_id||null,body:data.body||''});
     }
    }
   }catch(voiceError){console.warn('Could not relay Alarm Centre notification to Owner/Normal Staff pages:',voiceError)}
  }
  // If the Owner or Staff website is already visible, its in-page notification
  // and live activity UI are the single source of alerts. Avoid a second Chrome
  // system notification for the same event. Keep Web Push for background/closed apps.
  try{
   const visibleClients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
   const appIsVisible=visibleClients.some(client=>{
    try{
     const url=new URL(client.url);
     const appPath=url.pathname==='/'||url.pathname.endsWith('/index.html')||url.pathname.endsWith('/staff.html');
     return url.origin===self.location.origin&&appPath&&client.visibilityState==='visible';
    }catch(_){return false}
   });
   if(appIsVisible)return;
  }catch(clientCheckError){console.warn('Could not check visible PDK app clients before showing push:',clientCheckError)}
  try{await self.registration.showNotification(title,options)}
  catch(error){
   console.error('Could not display rich push notification; retrying with a basic notification:',error);
   try{await self.registration.showNotification(title,{body:String(options.body||'Staff activity notification'),icon:'/notification-logo.svg',badge:'/notification-logo.svg',tag:options.tag||'pdk-notification-fallback-'+Date.now(),data:options.data,requireInteraction:true})}
   catch(fallbackError){console.error('Basic push notification display also failed:',fallbackError)}
  }
 })());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const data=event.notification.data||{};
 const isEmergency=data.event_type==='emergency_alarm'||data.event_type==='pdk_alarm';
 const isAck=event.action==='ack'&&data.alarm_id;
 const isStaffOrigin=self.location.hostname==='pattaya-dinosaur-ticket-control.vercel.app';
 const isChat=data.event_type==='chat_message';
 const isStaffRestored=data.event_type==='staff_site_reopened';
 const baseTarget=(data.url||self.location.origin+'/');
 const target=isAck?(baseTarget+(baseTarget.includes('?')?'&':'?')+'pdk_alarm_ack='+encodeURIComponent(data.alarm_id)):(isChat||isStaffRestored?self.location.origin+'/staff.html':baseTarget);
 event.waitUntil((async()=>{
  const clientsList=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of clientsList){
   if('focus'in client){
    try{await client.focus();if(!(isEmergency&&!isAck)&&'navigate'in client)await client.navigate(target);return}catch(_){}
   }
  }
  if(self.clients.openWindow)await self.clients.openWindow(target);
 })());
});
