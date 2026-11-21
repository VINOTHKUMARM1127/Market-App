import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  // 1. CORS Preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: CORS_HEADERS });
  }

  // 2. Validate caller's JWT
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return new Response(JSON.stringify({ error: "Missing Authorization header" }), {
      status: 401,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const { email, password, name, role = "telecalling", selectedCategories = [] } = body;

  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' ||
      password.length < 6 || typeof name !== 'string' || !name.trim()) {
    return new Response(JSON.stringify({ error: "Missing required fields" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  if (role !== "telecalling" && role !== "super_admin") {
    return new Response(JSON.stringify({ error: "Invalid role specified" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  // Validate the caller
  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) {
    return new Response(JSON.stringify({ error: "Invalid or expired session" }), {
      status: 401,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  // 3. Verify the caller is a super_admin
  const { data: callerProfile, error: profileErr } = await userClient
    .from("users")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profileErr || callerProfile?.role !== "super_admin") {
    return new Response(JSON.stringify({ error: "Unauthorized: only super_admins can create staff accounts" }), {
      status: 403,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  // 4. Use service role key to create the auth user
  const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  if (!Array.isArray(selectedCategories) || !selectedCategories.every((id) => typeof id === "string" &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))) {
    return new Response(JSON.stringify({ error: "Select valid staff categories" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const categories = role === "telecalling" ? [...new Set<string>(selectedCategories)] : [];
  if (categories.length) {
    const { count, error } = await adminClient.from("categories")
      .select("id", { count: "exact", head: true }).in("id", categories);
    if (error || count !== categories.length) {
      return new Response(JSON.stringify({ error: "Could not verify the selected categories. Reload and try again." }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }
  }

  const { data: newAuthUser, error: createUserErr } = await adminClient.auth.admin.createUser({
    email: email.trim().toLowerCase(),
    password,
    email_confirm: true,
    user_metadata: { name: name.trim() },
    app_metadata: { marketplace_staff: { role, categories } },
  });

  if (createUserErr) {
    console.error("Failed to create staff account:", createUserErr.code);
    return new Response(JSON.stringify({ error: createUserErr.message }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const newUserId = newAuthUser.user.id;
  const { data: newProfile, error: readError } = await adminClient.from("users").select("role")
    .eq("id", newUserId).maybeSingle();
  if (readError || newProfile?.role !== role) {
    // A confirmed mismatch indicates the provisioning migration is missing.
    // A failed lookup leaves the Auth transaction's result available for staff to check.
    if (!readError) {
      const { error: rollbackError } = await adminClient.auth.admin.deleteUser(newUserId);
      if (rollbackError) console.error("Could not roll back staff account", newUserId);
    }
    return new Response(JSON.stringify({ error: readError
      ? "Could not verify the account. Refresh the staff list before trying again."
      : "Staff provisioning is unavailable. Check the marketplace database migration." }), {
      status: 503,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  // 7. Return success
  return new Response(JSON.stringify({ user_id: newUserId }), {
    status: 200,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
});
