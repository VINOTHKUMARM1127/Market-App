BEGIN;

-- Keep the existing zone and distance rules. A missing slab is distinct from
-- a slab explicitly configured with a zero charge or platform fee.
CREATE OR REPLACE FUNCTION public.check_delivery_zone(
  p_lat double precision,
  p_lng double precision
)
RETURNS TABLE(zone_id uuid, zone_name text, in_range boolean, delivery_charge numeric, platform_fee_percent numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
  WITH nearby AS (
    SELECT z.id, z.name, z.radius_km,
      6371 * acos(least(1.0, greatest(-1.0,
        cos(radians(p_lat)) * cos(radians(z.center_lat))
        * cos(radians(z.center_lng) - radians(p_lng))
        + sin(radians(p_lat)) * sin(radians(z.center_lat))
      ))) AS distance_km
    FROM public.delivery_zones z
    WHERE z.is_active = true AND p_lat BETWEEN -90 AND 90 AND p_lng BETWEEN -180 AND 180
  ), selected_zone AS (
    SELECT n.id, n.name, n.distance_km
    FROM nearby n
    WHERE n.distance_km <= n.radius_km
    ORDER BY n.distance_km, n.id
    LIMIT 1
  )
  SELECT selected.id, selected.name, selected.id IS NOT NULL,
    CASE WHEN selected.id IS NULL THEN 0 ELSE pricing.delivery_charge END,
    CASE WHEN selected.id IS NULL THEN 0 ELSE pricing.platform_fee_percent END
  FROM (VALUES (1)) AS result(seed)
  LEFT JOIN selected_zone selected ON true
  LEFT JOIN LATERAL (
    SELECT rule.delivery_charge, rule.platform_fee_percent
    FROM public.pricing_rules rule
    WHERE rule.zone_id = selected.id AND rule.is_active = true
      AND selected.distance_km >= rule.min_distance_km
      AND selected.distance_km < rule.max_distance_km
    ORDER BY rule.min_distance_km, rule.id
    LIMIT 1
  ) pricing ON true;
$function$;

COMMIT;
