-- Additive. No changes to orders, rates, inventory or historical reviews.
create function public.delivered_sales_summary()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if public.is_super_admin() is not true then
    raise insufficient_privilege using message = 'Super admin required';
  end if;
  return (
    select jsonb_build_object('total', coalesce(sum(s.sales), 0),
      'delivery', coalesce(sum(s.delivery), 0), 'platform', coalesce(sum(s.platform), 0),
      'earnings', coalesce(sum(s.earnings), 0),
      'store_commission', (select coalesce(sum(amount),0) from public.commissions where payable_to='store'),
      'platform_commission', (select coalesce(sum(amount),0) from public.commissions where payable_to='platform'),
      'refunds', (select coalesce(sum(amount),0) from public.payments where status='refunded'),
      'settlements_pending', (select count(*) from public.settlements where status='pending'),
      'sections', coalesce(jsonb_agg(jsonb_build_array(s.section_id, s.sales)), '[]'::jsonb))
    from (
      select section_id, sum(total) sales, sum(delivery_charge) delivery,
        sum(platform_fee) platform, sum(delivery_partner_earning) earnings
      from public.orders where status = 'delivered' group by section_id
    ) s
  );
end;
$$;
revoke all on function public.delivered_sales_summary() from public, anon;
grant execute on function public.delivered_sales_summary() to authenticated;

-- Existing trigger validates membership and delivery. Require ownership as well.
alter policy customer_reviews_insert on public.reviews with check (
  customer_id = (select auth.uid()) and product_id is not null
  and exists (select 1 from public.orders o where o.id = reviews.order_id
    and o.customer_id = (select auth.uid()) and o.status = 'delivered'
    and o.store_id is not distinct from reviews.store_id)
);
do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables)
    and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
