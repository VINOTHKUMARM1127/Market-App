import { createClient } from "npm:@supabase/supabase-js@2";

const RAZORPAY_KEY_ID = Deno.env.get("RAZORPAY_KEY_ID")!;
const RAZORPAY_KEY_SECRET = Deno.env.get("RAZORPAY_KEY_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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

  const { order_id } = body;
  if (!order_id) {
    return new Response(JSON.stringify({ error: "order_id is required" }), {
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
    .select("id, total, delivery_charge, platform_fee, status, payment_method")
    .eq("id", order_id)
    .eq("customer_id", user.id)
    .single();

  if (orderErr || !order) {
    return new Response(JSON.stringify({ error: "Order not found or not yours" }), {
      status: 404,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }
  if (order.status !== "pending") {
    return new Response(JSON.stringify({ error: "Order is not awaiting payment" }), {
      status: 409,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }
  if (order.payment_method !== "razorpay") {
    return new Response(JSON.stringify({ error: "This order was not placed for online payment" }), {
      status: 409,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const grandTotal = Number(order.total) + Number(order.delivery_charge) + Number(order.platform_fee);
  const amountPaise = Math.round(grandTotal * 100);

  const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  const { data: existing, error: lookupError } = await adminClient
    .from("payments")
    .select("gateway_order_id, amount")
    .eq("order_id", order_id)
    .eq("method", "razorpay")
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (lookupError) return new Response("Could not look up payment", { status: 503, headers: CORS_HEADERS });
  if (existing?.gateway_order_id) {
    return new Response(
      JSON.stringify({
        key_id: RAZORPAY_KEY_ID,
        razorpay_order_id: existing.gateway_order_id,
        amount: Math.round(Number(existing.amount) * 100),
        currency: "INR",
      }),
      { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }

  const { data: lease, error: claimError } = await adminClient.rpc("claim_gateway_order", { p_order_id: order_id });
  if (claimError) return new Response("Could not reserve payment", { status: 503, headers: CORS_HEADERS });
  if (!lease) return new Response("Payment is being prepared. Please retry.", { status: 409, headers: CORS_HEADERS });

  try {
    const rzpResponse = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      signal: AbortSignal.timeout(20000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Basic " + btoa(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`),
      },
      body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt: order_id }),
    });

    if (!rzpResponse.ok) {
      const errorText = await rzpResponse.text();
      console.error("Razorpay order creation failed:", errorText);
      return new Response(JSON.stringify({ error: "Failed to create Razorpay order" }), {
        status: 502,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const rzpOrder = await rzpResponse.json();

    const { data: saved, error: insertErr } = await adminClient.rpc("finish_gateway_order", {
      p_order_id: order_id, p_token: lease, p_gateway_order_id: rzpOrder.id,
    });

    if (insertErr || !saved) {
      console.error("Failed to record pending payment:", insertErr?.message);
      return new Response(JSON.stringify({ error: "Failed to record payment" }), {
        status: 500,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    return new Response(
      JSON.stringify({
        key_id: RAZORPAY_KEY_ID,
        razorpay_order_id: rzpOrder.id,
        amount: amountPaise,
        currency: "INR",
      }),
      { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("Razorpay order error:", err);
    return new Response(JSON.stringify({ error: "Internal error creating payment order" }), {
      status: 500,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  } finally {
    await adminClient.rpc("finish_gateway_order", { p_order_id: order_id, p_token: lease, p_gateway_order_id: null });
  }
});