-- ============================================================
-- 083_release_delivery_assignment.sql
-- Allow a partner or admin to release a delivery assignment
-- back into the general pool.
-- ============================================================

CREATE OR REPLACE FUNCTION public.release_delivery_assignment(
  p_assignment_id UUID,
  p_reason TEXT DEFAULT NULL
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_assignment RECORD;
  v_order_id UUID;
  v_caller_id UUID := auth.uid();
  v_role TEXT;
  v_is_super_admin BOOLEAN := false;
BEGIN
  -- 1. Must be authenticated
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Look up caller's role
  SELECT u.role INTO v_role FROM public.users u WHERE u.id = v_caller_id;
  v_is_super_admin := (v_role = 'super_admin' OR v_role = 'telecalling');

  -- 2. Fetch and validate assignment
  SELECT * INTO v_assignment FROM public.delivery_assignments WHERE id = p_assignment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assignment not found';
  END IF;

  v_order_id := v_assignment.order_id;

  -- 3. Permission gate: Admin or the assigned partner
  IF NOT v_is_super_admin THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.delivery_partners
      WHERE id = v_assignment.partner_id AND user_id = v_caller_id
    ) THEN
      RAISE EXCEPTION 'Permission denied. You can only release your own assignments.';
    END IF;
  END IF;

  -- 4. Check status
  IF v_assignment.status IN ('delivered', 'cancelled') THEN
    RAISE EXCEPTION 'Cannot release a % assignment', v_assignment.status;
  END IF;

  -- 5. Delete the assignment
  DELETE FROM public.delivery_assignments WHERE id = p_assignment_id;

  -- 6. Update the order status back to ready (if it was out_for_delivery)
  UPDATE public.orders SET status = 'ready' WHERE id = v_order_id AND status = 'out_for_delivery';

  -- 7. Log the status change
  INSERT INTO public.order_status_history (
    order_id, status, notes, changed_by
  ) VALUES (
    v_order_id, 'ready',
    COALESCE(p_reason, 'Delivery assignment was released back to the general pool'),
    v_caller_id
  );

  RETURN json_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.release_delivery_assignment(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.release_delivery_assignment(UUID, TEXT) TO authenticated;
