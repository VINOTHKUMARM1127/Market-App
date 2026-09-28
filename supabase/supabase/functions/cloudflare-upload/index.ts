import { createClient } from "npm:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1.0.20";

// Cloudflare R2 (S3-compatible object storage) — used for ALL file types:
// images, audio, video, documents, etc. Not Cloudflare Images.
const R2_ACCOUNT_ID = Deno.env.get("R2_ACCOUNT_ID")!;
const R2_ACCESS_KEY_ID = Deno.env.get("R2_ACCESS_KEY_ID")!;
const R2_SECRET_ACCESS_KEY = Deno.env.get("R2_SECRET_ACCESS_KEY")!;
const R2_BUCKET_NAME = Deno.env.get("R2_BUCKET_NAME")!;
const R2_PUBLIC_URL = Deno.env.get("R2_PUBLIC_URL")!; // e.g. https://pub-xxxx.r2.dev (no trailing slash)

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

// IMPORTANT: CORS headers must be attached to EVERY response, not just the
// OPTIONS preflight — otherwise the browser blocks the admin/provider app
// from reading the actual result, even on success.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body, status = 200) {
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

  // Verify the caller has a valid Supabase session — role-agnostic,
  // both admin and provider need this.
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return json({ error: "Invalid or expired session" }, 401);
  }

  // Optional metadata from the client: original file name (for extension)
  // and a logical folder to keep the bucket organised
  // (e.g. "categories", "products", "service-tiles", "delivery-docs").
  let body = {};
  try {
    body = await req.json();
  } catch {
    // no body sent — fall back to defaults below
  }
  const fileName = typeof body.fileName === "string" ? body.fileName : "file";
  const folderRaw = typeof body.folder === "string" ? body.folder : "uploads";
  const folder = folderRaw.replace(/[^a-zA-Z0-9/_-]/g, "") || "uploads";
  const providedKey = typeof body.key === "string" ? body.key : null;

  const extMatch = fileName.match(/\.([a-zA-Z0-9]+)$/);
  const ext = (extMatch ? extMatch[1] : "bin").toLowerCase();
  
  let key = `${folder}/${crypto.randomUUID()}.${ext}`;
  if (providedKey && !providedKey.includes("..") && providedKey.startsWith(`${folder}/`)) {
    key = providedKey;
  }

  try {
    const objectUrl = new URL(
      `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET_NAME}/${key}`
    );
    // Presigned PUT URL, valid for 5 minutes — plenty of time for a
    // client to immediately upload the selected file.
    objectUrl.searchParams.set("X-Amz-Expires", "300");

    const signed = await r2.sign(objectUrl, {
      method: "PUT",
      aws: { signQuery: true },
    });

    return json({
      uploadURL: signed.url,
      publicURL: folder === "kyc-docs" ? null : `${R2_PUBLIC_URL}/${key}`,
      key,
    });
  } catch (err) {
    console.error("R2 presign error:", err);
    return json({ error: "Internal error creating upload URL" }, 500);
  }
});