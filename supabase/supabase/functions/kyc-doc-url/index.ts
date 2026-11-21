import { createClient } from "npm:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1.0.20";

const R2_ACCOUNT_ID = Deno.env.get("R2_ACCOUNT_ID")!;
const R2_ACCESS_KEY_ID = Deno.env.get("R2_ACCESS_KEY_ID")!;
const R2_SECRET_ACCESS_KEY = Deno.env.get("R2_SECRET_ACCESS_KEY")!;
const R2_KYC_BUCKET_NAME = Deno.env.get("R2_KYC_BUCKET_NAME");

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: any, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const r2 = new AwsClient({
  accessKeyId: R2_ACCESS_KEY_ID,
  secretAccessKey: R2_SECRET_ACCESS_KEY,
  service: "s3",
  region: "auto",
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return json({ error: "Missing Authorization header" }, 401);
  }

  // Verify the caller has a valid Supabase session
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return json({ error: "Invalid or expired session" }, 401);
  }

  // Check if the user is a super_admin
  const { data: userData, error: userError } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  if (userError || !userData || userData.role !== 'super_admin') {
    return json({ error: "Unauthorized. Super admin access required." }, 403);
  }

  let body = { key: "" };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const { key } = body;
  if (!key || typeof key !== "string" || !/^kyc-docs\/[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/.test(key)) {
    return json({ error: "Invalid or missing key. Key must start with kyc-docs/" }, 400);
  }

  if (!R2_KYC_BUCKET_NAME) return json({ error: "KYC storage is not configured" }, 503);

  try {
    const objectUrl = new URL(
      `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_KYC_BUCKET_NAME}/${key}`
    );
    // Presigned GET URL, valid for 5 minutes
    objectUrl.searchParams.set("X-Amz-Expires", "300");

    const signed = await r2.sign(objectUrl, {
      method: "GET",
      aws: { signQuery: true },
    });

    return json({
      signedUrl: signed.url,
    });
  } catch (err) {
    console.error("R2 presign error:", err);
    return json({ error: "Internal error creating signed URL" }, 500);
  }
});
