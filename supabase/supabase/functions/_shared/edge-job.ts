import { createClient } from "npm:@supabase/supabase-js@2";

export async function claimJob(req: Request, handler: string) {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const ticket = (await req.json().catch(() => null))?.ticket;
  if (typeof ticket !== "string" || !/^[a-f0-9-]{36}$/i.test(ticket)) {
    return new Response(null, { status: 401 });
  }
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.rpc("claim_edge_job", {
    p_ticket: ticket, p_handler: handler,
  }).maybeSingle<{ notification_id: string | null }>();
  if (error) return new Response(null, { status: 503 });
  if (!data) return new Response(null, { status: 403 });
  return { admin, notificationId: data.notification_id };
}
