-- ============================================================
-- 005_orders_requests.sql
-- Orders, order items, status history, service & workforce requests
-- ============================================================

CREATE TYPE public.order_source AS ENUM ('owner_stock', 'partner_self', 'partner_commission');
CREATE TYPE public.order_status AS ENUM (
  'pending', 'confirmed', 'processing', 'ready',
  'out_for_delivery', 'delivered', 'cancelled'
);
CREATE TYPE public.payment_method AS ENUM ('razorpay', 'cod');
CREATE TYPE public.service_request_status AS ENUM (
  'pending', 'contacted', 'in_progress', 'completed', 'cancelled'
);
CREATE TYPE public.workforce_request_status AS ENUM (
  'pending', 'contacted', 'confirmed', 'completed', 'cancelled'
);

-- Orders
CREATE TABLE public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.users(id),
  section_id UUID NOT NULL REFERENCES public.sections(id),
  store_id UUID REFERENCES public.stores(id),  -- nullable: generic requests have no store
  order_source public.order_source NOT NULL DEFAULT 'owner_stock',
  status public.order_status NOT NULL DEFAULT 'pending',
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  delivery_charge NUMERIC(10,2) NOT NULL DEFAULT 0,
  platform_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_method public.payment_method,
  delivery_address TEXT,
  delivery_lat DOUBLE PRECISION,
  delivery_lng DOUBLE PRECISION,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_orders_customer ON public.orders(customer_id);
CREATE INDEX idx_orders_section ON public.orders(section_id);
CREATE INDEX idx_orders_store ON public.orders(store_id);
CREATE INDEX idx_orders_status ON public.orders(status);
CREATE INDEX idx_orders_source ON public.orders(order_source);
CREATE INDEX idx_orders_created ON public.orders(created_at DESC);

CREATE TRIGGER set_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Add FK for delivery_assignments.order_id now that orders exists
ALTER TABLE public.delivery_assignments
  ADD CONSTRAINT fk_delivery_assignments_order
  FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;

-- Order items
CREATE TABLE public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id),
  product_name TEXT NOT NULL,
  quantity NUMERIC(10,2) NOT NULL DEFAULT 1,
  unit_price NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_price NUMERIC(12,2) NOT NULL DEFAULT 0
);

CREATE INDEX idx_order_items_order ON public.order_items(order_id);

-- Order status history
CREATE TABLE public.order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  status public.order_status NOT NULL,
  changed_by UUID REFERENCES public.users(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_order_status_history_order ON public.order_status_history(order_id);

-- Service requests
CREATE TABLE public.service_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.users(id),
  service_id UUID NOT NULL REFERENCES public.service_categories(id),
  phone TEXT,
  address TEXT,
  preferred_time TIMESTAMPTZ,
  status public.service_request_status NOT NULL DEFAULT 'pending',
  assigned_agent_id UUID REFERENCES public.users(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_service_requests_service ON public.service_requests(service_id);
CREATE INDEX idx_service_requests_status ON public.service_requests(status);
CREATE INDEX idx_service_requests_agent ON public.service_requests(assigned_agent_id);

CREATE TRIGGER set_service_requests_updated_at
  BEFORE UPDATE ON public.service_requests
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Workforce requests
CREATE TABLE public.workforce_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name TEXT,
  phone TEXT,
  headcount INTEGER,
  date_needed DATE,
  location TEXT,
  contact_person TEXT,
  category_id UUID REFERENCES public.categories(id),
  status public.workforce_request_status NOT NULL DEFAULT 'pending',
  assigned_agent_id UUID REFERENCES public.users(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_workforce_requests_category ON public.workforce_requests(category_id);
CREATE INDEX idx_workforce_requests_status ON public.workforce_requests(status);
CREATE INDEX idx_workforce_requests_agent ON public.workforce_requests(assigned_agent_id);

CREATE TRIGGER set_workforce_requests_updated_at
  BEFORE UPDATE ON public.workforce_requests
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
