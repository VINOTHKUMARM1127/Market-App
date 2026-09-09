-- ============================================================
-- 008_config.sql
-- Dynamic form field config and app settings
-- ============================================================

-- Form field configuration (drives customer/provider app forms)
CREATE TABLE public.form_field_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  form_name TEXT NOT NULL,       -- e.g. 'customer_registration', 'store_onboarding'
  field_name TEXT NOT NULL,      -- e.g. 'phone', 'address', 'gst_number'
  field_label TEXT NOT NULL,
  field_type TEXT NOT NULL DEFAULT 'text', -- text, number, email, phone, select, textarea, file
  is_mandatory BOOLEAN NOT NULL DEFAULT false,
  is_visible BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  options JSONB,                 -- for select/radio fields: ["Option A", "Option B"]
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(form_name, field_name)
);

CREATE INDEX idx_form_field_config_form ON public.form_field_config(form_name);

CREATE TRIGGER set_form_field_config_updated_at
  BEFORE UPDATE ON public.form_field_config
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- App settings (key-value store for misc platform settings)
CREATE TABLE public.app_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  description TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER set_app_settings_updated_at
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
