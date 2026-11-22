-- Release with the delete-account Edge Function after staging verification.
CREATE TABLE market_private.closed_customer_accounts (
  customer_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  closed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE market_private.closed_customer_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON market_private.closed_customer_accounts FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.anonymize_customer_account(p_user_id uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  account_role public.user_role;
BEGIN
  -- Serialize account closure against creation of new orders for the same customer.
  SELECT role INTO account_role FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF account_role IS DISTINCT FROM 'customer'::public.user_role
    OR EXISTS (SELECT 1 FROM public.stores WHERE owner_id = p_user_id)
    OR EXISTS (SELECT 1 FROM public.service_providers WHERE user_id = p_user_id)
    OR EXISTS (SELECT 1 FROM public.delivery_partners WHERE user_id = p_user_id) THEN
    RETURN 'ineligible';
  END IF;

  IF EXISTS (SELECT 1 FROM market_private.closed_customer_accounts WHERE customer_id = p_user_id) THEN
    RETURN 'closed';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.orders
    WHERE customer_id = p_user_id AND status NOT IN ('delivered', 'cancelled')
  ) THEN
    RETURN 'active_orders';
  END IF;

  UPDATE public.users SET name = 'Closed account', email = NULL, phone = NULL, avatar = NULL
    WHERE id = p_user_id;
  INSERT INTO market_private.closed_customer_accounts (customer_id) VALUES (p_user_id);
  DELETE FROM public.addresses WHERE user_id = p_user_id;
  DELETE FROM public.cart_items WHERE customer_id = p_user_id;
  DELETE FROM public.wishlists WHERE customer_id = p_user_id;
  DELETE FROM public.push_tokens WHERE user_id = p_user_id;
  RETURN 'closed';
END;
$$;
REVOKE ALL ON FUNCTION public.anonymize_customer_account(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.anonymize_customer_account(uuid) TO service_role;

CREATE FUNCTION market_private.prevent_closed_customer_order()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM 1 FROM public.users WHERE id = NEW.customer_id FOR KEY SHARE;
  IF EXISTS (SELECT 1 FROM market_private.closed_customer_accounts WHERE customer_id = NEW.customer_id) THEN
    RAISE EXCEPTION 'This customer account is closed.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION market_private.prevent_closed_customer_order() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER prevent_closed_customer_order
BEFORE INSERT ON public.orders
FOR EACH ROW EXECUTE FUNCTION market_private.prevent_closed_customer_order();

CREATE FUNCTION market_private.prevent_closed_customer_profile_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM market_private.closed_customer_accounts WHERE customer_id = NEW.id) THEN
    RAISE EXCEPTION 'This customer account is closed.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION market_private.prevent_closed_customer_profile_update() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER prevent_closed_customer_profile_update
BEFORE UPDATE OF name, email, phone, avatar ON public.users
FOR EACH ROW EXECUTE FUNCTION market_private.prevent_closed_customer_profile_update();
