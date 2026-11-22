-- Match the reviewed production grants. Admin mutations use role-checked RPCs.
REVOKE UPDATE ON TABLE public.users FROM anon, authenticated;
GRANT UPDATE (name, phone) ON TABLE public.users TO authenticated;
