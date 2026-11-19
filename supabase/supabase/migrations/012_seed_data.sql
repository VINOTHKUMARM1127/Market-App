-- ============================================================
-- 012_seed_data.sql
-- Default sections, app settings, sample form field configs
-- ============================================================

-- Default sections
INSERT INTO public.sections (id, name, theme_color, icon, sort_order) VALUES
  ('0a9ef323-e1c6-4bf5-acd1-6ae35bbf2c58', 'Groceries',  '#22c55e', 'shopping-basket', 1),
  ('f7f5ed83-d0e9-4859-a063-18a428779cfd', 'Meat',       '#ef4444', 'beef',            2),
  ('afd30611-3e1f-44dd-9250-cd0bf025c910', 'Clothing',   '#8b5cf6', 'shirt',           3),
  ('c0ac15a0-4939-4972-8438-0fa7fe7c92d0', 'Services',   '#3b82f6', 'wrench',          4);

-- Default app settings
INSERT INTO public.app_settings (key, value, description) VALUES
  ('platform_name',    '"Maket"'::jsonb,                 'Platform display name'),
  ('support_email',    '"support@maket.app"'::jsonb,     'Support email address'),
  ('support_phone',    '"+91-XXXXXXXXXX"'::jsonb,        'Support phone number'),
  ('currency',         '"INR"'::jsonb,                   'Default currency code'),
  ('currency_symbol',  '"₹"'::jsonb,                    'Currency display symbol'),
  ('min_order_amount', '50'::jsonb,                      'Minimum order amount'),
  ('max_delivery_radius_km', '25'::jsonb,                'Maximum delivery radius in km');

-- Sample form field configs: customer registration form
INSERT INTO public.form_field_config (form_name, field_name, field_label, field_type, is_mandatory, is_visible, sort_order) VALUES
  ('customer_registration', 'name',        'Full Name',      'text',   true,  true, 1),
  ('customer_registration', 'phone',       'Phone Number',   'phone',  true,  true, 2),
  ('customer_registration', 'email',       'Email Address',  'email',  false, true, 3),
  ('customer_registration', 'address',     'Delivery Address','textarea', false, true, 4),
  ('customer_registration', 'pincode',     'PIN Code',       'text',   false, true, 5),
  ('customer_registration', 'landmark',    'Landmark',       'text',   false, true, 6);

-- Sample form field configs: store onboarding form
INSERT INTO public.form_field_config (form_name, field_name, field_label, field_type, is_mandatory, is_visible, sort_order) VALUES
  ('store_onboarding', 'store_name',     'Store Name',         'text',     true,  true, 1),
  ('store_onboarding', 'owner_name',     'Owner Name',         'text',     true,  true, 2),
  ('store_onboarding', 'owner_phone',    'Owner Phone',        'phone',    true,  true, 3),
  ('store_onboarding', 'owner_email',    'Owner Email',        'email',    false, true, 4),
  ('store_onboarding', 'address',        'Store Address',      'textarea', true,  true, 5),
  ('store_onboarding', 'gst_number',     'GST Number',         'text',    false,  true, 6),
  ('store_onboarding', 'fssai_license',  'FSSAI License',      'text',    false,  false, 7),
  ('store_onboarding', 'store_image',    'Store Photo',        'file',    false,  true, 8);

-- Sample form field configs: service request form
INSERT INTO public.form_field_config (form_name, field_name, field_label, field_type, is_mandatory, is_visible, sort_order) VALUES
  ('service_request', 'name',            'Your Name',          'text',     true,  true, 1),
  ('service_request', 'phone',           'Phone Number',       'phone',    true,  true, 2),
  ('service_request', 'service_type',    'Service Type',       'select',   true,  true, 3),
  ('service_request', 'address',         'Service Location',   'textarea', true,  true, 4),
  ('service_request', 'preferred_date',  'Preferred Date',     'text',     false, true, 5),
  ('service_request', 'preferred_time',  'Preferred Time',     'text',     false, true, 6),
  ('service_request', 'description',     'Describe Your Need', 'textarea', false, true, 7);
