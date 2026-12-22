import { claimJob } from "../_shared/edge-job.ts";
import { matchesCapture } from "../_shared/capture.ts";

Deno.serve(async (req) => {
  const job = await claimJob(req, "reconcile-razorpay-payments");
  if (job instanceof Response) return job;
  const { admin } = job;
  const now = Date.now();
  // Keep old, disputed and abandoned orders out of automatic fulfilment.
  const { data, error } = await admin.from("payments")
    .select("order_id, gateway_order_id, amount, orders!inner(status, payment_method)")
    .eq("orders.status", "pending").eq("orders.payment_method", "razorpay")
    .eq("method", "razorpay").eq("status", "pending").not("gateway_order_id", "is", null)
    .gte("created_at", new Date(now - 86400000).toISOString())
    .lt("created_at", new Date(now - 600000).toISOString())
    .order("created_at", { ascending: false }).order("id").limit(100);
  if (error) return new Response(null, { status: 503 });

  const credentials = Deno.env.get("RAZORPAY_KEY_ID") + ":" + Deno.env.get("RAZORPAY_KEY_SECRET");
  let confirmed = 0;
  let failed = 0;
  for (let i = 0; i < data.length; i += 5) {
    await Promise.all(data.slice(i, i + 5).map(async (row) => {
      try {
        const id = row.gateway_order_id;
        const response = await fetch("https://api.razorpay.com/v1/orders/" + encodeURIComponent(id) + "/payments", {
          headers: { Authorization: "Basic " + btoa(credentials) }, signal: AbortSignal.timeout(6000),
        });
        if (!response.ok) throw new Error("Gateway lookup failed");
        const { items } = await response.json();
        if (!Array.isArray(items)) throw new Error("Invalid gateway response");
        const capture = items.find((p) => matchesCapture(p, id, Number(row.amount)));
        if (!capture) {
          if (items.some((p) => p.status === "captured")) failed++;
          return;
        }
        const { error } = await admin.rpc("confirm_razorpay_payment", {
          p_order_id: row.order_id, p_gateway_order_id: id, p_gateway_payment_id: capture.id,
        });
        if (error) failed++;
        else confirmed++;
      } catch { failed++; }
    }));
  }
  return Response.json({ checked: data.length, confirmed, failed }, { status: failed ? 502 : 200 });
});
