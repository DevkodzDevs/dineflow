-- 0212 · Caps on the last two public text fields (2026-12-01, the 19-point security check — docs/security.md, item 6).
--
-- Two functions a stranger may call stored a guest's text with no length limit, unlike every other public write:
--   queue_join       p_note  — the queue page (it calls the function straight from the browser) limits it to 140 characters
--   pay_link_review  p_body, p_name — the pay page's action cuts them to 500 and 60 before calling
-- A direct API caller skipped both and could store a megabyte of text that the queue board and the Reviews list then
-- show. The caps here are the screens' own, so a guest typing on the page never loses a character.
--
-- Built from the live bodies with only those edits (gen212.mjs); grants, owner, security definer and search_path unchanged
-- (CREATE OR REPLACE keeps them). One statement per function.
-- Undo: the same functions without left(…, n) around those three values.

CREATE OR REPLACE FUNCTION public.queue_join(p_slug text, p_name text, p_phone text, p_party integer, p_note text DEFAULT NULL::text, p_wa_ok boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid; q int; w walkins; ph text;
begin
  select id into rid from restaurants where booking_slug = p_slug and is_listed and membership_state_for(id) in ('trial','active');   -- 0100
  if rid is null then raise exception 'this place is not taking a queue right now'; end if;
  if p_party < 1 or p_party > 20 then raise exception 'party size must be between 1 and 20'; end if;
  if (select count(*) from walkins x where x.restaurant_id = rid and x.status = 'waiting') >= 60 then raise exception 'the queue is full — please ask at the counter'; end if;
  -- 0098: three joins an hour per phone number, a hundred and fifty an hour per place
  ph := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);
  if ph <> '' and not _hit('queue:' || rid || ':' || ph, 3, interval '1 hour') then raise exception 'this number has joined a few times already — please ask at the counter'; end if;
  if not _hit('queue:' || rid, 150, interval '1 hour') then raise exception 'the queue is very busy — please ask at the counter'; end if;
  q := quote_wait(p_party, rid);
  insert into walkins(restaurant_id, name, phone, party, quoted_min, source, note, wa_ok)
    values (rid, left(p_name, 60), nullif(left(p_phone, 20), ''), p_party, q, 'qr', nullif(left(trim(coalesce(p_note, '')), 140), ''),
            coalesce(p_wa_ok, false) and nullif(left(p_phone, 20), '') is not null)
    returning * into w;
  perform _walkin_fill(rid);                                                                  -- 0164
  return queue_status(w.token);
end $function$;

CREATE OR REPLACE FUNCTION public.pay_link_review(p_token text, p_rating integer, p_body text DEFAULT NULL::text, p_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare b bills%rowtype; o orders%rowtype;
begin
  select * into b from bills where pay_token = p_token and status = 'paid';
  if not found then raise exception 'the bill has not been paid yet'; end if;
  select * into o from orders where id = b.order_id;
  if exists (select 1 from reviews where order_id = o.id) then return jsonb_build_object('ok', true, 'again', true); end if;
  insert into reviews(restaurant_id, guest_name, rating, body, order_id)
    values (b.restaurant_id, coalesce(nullif(left(trim(p_name), 60), ''), o.customer_name, 'Guest'), greatest(1, least(5, p_rating)), nullif(left(trim(p_body), 500), ''), o.id);
  return jsonb_build_object('ok', true);
end $function$;
