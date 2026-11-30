-- 0209 · Module walls, batch 1: the pantry, purchasing, tax papers, labour, rooms and facilities (2026-11-30, launch list B1).
--
-- `tenant_all` walls properties apart but not roles within one: any active staff login could insert, change or delete these
-- tables straight through the API, whatever their section. 0098 (section 9) put "module walls" on the menu's tables, the
-- channels, printers and offers: a direct write needs the section that writes it on screen (has_module → effective_modules,
-- the same rule as the screens, the master acting as the property included). This extends it, table by table, to the
-- sections the app itself writes them from (every direct write found in apps/web, 2026-11-30):
--
--   ingredients, stock_ledger (insert)          Pantry, or Scan (Scan adds a product and its stock)
--   suppliers, purchases, purchase_items,
--   purchase_orders, purchase_order_items       Pantry
--   compliance_docs, compliance_filings         Tax
--   labourers                                    Labour, or Scan (Scan adds a labourer)
--   labour_standby                              Labour
--   rooms                                        Rooms, Front desk (a cancelled booking frees its room), Housekeeping, Scan
--   room_types                                   Rooms
--   facilities                                   Facilities
--
-- Restrictive policies, so they narrow what tenant_all allows and never widen it. RPCs run as their owner and are not
-- affected; the service role is not affected. stock_ledger is append-only since 0200, so only its insert is walled.
-- Undo: drop the module_wall_* policies on these tables.

do $$
declare w record; cond text;
begin
  for w in select * from (values
      ('ingredients',          array['inventory', 'scan'],                         'iud'),
      ('stock_ledger',         array['inventory', 'scan'],                         'i'),
      ('suppliers',            array['inventory'],                                 'iud'),
      ('purchases',            array['inventory'],                                 'iud'),
      ('purchase_items',       array['inventory'],                                 'iud'),
      ('purchase_orders',      array['inventory'],                                 'iud'),
      ('purchase_order_items', array['inventory'],                                 'iud'),
      ('compliance_docs',      array['tax'],                                       'iud'),
      ('compliance_filings',   array['tax'],                                       'iud'),
      ('labourers',            array['labour', 'scan'],                            'iud'),
      ('labour_standby',       array['labour'],                                    'iud'),
      ('rooms',                array['rooms', 'frontdesk', 'housekeeping', 'scan'], 'iud'),
      ('room_types',           array['rooms'],                                     'iud'),
      ('facilities',           array['facilities'],                                'iud')) as v(tbl, modules, ops)
  loop
    if to_regclass('public.' || w.tbl) is null then continue; end if;
    cond := (select string_agg(format('(select has_module(%L))', m), ' or ') from unnest(w.modules) m);
    if position('i' in w.ops) > 0 then
      execute format('drop policy if exists module_wall_insert on public.%I', w.tbl);
      execute format('create policy module_wall_insert on public.%I as restrictive for insert to authenticated with check (%s)', w.tbl, cond);
    end if;
    if position('u' in w.ops) > 0 then
      execute format('drop policy if exists module_wall_update on public.%I', w.tbl);
      execute format('create policy module_wall_update on public.%I as restrictive for update to authenticated using (%s) with check (%s)', w.tbl, cond, cond);
    end if;
    if position('d' in w.ops) > 0 then
      execute format('drop policy if exists module_wall_delete on public.%I', w.tbl);
      execute format('create policy module_wall_delete on public.%I as restrictive for delete to authenticated using (%s)', w.tbl, cond);
    end if;
  end loop;
end $$;
