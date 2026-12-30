import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

// Called only by the daily cron job. The token is checked inside birthday_push_claim().
const SITE = "https://pattaya-dinosaur-ticket-control.vercel.app";
const VAPID_PUBLIC_KEY = "BCDLsIO0CN3Zq6y6BpO-LsN52JZ9t1fn05LBsSyCXBF8JjmQiQOtTe7kWcoFL-gdzsNFjvMNF-tWRRbfVu_3zzw";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "POST required" }, 405);
  const token = req.headers.get("x-birthday-token") || "";
  if (!token) return json({ error: "Not allowed" }, 401);
  try {
    const privateKey = Deno.env.get("VAPID_PRIVATE_KEY") || "";
    if (!privateKey) throw new Error("VAPID_PRIVATE_KEY secret is missing");
    webpush.setVapidDetails(SITE, VAPID_PUBLIC_KEY, privateKey);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: people, error } = await admin.rpc("birthday_push_claim", { p_token: token });
    if (error) return json({ error: "Not allowed" }, 401);
    if (!people?.length) return json({ ok: true, sent: 0 });

    const [profiles, staffSubs, ownerSubs] = await Promise.all([
      admin.from("profiles").select("id,role,is_archived").in("role", ["owner", "staff"]),
      admin.from("staff_push_subscriptions").select("user_id,endpoint,p256dh,auth_key"),
      admin.from("owner_push_subscriptions").select("owner_user_id,endpoint,p256dh,auth_key"),
    ]);
    for (const result of [profiles, staffSubs, ownerSubs]) if (result.error) throw result.error;
    const active = new Set((profiles.data || []).filter((p: any) => p.is_archived !== true).map((p: any) => p.id));
    const targets = new Map<string, any>();
    for (const s of staffSubs.data || []) if (active.has(s.user_id)) targets.set(s.endpoint, { ...s, user_id: s.user_id, url: SITE + "/staff.html", table: "staff_push_subscriptions" });
    for (const s of ownerSubs.data || []) if (active.has(s.owner_user_id)) targets.set(s.endpoint, { ...s, user_id: s.owner_user_id, url: SITE + "/", table: "owner_push_subscriptions" });

    const names = people.map((p: any) => p.name).join(", ");
    let sent = 0, failed = 0;
    await Promise.all([...targets.values()].map(async (t) => {
      const mine = people.find((p: any) => p.user_ids.includes(t.user_id));
      const payload = JSON.stringify({
        event_type: "birthday",
        tag: "pdk-birthday-" + new Date().toISOString().slice(0, 10),
        title: mine ? "🎂 Happy Birthday, " + mine.name + "!" : "🎂 ဒီနေ့ " + names + " ရဲ့ မွေးနေ့ပါ",
        body: mine ? "မွေးနေ့ postcard ကို ဖွင့်ကြည့်ပါ 🎉" : "วันนี้เป็นวันเกิดของ " + names + " · ဆုတောင်းပေးဖို့ ဖွင့်ပါ 🎉",
        url: t.url,
      });
      try {
        await webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth_key } }, payload, { TTL: 43200, urgency: "normal" });
        sent++;
      } catch (error: any) {
        failed++;
        if (error?.statusCode === 404 || error?.statusCode === 410) await admin.from(t.table).delete().eq("endpoint", t.endpoint);
      }
    }));
    console.log("birthday push", { sent, failed, targets: targets.size });
    return json({ ok: true, sent, failed });
  } catch (error) {
    console.error("birthday push failed", String(error));
    return json({ error: "Birthday push failed" }, 500);
  }
});
