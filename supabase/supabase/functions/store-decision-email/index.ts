import { createClient } from "npm:@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (status: number) => Response.json({ sent: status === 200 }, { status, headers });
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply(405);
  const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return reply(401);
  const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: "Bearer " + token } },
  });
  const { data: { user } } = await client.auth.getUser(token);
  if (!user) return reply(401);
  const { data: profile } = await client.from("users").select("role").eq("id",user.id).single();
  if (profile?.role !== "super_admin") return reply(403);
  const storeId = (await req.json().catch(() => null))?.store_id;
  if (typeof storeId !== "string") return reply(400);
  const { data: store } = await client.from("stores")
    .select("id,name,status,rejection_reason,updated_at,owner_email,owner:users(email)")
    .eq("id",storeId).eq("is_admin_store",false).single();
  if (!store || !["approved","rejected"].includes(store.status)) return reply(409);
  const recipient = store.owner_email || (Array.isArray(store.owner) ? store.owner[0] : store.owner)?.email;
  if (!recipient || !/^[^\s,;@]+@[^\s,;@]+$/.test(recipient)) return reply(422);
  const key = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("STORE_EMAIL_FROM");
  if (!key || !from) return reply(503);
  const approved = store.status === "approved";
  const result = await fetch("https://api.resend.com/emails", {
    method: "POST", signal: AbortSignal.timeout(10000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json",
      "Idempotency-Key": store.id + "/" + store.status + "/" + store.updated_at },
    body: JSON.stringify({ from, to: [recipient],
      subject: approved ? "Door2Life store approved" : "Door2Life store application update",
      text: approved ? store.name + " has been approved. Sign in to the provider app to manage your store."
        : store.name + " was not approved. " + (store.rejection_reason || "Please contact support for details."),
    }),
  });
  return reply(result.ok ? 200 : 502);
});
