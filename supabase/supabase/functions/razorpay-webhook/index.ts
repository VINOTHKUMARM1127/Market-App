import { createClient } from "npm:@supabase/supabase-js@2";

const RAZORPAY_WEBHOOK_SECRET = Deno.env.get("RAZORPAY_WEBHOOK_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

async function verifyWebhookSignature(
  payloadStr: string,
  signature: string
): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(RAZORPAY_WEBHOOK_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBytes = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payloadStr)
  );
  const expected = Array.from(new Uint8Array(sigBytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return expected === signature;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: CORS_HEADERS });
  }

  const razorpaySignature = req.headers.get("x-razorpay-signature");
  if (!razorpaySignature) {
    return new Response(JSON.stringify({ error: "Missing x-razorpay-signature header" }), {
      status: 401,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const payloadStr = await req.text();
  const validSignature = await verifyWebhookSignature(payloadStr, razorpaySignature);

  if (!validSignature) {
    console.warn("Razorpay webhook signature mismatch");
    return new Response(JSON.stringify({ error: "Invalid signature" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  let event;
  try {
    event = JSON.parse(payloadStr);
  } catch (err) {
    return new Response(JSON.stringify({ error: "Invalid JSON payload" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  try {
    if (event.event === "payment.captured") {
      const payment = event.payload.payment.entity;
      const gatewayOrderId = payment.order_id;
      const gatewayPaymentId = payment.id;

      if (!gatewayOrderId || !gatewayPaymentId) {
        console.warn("Missing required fields in payment.captured event");
        return new Response(JSON.stringify({ error: "Missing required fields" }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }

      const { data: paymentRow, error: lookupErr } = await adminClient
        .from("payments")
        .select("order_id")
        .eq("gateway_order_id", gatewayOrderId)
        .eq("status", "pending")
        .maybeSingle();

      if (lookupErr || !paymentRow) {
        console.error(`Webhook: no pending payment for gateway_order_id ${gatewayOrderId}`);
        return new Response(JSON.stringify({ error: "Unknown order" }), {
          status: 404, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      const orderId = paymentRow.order_id;

      const { error: captureErr } = await adminClient.rpc("capture_razorpay_payment", {
        p_order_id: orderId,
        p_gateway_order_id: gatewayOrderId,
        p_gateway_payment_id: gatewayPaymentId,
      });

      if (captureErr) {
        console.error("capture_razorpay_payment failed via webhook:", captureErr.message);
        return new Response(JSON.stringify({ error: captureErr.message }), {
          status: 500,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      
      console.log(`Payment captured successfully for order ${orderId}`);
    } else if (event.event === "payment.failed") {
      const payment = event.payload.payment.entity;
      const gatewayOrderId = payment.order_id;

      if (gatewayOrderId) {
        const { data: paymentRow, error: lookupErr } = await adminClient
          .from("payments")
          .select("order_id")
          .eq("gateway_order_id", gatewayOrderId)
          .eq("status", "pending")
          .maybeSingle();

        const orderId = paymentRow?.order_id;

        if (orderId) {
        const { error: failErr } = await adminClient.rpc("fail_razorpay_payment", {
          p_order_id: orderId,
          p_gateway_order_id: gatewayOrderId,
        });

        if (failErr) {
           console.error("fail_razorpay_payment failed via webhook:", failErr.message);
           return new Response(JSON.stringify({ error: failErr.message }), {
             status: 500,
             headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
           });
        }
        console.log(`Payment failed logged for order ${orderId}`);
      }
    }

    return new Response(
      JSON.stringify({ success: true }),
      { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("Webhook processing error:", err);
    return new Response(JSON.stringify({ error: "Internal processing error" }), {
      status: 500,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }
});
