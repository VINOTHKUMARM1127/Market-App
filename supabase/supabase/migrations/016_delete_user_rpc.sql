-- ============================================================
-- 016_delete_user_rpc.sql
-- Adds an RPC to allow super_admin to delete users completely
-- ============================================================

CREATE OR REPLACE FUNCTION public.admin_delete_user(target_user_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  -- Verify caller is a super_admin
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can delete users';
  END IF;

  -- Delete from auth.users (cascades to public.users and other tables)
  DELETE FROM auth.users WHERE id = target_user_id;
END;
$$;
