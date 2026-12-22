import { matchesCapture } from "../_shared/capture.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { json, requiredEnv } from "../_shared/customer-http.ts";

const webhookSecret = requiredEnv("RAZORPAY_WEBHOOK_SECRET");
const supabaseUrl = requiredEnv("SUPABASE_URL");
const serviceKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");

const signingKey = await crypto.subtle.importKey(
  "raw",
  new TextEncoder().encode(webhookSecret),
  { name: "HMAC", hash: "SHA-256" },
  false,
  ["verify"],
);

const headers = new Headers({
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-razorpay-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
});

const accepted = () => json({ success: true }, 200, headers);
const unavailable = () => json({ error: "Payment processing is temporarily unavailable." }, 503, headers);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, headers);

  const signature = req.headers.get("x-razorpay-signature");
  if (!signature) return json({ error: "Missing Razorpay signature" }, 401, headers);
  if (!/^[a-f\d]{64}$/i.test(signature)) {
    return json({ error: "Invalid Razorpay signature" }, 400, headers);
  }

  try {
    const rawBody = await req.arrayBuffer();
    const signatureBytes = new Uint8Array(32);
    for (let i = 0; i < signatureBytes.length; i++) {
      signatureBytes[i] = Number.parseInt(signature.slice(i * 2, i * 2 + 2), 16);
    }
    if (!await crypto.subtle.verify("HMAC", signingKey, signatureBytes, rawBody)) {
      return json({ error: "Invalid Razorpay signature" }, 400, headers);
    }

    let body;
    try {
      body = JSON.parse(new TextDecoder().decode(rawBody));
    } catch {
      return json({ error: "Invalid JSON payload" }, 400, headers);
    }

    const event = body?.event;
    if (event !== "payment.captured" && event !== "payment.failed") return accepted();

    const payment = body?.payload?.payment?.entity;
    const gatewayOrderId = payment?.order_id;
    const gatewayPaymentId = payment?.id;
    if (typeof gatewayOrderId !== "string" || !gatewayOrderId.trim()) {
      return event === "payment.failed" ? accepted() : json({ error: "Missing Razorpay order ID" }, 400, headers);
    }
    if (event === "payment.captured" && (typeof gatewayPaymentId !== "string" || !gatewayPaymentId.trim())) {
      return json({ error: "Missing Razorpay payment ID" }, 400, headers);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: pending, error: lookupError } = await admin
      .from("payments")
      .select("order_id, amount")
      .eq("method", "razorpay")
      .eq("gateway_order_id", gatewayOrderId)
      .eq("status", "pending")
      .maybeSingle();
    if (lookupError) return unavailable();

    // A failed attempt can be followed by a successful retry on the same gateway order.
    if (event === "payment.failed") return accepted();

    if (pending) {
      if (!matchesCapture(payment, gatewayOrderId, Number(pending.amount))) {
        return json({ error: "Capture does not match payment" }, 409, headers);
      }
      const { error } = await admin.rpc("confirm_razorpay_payment", {
        p_order_id: pending.order_id,
        p_gateway_order_id: gatewayOrderId,
        p_gateway_payment_id: gatewayPaymentId,
      });
      if (!error) return accepted();
    }

    // Checkout verification or another delivery of this event may have
    // completed the capture since the pending-payment lookup.
    const { data: recorded, error: recordedError } = await admin
      .from("payments")
      .select("order_id")
      .eq("method", "razorpay")
      .eq("gateway_order_id", gatewayOrderId)
      .eq("gateway_ref", gatewayPaymentId)
      .in("status", ["captured", "refunded"])
      .maybeSingle();
    if (recordedError) return unavailable();
    if (recorded) return accepted();
    if (pending) return unavailable();

    return json({ error: "Unknown Razorpay payment" }, 404, headers);
  } catch {
    return unavailable();
  }
});
