import { createClient } from "npm:@supabase/supabase-js@2";
import { bearerToken, customerHeaders, json, requiredEnv } from "../_shared/customer-http.ts";

const url = requiredEnv("SUPABASE_URL");
const publicKey = requiredEnv("SUPABASE_ANON_KEY");
const serviceKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
const auth = { persistSession: false, autoRefreshToken: false };

Deno.serve(async (req) => {
  const headers = customerHeaders(req);
  if (!headers) return json({ error: "Origin not allowed" }, 403, null);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, headers);

  const token = bearerToken(req);
  if (!token) return json({ error: "Sign in to close your account." }, 401, headers);

  const client = createClient(url, publicKey, { auth });
  const { data: { user }, error: authError } = await client.auth.getUser(token);
  if (authError || !user) return json({ error: "Invalid or expired session." }, 401, headers);

  const body = await req.json().catch(() => null);
  if (body?.confirmation !== "DELETE") {
    return json({ error: "Type DELETE to confirm account closure." }, 400, headers);
  }

  const admin = createClient(url, serviceKey, { auth });
  const { data: result, error } = await admin.rpc("anonymize_customer_account", { p_user_id: user.id });
  if (error) {
    console.error("Account closure transaction failed", { code: error.code });
    return json({ error: "Could not close your account. Try again." }, 503, headers);
  }
  if (result === "active_orders") {
    return json({ error: "Wait for your active orders to be delivered or cancelled." }, 409, headers);
  }
  if (result !== "closed") {
    return json({ error: "This account cannot be closed from the customer app." }, 403, headers);
  }

  const { error: banError } = await admin.auth.admin.updateUserById(user.id, { ban_duration: "876000h" });
  if (banError) {
    console.error("Could not block customer sign-in", { code: banError.code });
    return json({ error: "Account closure is incomplete. Please try again." }, 503, headers);
  }
  const { error: signOutError } = await admin.auth.admin.signOut(token, "global");
  if (signOutError) console.warn("Could not revoke customer sessions", { code: signOutError.code });
  return json({ success: true }, 200, headers);
});
