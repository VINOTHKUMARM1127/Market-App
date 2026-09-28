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

  if (!email || !password || !name) {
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

  const { data: newAuthUser, error: createUserErr } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name, role },
  });

  if (createUserErr) {
    console.error("Failed to create auth user:", createUserErr);
    return new Response(JSON.stringify({ error: createUserErr.message }), {
      status: 500,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const newUserId = newAuthUser.user.id;

  // 5. Explicitly update the public.users record
  // The signup trigger will have created a 'customer' record. We need to upgrade it.
  const { error: updateUserErr } = await adminClient
    .from("users")
    .update({ role, name })
    .eq("id", newUserId);

  if (updateUserErr) {
    console.error("Failed to set user role:", updateUserErr);
    return new Response(JSON.stringify({ error: "Auth user created, but failed to assign role" }), {
      status: 500,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  // 6. Insert telecalling_access rows
  if (role === "telecalling" && selectedCategories.length > 0) {
    const accessRows = selectedCategories.map((catId: string) => ({
      user_id: newUserId,
      category_id: catId,
    }));

    const { error: accessErr } = await adminClient
      .from("telecalling_access")
      .insert(accessRows);

    if (accessErr) {
      console.error("Failed to set telecalling access:", accessErr);
      return new Response(JSON.stringify({ error: "User created, but failed to assign category access" }), {
        status: 500,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }
  }

  // 7. Return success
  return new Response(JSON.stringify({ user_id: newUserId }), {
    status: 200,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
});
