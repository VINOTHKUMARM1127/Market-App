export function pricingIssues(zone, rules) {
  if (!zone) return [];
  const issues = [];
  let end = 0;
  const active = rules.filter(r => r.is_active !== false)
    .sort((a,b) => a.min_distance_km - b.min_distance_km);
  if (!active.length) issues.push('No active pricing slabs');
  const valid = v => v != null && String(v).trim() && Number.isFinite(Number(v)) && Number(v) >= 0;
  for (const r of active) {
    const min = Number(r.min_distance_km), max = Number(r.max_distance_km);
    if (!valid(r.min_distance_km) || !valid(r.max_distance_km) || min >= max) {
      issues.push('Invalid distance range');
      continue;
    }
    if (!valid(r.platform_fee_percent)) issues.push('Missing or invalid platform fee at ' + min + ' km');
    if (!valid(r.delivery_charge)) issues.push('Missing or invalid delivery charge at ' + min + ' km');
    if (min < end) issues.push('Overlap at ' + min + ' km');
    if (min > end && end < zone.radius_km) issues.push('Missing pricing from ' + end + ' to ' + Math.min(min, zone.radius_km) + ' km');
    end = Math.max(end, max);
  }
  if (end < zone.radius_km) issues.push('Missing pricing from ' + end + ' to ' + zone.radius_km + ' km');
  if (end === Number(zone.radius_km)) issues.push('The outer boundary at ' + end + ' km is excluded');
  return issues;
}
