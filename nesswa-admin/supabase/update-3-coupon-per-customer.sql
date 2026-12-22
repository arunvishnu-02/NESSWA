-- NESSWA update 3: coupon usage limit is now PER CUSTOMER (by mobile number), not a total.
-- Run once in Supabase > SQL Editor > New query > paste all of this > Run. Safe to run again.
-- This file already contains updates 1 and 2, so it is the only one to run; do NOT run update 1 or
-- update 2 after it. Already included in nesswa-setup.sql, so a fresh setup does not need it.

alter table public.coupons add column if not exists auto_schedule boolean not null default true;

-- Places an order from the website. The browser only says what is in the cart and who it goes to;
-- every price, the coupon, shipping and the COD charge are worked out here from the database.
--
-- p: { items: [{ productId, options, qty }], form: { name, email, phone, line1, line2, city, pin,
--      state }, coupon, payment: 'cod' | 'online', note, expectedTotal }
--
-- A signed-in admin (the dashboard's New order panel) may also send:
--   payment: 'paid' with method ('UPI', 'Cash', 'Bank transfer'), for money already received;
--   delivery: 'pickup' (no address or shipping); source: 'phone' | 'whatsapp' | 'walk-in' | …;
--   form.email may be empty; the website's delivery-area and payment switches do not apply.
--
-- Returns { id, mobile, total, status, payToken }. Cash on delivery orders start as Processing.
-- Online orders start as 'Awaiting payment' and hold their stock; payToken lets this browser (and
-- only it) report the Razorpay result through web_order_paid() / web_order_unpaid().
--
-- Errors the website turns into messages: BAD_FORM:<field>, BAD_CART, GONE:<name>,
-- OUT_OF_STOCK:<left>:<name>, COUPON:<reason> (invalid | expired | customer = this customer used it up), NO_DELIVERY:<state>, NO_PAYMENT, COD_LIMIT,
-- TOTAL_CHANGED:<total>.
create or replace function public.place_web_order(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public
as $$
declare
  s          jsonb := public.store_settings();
  f          jsonb := coalesce(p->'form', '{}'::jsonb);
  pay        text  := p->>'payment';
  v_name     text  := left(btrim(regexp_replace(coalesce(f->>'name', ''), '\s+', ' ', 'g')), 80);
  v_email    text  := lower(left(btrim(coalesce(f->>'email', '')), 120));
  v_mobile   text  := right(regexp_replace(coalesce(f->>'phone', ''), '\D', '', 'g'), 10);
  v_line1    text  := left(btrim(coalesce(f->>'line1', '')), 200);
  v_line2    text  := left(btrim(coalesce(f->>'line2', '')), 120);
  v_city     text  := left(btrim(coalesce(f->>'city', '')), 60);
  v_pin      text  := btrim(coalesce(f->>'pin', ''));
  v_state    text  := left(btrim(coalesce(f->>'state', '')), 40);
  v_note     text  := left(btrim(coalesce(p->>'note', '')), 500);
  v_admin    boolean := public.is_admin();
  v_pickup   boolean := false;
  v_method   text;
  v_source   text  := 'website';
  item       jsonb;
  prod       record;
  variant    jsonb;
  qty        integer;
  unit       numeric;
  mrp        numeric;
  label      text;
  lines      jsonb := '[]'::jsonb;
  reserved   jsonb := '[]'::jsonb;
  subtotal   numeric := 0;
  saved      numeric := 0;
  cats       text[] := '{}';
  coupon     public.coupons;
  v_code     text  := upper(btrim(coalesce(p->>'coupon', '')));
  eligible   numeric := 0;
  discount   numeric := 0;
  goods      numeric;
  delivery   jsonb := coalesce(s->'delivery', '{}'::jsonb);
  rule       jsonb;
  fee        numeric;
  free_above numeric;
  cod_fee    numeric := 0;
  rules      jsonb := coalesce(s->'payments', '{}'::jsonb);
  v_total    numeric;
  today      date := (now() at time zone 'Asia/Kolkata')::date;
  local_now  timestamp := now() at time zone 'Asia/Kolkata';
  v_id       text;
  token      text := replace(gen_random_uuid()::text, '-', '');
  v_data     jsonb;
  v_status   text;
begin
  -- ---- what only the dashboard may ask for
  if v_admin then
    v_pickup := p->>'delivery' = 'pickup';
    v_source := coalesce(nullif(left(btrim(coalesce(p->>'source', '')), 20), ''), 'phone');
  end if;
  if pay = 'paid' and v_admin then
    v_method := coalesce(nullif(left(btrim(coalesce(p->>'method', '')), 30), ''), 'UPI');
  elsif pay = 'cod' then v_method := 'Cash on delivery';
  elsif pay = 'online' then v_method := 'Razorpay';
  else raise exception 'NO_PAYMENT';
  end if;

  -- ---- who and where
  if v_name = '' then raise exception 'BAD_FORM:name'; end if;
  if v_mobile !~ '^[6-9]\d{9}$' then raise exception 'BAD_FORM:phone'; end if;
  if v_email !~ '^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$' and not (v_admin and v_email = '') then raise exception 'BAD_FORM:email'; end if;
  if not v_pickup then
    if v_line1 = '' or v_city = '' then raise exception 'BAD_FORM:address'; end if;
    if v_pin !~ '^[1-9]\d{5}$' then raise exception 'BAD_FORM:pin'; end if;
    if v_state = '' then raise exception 'BAD_FORM:state'; end if;
  end if;

  -- ---- what, at today's prices
  if jsonb_typeof(p->'items') <> 'array' or jsonb_array_length(p->'items') = 0 or jsonb_array_length(p->'items') > 50 then
    raise exception 'BAD_CART';
  end if;
  for item in select value from jsonb_array_elements(p->'items') loop
    qty := case when item->>'qty' ~ '^\d{1,4}$' then (item->>'qty')::integer else 0 end;
    if qty < 1 or qty > 1000 then raise exception 'BAD_CART'; end if;

    variant := null;
    select * into prod from public.products where id = item->>'productId';
    if not found or not prod.active then raise exception 'GONE:%', coalesce(item->>'name', 'An item'); end if;

    if prod.data->>'productType' = 'single' then
      unit := nullif(prod.data->>'price', '')::numeric;
      mrp := coalesce(nullif(prod.data->>'oldPrice', '')::numeric, unit);
      label := coalesce(nullif(prod.data->>'packSize', ''), '');
      item := jsonb_set(item, '{options}', '{}'::jsonb);
    else
      select v.value into variant
        from jsonb_array_elements(coalesce(prod.data->'variants', '[]'::jsonb)) as v(value)
       where coalesce(v.value->'options', '{}'::jsonb) = coalesce(item->'options', '{}'::jsonb)
       limit 1;
      if variant is null or variant->>'show' = 'false' then raise exception 'GONE:%', prod.data->>'name'; end if;
      unit := coalesce(nullif(variant->>'sellingPrice', '')::numeric, nullif(variant->>'price', '')::numeric);
      mrp := greatest(coalesce(nullif(variant->>'price', '')::numeric, unit), unit);
      -- The label the dashboard shows: the option values, pack size last.
      select coalesce(string_agg(o.value, ' · ' order by (lower(o.key) in ('size', 'sizes')), o.key), '')
        into label from jsonb_each_text(variant->'options') as o(key, value);
    end if;
    if unit is null or unit <= 0 then raise exception 'GONE:%', prod.data->>'name'; end if;

    subtotal := subtotal + unit * qty;
    saved := saved + (mrp - unit) * qty;
    cats := cats || array(select jsonb_array_elements_text(coalesce(prod.data->'categories', jsonb_build_array(prod.category))));
    lines := lines || jsonb_build_object('productId', prod.id, 'name', prod.data->>'name', 'variant', label,
                                         'qty', qty, 'price', unit * qty, 'unit', unit,
                                         'cats', coalesce(prod.data->'categories', jsonb_build_array(prod.category)));
    reserved := reserved || jsonb_build_object('productId', prod.id, 'options', coalesce(item->'options', '{}'::jsonb),
                                               'size', label, 'qty', qty,
                                               'name', concat_ws(' · ', prod.data->>'name', nullif(label, '')));
  end loop;

  -- ---- coupon
  if v_code <> '' then
    select * into coupon from public.coupons c where c.code = v_code;
    if not found or not coupon.active
       or (coupon.auto_schedule and coupon.starts_at is not null and today < coupon.starts_at) then
      raise exception 'COUPON:invalid';
    end if;
    if coupon.auto_schedule and coupon.ends_at is not null and today > coupon.ends_at then
      raise exception 'COUPON:expired';
    end if;
    -- Per customer: orders this mobile number has already placed with the code (cancelled ones
    -- give the use back). The lock stops two orders placed at the same moment both slipping through.
    if coupon.usage_limit is not null then
      perform pg_advisory_xact_lock(hashtext(v_code || '|' || v_mobile));
      if (select count(*) from public.orders o
           where o.mobile = v_mobile and upper(o.data->>'couponCode') = v_code and o.status <> 'Cancelled') >= coupon.usage_limit then
        raise exception 'COUPON:customer';
      end if;
    end if;
    if coupon.min_order > 0 and subtotal < coupon.min_order then raise exception 'COUPON:min:%', coupon.min_order; end if;
    if coalesce(coupon.applies_to, '') <> '' then
      if not exists (select 1 from unnest(cats) as c(name) where lower(c.name) = lower(coupon.applies_to)) then
        raise exception 'COUPON:only:%', coupon.applies_to;
      end if;
      select coalesce(sum((l.value->>'price')::numeric), 0) into eligible
        from jsonb_array_elements(lines) as l(value)
       where exists (select 1 from jsonb_array_elements_text(l.value->'cats') as c(name) where lower(c.name) = lower(coupon.applies_to));
    else
      eligible := subtotal;
    end if;
    discount := case when coupon.kind = 'amount' then least(coupon.amount, eligible)
                     else round(eligible * coupon.percent / 100.0) end;
  end if;
  goods := subtotal - discount;

  -- ---- shipping: a fee per state, free above that state's limit (set at /admin/delivery)
  if not v_admin and (delivery->>'homeDelivery' = 'false'
     or (delivery->>'outsideHomeState' = 'false' and lower(v_state) <> 'tamil nadu')) then
    raise exception 'NO_DELIVERY:%', v_state;
  end if;
  if v_pickup then
    fee := 0;
    free_above := null;
  elsif jsonb_typeof(delivery->'states') = 'array' and jsonb_array_length(delivery->'states') > 0 then
    select r.value into rule from jsonb_array_elements(delivery->'states') r where lower(r.value->>'name') = lower(v_state) limit 1;
    if rule is null then
      select r.value into rule from jsonb_array_elements(delivery->'states') r where r.value->>'name' = 'All other states' limit 1;
    end if;
    fee := coalesce(nullif(rule->>'fee', '')::numeric, 0);
    free_above := nullif(rule->>'freeAbove', '')::numeric;
  else
    fee := coalesce(nullif(s->>'deliveryFee', '')::numeric, 0);
    free_above := nullif(s->>'freeDeliveryMin', '')::numeric;
  end if;
  if free_above is not null and goods >= free_above then fee := 0; end if;

  -- ---- payment (the website's switches and COD limit are for shoppers, not the shop itself)
  if not v_admin and coalesce(rules->>pay, 'true') = 'false' then raise exception 'NO_PAYMENT'; end if;
  if pay = 'cod' then
    if not v_admin and nullif(rules->>'codMax', '') is not null and goods > (rules->>'codMax')::numeric then raise exception 'COD_LIMIT'; end if;
    cod_fee := coalesce(nullif(rules->>'codFee', '')::numeric, 0);
  end if;

  v_total := goods + fee + cod_fee;
  -- Never charge a total the customer has not seen.
  if p->>'expectedTotal' is null or abs((p->>'expectedTotal')::numeric - v_total) >= 0.01 then
    raise exception 'TOTAL_CHANGED:%', v_total;
  end if;

  -- ---- save it, taking stock and counting the coupon, all or nothing
  perform public.move_stock(reserved, -1);
  if v_code <> '' then
    update public.coupons c set used_count = c.used_count + 1
     where c.code = v_code and c.active;
    if not found then raise exception 'COUPON:expired'; end if;
  end if;

  v_status := case when pay = 'online' then 'Awaiting payment' else 'Processing' end;
  v_id := upper(coalesce(nullif(s->>'invoicePrefix', ''), 'NW')) || nextval('public.order_number_seq');
  v_data := jsonb_build_object(
    'placedAt', to_char(local_now, 'FMDD Mon YYYY, FMHH12:MI AM'),
    'method', v_method,
    'paymentKind', case when pay = 'cod' then 'cod' else 'prepaid' end,
    'paymentRef', case when pay = 'online' then jsonb_build_object('gateway', 'razorpay') end,
    'paidAt', case when pay = 'paid' then now() end,
    'deliveryType', case when v_pickup then 'Store pickup' else 'Home delivery' end,
    'deliveryBy', to_char(local_now + interval '5 days', 'Dy FMDD Mon'),
    'customerName', v_name,
    'email', v_email,
    'altPhone', null,
    'address', case when v_pickup then 'Pick up at ' || coalesce(nullif(s->>'pickupAddress', ''), 'the store')
                    else concat_ws(', ', v_name, v_line1, nullif(v_line2, ''), v_city, v_state || ' ' || v_pin) end,
    'pin', case when v_pickup then null else v_pin end,
    'note', nullif(v_note, ''),
    'items', (select jsonb_agg(l.value - 'cats' - 'unit') from jsonb_array_elements(lines) as l(value)),
    'reserved', reserved,
    'couponCode', nullif(v_code, ''),
    'subtotal', subtotal,
    'discount', discount,
    'deliveryFee', fee,
    'codFee', cod_fee,
    'saved', saved + discount,
    'source', v_source,
    'addedBy', case when v_admin then (select email from public.admins where id = auth.uid()) end,
    'payToken', token,
    'timeline', jsonb_build_array(
      jsonb_build_object('label', 'Order placed', 'detail', to_char(local_now, 'FMDD Mon, FMHH12:MI AM'), 'done', true),
      case when pay = 'cod'
             then jsonb_build_object('label', 'Pay on delivery', 'detail', 'Cash on delivery · pay when your order arrives')
           when pay = 'paid'
             then jsonb_build_object('label', 'Payment received', 'detail', v_method || ' · ' || to_char(local_now, 'FMDD Mon, FMHH12:MI AM'), 'done', true)
           else jsonb_build_object('label', 'Payment', 'detail', 'Waiting for your payment', 'current', true) end,
      jsonb_build_object('label', 'Order accepted', 'detail', 'We are checking your order', 'current', pay <> 'online'),
      jsonb_build_object('label', case when v_pickup then 'Ready to collect' else 'Shipped' end, 'detail', ''),
      jsonb_build_object('label', case when v_pickup then 'Collected' else 'Delivered' end,
                         'detail', 'Expected ' || to_char(local_now + interval '5 days', 'Dy FMDD Mon'))
    )
  );
  if pay = 'online' then v_data := v_data || '{"unpaid": true}'::jsonb; end if;
  v_data := jsonb_strip_nulls(v_data);

  insert into public.orders (doc_id, id, mobile, uid, status, total, data)
  values (v_id || '_' || v_mobile, v_id, v_mobile, null, v_status, v_total, v_data);

  return jsonb_build_object('id', v_id, 'mobile', v_mobile, 'total', v_total, 'status', v_status, 'payToken', token);
end;
$$;

grant execute on function public.place_web_order(jsonb) to anon, authenticated;
