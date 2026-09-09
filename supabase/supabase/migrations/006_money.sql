-- ============================================================
-- 006_money.sql
-- Payments, commissions (with payable_to direction), settlements
-- ============================================================

CREATE TYPE public.payment_status AS ENUM ('pending', 'captured', 'failed', 'refunded');
CREATE TYPE public.commission_payable_to AS ENUM ('platform', 'store');
CREATE TYPE public.commission_status AS ENUM ('accrued', 'settled');
CREATE TYPE public.settlement_status AS ENUM ('pending', 'paid');

-- Payments
CREATE TABLE public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  method public.payment_method NOT NULL,
  gateway_ref TEXT,
  status public.payment_status NOT NULL DEFAULT 'pending',
  amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_payments_order ON public.payments(order_id);
CREATE INDEX idx_payments_status ON public.payments(status);

-- Commissions (accrued per order, per store)
-- payable_to: 'platform' = store owes platform (self_fulfilled)
--             'store'    = platform owes store (commission_only)
CREATE TABLE public.commissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id),
  amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  rate_applied NUMERIC(10,2) NOT NULL DEFAULT 0,
  structure_applied public.commission_structure NOT NULL DEFAULT 'percentage',
  payable_to public.commission_payable_to NOT NULL,
  status public.commission_status NOT NULL DEFAULT 'accrued',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_commissions_order ON public.commissions(order_id);
CREATE INDEX idx_commissions_store ON public.commissions(store_id);
CREATE INDEX idx_commissions_payable_to ON public.commissions(payable_to);
CREATE INDEX idx_commissions_status ON public.commissions(status);

-- Settlements (monthly payout batches per store)
CREATE TABLE public.settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  total_commission_platform NUMERIC(12,2) NOT NULL DEFAULT 0, -- store owes platform
  total_commission_store NUMERIC(12,2) NOT NULL DEFAULT 0,    -- platform owes store
  net_amount NUMERIC(12,2) NOT NULL DEFAULT 0,                -- net settlement
  total_orders INTEGER NOT NULL DEFAULT 0,
  status public.settlement_status NOT NULL DEFAULT 'pending',
  paid_at TIMESTAMPTZ,
  paid_by UUID REFERENCES public.users(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_settlements_store ON public.settlements(store_id);
CREATE INDEX idx_settlements_status ON public.settlements(status);
CREATE INDEX idx_settlements_period ON public.settlements(period_start, period_end);
