import { matchesCapture } from "../_shared/capture.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const RAZORPAY_KEY_SECRET = Deno.env.get("RAZORPAY_KEY_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

async function verifySignature(
  orderId: string,
  paymentId: string,
  signature: string
): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(RAZORPAY_KEY_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  if (typeof signature !== "string" || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const bytes = Uint8Array.from(signature.match(/../g)!, (pair) => parseInt(pair, 16));
  return crypto.subtle.verify("HMAC", key, bytes, new TextEncoder().encode(orderId + "|" + paymentId));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: CORS_HEADERS });
  }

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

  const { order_id, razorpay_order_id, razorpay_payment_id, razorpay_signature } = body;
  if (!order_id || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return new Response(JSON.stringify({ error: "Missing required fields" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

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

  const { data: order, error: orderErr } = await userClient
    .from("orders")
    .select("id, total, delivery_charge, platform_fee").eq("customer_id", user.id).eq("payment_method", "razorpay")
    .eq("id", order_id)
    .single();
  if (orderErr || !order) {
    return new Response(JSON.stringify({ error: "Order not found or not yours" }), {
      status: 404,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const validSignature = await verifySignature(
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature
  );
  if (!validSignature) {
    console.warn(`Razorpay signature mismatch for order ${order_id}`);
    return new Response(JSON.stringify({ error: "Payment verification failed" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  // Double-check with Razorpay API
  try {
    const rzpResponse = await fetch(`https://api.razorpay.com/v1/payments/${razorpay_payment_id}`, {
      headers: {
        Authorization: "Basic " + btoa(`${Deno.env.get("RAZORPAY_KEY_ID")!}:${RAZORPAY_KEY_SECRET}`),
      }
    });

    if (!rzpResponse.ok) {
      console.error(`Razorpay API verification failed for ${razorpay_payment_id}`);
      return new Response(JSON.stringify({ error: "Could not verify payment status with Razorpay" }), {
        status: 502,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const rzpPayment = await rzpResponse.json();
    if (rzpPayment.id !== razorpay_payment_id || !matchesCapture(rzpPayment, razorpay_order_id,
        Number(order.total) + Number(order.delivery_charge) + Number(order.platform_fee))) {
       console.warn(`Payment ${razorpay_payment_id} is not captured, status: ${rzpPayment.status}`);
       return new Response(JSON.stringify({ error: "Payment details do not match this order" }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
       });
    }
  } catch (err) {
      console.error("Error communicating with Razorpay API:", err);
      return new Response(JSON.stringify({ error: "Internal error checking payment" }), {
          status: 500,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
  }

  const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { error: captureErr } = await adminClient.rpc("confirm_razorpay_payment", {
    p_order_id: order_id,
    p_gateway_order_id: razorpay_order_id,
    p_gateway_payment_id: razorpay_payment_id,
  });

  if (captureErr) {
    console.error("confirm_razorpay_payment failed:", captureErr.message);
    return new Response(JSON.stringify({ error: captureErr.message }), {
      status: 409,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  return new Response(
    JSON.stringify({ success: true }),
    { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
  );
});