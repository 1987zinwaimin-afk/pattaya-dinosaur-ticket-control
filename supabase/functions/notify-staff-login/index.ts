import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_PUBLIC_KEY = "BCDLsIO0CN3Zq6y6BpO-LsN52JZ9t1fn05LBsSyCXBF8JjmQiQOtTe7kWcoFL-gdzsNFjvMNF-tWRRbfVu_3zzw";
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY") || "";
let WEB_PUSH_READY = false;
if (VAPID_PRIVATE_KEY) {
  try {
    webpush.setVapidDetails("https://pattaya-dinosaur-ticket-control.vercel.app", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    WEB_PUSH_READY = true;
  } catch (error) {
    console.error("Web Push configuration unavailable", String(error));
  }
} else {
  console.error("Web Push disabled: VAPID_PRIVATE_KEY secret is missing");
}

async function sendWebPush(subscription: any, payload: string, options: any) {
  if (!WEB_PUSH_READY) throw new Error("Web Push is not configured: VAPID_PRIVATE_KEY is missing.");
  return await webpush.sendNotification(subscription, payload, options);
}

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json" };


function b64url(input: Uint8Array | string) {
 const bytes=typeof input==="string"?new TextEncoder().encode(input):input;let binary="";
 for(const byte of bytes)binary+=String.fromCharCode(byte);
 return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
}
function pemBytes(pem:string){const clean=pem.replace(/-----BEGIN PRIVATE KEY-----/g,"").replace(/-----END PRIVATE KEY-----/g,"").replace(/\s/g,"");const binary=atob(clean);return Uint8Array.from(binary,c=>c.charCodeAt(0))}
let cachedGoogleToken:{value:string;expiresAt:number}|null=null;
async function getFirebaseAccessToken(service:any):Promise<string>{
 if(cachedGoogleToken&&cachedGoogleToken.expiresAt>Date.now()+60000)return cachedGoogleToken.value;
 const now=Math.floor(Date.now()/1000),aud=service.token_uri||"https://oauth2.googleapis.com/token";
 const unsigned=b64url(JSON.stringify({alg:"RS256",typ:"JWT"}))+"."+b64url(JSON.stringify({iss:service.client_email,scope:"https://www.googleapis.com/auth/firebase.messaging",aud,iat:now,exp:now+3600}));
 const key=await crypto.subtle.importKey("pkcs8",pemBytes(service.private_key),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
 const sig=new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(unsigned)));
 const response=await fetch(aud,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:unsigned+"."+b64url(sig)})});
 const body=await response.json();if(!response.ok||!body.access_token)throw new Error("Firebase OAuth token error: "+JSON.stringify(body).slice(0,400));
 cachedGoogleToken={value:body.access_token,expiresAt:Date.now()+Number(body.expires_in||3600)*1000};return cachedGoogleToken.value;
}
async function sendAndroidAlarm(admin:any,isOwner:boolean,message:string,notificationTitle:string){
 const rawService=Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
 if(!rawService)return{sent:0,failed:0,targets:0,skipped:true,error:"Firebase service account secret missing"};
 const service=JSON.parse(rawService);
 const [profiles,eventAccounts,tokens]=await Promise.all([
  admin.from("profiles").select("id,role,is_archived").in("role",isOwner?["staff"]:["staff","owner"]),
  admin.from("event_staff_accounts").select("auth_user_id").not("auth_user_id","is",null),
  admin.from("android_alarm_device_tokens").select("id,user_id,fcm_token")
 ]);
 if(profiles.error)throw profiles.error;if(eventAccounts.error)throw eventAccounts.error;if(tokens.error)throw tokens.error;
 const excluded=new Set((eventAccounts.data||[]).map((x:any)=>x.auth_user_id).filter(Boolean));
 const allowed=new Set((profiles.data||[]).filter((p:any)=>p.is_archived!==true&&!excluded.has(p.id)&&(p.role==="owner"||p.role==="staff")).map((p:any)=>p.id));
 const unique=[...new Map((tokens.data||[]).filter((t:any)=>allowed.has(t.user_id)).map((t:any)=>[t.fcm_token,t])).values()];
 if(!unique.length)return{sent:0,failed:0,targets:0,skipped:false};
 const access=await getFirebaseAccessToken(service);let sent=0,failed=0;
 for(const device of unique as any[]){
  try{
   const response=await fetch("https://fcm.googleapis.com/v1/projects/"+service.project_id+"/messages:send",{method:"POST",headers:{Authorization:"Bearer "+access,"Content-Type":"application/json"},body:JSON.stringify({message:{token:device.fcm_token,data:{event_type:"emergency_alarm",title:notificationTitle,message:"เฮียเข้าไปในสวนแล้ว",thai_text:"เฮียเข้าไปในสวนแล้ว",timestamp:String(Date.now())},android:{priority:"HIGH",ttl:"60s"}}})});
   if(response.ok)sent++;else{failed++;console.error("FCM alarm failed",response.status,(await response.text()).slice(0,350))}
  }catch(error){failed++;console.error("FCM alarm exception",String(error))}
 }
 return{sent,failed,targets:unique.length,skipped:false};
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "POST required" }), { status: 405, headers: cors });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return new Response(JSON.stringify({ error: "Missing staff session" }), { status: 401, headers: cors });
    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userResult, error: userError } = await userClient.auth.getUser();
    if (userError || !userResult.user) return new Response(JSON.stringify({ error: "Invalid staff session" }), { status: 401, headers: cors });
    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || body.event_type || "login");
    const { data: eventAccount, error: eventAccountError } = await admin.from("event_staff_accounts").select("event_staff_id,display_name,is_active,auth_user_id").eq("auth_user_id", userResult.user.id).maybeSingle();
    if (eventAccountError) throw eventAccountError;
    if (eventAccount && !eventAccount.is_active) return new Response(JSON.stringify({ error: "Event Staff account is inactive" }), { status: 403, headers: cors });
    const { data: profile, error: profileError } = await admin.from("profiles").select("role,display_name,staff_id,is_archived").eq("id", userResult.user.id).maybeSingle();
    const isEventStaff = !!eventAccount?.is_active;

    if (action === "owner_test_push") {
      if (profileError || profile?.role !== "owner") {
        return new Response(JSON.stringify({ error: "Owner account required" }), { status: 403, headers: cors });
      }
      const { data: ownerSubscriptions, error: ownerSubscriptionError } = await admin
        .from("owner_push_subscriptions")
        .select("id,owner_user_id,endpoint,p256dh,auth_key")
        .eq("owner_user_id", userResult.user.id);
      if (ownerSubscriptionError) throw ownerSubscriptionError;
      let sent = 0, failed = 0, removed = 0;
      const failureCodes: Record<string, number> = {};
      const payload = JSON.stringify({
        title: "Pattaya Dinosaur Kingdom · Test Notification",
        body: "Owner Background Notification is working. Staff Login alerts can now reach this device.",
        event_type: "owner_test",
        tag: "pdk-owner-push-test-" + Date.now(),
        timestamp: Date.now(),
        icon: "https://pattaya-dinosaur-ticket-control.vercel.app/file_000000006da082119bbf212e4f6fad52.png",
        badge: "https://pattaya-dinosaur-ticket-control.vercel.app/file_000000006da082119bbf212e4f6fad52.png",
        url: "https://pattaya-dinosaur-ticket-control.vercel.app/"
      });
      for (const sub of ownerSubscriptions || []) {
        try {
          await sendWebPush(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } },
            payload,
            { TTL: 60 * 60, urgency: "high" }
          );
          sent++;
        } catch (err) {
          const status = Number((err as { statusCode?: number }).statusCode || 0);
          if (status === 404 || status === 410) {
            await admin.from("owner_push_subscriptions").delete().eq("id", sub.id);
            removed++;
          } else {
            failed++;
            const code = String(status || 0);
            failureCodes[code] = (failureCodes[code] || 0) + 1;
            console.error("Owner test push failed", status, String(err));
          }
        }
      }
      const total = (ownerSubscriptions || []).length;
      const ok = sent > 0;
      return new Response(JSON.stringify({
        ok, sent, failed, removed, subscriptions: total, failureCodes,
        message: total === 0 ? "No push subscription is registered for this Owner device. Enable background notifications first." :
          ok ? "Test push accepted by the push service. Check Android notification permission and battery/background restrictions if it does not appear." :
          "Test push delivery failed. Check the failure codes and re-register this device."
      }), { status: ok ? 200 : 409, headers: cors });
    }

    if (action === "staff_site_reopened") {
      // Only the authenticated Owner may broadcast a restoration notice, and only
      // after the authoritative access-control row confirms the Staff site is open.
      if (profileError || profile?.role !== "owner") {
        return new Response(JSON.stringify({ error: "Owner account required" }), { status: 403, headers: cors });
      }
      const { data: accessRow, error: accessError } = await admin
        .from("staff_site_access_control")
        .select("is_open")
        .eq("control_key", "normal_staff")
        .maybeSingle();
      if (accessError) throw accessError;
      if (!accessRow || accessRow.is_open !== true) {
        return new Response(JSON.stringify({ error: "Staff website must be open before sending the restoration notice." }), { status: 409, headers: cors });
      }

      const [{ data: staffProfiles, error: staffError }, { data: eventAccounts, error: eventError }] = await Promise.all([
        admin.from("profiles").select("id").eq("role", "staff").eq("is_archived", false),
        admin.from("event_staff_accounts").select("auth_user_id").not("auth_user_id", "is", null)
      ]);
      if (staffError || eventError) throw staffError || eventError;
      const eventIds = new Set((eventAccounts || []).map((row: any) => row.auth_user_id).filter(Boolean));
      const staffIds = [...new Set((staffProfiles || []).map((row: any) => row.id).filter((id: string) => id && !eventIds.has(id)))];
      if (!staffIds.length) {
        return new Response(JSON.stringify({ ok: true, sent: 0, failed: 0, subscriptions: 0, staffAccounts: 0, message: "No active Normal Staff accounts were found." }), { status: 200, headers: cors });
      }

      const [{ data: webSubs, error: webError }, { data: androidTokens, error: androidError }] = await Promise.all([
        admin.from("staff_push_subscriptions").select("id,user_id,endpoint,p256dh,auth_key").in("user_id", staffIds),
        admin.from("android_alarm_device_tokens").select("id,user_id,fcm_token").in("user_id", staffIds)
      ]);
      if (webError || androidError) throw webError || androidError;

      const payload = JSON.stringify({
        title: "Staff Access Restored",
        body: "All Staff Accounts are now available for normal use.",
        event_type: "staff_site_reopened",
        tag: "pdk-staff-site-restored-" + Date.now(),
        timestamp: Date.now(),
        icon: "https://pattaya-dinosaur-ticket-control.vercel.app/notification-logo.svg",
        badge: "https://pattaya-dinosaur-ticket-control.vercel.app/notification-badge.svg",
        url: "https://pattaya-dinosaur-ticket-control.vercel.app/staff.html"
      });

      const uniqueWeb = [...new Map((webSubs || []).filter((row: any) => row.endpoint).map((row: any) => [row.endpoint, row])).values()];
      let sent = 0, failed = 0, removed = 0;
      for (const sub of uniqueWeb as any[]) {
        try {
          await sendWebPush(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } },
            payload,
            { TTL: 60 * 60, urgency: "high" }
          );
          sent++;
        } catch (err) {
          const status = Number((err as { statusCode?: number }).statusCode || 0);
          if (status === 404 || status === 410) {
            await admin.from("staff_push_subscriptions").delete().eq("id", sub.id);
            removed++;
          } else {
            failed++;
            console.error("Staff restoration Web Push failed", status, String(err));
          }
        }
      }

      let androidSent = 0, androidFailed = 0;
      const rawService = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
      if (rawService && (androidTokens || []).length) {
        try {
          const service = JSON.parse(rawService);
          const accessToken = await getFirebaseAccessToken(service);
          for (const device of androidTokens as any[]) {
            try {
              const response = await fetch("https://fcm.googleapis.com/v1/projects/" + service.project_id + "/messages:send", {
                method: "POST",
                headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
                body: JSON.stringify({ message: {
                  token: device.fcm_token,
                  notification: {
                    title: "Staff Access Restored",
                    body: "All Staff Accounts are now available for normal use."
                  },
                  data: {
                    event_type: "staff_site_reopened",
                    title: "Staff Access Restored",
                    body: "All Staff Accounts are now available for normal use.",
                    url: "https://pattaya-dinosaur-ticket-control.vercel.app/staff.html"
                  },
                  android: { priority: "HIGH", notification: { sound: "default", channel_id: "default", tag: "pdk-staff-site-restored" } }
                } })
              });
              if (response.ok) androidSent++;
              else {
                androidFailed++;
                console.error("Staff restoration Android FCM failed", response.status, (await response.text()).slice(0, 300));
              }
            } catch (sendError) {
              androidFailed++;
              console.error("Staff restoration Android FCM exception", String(sendError));
            }
          }
        } catch (setupError) {
          androidFailed += (androidTokens || []).length;
          console.error("Staff restoration Android push setup failed", String(setupError));
        }
      }

      const androidCount = (androidTokens || []).length;
      const totalSent = sent + androidSent;
      const totalFailed = failed + androidFailed;
      return new Response(JSON.stringify({
        ok: totalSent > 0 || (uniqueWeb.length === 0 && androidCount === 0),
        sent, failed, removed, subscriptions: uniqueWeb.length,
        androidSent, androidFailed, androidTargets: androidCount,
        staffAccounts: staffIds.length,
        registeredDevices: uniqueWeb.length + androidCount,
        message: totalSent > 0
          ? "Staff access restoration notification sent to registered Staff devices."
          : "No Staff devices are registered for push notifications yet. Ask Staff to enable Alarm Notifications in Settings."
      }), { status: 200, headers: cors });
    }

    if (action === "register_owner_push") {
      if (profileError || profile?.role !== "owner" || profile?.is_archived === true) {
        return new Response(JSON.stringify({ error: "Active Owner account required" }), { status: 403, headers: cors });
      }
      const sub = body.subscription || {};
      const endpoint = String(sub.endpoint || "");
      const p256dh = String(sub.p256dh || "");
      const authKey = String(sub.auth_key || sub.auth || "");
      if (!endpoint.startsWith("https://") || endpoint.length > 2048 || !p256dh || !authKey) {
        return new Response(JSON.stringify({ error: "A valid browser push subscription is required" }), { status: 400, headers: cors });
      }
      const { error: saveError } = await admin.from("owner_push_subscriptions").upsert({
        owner_user_id: userResult.user.id,
        endpoint,
        p256dh,
        auth_key: authKey,
        user_agent: String(body.user_agent || "").slice(0, 500),
        updated_at: new Date().toISOString()
      }, { onConflict: "endpoint" });
      if (saveError) throw saveError;
      return new Response(JSON.stringify({ ok: true, registered: true, message: "Owner background notifications enabled on this device." }), { status: 200, headers: cors });
    }

    if (action === "register_push") {
      if (isEventStaff || profileError || profile?.role !== "staff" || profile?.is_archived === true) return new Response(JSON.stringify({ error: "Active Normal Staff account required. Event Staff cannot register for emergency alarms." }), { status: 403, headers: cors });
      const sub = body.subscription || {};
      const endpoint = String(sub.endpoint || "");
      const p256dh = String(sub.p256dh || "");
      const authKey = String(sub.auth_key || sub.auth || "");
      if (!endpoint.startsWith("https://") || endpoint.length > 2048 || !p256dh || !authKey) {
        return new Response(JSON.stringify({ error: "A valid browser push subscription is required" }), { status: 400, headers: cors });
      }
      const { error: saveError } = await admin.from("staff_push_subscriptions").upsert({
        user_id: userResult.user.id,
        endpoint,
        p256dh,
        auth_key: authKey,
        user_agent: String(body.user_agent || "").slice(0, 500),
        updated_at: new Date().toISOString()
      }, { onConflict: "endpoint" });
      if (saveError) throw saveError;
      return new Response(JSON.stringify({ ok: true, registered: true, message: "Emergency alarm notifications enabled on this device." }), { status: 200, headers: cors });
    }

    if (action === "chat_message") {
      // Deliver a push only for a real message created by the authenticated sender.
      // Existing Web Push subscriptions are reused; no new auth or subscription table is introduced.
      if (isEventStaff || profileError || !profile || profile.is_archived === true || !["owner", "staff"].includes(profile.role)) {
        return new Response(JSON.stringify({ error: "Active Owner or Normal Staff account required" }), { status: 403, headers: cors });
      }
      const messageId = String(body.message_id || "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(messageId)) {
        return new Response(JSON.stringify({ error: "A valid message_id is required" }), { status: 400, headers: cors });
      }
      const [directResult, groupResult] = await Promise.all([
        admin.from("team_chat_messages").select("id,sender_id,recipient_id,body,image_path,created_at").eq("id", messageId).eq("sender_id", userResult.user.id).maybeSingle(),
        admin.from("team_chat_group_messages").select("id,group_id,sender_id,body,image_path,created_at").eq("id", messageId).eq("sender_id", userResult.user.id).maybeSingle()
      ]);
      if (directResult.error || groupResult.error) throw directResult.error || groupResult.error;
      const message = directResult.data || groupResult.data;
      if (!message) return new Response(JSON.stringify({ error: "Message not found or sender mismatch" }), { status: 404, headers: cors });
      let recipientIds: string[] = [];
      let groupId = "";
      let expandDirectStaffAliases = false;
      if (directResult.data) {
        recipientIds = [String(directResult.data.recipient_id)];
        expandDirectStaffAliases = true;
      } else {
        groupId = String(groupResult.data.group_id);
        const { data: members, error: membersError } = await admin.from("team_chat_group_members").select("user_id").eq("group_id", groupId);
        if (membersError) throw membersError;
        const memberIds = (members || []).map((row: any) => String(row.user_id));
        if (!memberIds.includes(userResult.user.id)) return new Response(JSON.stringify({ error: "Sender is not a member of this group" }), { status: 403, headers: cors });
        recipientIds = memberIds.filter((id: string) => id !== userResult.user.id);
      }
      recipientIds = [...new Set(recipientIds.filter((id: string) => id && id !== userResult.user.id))];
      if (!recipientIds.length) return new Response(JSON.stringify({ ok: true, sent: 0, recipients: 0, message: "No other chat recipients." }), { status: 200, headers: cors });
      const [{ data: recipients, error: recipientsError }, { data: eventAccounts, error: eventAccountsError }] = await Promise.all([
        admin.from("profiles").select("id,role,display_name,staff_id,is_archived").in("id", recipientIds),
        admin.from("event_staff_accounts").select("auth_user_id").not("auth_user_id", "is", null)
      ]);
      if (recipientsError || eventAccountsError) throw recipientsError || eventAccountsError;
      const eventUserIds = new Set((eventAccounts || []).map((row: any) => row.auth_user_id).filter(Boolean));
      // Direct chats support multiple authenticated profiles for the same permanent Staff ID.
      // Send to every active alias device so a staff member does not miss a push after a shared-phone re-login.
      // Group chats remain restricted to the actual group member IDs.
      let recipientProfiles: any[] = [...(recipients || [])];
      if (expandDirectStaffAliases) {
        const staffIds = [...new Set(recipientProfiles
          .filter((row: any) => row.role === "staff" && row.staff_id && row.is_archived !== true)
          .map((row: any) => String(row.staff_id).trim().toUpperCase())
          .filter(Boolean))];
        if (staffIds.length) {
          const { data: aliases, error: aliasesError } = await admin.from("profiles")
            .select("id,role,staff_id,is_archived")
            .eq("role", "staff")
            .in("staff_id", staffIds);
          if (aliasesError) throw aliasesError;
          recipientProfiles = [...recipientProfiles, ...(aliases || [])];
        }
      }
      const allowedRecipients = [...new Map(recipientProfiles
        .filter((row: any) => row.is_archived !== true && ["owner", "staff"].includes(row.role) && !eventUserIds.has(row.id))
        .map((row: any) => [row.id, row])).values()];
      const allowedIds = new Set(allowedRecipients.map((row: any) => row.id));
      if (!allowedIds.size) return new Response(JSON.stringify({ ok: true, sent: 0, recipients: 0, message: "No active chat recipients." }), { status: 200, headers: cors });
      const [staffSubsResult, ownerSubsResult] = await Promise.all([
        admin.from("staff_push_subscriptions").select("id,user_id,endpoint,p256dh,auth_key").in("user_id", [...allowedIds]),
        admin.from("owner_push_subscriptions").select("id,owner_user_id,endpoint,p256dh,auth_key").in("owner_user_id", [...allowedIds])
      ]);
      if (staffSubsResult.error || ownerSubsResult.error) throw staffSubsResult.error || ownerSubsResult.error;
      const senderName = String(profile.display_name || (profile.role === "owner" ? "Owner" : "Staff")).trim().slice(0, 80);
      const preview = String(message.body || "").trim().slice(0, 220) || (message.image_path ? "📷 Photo" : "New message");
      const payload = JSON.stringify({
        title: senderName + " · Team Chat",
        body: preview,
        sender_name: senderName,
        message_id: messageId,
        group_id: groupId || "",
        event_type: "chat_message",
        tag: "pdk-chat-" + messageId,
        timestamp: Date.now(),
        icon: "https://pattaya-dinosaur-ticket-control-eight.vercel.app/notification-logo.svg",
        badge: "https://pattaya-dinosaur-ticket-control-eight.vercel.app/notification-badge.svg",
        url: "https://pattaya-dinosaur-ticket-control.vercel.app/" + (profile.role === "owner" ? "" : "staff.html")
      });
      const subscriptions = [
        ...(staffSubsResult.data || []).filter((row: any) => allowedIds.has(row.user_id)).map((row: any) => ({ ...row, table: "staff_push_subscriptions" })),
        ...(ownerSubsResult.data || []).filter((row: any) => allowedIds.has(row.owner_user_id)).map((row: any) => ({ ...row, table: "owner_push_subscriptions" }))
      ];
      const unique = [...new Map(subscriptions.filter((row: any) => row.endpoint).map((row: any) => [row.endpoint, row])).values()];
      let sent = 0, failed = 0, removed = 0;
      for (const sub of unique as any[]) {
        try {
          await sendWebPush(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } },
            payload,
            { TTL: 60 * 60, urgency: "high" }
          );
          sent++;
        } catch (err) {
          const status = Number((err as { statusCode?: number }).statusCode || 0);
          if (status === 404 || status === 410) {
            await admin.from(sub.table).delete().eq("id", sub.id);
            removed++;
          } else {
            failed++;
            console.error("Team Chat push failed", status, String(err));
          }
        }
      }
      let androidSent = 0, androidFailed = 0;
      const firebaseRaw = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
      if (firebaseRaw) {
        try {
          const service = JSON.parse(firebaseRaw);
          const [{ data: androidTokens, error: androidTokensError }] = await Promise.all([
            admin.from("android_alarm_device_tokens").select("id,user_id,fcm_token").in("user_id", [...allowedIds])
          ]);
          if (androidTokensError) throw androidTokensError;
          if ((androidTokens || []).length) {
            const access = await getFirebaseAccessToken(service);
            for (const device of androidTokens as any[]) {
              try {
                const response = await fetch("https://fcm.googleapis.com/v1/projects/" + service.project_id + "/messages:send", {
                  method: "POST",
                  headers: { Authorization: "Bearer " + access, "Content-Type": "application/json" },
                  body: JSON.stringify({ message: {
                    token: device.fcm_token,
                    notification: { title: "Pattaya Dinosaur Kingdom", body: "💬 TEAM CHAT\\n" + senderName + ": " + preview },
                    data: { event_type: "chat_message", title: "Pattaya Dinosaur Kingdom", body: "💬 TEAM CHAT\\n" + senderName + ": " + preview, sender_name: senderName, message_id: messageId, group_id: groupId || "", url: "https://pattaya-dinosaur-ticket-control.vercel.app/staff.html" },
                    android: { priority: "HIGH", notification: { sound: "default", channel_id: "default", tag: "pdk-chat-" + messageId } }
                  } })
                });
                if (response.ok) androidSent++;
                else {
                  androidFailed++;
                  const details = await response.text();
                  console.error("Team Chat Android FCM failed", response.status, details.slice(0, 300));
                }
              } catch (androidError) {
                androidFailed++;
                console.error("Team Chat Android FCM exception", String(androidError));
              }
            }
          }
        } catch (androidSetupError) {
          console.error("Team Chat Android push setup failed:", String(androidSetupError));
        }
      }
      console.log("Team Chat push result", JSON.stringify({
        messageId, recipients: allowedIds.size, subscriptions: unique.length,
        sent, failed, removed, androidSent, androidFailed, group: !!groupId
      }));
      return new Response(JSON.stringify({
        ok: sent > 0 || unique.length === 0,
        sent, failed, removed, subscriptions: unique.length, androidSent, androidFailed,
        recipients: allowedIds.size, group: !!groupId,
        message: unique.length === 0 ? "Recipients have not enabled background notifications on this device yet." : "Team Chat notification delivery attempted."
      }), { status: 200, headers: cors });
    }


    if (action === "send_alarm") {
      const isOwner = !profileError && profile?.role === "owner";
      const isStaff = !profileError && profile?.role === "staff" && profile?.is_archived !== true;
      if ((!isOwner && !isStaff) || isEventStaff) return new Response(JSON.stringify({error:"Active Owner or Normal Staff account required."}),{status:403,headers:cors});
      const alarmType=String(body.alarm_type||"emergency").toLowerCase();
      if(!["emergency","general","announcement"].includes(alarmType))return new Response(JSON.stringify({error:"Invalid alarm type."}),{status:400,headers:cors});
      const message=String(body.message||"").trim().slice(0,300);
      if(!message)return new Response(JSON.stringify({error:"Please enter a message."}),{status:400,headers:cors});
      const [{data:staffProfiles,error:staffErr},{data:ownerProfiles,error:ownerErr},{data:eventRows,error:eventErr}]=await Promise.all([
        admin.from("profiles").select("id,display_name,role,is_archived").eq("role","staff").eq("is_archived",false),
        admin.from("profiles").select("id,display_name,role").eq("role","owner"),
        admin.from("event_staff_accounts").select("auth_user_id").not("auth_user_id","is",null)
      ]);
      if(staffErr||ownerErr||eventErr)throw staffErr||ownerErr||eventErr;
      const eventIds=new Set((eventRows||[]).map((x:any)=>x.auth_user_id).filter(Boolean));
      const recipients=new Map<string,any>();
      for(const x of staffProfiles||[])if(!eventIds.has(x.id)&&x.id!==userResult.user.id)recipients.set(x.id,x);
      if(isStaff)for(const x of ownerProfiles||[])if(x.id!==userResult.user.id)recipients.set(x.id,x);
      const senderName=String(profile.display_name||(isOwner?"Owner":"Staff")).trim().slice(0,80);
      const {data:eventRow,error:insertErr}=await admin.from("alarm_events").insert({sender_id:userResult.user.id,sender_name:senderName,sender_role:isOwner?"owner":"staff",alarm_type:alarmType,message,language:String(body.language||"en").slice(0,5)}).select("id,created_at").single();
      if(insertErr)throw insertErr;
      const ids=[...recipients.keys()];
      if(ids.length){const {error}=await admin.from("alarm_event_recipients").insert([...recipients.values()].map((x:any)=>({event_id:eventRow.id,recipient_id:x.id,recipient_name:String(x.display_name||"Staff").slice(0,80),recipient_role:x.role})));if(error)throw error;}
      if(!ids.length)return new Response(JSON.stringify({ok:true,event_id:eventRow.id,delivered:0,registered:0,failed:0,recipients:0}),{status:200,headers:cors});
      const [{data:staffSubs,error:staffSubErr},{data:ownerSubs,error:ownerSubErr},{data:tokens,error:tokenErr}]=await Promise.all([
        admin.from("staff_push_subscriptions").select("id,user_id,endpoint,p256dh,auth_key").in("user_id",ids),
        admin.from("owner_push_subscriptions").select("id,owner_user_id,endpoint,p256dh,auth_key").in("owner_user_id",ids),
        admin.from("android_alarm_device_tokens").select("id,user_id,fcm_token").in("user_id",ids)
      ]);
      if(staffSubErr||ownerSubErr||tokenErr)throw staffSubErr||ownerSubErr||tokenErr;
      const subscriptions=[...(staffSubs||[]).map((x:any)=>({...x,recipient_id:x.user_id,table:"staff_push_subscriptions"})),...(ownerSubs||[]).map((x:any)=>({...x,recipient_id:x.owner_user_id,table:"owner_push_subscriptions"}))];
      const unique=[...new Map(subscriptions.filter((x:any)=>x.endpoint).map((x:any)=>[x.endpoint,x])).values()];
      const title=(alarmType==="emergency"?"🚨 EMERGENCY ALARM":alarmType==="announcement"?"📢 OWNER ANNOUNCEMENT":"🔔 GENERAL ALARM")+" · "+senderName;
      const eventType=alarmType==="emergency"?"emergency_alarm":"pdk_alarm";
      const payloadBase={title,body:message,tag:"pdk-alarm-"+eventRow.id,event_type:eventType,alarm_id:eventRow.id,alarm_type:alarmType,sender_name:senderName,timestamp:Date.now(),icon:"/notification-logo.svg",badge:"/notification-badge.svg"};
      let sent=0,failed=0,removed=0;const failureDetails:Array<{channel:string;status:number;provider:string;reason:string}>=[];
      for(const sub of unique as any[]){
        try{const recipient=recipients.get(sub.recipient_id);const payload=JSON.stringify({...payloadBase,url:"https://pattaya-dinosaur-ticket-control.vercel.app/"+(recipient?.role==="owner"?"":"staff.html")});await sendWebPush({endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth_key}},payload,{TTL:3600,urgency:alarmType==="emergency"?"high":"normal"});sent++;await admin.from("alarm_event_recipients").update({web_status:"sent",web_delivered_at:new Date().toISOString()}).eq("event_id",eventRow.id).eq("recipient_id",sub.recipient_id);}
        catch(err){const pushError=err as {statusCode?:number;body?:unknown;message?:string};const status=Number(pushError.statusCode||0);const rawBody=typeof pushError.body==="string"?pushError.body:pushError.body?JSON.stringify(pushError.body):String(pushError.message||err);const reason=String(rawBody||"Push provider returned no response body").slice(0,420);const endpointHost=(()=>{try{return new URL(sub.endpoint).hostname}catch(_){return "unknown"}})();if(status===404||status===410){await admin.from(sub.table).delete().eq("id",sub.id);removed++;}else failed++;failureDetails.push({channel:"web",status,provider:endpointHost,reason});await admin.from("alarm_event_recipients").update({web_status:"failed",failure_code:String(status||"unknown")}).eq("event_id",eventRow.id).eq("recipient_id",sub.recipient_id);console.error("Alarm Web Push failed",JSON.stringify({status,provider:endpointHost,reason}));}
      }
      let androidSent=0,androidFailed=0;const rawService=Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
      if(rawService&&(tokens||[]).length){try{const service=JSON.parse(rawService),access=await getFirebaseAccessToken(service);for(const device of tokens as any[]){try{const response=await fetch("https://fcm.googleapis.com/v1/projects/"+service.project_id+"/messages:send",{method:"POST",headers:{Authorization:"Bearer "+access,"Content-Type":"application/json"},body:JSON.stringify({message:{token:device.fcm_token,notification:{title,body:message},data:{event_type:eventType,alarm_id:eventRow.id,alarm_type:alarmType,title,body:message,sender_name:senderName,timestamp:String(Date.now()),url:"https://pattaya-dinosaur-ticket-control.vercel.app/"+(recipients.get(device.user_id)?.role==="owner"?"":"staff.html")},android:{priority:alarmType==="emergency"?"HIGH":"NORMAL",ttl:"3600s",notification:{sound:"default",channel_id:"default",tag:"pdk-alarm-"+eventRow.id}}}})});if(response.ok){androidSent++;await admin.from("alarm_event_recipients").update({android_status:"sent",android_delivered_at:new Date().toISOString()}).eq("event_id",eventRow.id).eq("recipient_id",device.user_id);}else{androidFailed++;const responseBody=(await response.text()).slice(0,420);failureDetails.push({channel:"android",status:response.status,provider:"FCM",reason:responseBody});await admin.from("alarm_event_recipients").update({android_status:"failed",failure_code:"FCM_"+response.status}).eq("event_id",eventRow.id).eq("recipient_id",device.user_id);}}catch(e){androidFailed++;failureDetails.push({channel:"android",status:0,provider:"FCM",reason:String(e).slice(0,420)});}}}catch(e){androidFailed+=(tokens||[]).length;failureDetails.push({channel:"android",status:0,provider:"FCM",reason:String(e).slice(0,420)});console.error("Alarm FCM setup failed",String(e));}}
      return new Response(JSON.stringify({ok:sent+androidSent>0,event_id:eventRow.id,delivered:sent+androidSent,registered:unique.length+(tokens||[]).length,sent,failed:failed+androidFailed,removed,android:{sent:androidSent,failed:androidFailed,targets:(tokens||[]).length},recipients:ids.length,failureDetails:failureDetails.slice(0,8),message:sent+androidSent>0?"Alarm accepted by at least one push service.":(unique.length+(tokens||[]).length)===0?"No recipient devices are registered yet.":"No alarm was accepted. Review the provider failure details and re-register affected devices."}),{status:200,headers:cors});
    }

    if (action === "ack_alarm") {
      if(profileError||!profile||!["owner","staff"].includes(profile.role)||profile.is_archived===true||isEventStaff)return new Response(JSON.stringify({error:"Active Owner or Normal Staff account required."}),{status:403,headers:cors});
      const id=String(body.event_id||"");if(!/^[0-9a-f-]{36}$/i.test(id))return new Response(JSON.stringify({error:"Invalid alarm ID."}),{status:400,headers:cors});
      const {data,error}=await admin.from("alarm_event_recipients").update({acknowledged_at:new Date().toISOString()}).eq("event_id",id).eq("recipient_id",userResult.user.id).is("acknowledged_at",null).select("id").maybeSingle();
      if(error)throw error;if(!data)return new Response(JSON.stringify({error:"Alarm not found for this account or already acknowledged."}),{status:404,headers:cors});
      return new Response(JSON.stringify({ok:true,acknowledged:true,event_id:id}),{status:200,headers:cors});
    }

    if (action === "alarm_history") {
      if(profileError||!profile||!["owner","staff"].includes(profile.role)||profile.is_archived===true||isEventStaff)return new Response(JSON.stringify({error:"Active Owner or Normal Staff account required."}),{status:403,headers:cors});
      const {data:events,error:e}=await admin.from("alarm_events").select("id,sender_id,sender_name,sender_role,alarm_type,message,created_at").order("created_at",{ascending:false}).limit(60);if(e)throw e;
      const ids=(events||[]).map((x:any)=>x.id);const {data:rows,error:r}=ids.length?await admin.from("alarm_event_recipients").select("event_id,recipient_id,recipient_name,recipient_role,web_status,android_status,acknowledged_at").in("event_id",ids):{data:[],error:null};if(r)throw r;
      const visible=(events||[]).filter((x:any)=>profile.role==="owner"||x.sender_id===userResult.user.id||(rows||[]).some((y:any)=>y.event_id===x.id&&y.recipient_id===userResult.user.id));
      return new Response(JSON.stringify({ok:true,events:visible.map((x:any)=>({...x,recipients:(rows||[]).filter((y:any)=>y.event_id===x.id&&(profile.role==="owner"||x.sender_id===userResult.user.id||y.recipient_id===userResult.user.id))}))}),{status:200,headers:cors});
    }

    if (action === "alarm_health") {
      if(profileError||!profile||!["owner","staff"].includes(profile.role)||profile.is_archived===true||isEventStaff)return new Response(JSON.stringify({error:"Active Owner or Normal Staff account required."}),{status:403,headers:cors});
      const [{data:p,error:pe},{data:s,error:se},{data:o,error:oe},{data:a,error:ae},{data:e,error:ee}]=await Promise.all([
        admin.from("profiles").select("id,display_name,role,is_archived").in("role",["owner","staff"]).eq("is_archived",false),
        admin.from("staff_push_subscriptions").select("user_id"),
        admin.from("owner_push_subscriptions").select("owner_user_id"),
        admin.from("android_alarm_device_tokens").select("user_id"),
        admin.from("event_staff_accounts").select("auth_user_id").not("auth_user_id","is",null)
      ]);if(pe||se||oe||ae||ee)throw pe||se||oe||ae||ee;
      const eventSet=new Set((e||[]).map((x:any)=>x.auth_user_id).filter(Boolean)),web=new Set([...(s||[]).map((x:any)=>x.user_id),...(o||[]).map((x:any)=>x.owner_user_id)]),android=new Set((a||[]).map((x:any)=>x.user_id));
      const eligible=(p||[]).filter((x:any)=>!eventSet.has(x.id));const devices=eligible.map((x:any)=>({name:x.display_name||"Staff",role:x.role,web:profile.role==="owner"||x.id===userResult.user.id?web.has(x.id):undefined,android:profile.role==="owner"||x.id===userResult.user.id?android.has(x.id):undefined}));
      return new Response(JSON.stringify({ok:true,eligible:eligible.length,webRegistered:eligible.filter((x:any)=>web.has(x.id)).length,androidRegistered:eligible.filter((x:any)=>android.has(x.id)).length,notRegistered:eligible.filter((x:any)=>!web.has(x.id)&&!android.has(x.id)).length,devices}),{status:200,headers:cors});
    }

    if (action === "emergency_alarm") {
      const isActiveStaff = !profileError && profile?.role === "staff" && profile?.is_archived !== true;
      const isActiveOwner = !profileError && profile?.role === "owner";
      if (!isActiveOwner && !isActiveStaff) {
        return new Response(JSON.stringify({ error: "Active Owner or Normal Staff account required. Event Staff cannot send emergency alarms." }), { status: 403, headers: cors });
      }

      // Owner alarms target active Normal Staff. Staff alarms target active Normal Staff and Owner devices. Event Staff are excluded.
      const [staffResult, ownerResult, eventAccountsResult] = await Promise.all([
        admin.from("staff_push_subscriptions").select("id,user_id,endpoint,p256dh,auth_key"),
        isActiveStaff ? admin.from("owner_push_subscriptions").select("id,endpoint,p256dh,auth_key") : Promise.resolve({ data: [], error: null }),
        admin.from("event_staff_accounts").select("auth_user_id").not("auth_user_id", "is", null)
      ]);
      if (staffResult.error) throw staffResult.error;
      if (ownerResult.error) throw ownerResult.error;
      if (eventAccountsResult.error) throw eventAccountsResult.error;
      const eventStaffUserIds = new Set((eventAccountsResult.data || []).map((account: any) => account.auth_user_id).filter(Boolean));
      const staffSubscriptions = (staffResult.data || []).filter((sub: any) => !eventStaffUserIds.has(sub.user_id)).map((sub: any) => ({ ...sub, source: "staff" }));
      const ownerSubscriptions = (ownerResult.data || []).map((sub: any) => ({ ...sub, source: "owner" }));
      const targetSubscriptions = [...staffSubscriptions, ...ownerSubscriptions];
      const uniqueByEndpoint = new Map<string, any>();
      for (const sub of targetSubscriptions) if (sub.endpoint && !uniqueByEndpoint.has(sub.endpoint)) uniqueByEndpoint.set(sub.endpoint, sub);
      const subscriptions = [...uniqueByEndpoint.values()];
      const alarmMessage = "เฮียเข้าไปในสวนแล้ว";
      // Resolve the alarm sender from the authenticated profile, never from client-supplied text.
      const senderRole = isActiveOwner ? "Owner" : "Staff";
      const senderName = String(profile?.display_name || senderRole).trim().slice(0, 80) || senderRole;
      const senderStaffId = !isActiveOwner && profile?.staff_id ? String(profile.staff_id).trim().slice(0, 32) : "";
      const senderLabel = senderStaffId
        ? `${senderName} · ${senderRole} · ID ${senderStaffId}`
        : `${senderName} · ${senderRole}`;
      const alarmTitle = `🚨 Alarm · ${senderLabel}`;
      const payload = JSON.stringify({
        title: alarmTitle,
        body: alarmMessage,
        tag: "pdk-emergency-alarm-" + Date.now(),
        event_type: "emergency_alarm",
        timestamp: Date.now(),
        icon: "https://pattaya-dinosaur-ticket-control-eight.vercel.app/notification-logo.svg",
        badge: "https://pattaya-dinosaur-ticket-control-eight.vercel.app/notification-badge.svg",
        url: "https://pattaya-dinosaur-ticket-control.vercel.app/staff.html"
      });

      let sent = 0, failed = 0, removed = 0;
      let sentStaff = 0, sentOwner = 0;
      const failureCodes: Record<string, number> = {};
      for (const sub of subscriptions) {
        try {
          await sendWebPush(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } },
            payload,
            { TTL: 60 * 60, urgency: "high" }
          );
          sent++;
          if (sub.source === "staff") sentStaff++; else sentOwner++;
        } catch (err) {
          const status = Number((err as { statusCode?: number }).statusCode || 0);
          if (status === 404 || status === 410) {
            const table = sub.source === "staff" ? "staff_push_subscriptions" : "owner_push_subscriptions";
            await admin.from(table).delete().eq("id", sub.id);
            removed++;
          } else {
            failed++;
            const code = String(status || 0);
            failureCodes[code] = (failureCodes[code] || 0) + 1;
            console.error("Emergency alarm push failed", status, String(err));
          }
        }
      }
      const android = await sendAndroidAlarm(admin, isActiveOwner, alarmMessage, alarmTitle);
      const total = subscriptions.length;
      return new Response(JSON.stringify({
        ok: sent > 0 || android.sent > 0,
        sent, sentStaff, sentOwner, android, failed, removed, subscriptions: total,
        staffSubscriptions: staffSubscriptions.length,
        ownerSubscriptions: ownerSubscriptions.length,
        failureCodes,
        message: total === 0 ? "No eligible Staff devices have enabled emergency notifications yet." :
          sent === 0 ? "No emergency notifications were accepted by push services." :
          isActiveOwner ? "Emergency alarm sent to all subscribed Normal Staff web and Android devices." :
          "Emergency alarm sent to all subscribed Normal Staff and Owner web and Android devices."
      }), { status: 200, headers: cors });
    }

    if (!isEventStaff && (profileError || profile?.role !== "staff")) return new Response(JSON.stringify({ error: "Staff account required" }), { status: 403, headers: cors });
    const displayName = String((isEventStaff ? eventAccount.display_name : profile?.display_name) || body.display_name || "Staff").slice(0, 80);
    const staffId = String((isEventStaff ? eventAccount.event_staff_id : profile?.staff_id) || body.staff_id || "").slice(0, 32);
    const departments: Record<string,string> = { sale: "Ticket Sales", entry: "Entry Ticket", playing: "Playing Tickets", event: "Events", all: "All Departments" };
    const department = isEventStaff ? "Event Ticket Department" : (departments[String(body.department || "")] || "Staff Department");
    const eventType = String(body.event_type || "login");
    const departmentFrom = departments[String(body.department_from || "")] || "Unknown Department";
    const departmentTo = departments[String(body.department_to || "")] || department;
    const now = new Date();
    const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true }).format(now);
    const eventLabels: Record<string,{badge:string;verb:string}> = isEventStaff ? {
      login: { badge: "🟢 EVENT STAFF LOGIN", verb: "logged in" },
      app_open: { badge: "🔵 EVENT STAFF APP OPEN", verb: "opened the Event Staff app" },
      logout: { badge: "🔴 EVENT STAFF LOGOUT", verb: "logged out" },
      department_changed: { badge: "🟣 EVENT STAFF LOCATION CHANGED", verb: "changed Event Location" }
    } : {
      login: { badge: "🟢 STAFF LOGIN", verb: "logged in" },
      app_open: { badge: "🔵 APP OPEN", verb: "opened the app" },
      logout: { badge: "🔴 STAFF LOGOUT", verb: "logged out" },
      department_changed: { badge: "🟣 DEPARTMENT CHANGED", verb: "changed department" }
    };
    const event = eventLabels[eventType] || eventLabels.login;
    const identity = staffId ? `${displayName} · ID ${staffId}` : displayName;
    const detail = isEventStaff ? "Department: Event Ticket" : (eventType === "department_changed"
      ? `From: ${departmentFrom} → To: ${departmentTo}`
      : `Department: ${department}`);
    const message = `${event.badge}\n${identity} ${event.verb}\n${detail}\nTime: ${time} (Thailand Time)`;
    const payload = JSON.stringify({ title: "Pattaya Dinosaur Kingdom", body: message, tag: `${isEventStaff ? "event-staff" : "staff"}-${eventType}-${userResult.user.id}-${Date.now()}`, event_type: eventType, timestamp: Date.now(), icon: "https://pattaya-dinosaur-ticket-control.vercel.app/file_000000006da082119bbf212e4f6fad52.png", badge: "https://pattaya-dinosaur-ticket-control.vercel.app/file_000000006da082119bbf212e4f6fad52.png", url: "https://pattaya-dinosaur-ticket-control.vercel.app/" });
    const { data: subscriptions, error: subError } = await admin.from("owner_push_subscriptions").select("id,endpoint,p256dh,auth_key");
    if (subError) throw subError;
    let sent = 0, removed = 0, failed = 0; const failureCodes: Record<string, number> = {};
    for (const sub of subscriptions || []) {
      try {
        await sendWebPush({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } }, payload, { TTL: 60 * 60, urgency: "high" });
        sent++;
      } catch (err) {
        const status = Number((err as { statusCode?: number }).statusCode || 0);
        if (status === 404 || status === 410) {
          await admin.from("owner_push_subscriptions").delete().eq("id", sub.id);
          removed++;
        } else {
          failed++;
          const code = status || 0;
          failureCodes[String(code)] = (failureCodes[String(code)] || 0) + 1;
          console.error("Push delivery failed", status, String(err));
        }
      }
    }
    const total = (subscriptions || []).length;
    console.log("Staff login push result", JSON.stringify({ subscriptions: total, sent, failed, removed, failureCodes }));
    const ok = sent > 0;
    return new Response(JSON.stringify({ ok, sent, failed, removed, subscriptions: total, failureCodes, message: total === 0 ? "No owner devices are subscribed. Enable notifications from the Owner website." : sent === 0 ? "Push delivery failed for every subscribed device. Check failureCodes in this response." : "Push accepted by the subscribed push services; device notification settings may still block display." }), { status: ok ? 200 : 502, headers: cors });
  } catch (err) {
    console.error("notify-staff-login failed", err);
    return new Response(JSON.stringify({ error: String(err instanceof Error ? err.message : err) }), { status: 500, headers: cors });
  }
});