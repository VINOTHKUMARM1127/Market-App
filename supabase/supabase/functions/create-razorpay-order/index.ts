import { createClient } from "npm:@supabase/supabase-js@2";
import { bearerToken, customerHeaders, json, requiredEnv } from "../_shared/customer-http.ts";

const RAZORPAY_KEY_ID = requiredEnv("RAZORPAY_KEY_ID");
const RAZORPAY_KEY_SECRET = requiredEnv("RAZORPAY_KEY_SECRET");
const SUPABASE_URL = requiredEnv("SUPABASE_URL");
const SUPABASE_ANON_KEY = requiredEnv("SUPABASE_ANON_KEY");
const SUPABASE_SERVICE_ROLE_KEY = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
const auth = { persistSession: false, autoRefreshToken: false };

Deno.serve(async (req) => {
  const headers = customerHeaders(req);
  if (!headers) return json({ error: "Origin not allowed" }, 403, null);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, headers);

  const token = bearerToken(req);
  if (!token) return json({ error: "Sign in before starting payment." }, 401, headers);

  const body = await req.json().catch(() => null);
  const orderId = body?.order_id;
  if (typeof orderId !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(orderId)) {
    return json({ error: "A valid order ID is required." }, 400, headers);
  }

  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth,
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: { user }, error: authError } = await userClient.auth.getUser(token);
  if (authError || !user) return json({ error: "Invalid or expired session." }, 401, headers);

  const { data: order, error: orderError } = await userClient
    .from("orders")
    .select("total, delivery_charge, platform_fee, status, payment_method")
    .eq("id", orderId).eq("customer_id", user.id).maybeSingle();

  if (orderError) return json({ error: "Could not load the order. Try again." }, 503, headers);
  if (!order) return json({ error: "Order not found." }, 404, headers);
  if (order.status !== "pending" || order.payment_method !== "razorpay") {
    return json({ error: "This order is not awaiting online payment." }, 409, headers);
  }

  const amount = Math.round((Number(order.total) + Number(order.delivery_charge) + Number(order.platform_fee)) * 100);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return json({ error: "The order total is invalid." }, 409, headers);
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth });
  const { data: valid, error: validationError } = await admin.rpc("validate_gateway_checkout", {
    p_order_id: orderId,
  });
  if (validationError || !valid) {
    const reason = validationError?.code === "22023" ? validationError.message :
      "This order cannot be paid now. Check its status and delivery address.";
    return json({ error: reason }, 409, headers);
  }
  const findPending = () => admin.from("payments")
    .select("gateway_order_id, amount")
    .eq("order_id", orderId).eq("method", "razorpay").eq("status", "pending")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  const checkout = (gatewayOrderId: string, paise: number) => paise !== amount
    ? json({ error: "Pending payment amount changed. Contact support." }, 409, headers)
    : json({
    key_id: RAZORPAY_KEY_ID,
    razorpay_order_id: gatewayOrderId,
    amount: paise,
    currency: "INR",
  }, 200, headers);

  const existing = await findPending();
  if (existing.error) return json({ error: "Could not look up payment. Try again." }, 503, headers);
  if (existing.data?.gateway_order_id) {
    return checkout(existing.data.gateway_order_id, Math.round(Number(existing.data.amount) * 100));
  }

  const { data: lease, error: claimError } = await admin.rpc("claim_gateway_order", { p_order_id: orderId });
  if (claimError) return json({ error: "Could not reserve payment. Try again." }, 503, headers);
  if (!lease) return json({ error: "Payment is being prepared. Please retry." }, 409, headers);

  try {
    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      signal: AbortSignal.timeout(20000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Basic " + btoa(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`),
      },
      body: JSON.stringify({ amount, currency: "INR", receipt: orderId }),
    });
    if (!response.ok) {
      console.error("Razorpay order creation failed", { status: response.status });
      return json({ error: "Could not create the Razorpay order. Try again." }, 502, headers);
    }

    const gatewayOrder = await response.json();
    if (typeof gatewayOrder.id !== "string" || !gatewayOrder.id.startsWith("order_") || gatewayOrder.amount !== amount || gatewayOrder.currency !== "INR") {
      return json({ error: "Razorpay returned an invalid order." }, 502, headers);
    }
    const { data: saved, error: saveError } = await admin.rpc("finish_gateway_order", {
      p_order_id: orderId, p_token: lease, p_gateway_order_id: gatewayOrder.id,
    });
    if (saveError?.code === "23505") {
      const winner = await findPending();
      if (winner.data?.gateway_order_id) {
        return checkout(winner.data.gateway_order_id, Math.round(Number(winner.data.amount) * 100));
      }
      return json({ error: "Payment is being prepared. Please retry." }, 409, headers);
    }
    if (saveError || !saved) {
      console.error("Could not record pending payment", { code: saveError?.code });
      return json({ error: "Could not record payment. Try again." }, 503, headers);
    }
    return checkout(gatewayOrder.id, amount);
  } catch {
    return json({ error: "Payment setup did not complete. Try again." }, 502, headers);
  } finally {
    await admin.rpc("finish_gateway_order", { p_order_id: orderId, p_token: lease, p_gateway_order_id: null });
  }
});
