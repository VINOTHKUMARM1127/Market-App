-- ============================================================
-- 004_delivery.sql
-- Delivery partners and delivery assignments
-- ============================================================

CREATE TYPE public.kyc_status AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE public.delivery_assignment_status AS ENUM (
  'assigned', 'picked_up', 'in_transit', 'delivered', 'cancelled'
);

-- Delivery partners
CREATE TABLE public.delivery_partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  current_lat DOUBLE PRECISION,
  current_lng DOUBLE PRECISION,
  aadhar_url TEXT,
  license_url TEXT,
  kyc_status public.kyc_status NOT NULL DEFAULT 'pending',
  location_sharing_active BOOLEAN NOT NULL DEFAULT false,
  verified BOOLEAN NOT NULL DEFAULT false,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_delivery_partners_user ON public.delivery_partners(user_id);
CREATE INDEX idx_delivery_partners_kyc ON public.delivery_partners(kyc_status);
CREATE INDEX idx_delivery_partners_verified ON public.delivery_partners(verified);

CREATE TRIGGER set_delivery_partners_updated_at
  BEFORE UPDATE ON public.delivery_partners
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Delivery assignments
CREATE TABLE public.delivery_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL, -- FK added after orders table exists
  partner_id UUID NOT NULL REFERENCES public.delivery_partners(id),
  pickup_lat DOUBLE PRECISION,
  pickup_lng DOUBLE PRECISION,
  drop_lat DOUBLE PRECISION,
  drop_lng DOUBLE PRECISION,
  otp TEXT,
  status public.delivery_assignment_status NOT NULL DEFAULT 'assigned',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_delivery_assignments_order ON public.delivery_assignments(order_id);
CREATE INDEX idx_delivery_assignments_partner ON public.delivery_assignments(partner_id);
CREATE INDEX idx_delivery_assignments_status ON public.delivery_assignments(status);

CREATE TRIGGER set_delivery_assignments_updated_at
  BEFORE UPDATE ON public.delivery_assignments
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
