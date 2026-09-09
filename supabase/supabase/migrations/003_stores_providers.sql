-- ============================================================
-- 003_stores_providers.sql
-- Stores, store products, working hours, commission agreements
-- ============================================================

CREATE TYPE public.fulfillment_mode AS ENUM ('self_fulfilled', 'commission_only');
CREATE TYPE public.store_status AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE public.commission_structure AS ENUM ('flat', 'percentage');
CREATE TYPE public.agreement_status AS ENUM ('active', 'paused', 'terminated');

-- Stores
CREATE TABLE public.stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  section_id UUID NOT NULL REFERENCES public.sections(id),
  owner_id UUID REFERENCES public.users(id),
  owner_name TEXT,
  owner_phone TEXT,
  owner_email TEXT,
  address TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  is_client_owned BOOLEAN NOT NULL DEFAULT false,
  fulfillment_mode public.fulfillment_mode NOT NULL DEFAULT 'self_fulfilled',
  status public.store_status NOT NULL DEFAULT 'pending',
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_stores_section ON public.stores(section_id);
CREATE INDEX idx_stores_status ON public.stores(status);
CREATE INDEX idx_stores_owner ON public.stores(owner_id);
CREATE INDEX idx_stores_fulfillment_mode ON public.stores(fulfillment_mode);

CREATE TRIGGER set_stores_updated_at
  BEFORE UPDATE ON public.stores
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Store products (which master-catalog products a store carries)
CREATE TABLE public.store_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  is_available BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(store_id, product_id)
);

CREATE INDEX idx_store_products_store ON public.store_products(store_id);
CREATE INDEX idx_store_products_product ON public.store_products(product_id);

-- Store working hours
CREATE TABLE public.store_working_hours (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  open_time TIME,
  close_time TIME,
  is_closed BOOLEAN NOT NULL DEFAULT false,
  UNIQUE(store_id, day_of_week)
);

CREATE INDEX idx_store_working_hours_store ON public.store_working_hours(store_id);

-- Commission agreements (per store)
CREATE TABLE public.commission_agreements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  rate NUMERIC(10,2) NOT NULL DEFAULT 0,
  structure public.commission_structure NOT NULL DEFAULT 'percentage',
  status public.agreement_status NOT NULL DEFAULT 'active',
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_commission_agreements_store ON public.commission_agreements(store_id);
CREATE INDEX idx_commission_agreements_status ON public.commission_agreements(status);

CREATE TRIGGER set_commission_agreements_updated_at
  BEFORE UPDATE ON public.commission_agreements
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Commission history (audit log of every rate/status change)
CREATE TABLE public.commission_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agreement_id UUID NOT NULL REFERENCES public.commission_agreements(id) ON DELETE CASCADE,
  previous_rate NUMERIC(10,2),
  new_rate NUMERIC(10,2),
  previous_status public.agreement_status,
  new_status public.agreement_status,
  changed_by UUID REFERENCES public.users(id),
  change_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_commission_history_agreement ON public.commission_history(agreement_id);
