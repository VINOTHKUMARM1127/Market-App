-- ============================================================
-- 031_order_source_trigger.sql
-- Compute orders.order_source server-side from the store's actual
-- fulfillment_mode at insert time. The client (CheckoutScreen.js) cannot be
-- trusted to know or correctly report this — it currently only ever sends
-- 'partner_self' or 'owner_stock', never 'partner_commission', which causes
-- admin's OrderDetail.jsx / OrderList.jsx to misattribute every
-- commission-only store's order as store-fulfilled.
-- ============================================================

CREATE OR REPLACE FUNCTION public.set_order_source()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_mode public.fulfillment_mode;
BEGIN
  IF NEW.store_id IS NULL THEN
    NEW.order_source := 'owner_stock';
  ELSE
    SELECT fulfillment_mode INTO v_mode
    FROM public.stores WHERE id = NEW.store_id;

    NEW.order_source := CASE v_mode
      WHEN 'self_fulfilled' THEN 'partner_self'::public.order_source
      WHEN 'commission_only' THEN 'partner_commission'::public.order_source
      ELSE 'owner_stock'::public.order_source
    END;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_order_insert_set_source ON public.orders;

CREATE TRIGGER on_order_insert_set_source
  BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_order_source();
