import { createClient } from "npm:@supabase/supabase-js@2";

const RAZORPAY_KEY_ID = Deno.env.get("RAZORPAY_KEY_ID")!;
const RAZORPAY_KEY_SECRET = Deno.env.get("RAZORPAY_KEY_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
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

  const { order_id, payment_id } = body;
  if (!order_id || !payment_id) {
    return new Response(JSON.stringify({ error: "order_id and payment_id are required" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  
  // Verify user is super admin
  const { data: { user }, error: authError } = await adminClient.auth.getUser(authHeader.replace("Bearer ", ""));
  if (authError || !user) {
    return new Response(JSON.stringify({ error: "Invalid or expired session" }), {
      status: 401,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }
  const { data: userData } = await adminClient.from("users").select("role").eq("id", user.id).single();
  if (userData?.role !== "super_admin") {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 403,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
  }

  const { data: payment } = await adminClient
    .from("payments")
    .select("id, gateway_ref, amount")
    .eq("id", payment_id)
    .eq("order_id", order_id)
    .eq("method", "razorpay")
    .eq("status", "captured")
    .single();

  if (!payment || !payment.gateway_ref) {
    return new Response(JSON.stringify({ error: "No captured Razorpay payment found" }), {
      status: 404,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  try {
    const refundUrl = `https://api.razorpay.com/v1/payments/${payment.gateway_ref}/refund`;
    const headers = {
      "Content-Type": "application/json",
      "X-Refund-Idempotency": payment.id,
      Authorization: "Basic " + btoa(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`),
    };
    const amount = Math.round(Number(payment.amount) * 100);

    const existing = await fetch(`${refundUrl}s?count=100`, { headers });
    if (!existing.ok) return new Response("Could not check previous refunds", { status: 502, headers: CORS_HEADERS });
    const { items = [] } = await existing.json();
    let refund = items.find((item: { amount: number; receipt: string; status: string }) =>
      item.amount === amount && item.receipt === order_id && item.status !== "failed"
    );

    if (!refund) {
      const response = await fetch(refundUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ amount, receipt: order_id }),
      });
      if (!response.ok) {
        console.error("Razorpay refund request failed:", response.status);
        return new Response(JSON.stringify({ error: "Failed to process Razorpay refund" }), {
          status: 502, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      refund = await response.json();
    }

    if (!refund.id || !["processed", "pending"].includes(refund.status)) {
      return new Response("Razorpay did not accept the refund", { status: 502, headers: CORS_HEADERS });
    }
    if (refund.status === "pending") {
      return new Response(JSON.stringify({ success: true, pending: true }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }
    const { error: refundErr } = await adminClient.rpc("record_razorpay_refund", {
      p_payment_id: payment.id,
      p_gateway_refund_id: refund.id,
      p_actor: user.id,
    });

    if (refundErr) {
      console.error("Failed to record refund in DB:", refundErr);
      return new Response(JSON.stringify({ error: "Failed to record refund in DB" }), {
        status: 500,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    return new Response(
      JSON.stringify({ success: true }),
      { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("Razorpay refund error:", err);
    return new Response(JSON.stringify({ error: "Internal error processing refund" }), {
      status: 500,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }
});
