-- ============================================================
-- 048_refund_rpc.sql (corrected)
-- Refund flow RPC
--
-- CHANGED: the order_status_history entry now logs the order's actual
-- current status, not a hardcoded 'cancelled'. Payments.jsx enables the
-- Refund button for any captured Razorpay payment regardless of the
-- order's status (confirmed: no status filter in that UI) — so this RPC
-- runs just as often against 'delivered' orders (e.g. a post-delivery
-- complaint) as against cancelled ones. Refunding a captured payment does
-- not, by itself, change the order's fulfillment state, so the history
-- log should say what actually happened, not fabricate a transition that
-- never occurred in orders.status.
-- ============================================================

CREATE OR REPLACE FUNCTION public.admin_mark_refunded(p_order_id UUID, p_note TEXT DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_order_status public.order_status;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Caller must be super admin';
  END IF;

  SELECT status INTO v_order_status FROM public.orders WHERE id = p_order_id;
  IF v_order_status IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  UPDATE public.payments SET status = 'refunded'
  WHERE order_id = p_order_id AND status = 'captured';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No captured payment found for this order';
  END IF;

  -- Log the refund against the order's real current status, not a
  -- fabricated 'cancelled' — refunding doesn't itself change order state.
  INSERT INTO public.order_status_history (order_id, status, notes)
  VALUES (p_order_id, v_order_status, COALESCE('Refunded: ' || p_note, 'Refunded'));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_mark_refunded FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_mark_refunded TO authenticated;