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

  // NOTE: This endpoint is usually called via pg_cron -> pg_net. 
  // Authentication can be implemented depending on your setup, but typically pg_net
  // calls it without an external authorization header.
  // Alternatively, you can secure it with a secret token. For simplicity, we just process it.

  if (req.method !== "POST" && req.method !== "GET") {
    return new Response("Method not allowed", { status: 405, headers: CORS_HEADERS });
  }

  const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  try {
    // Find pending Razorpay payments older than 10 minutes
    const { data: pendingPayments, error: fetchErr } = await adminClient
      .from("payments")
      .select("id, order_id, gateway_order_id, created_at")
      .eq("method", "razorpay")
      .eq("status", "pending")
      .lt("created_at", new Date(Date.now() - 10 * 60000).toISOString()); // Older than 10 minutes

    if (fetchErr) {
      console.error("Failed to fetch pending payments:", fetchErr);
      return new Response(JSON.stringify({ error: "DB error" }), { status: 500, headers: CORS_HEADERS });
    }

    if (!pendingPayments || pendingPayments.length === 0) {
      return new Response(JSON.stringify({ success: true, message: "No pending payments found" }), { headers: CORS_HEADERS });
    }

    let processedCount = 0;
    let failedCount = 0;
    
    // Process each one
    for (const payment of pendingPayments) {
      try {
        // Fetch order details from Razorpay
        const rzpResponse = await fetch(`https://api.razorpay.com/v1/orders/${payment.gateway_order_id}/payments`, {
            headers: {
                Authorization: "Basic " + btoa(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`),
            }
        });

        if (!rzpResponse.ok) {
            console.error(`Failed to fetch Razorpay data for gateway_order_id ${payment.gateway_order_id}`);
            failedCount++;
            continue;
        }

        const rzpData = await rzpResponse.json();
        const paymentsList = rzpData.items || [];
        
        // Find captured payment
        const capturedPayment = paymentsList.find((p: any) => p.status === 'captured');

        if (capturedPayment) {
            // Confirm it
            const { error: confirmErr } = await adminClient.rpc("confirm_razorpay_payment", {
                p_order_id: payment.order_id,
                p_gateway_order_id: payment.gateway_order_id,
                p_gateway_payment_id: capturedPayment.id,
            });
            if (confirmErr) {
               console.error(`Error confirming payment for order ${payment.order_id}:`, confirmErr);
               failedCount++;
            } else {
               processedCount++;
            }
        } else {
            // If it's older than 30 minutes and still no captured payment, cancel it
            const paymentAgeMs = Date.now() - new Date(payment.created_at).getTime();
            if (paymentAgeMs > 30 * 60000) {
               const { error: cancelErr } = await adminClient.rpc("cancel_stale_order", {
                   p_order_id: payment.order_id
               });
               if (cancelErr) {
                   console.error(`Error cancelling stale order ${payment.order_id}:`, cancelErr);
                   failedCount++;
               } else {
                   processedCount++;
               }
            }
        }
      } catch (innerErr) {
         console.error(`Error processing payment ${payment.id}:`, innerErr);
         failedCount++;
      }
    }

    return new Response(
      JSON.stringify({ success: true, processed: processedCount, failed: failedCount }),
      { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("Reconciliation error:", err);
    return new Response(JSON.stringify({ error: "Internal processing error" }), {
      status: 500,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }
});
