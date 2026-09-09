import { createClient } from "npm:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1.0.20";

// Cloudflare R2 (S3-compatible) — reuses the same env vars as cloudflare-upload
const R2_ACCOUNT_ID = Deno.env.get("R2_ACCOUNT_ID")!;
const R2_ACCESS_KEY_ID = Deno.env.get("R2_ACCESS_KEY_ID")!;
const R2_SECRET_ACCESS_KEY = Deno.env.get("R2_SECRET_ACCESS_KEY")!;
const R2_BUCKET_NAME = Deno.env.get("R2_BUCKET_NAME")!;
const R2_PUBLIC_URL = Deno.env.get("R2_PUBLIC_URL")!; // e.g. https://pub-xxxx.r2.dev (no trailing slash)

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/**
 * Convert a full public URL (e.g. https://pub-xxx.r2.dev/categories/abc.jpg)
 * into the R2 object key (categories/abc.jpg).
 * Returns null if the URL doesn't match our R2_PUBLIC_URL prefix.
 */
function urlToKey(url: string): string | null {
  // Normalise: strip any trailing slash from the prefix
  const prefix = R2_PUBLIC_URL.replace(/\/+$/, "") + "/";
  if (!url.startsWith(prefix)) return null;
  return url.slice(prefix.length);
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

  // --- Auth ---
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return json({ error: "Missing Authorization header" }, 401);
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return json({ error: "Invalid or expired session" }, 401);
  }

  // --- Body ---
  let body: { urls?: string[] } = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const urls = body.urls;
  if (!Array.isArray(urls) || urls.length === 0) {
    return json({ error: "urls must be a non-empty array of strings" }, 400);
  }

  // Cap at 100 deletes per call to prevent abuse
  const trimmed = urls.slice(0, 100);
  const keys = trimmed.map(urlToKey).filter(Boolean) as string[];

  if (keys.length === 0) {
    // None of the URLs matched our prefix — nothing to do
    return json({ deleted: 0 });
  }

  // --- S3 DeleteObjects (batch) ---
  try {
    // Build the XML body that S3's multi-object delete expects
    const objectTags = keys
      .map((k) => `<Object><Key>${escapeXml(k)}</Key></Object>`)
      .join("");
    const xmlBody = `<?xml version="1.0" encoding="UTF-8"?><Delete><Quiet>true</Quiet>${objectTags}</Delete>`;

    const deleteUrl = new URL(
      `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET_NAME}?delete`
    );

    const signed = await r2.sign(deleteUrl, {
      method: "POST",
      headers: { "Content-Type": "application/xml" },
      body: xmlBody,
    });

    const r2Resp = await fetch(signed.url, {
      method: "POST",
      headers: signed.headers,
      body: xmlBody,
    });

    if (!r2Resp.ok) {
      const text = await r2Resp.text();
      console.error("R2 DeleteObjects error:", r2Resp.status, text);
      return json({ error: "R2 delete failed", detail: text }, 502);
    }

    return json({ deleted: keys.length });
  } catch (err) {
    console.error("R2 delete error:", err);
    return json({ error: "Internal error deleting objects" }, 500);
  }
});

/** Minimal XML escaping for object keys */
function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
