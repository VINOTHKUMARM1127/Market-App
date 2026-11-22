-- Apply after the Edge Function release can reuse the winning pending payment.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
CREATE UNIQUE INDEX payments_one_pending_razorpay
  ON public.payments (order_id)
  WHERE method = 'razorpay' AND status = 'pending';
