-- NESSWA store: Supabase database for the website and the /admin dashboard.
--
-- HOW TO USE: Supabase → your project → SQL Editor → New query → paste ALL of nesswa-setup.sql
-- (this file plus the products at the end) → Run. Safe to run again: nothing is duplicated, and
-- products, coupons and settings you have already edited are left alone.
--
-- Adapted from the AK57 dashboard's schema. Differences: no wholesale or staff tables, and no
-- server. The website places orders through place_web_order() below, which works out every price
-- from the database itself, so a shopper cannot change what they pay.
--
-- Shape: tables keep real columns for anything queried, filtered or used by a security rule, and a
-- `data` jsonb column for the rest of the document (see nesswa-admin/src/services/db.js).

-- ================================================================ tables

-- Who can sign in to /admin. Add one with the line in DASHBOARD-SETUP.txt.
create table if not exists public.admins (
  id         uuid primary key references auth.users on delete cascade,
  email      text,
  name       text,
  role       text not null default 'admin',
  added_at   timestamptz not null default now(),
  added_by   uuid
);

-- Customer accounts made through Supabase Auth (the website keeps its own accounts in the
-- browser for now, so this stays empty until that changes).
create table if not exists public.profiles (
  id         uuid primary key references auth.users on delete cascade,
  name       text,
  mobile     text,
  since      text,
  created_at timestamptz not null default now()
);

-- The catalogue. `data` holds name, descriptions, images, the Size attribute and its variants
-- (price, sellingPrice, stock, image per pack size).
create table if not exists public.products (
  id          text primary key,
  slug        text not null unique,
  active      boolean not null default true,
  category    text,
  best_seller boolean not null default false,
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists products_category_idx on public.products (category);

-- Orders. doc_id is `${orderId}_${last10DigitsOfMobile}`, which is also the key a customer uses to
-- look up their own order.
create table if not exists public.orders (
  doc_id     text primary key,
  id         text not null,
  mobile     text not null,
  uid        uuid references auth.users on delete set null,
  status     text not null default 'Processing',
  total      numeric not null default 0,
  data       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists orders_uid_idx on public.orders (uid);
create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists orders_awaiting_idx on public.orders (created_at) where status = 'Awaiting payment';

create table if not exists public.coupons (
  code        text primary key,
  kind        text    not null default 'percent',
  percent     integer,
  amount      integer,
  min_order   integer not null default 0,
  starts_at   date,
  ends_at     date,
  applies_to  text,
  -- How many times ONE customer (by mobile number) may use the coupon. Empty = no limit.
  usage_limit integer,
  -- How many orders have used it in total (for information; it does not limit anything).
  used_count  integer not null default 0,
  active      boolean not null default true,
  -- true: the coupon follows its Starts / Ends dates by itself. false: manual, only the on/off
  -- switch counts and the dates are ignored.
  auto_schedule boolean not null default true,
  created_at  timestamptz not null default now()
);
alter table public.coupons add column if not exists auto_schedule boolean not null default true;

do $$ begin
  alter table public.coupons add constraint coupons_kind_check check (kind in ('percent', 'amount'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.coupons add constraint coupons_discount_check check (
    (kind = 'percent' and percent is not null and percent > 0 and percent <= 90)
    or (kind = 'amount' and amount is not null and amount > 0)
  );
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.coupons add constraint coupons_dates_check check (ends_at is null or starts_at is null or ends_at >= starts_at);
exception when duplicate_object then null; end $$;

-- The shop's private notes and corrected contact details for a customer, keyed by mobile.
create table if not exists public.customer_notes (
  mobile     text primary key,
  note       text not null default '',
  updated_at timestamptz not null default now()
);
create table if not exists public.customer_contacts (
  mobile     text primary key,
  phone      text not null default '',
  address    text not null default '',
  updated_at timestamptz not null default now()
);

-- Live store settings under key 'store': shipping, payments, announcement bar, categories,
-- contact details, WhatsApp wording. Edited in the dashboard, read by the website.
create table if not exists public.settings (
  key   text primary key,
  value jsonb not null default '{}'::jsonb
);

-- NW1001-style order numbers.
create sequence if not exists public.order_number_seq start 1001;

-- ================================================================ helpers

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.admins a where a.id = auth.uid() and coalesce(a.role, 'admin') = 'admin');
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

create or replace function public.next_order_number()
returns bigint language sql volatile security definer set search_path = public
as $$
  select nextval('public.order_number_seq');
$$;

-- A customer's own order, by order id + mobile number. Cannot be used to list orders.
create or replace function public.lookup_order(p_id text, p_mobile text)
returns setof public.orders language sql stable security definer set search_path = public
as $$
  select * from public.orders
  where doc_id = upper(trim(leading '#' from trim(p_id))) || '_' || right(regexp_replace(p_mobile, '\D', '', 'g'), 10)
  limit 1;
$$;

-- A stock figure as an integer, whatever the admin form saved it as ("10", 10, "", null).
create or replace function public.stock_int(p_value text)
returns integer language sql immutable set search_path = public
as $$
  select case when p_value ~ '^\d{1,8}(\.\d+)?$' then floor(p_value::numeric)::integer else 0 end;
$$;

-- Takes stock for an order's items (p_dir = -1) or gives it back (p_dir = 1).
-- Items: [{ productId, options, size, qty, name }]. Rows are locked in a fixed order, so two
-- customers buying the last pack cannot both get it.
create or replace function public.move_stock(p_items jsonb, p_dir integer)
returns void language plpgsql security definer set search_path = public
as $$
declare
  item jsonb;
  doc  jsonb;
  path text[];
  have integer;
  qty  integer;
begin
  for item in
    select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) order by value->>'productId'
  loop
    qty := (item->>'qty')::integer;
    if qty is null or qty < 1 then raise exception 'BAD_QUANTITY'; end if;

    select data into doc from public.products where id = item->>'productId' for update;
    if not found then
      if p_dir < 0 then raise exception 'OUT_OF_STOCK:0:%', item->>'name'; end if;
      continue;
    end if;

    path := null;
    if doc->>'productType' = 'single' then
      path := array['stock'];
    elsif doc->>'productType' = 'variant' then
      select array['variants', (v.n - 1)::text, 'stock'] into path
        from jsonb_array_elements(doc->'variants') with ordinality as v(value, n)
       where coalesce(v.value->'options', '{}'::jsonb) = coalesce(item->'options', '{}'::jsonb)
       limit 1;
      if path is null then
        if p_dir < 0 then raise exception 'OUT_OF_STOCK:0:%', item->>'name'; end if;
        continue;
      end if;
    end if;
    if path is null then continue; end if;

    have := public.stock_int(doc #>> path);
    if p_dir < 0 and have < qty then
      raise exception 'OUT_OF_STOCK:%:%', have, item->>'name';
    end if;
    update public.products set data = jsonb_set(doc, path, to_jsonb(have + p_dir * qty)) where id = item->>'productId';
  end loop;
end;
$$;

-- Cancelling an order puts its stock back; un-cancelling takes it again. A trigger, so it holds
-- whether the change comes from the dashboard or from a customer closing the payment window.
create or replace function public.orders_return_stock()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'Cancelled' and old.status <> 'Cancelled' then
    perform public.move_stock(old.data->'reserved', 1);
    if old.status = 'Awaiting payment' and old.data ? 'couponCode' then
      update public.coupons set used_count = greatest(used_count - 1, 0) where code = old.data->>'couponCode';
    end if;
  elsif old.status = 'Cancelled' and new.status <> 'Cancelled' then
    perform public.move_stock(new.data->'reserved', -1);
  end if;
  return new;
end;
$$;

drop trigger if exists orders_return_stock on public.orders;
create trigger orders_return_stock before update of status on public.orders
  for each row execute function public.orders_return_stock();

-- ================================================================ website checkout

-- The settings the checkout prices with: the saved 'store' row on top of these defaults.
create or replace function public.store_settings()
returns jsonb language sql stable security definer set search_path = public
as $$
  select '{"freeDeliveryMin": 499, "deliveryFee": 49, "invoicePrefix": "NW",
           "payments": {"online": true, "cod": true, "codFee": 0, "codMax": null}}'::jsonb
         || coalesce((select value from public.settings where key = 'store'), '{}'::jsonb);
$$;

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

-- Razorpay finished and gave the website a payment id. Without a server the website cannot ask
-- Razorpay whether the money really arrived, so the order keeps 'Awaiting payment' with the id
-- saved, and the dashboard asks the shop to check it in Razorpay before marking it paid.
create or replace function public.web_order_paid(p_id text, p_mobile text, p_token text, p_payment_id text)
returns boolean language plpgsql volatile security definer set search_path = public
as $$
declare
  o public.orders;
begin
  if p_payment_id !~ '^pay_[A-Za-z0-9]{6,40}$' then return false; end if;
  select * into o from public.orders
   where doc_id = upper(btrim(p_id)) || '_' || right(regexp_replace(p_mobile, '\D', '', 'g'), 10) for update;
  if not found or o.data->>'payToken' is distinct from p_token or o.data->'paymentRef' ? 'paymentId' then return false; end if;
  update public.orders
     set data = jsonb_set(jsonb_set(o.data, '{paymentRef,paymentId}', to_jsonb(p_payment_id)),
                          '{timeline,1}', jsonb_build_object('label', 'Payment', 'detail', 'Paid online · being confirmed', 'current', true))
   where doc_id = o.doc_id;
  return true;
end;
$$;

-- The customer closed the Razorpay window without paying: the order is called off and its stock
-- goes back (the trigger above). An order that already has a payment id is never touched.
create or replace function public.web_order_unpaid(p_id text, p_mobile text, p_token text)
returns boolean language plpgsql volatile security definer set search_path = public
as $$
declare
  o public.orders;
begin
  select * into o from public.orders
   where doc_id = upper(btrim(p_id)) || '_' || right(regexp_replace(p_mobile, '\D', '', 'g'), 10) for update;
  if not found or o.data->>'payToken' is distinct from p_token or o.status <> 'Awaiting payment'
     or o.data->'paymentRef' ? 'paymentId' then
    return false;
  end if;
  update public.orders
     set status = 'Cancelled',
         data = o.data || jsonb_build_object('cancelledAt', now(), 'timeline', jsonb_build_array(
           o.data->'timeline'->0,
           jsonb_build_object('label', 'Payment not completed', 'detail', 'This order was cancelled and nothing was charged', 'current', true)))
   where doc_id = o.doc_id;
  return true;
end;
$$;

-- Online orders whose customer left without paying (tab closed, phone died) still hold stock.
-- The dashboard calls this when it opens: older than 30 minutes and no payment id = cancelled.
create or replace function public.cancel_stale_unpaid()
returns integer language plpgsql volatile security definer set search_path = public
as $$
declare
  n integer;
begin
  if not public.is_admin() then return 0; end if;
  update public.orders
     set status = 'Cancelled',
         data = data || jsonb_build_object('cancelledAt', now(), 'timeline', jsonb_build_array(
           data->'timeline'->0,
           jsonb_build_object('label', 'Payment not completed', 'detail', 'This order was cancelled and nothing was charged', 'current', true)))
   where status = 'Awaiting payment'
     and created_at < now() - interval '30 minutes'
     and not (data->'paymentRef' ? 'paymentId');
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Functions are callable by everyone unless told otherwise.
revoke execute on function public.move_stock(jsonb, integer)                 from public, anon, authenticated;
revoke execute on function public.orders_return_stock()                      from public, anon, authenticated;
revoke execute on function public.next_order_number()                        from public, anon;
grant  execute on function public.next_order_number()                        to authenticated;
grant  execute on function public.lookup_order(text, text)                   to anon, authenticated;
grant  execute on function public.is_admin()                                 to anon, authenticated;
grant  execute on function public.store_settings()                           to anon, authenticated;
grant  execute on function public.place_web_order(jsonb)                     to anon, authenticated;
grant  execute on function public.web_order_paid(text, text, text, text)     to anon, authenticated;
grant  execute on function public.web_order_unpaid(text, text, text)         to anon, authenticated;
revoke execute on function public.cancel_stale_unpaid()                      from public, anon;
grant  execute on function public.cancel_stale_unpaid()                      to authenticated;

-- ================================================================ table access
-- Newer Supabase projects do not share new tables with the website automatically, so say it here.
-- These only open the door: the row-level security rules below decide which rows anyone sees.
-- The public (anon) may read the catalogue, coupons and settings, nothing else; orders are only
-- written through place_web_order(). Signed-in admins work on every table, limited by the rules.
grant usage on schema public to anon, authenticated;
grant select on public.products, public.coupons, public.settings to anon;
grant select, insert, update, delete on public.admins, public.profiles, public.products, public.orders,
  public.coupons, public.customer_notes, public.customer_contacts, public.settings to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on sequence public.order_number_seq to authenticated, service_role;

-- ================================================================ security rules

alter table public.admins            enable row level security;
alter table public.profiles          enable row level security;
alter table public.products          enable row level security;
alter table public.orders            enable row level security;
alter table public.coupons           enable row level security;
alter table public.settings          enable row level security;
alter table public.customer_notes    enable row level security;
alter table public.customer_contacts enable row level security;

-- admins: an admin sees the list; a non-admin reading it gets nothing, which is how the dashboard
-- decides "you are not an admin". Added only from the SQL editor.
drop policy if exists admins_read on public.admins;
create policy admins_read on public.admins for select using (public.is_admin());

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (auth.uid() = id or public.is_admin());
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert with check (auth.uid() = id);
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- products: everyone can read what is published; only an admin edits.
drop policy if exists products_read on public.products;
create policy products_read on public.products for select using (active or public.is_admin());
drop policy if exists products_write on public.products;
create policy products_write on public.products for all using (public.is_admin()) with check (public.is_admin());

-- orders: only an admin reads or changes them. The website writes through place_web_order().
drop policy if exists orders_read on public.orders;
create policy orders_read on public.orders for select using (public.is_admin() or (auth.uid() is not null and auth.uid() = uid));
drop policy if exists orders_insert on public.orders;
create policy orders_insert on public.orders for insert with check (public.is_admin());
drop policy if exists orders_update on public.orders;
create policy orders_update on public.orders for update using (public.is_admin()) with check (public.is_admin());

-- coupons: readable so the cart can check a code; admin writes.
drop policy if exists coupons_read on public.coupons;
create policy coupons_read on public.coupons for select using (true);
drop policy if exists coupons_write on public.coupons;
create policy coupons_write on public.coupons for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists customer_notes_admin on public.customer_notes;
create policy customer_notes_admin on public.customer_notes for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists customer_contacts_admin on public.customer_contacts;
create policy customer_contacts_admin on public.customer_contacts for all using (public.is_admin()) with check (public.is_admin());

-- settings: readable so the website can show prices and shipping; admin writes.
drop policy if exists settings_read on public.settings;
create policy settings_read on public.settings for select using (true);
drop policy if exists settings_write on public.settings;
create policy settings_write on public.settings for all using (public.is_admin()) with check (public.is_admin());

-- ================================================================ live updates for the dashboard

do $$ begin alter publication supabase_realtime add table public.products;          exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.orders;            exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.coupons;           exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.settings;          exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.profiles;          exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.admins;            exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.customer_notes;    exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.customer_contacts; exception when duplicate_object then null; end $$;

-- ================================================================ product photos

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = true;

drop policy if exists product_images_read on storage.objects;
create policy product_images_read on storage.objects for select using (bucket_id = 'product-images');
drop policy if exists product_images_write on storage.objects;
create policy product_images_write on storage.objects for insert with check (bucket_id = 'product-images' and public.is_admin());
drop policy if exists product_images_delete on storage.objects;
create policy product_images_delete on storage.objects for delete using (bucket_id = 'product-images' and public.is_admin());

-- ================================================================ starting data
-- Generated by nesswa-admin/scripts/make-setup.mjs from the website files. Inserted only when
-- missing, so running this again never undoes changes made in the dashboard.

insert into public.settings (key, value) values ('store', '{"name":"NESSWA","website":"nesswaelitestore.com","phone":"+91 99449 61230","email":"hello@nesswaelitestore.com","address":"6/164G, Rasampalayam Road, Poonampalayam, Manachanallur, Tiruchirappalli, Tamil Nadu 621009","hours":"Mon to Sat, 9:30 AM to 6:30 PM","invoicePrefix":"NW","freeDeliveryMin":499,"deliveryFee":49,"exchangeDays":2,"payments":{"online":true,"cod":true,"codFee":0,"codMax":null},"delivery":{"homeDelivery":true,"outsideHomeState":true,"storePickup":false,"states":[{"name":"Tamil Nadu","note":"All districts","time":"2–4 days","fee":49,"freeAbove":499},{"name":"Puducherry","note":"Puducherry, Karaikal","time":"3–5 days","fee":49,"freeAbove":499},{"name":"Kerala","note":"All districts","time":"3–5 days","fee":49,"freeAbove":499},{"name":"Karnataka","note":"All districts","time":"3–5 days","fee":49,"freeAbove":499},{"name":"Andhra Pradesh","note":"All districts","time":"4–6 days","fee":49,"freeAbove":499},{"name":"All other states","note":"Any state not listed above","time":"5–8 days","fee":49,"freeAbove":499}]},"banners":{"strip1":"🌶️ Free shipping on orders above ₹499","strip2":"Use code NESSWA10 for 10% off your first order","strip3":"","heroBadge":""},"categoryList":[{"name":"Masalas","slug":"masalas"},{"name":"Powders","slug":"powders"},{"name":"Pickles","slug":"pickles"},{"name":"Tea & Coffee","slug":"tea-coffee"},{"name":"Ghee & Gravy","slug":"ghee-gravy"}]}'::jsonb)
on conflict (key) do nothing;

insert into public.coupons (code, kind, percent, active) values ('NESSWA10', 'percent', 10, true) on conflict (code) do nothing;

-- 37 products. Stock starts at 100 per pack size: set the real numbers at /admin/inventory.
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('thennattu-mutton-masala', 'thennattu-mutton-masala', true, 'Masalas', true, '{"name":"Thennattu Mutton Masala","productType":"variant","brand":"NESSWA","shortDescription":"Relish the authentic taste of traditional South Indian mutton curry with NESSWA Thennattu Mutton Masala. A perfectly blended mix of premium spices that brings out rich flavor, deep color, and the true essence of homemade mutton dishes.","fullDescription":"NESSWA Thennattu Mutton Masala is crafted for mutton lovers who crave the traditional, flavorful, and spicy taste of native-style cooking. Made from handpicked spices such as coriander, cumin, fennel, pepper, and red chilli, this masala gives your curry a bold aroma and irresistible taste.\n\nWhether you’re preparing a Sunday feast or a quick weekday meal, this mix ensures your mutton curry turns out rich, aromatic, and full of authentic regional flavor — just like the traditional “Thennattu” style.\n\n✅ Authentic South Indian Flavor✅ Perfect Blend for Mutton Curries and Gravies✅ No Added Colors or Preservatives✅ Rich Aroma and Deep Taste✅ Hygienically Packed for Freshness\n\nBring home NESSWA Thennattu Mutton Masala and feel the ancient taste with every bite.","categories":["Masalas"],"categoryLabel":"Masalas","tags":["Top Selling"],"tint":"#EACC33","images":[{"url":"/assets/img/products/n-500g-01.webp"}],"attributes":[{"name":"Size","values":["500g"]}],"variants":[{"options":{"Size":"500g"},"sku":"NW-TMM-500G","price":299,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-500g-01.webp"}}]}'::jsonb, now() - interval '37 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('tandoori-bbq-masala', 'tandoori-bbq-masala', true, 'Masalas', true, '{"name":"Tandoori / BBQ Masala","productType":"variant","brand":"NESSWA","shortDescription":"Give your grilled and roasted dishes a restaurant-style twist with NESSWA Tandoori / BBQ Masala. Crafted from a rich blend of premium spices, it delivers the perfect balance of smokiness, spice, and flavor — ideal for both veg and non-veg BBQ lovers.","fullDescription":"NESSWA Tandoori / BBQ Masala brings the authentic taste of traditional tandoor cooking right into your kitchen. Made with a carefully balanced mix of aromatic Indian spices, this blend enhances the flavor, color, and aroma of your barbecue and roasted dishes.\n\nWhether you’re preparing chicken, paneer, or vegetables, this masala ensures a delicious smoky flavor and perfect texture every time. Use it as a marinade or dry rub for grilling, roasting, or frying — and enjoy the irresistible taste of homemade BBQ.\n\n✅ Authentic Tandoori Flavor✅ Perfect for Grilled, Roasted, and Fried Dishes✅ No Artificial Colors or Preservatives✅ Rich Aroma and Natural Spice Blend✅ Hygienically Packed for Freshness\n\nAdd the magic of NESSWA Tandoori / BBQ Masala to your kitchen and feel the ancient taste in every bite.","categories":["Masalas"],"categoryLabel":"Masalas","tags":["Top Selling"],"tint":"#EA8F33","images":[{"url":"/assets/img/products/n-500g-12.webp"}],"attributes":[{"name":"Size","values":["500g"]}],"variants":[{"options":{"Size":"500g"},"sku":"NW-TBM-500G","price":299,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-500g-12.webp"}}]}'::jsonb, now() - interval '36 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('punjabi-garam-masala', 'punjabi-garam-masala', true, 'Masalas', false, '{"name":"Punjabi Garam Masala","productType":"variant","brand":"NESSWA","shortDescription":"A rich, aromatic North Indian spice blend made from freshly roasted premium whole spices. Adds warm depth, robust flavour, and restaurant-style Punjabi richness to curries, sabzis, and tandoori dishes.","fullDescription":"Bring home the rich, flavour-packed essence of North Indian cuisine with our Punjabi Garam Masala. Crafted from a blend of premium whole spices, this masala delivers the deep aroma, warm spice, and signature Punjabi richness that makes every curry taste restaurant-style.\n\n               Freshly roasted and ground to perfection, it adds an irresistible aroma and robust flavour to all your Punjabi gravies, sabzis, and tandoori dishes.","categories":["Masalas"],"categoryLabel":"Masalas","tags":[],"tint":"#EA8F33","images":[{"url":"/assets/img/products/n-500g-06.webp"}],"attributes":[{"name":"Size","values":["500g"]}],"variants":[{"options":{"Size":"500g"},"sku":"NW-PGM-500G","price":299,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-500g-06.webp"}}]}'::jsonb, now() - interval '35 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('yalpanam-curry-masala', 'yalpanam-curry-masala', true, 'Masalas', false, '{"name":"Yalpanam Curry Masala","productType":"variant","brand":"NESSWA","shortDescription":"An authentic Jaffna-style spice blend made from perfectly roasted ingredients. Delivers deep colour, bold aroma, and fiery flavour with a signature smoky touch—ideal for both veg and non-veg curries.","fullDescription":"Bring home the fiery, aromatic, and traditional flavours of Sri Lankan Jaffna cuisine with our Yalpanam Curry Masala. This authentic blend is crafted from roasted spices, giving your curries a deep colour, strong aroma, and rich, bold taste that Yalpanam-style dishes are known for.\n\n                 Whether you’re cooking veg or non-veg, this masala adds a signature smoky flavour and perfect heat that elevates every meal.","categories":["Masalas"],"categoryLabel":"Masalas","tags":[],"tint":"#EA8F33","images":[{"url":"/assets/img/products/n-pngcover-15.webp"}],"attributes":[{"name":"Size","values":["500g"]}],"variants":[{"options":{"Size":"500g"},"sku":"NW-YCM-500G","price":299,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-15.webp"}}]}'::jsonb, now() - interval '34 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('village-chicken-masala', 'village-chicken-masala', true, 'Masalas', false, '{"name":"Village Chicken Masala","productType":"variant","brand":"NESSWA","shortDescription":"A rustic, flavourful blend inspired by traditional village-style cooking. Made from handpicked spices, it adds smoky aroma, deep colour, and bold, spicy taste to chicken gravies, semi-gravy dishes, and roasts.","fullDescription":"Bring home the authentic flavour of traditional village-style chicken curry with our Village Chicken Masala. Made using a handpicked blend of farm-fresh spices, this masala captures the bold, smoky, and earthy taste of countryside cooking.\n\nEach spoonful enhances your chicken with rich aroma, deep colour, and a deliciously spicy kick — just like the wholesome dishes cooked in rural kitchens over firewood. Perfect for chicken gravies, semi-gravy dishes, and roast preparations.","categories":["Masalas"],"categoryLabel":"Masalas","tags":[],"tint":"#33EA52","images":[{"url":"/assets/img/products/n-500g-10.webp"}],"attributes":[{"name":"Size","values":["500g"]}],"variants":[{"options":{"Size":"500g"},"sku":"NW-VCM-500G","price":299,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-500g-10.webp"}}]}'::jsonb, now() - interval '33 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('mughal-biryani-masala', 'mughal-biryani-masala', true, 'Masalas', false, '{"name":"Mughal Biryani Masala","productType":"variant","brand":"NESSWA","shortDescription":"A royal blend of whole spices inspired by authentic Mughlai cuisine. Adds rich aroma, luxurious flavour, and perfect balance of heat to make every biryani irresistibly fragrant and flavourful.","fullDescription":"Experience the royal taste of authentic Mughlai biryani with our Mughal Biryani Masala. Crafted from an exotic blend of whole spices, this masala brings the luxurious aroma, rich flavour, and signature depth that defined the kitchens of the Mughals.\n\nEach spoonful elevates your biryani with a perfect balance of heat, fragrance, and royal richness — making every plate irresistibly flavourful.","categories":["Masalas"],"categoryLabel":"Masalas","tags":[],"tint":"#EACC33","images":[{"url":"/assets/img/products/n-500g-11.webp"}],"attributes":[{"name":"Size","values":["500g"]}],"variants":[{"options":{"Size":"500g"},"sku":"NW-MBM-500G","price":299,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-500g-11.webp"}}]}'::jsonb, now() - interval '32 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('chilli-chicken-65-masala', 'chilli-chicken-65-masala', true, 'Masalas', false, '{"name":"Chilli Chicken 65 Masala","productType":"variant","brand":"NESSWA","shortDescription":"A fiery, aromatic blend that brings the bold, spicy flavour of South Indian Chicken 65 to your kitchen. Perfect for dry fry, semi-gravy, or restaurant-style preparations—adds vibrant colour, irresistible aroma, and delicious heat.","fullDescription":"Create the perfect hot, crispy, and flavour-packed Chicken 65 at home with our Chilli Chicken 65 Masala. Expertly blended with fiery chillies, aromatic spices, and a hint of tang, this masala delivers the signature South Indian taste you love — bold, spicy, and utterly addictive.\n\nWhether you’re making a dry fry, semi-gravy, or restaurant-style 65, this blend ensures vibrant colour, mouthwatering aroma, and delicious heat in every bite.","categories":["Masalas"],"categoryLabel":"Masalas","tags":[],"tint":"#EA8F33","images":[{"url":"/assets/img/products/n-pngcover-01.webp"}],"attributes":[{"name":"Size","values":["50g"]}],"variants":[{"options":{"Size":"50g"},"sku":"NW-CCM-50G","price":45,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-01.webp"}}]}'::jsonb, now() - interval '31 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('chicken-masala', 'chicken-masala', true, 'Masalas', false, '{"name":"Chicken Masala","productType":"variant","brand":"NESSWA","shortDescription":"A rich, aromatic blend of roasted spices that adds deep flavour, vibrant colour, and irresistible aroma to chicken curries, semi-gravy, or dry dishes—bringing a restaurant-style taste to your home cooking.","fullDescription":"Create delicious, aromatic chicken dishes at home with our expertly blended Chicken Masala. Made with a perfect mix of roasted spices, this masala adds deep flavour, rich colour, and a mouthwatering aroma to every curry. Whether it''s gravy, semi-gravy, or a dry dish, this blend ensures a restaurant-style finish with a homely touch.","categories":["Masalas"],"categoryLabel":"Masalas","tags":[],"tint":"#EA338F","images":[{"url":"/assets/img/products/n-pngcover-02.webp"}],"attributes":[{"name":"Size","values":["50g","Sachet"]}],"variants":[{"options":{"Size":"50g"},"sku":"NW-CM-50G","price":45,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-02.webp"}},{"options":{"Size":"Sachet"},"sku":"NW-CM-SACHET","price":9,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-10rspngcover-10.webp"}}]}'::jsonb, now() - interval '30 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('fish-fry-masala', 'fish-fry-masala', true, 'Masalas', false, '{"name":"Fish Fry Masala","productType":"variant","brand":"NESSWA","shortDescription":"A tangy, spicy, and aromatic blend that adds bold flavour, vibrant colour, and crisp texture to every fish fry. Perfect for shallow or deep frying—delivers juicy, flavour-packed results every time.","fullDescription":"Give your fish the perfect coastal-style flavour with our Fish Fry Masala. This spicy, tangy, and aromatic blend is made to coat your fish evenly, delivering crisp texture, vibrant colour, and bold taste. Whether you shallow-fry or deep-fry, this masala ensures juicy, flavour-packed results every time.","categories":["Masalas"],"categoryLabel":"Masalas","tags":[],"tint":"#33EACC","images":[{"url":"/assets/img/products/n-pngcover-05.webp"}],"attributes":[{"name":"Size","values":["50g","Sachet"]}],"variants":[{"options":{"Size":"50g"},"sku":"NW-FFM-50G","price":45,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-05.webp"}},{"options":{"Size":"Sachet"},"sku":"NW-FFM-SACHET","price":9,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-10rspngcover-08.webp"}}]}'::jsonb, now() - interval '29 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('fish-gravy-masala', 'fish-gravy-masala', true, 'Masalas', false, '{"name":"Fish Gravy Masala","productType":"variant","brand":"NESSWA","shortDescription":"A traditional South Indian spice blend that adds perfect heat, aroma, and tanginess to fish curries. Creates rich, flavourful gravies ideal with rice or dosa—authentic taste in every serving.","fullDescription":"Bring home the authentic taste of South Indian fish curry with our Fish Gravy Masala. Expertly crafted using traditional spices, this blend offers a perfect balance of heat, aroma, and tanginess, creating rich and flavourful gravies that pair beautifully with rice or dosa.","categories":["Masalas"],"categoryLabel":"Masalas","tags":[],"tint":"#EA3352","images":[{"url":"/assets/img/products/n-pngcover-06.webp"}],"attributes":[{"name":"Size","values":["50g","Sachet"]}],"variants":[{"options":{"Size":"50g"},"sku":"NW-FGM-50G","price":45,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-06.webp"}},{"options":{"Size":"Sachet"},"sku":"NW-FGM-SACHET","price":9,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-10rspngcover-09.webp"}}]}'::jsonb, now() - interval '28 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('garam-masala', 'garam-masala', true, 'Masalas', false, '{"name":"Garam Masala","productType":"variant","brand":"NESSWA","shortDescription":"A rich, aromatic blend of slow-roasted whole spices. Adds warmth, depth, and irresistible flavour to curries, biryanis, gravies, and sabzis—bringing traditional Indian taste to every dish.","fullDescription":"Experience the rich warmth of traditional Indian cooking with our Garam Masala. Made using premium whole spices that are slow-roasted and finely ground, this blend enhances curries, biryanis, gravies, and sabzis with irresistible aroma and royal flavour.","categories":["Masalas"],"categoryLabel":"Masalas","tags":[],"tint":"#EA8F33","images":[{"url":"/assets/img/products/n-pngcover-07.webp"}],"attributes":[{"name":"Size","values":["50g","Sachet"]}],"variants":[{"options":{"Size":"50g"},"sku":"NW-GM-50G","price":55,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-07.webp"}},{"options":{"Size":"Sachet"},"sku":"NW-GM-SACHET","price":13,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-10rspngcover-07.webp"}}]}'::jsonb, now() - interval '27 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('mutton-masala', 'mutton-masala', true, 'Masalas', false, '{"name":"Mutton Masala","productType":"variant","brand":"NESSWA","shortDescription":"A bold, aromatic spice blend crafted for rich-flavoured mutton dishes. Adds deep colour, intense aroma, and authentic taste to curries, chukka, and traditional gravies.","fullDescription":"Craft bold, flavour-packed mutton dishes with our Mutton Masala. Specially made for strong-flavoured meats, this blend gives rich colour, intense aroma, and deep, authentic taste—perfect for mutton curry, chukka, and traditional gravies.","categories":["Masalas"],"categoryLabel":"Masalas","tags":[],"tint":"#EACC33","images":[{"url":"/assets/img/products/n-pngcover-10.webp"}],"attributes":[{"name":"Size","values":["50g","Sachet"]}],"variants":[{"options":{"Size":"50g"},"sku":"NW-MM-50G","price":45,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-10.webp"}},{"options":{"Size":"Sachet"},"sku":"NW-MM-SACHET","price":9,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-10rspngcover-05.webp"}}]}'::jsonb, now() - interval '26 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('biriyani-masala', 'biriyani-masala', true, 'Masalas', false, '{"name":"Biriyani Masala","productType":"variant","brand":"NESSWA","shortDescription":"A fragrant blend of premium spices like cloves, cinnamon, cardamom, and star anise. Adds rich aroma, balanced heat, and deep flavour to create authentic, restaurant-style dum biryani at home.","fullDescription":"Make royal, aromatic biryani with our Biriyani Masala. Packed with premium spices like cloves, cinnamon, cardamom, and star anise, this blend infuses every layer of your biryani with rich fragrance, balanced heat, and deep flavour—just like traditional dum biryani.","categories":["Masalas"],"categoryLabel":"Masalas","tags":[],"tint":"#3352EA","images":[{"url":"/assets/img/products/n-10rspngcover-12.webp"}],"attributes":[{"name":"Size","values":["Sachet"]}],"variants":[{"options":{"Size":"Sachet"},"sku":"NW-BM-SACHET","price":13,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-10rspngcover-12.webp"}}]}'::jsonb, now() - interval '25 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('chicken-65-tandoori-masala', 'chicken-65-tandoori-masala', true, 'Masalas', false, '{"name":"Chicken 65 / Tandoori Masala","productType":"variant","brand":"NESSWA","shortDescription":"A fiery, tangy, and aromatic blend perfect for Chicken 65, tandoori grills, BBQ, and tikka. Adds bold colour, smoky flavour, and irresistible aroma for restaurant-style crispiness at home.","fullDescription":"Get the perfect restaurant-style crispiness and smoky flavour with our Chicken 65 / Tandoori Masala. This fiery, tangy, and aromatic spice mix is crafted for Chicken 65, tandoori grills, BBQ, and tikka dishes. It delivers bold colour, punchy taste, and irresistible aroma in every serving.","categories":["Masalas"],"categoryLabel":"Masalas","tags":[],"tint":"#EA8F33","images":[{"url":"/assets/img/products/n-10rspngcover-11.webp"}],"attributes":[{"name":"Size","values":["Sachet"]}],"variants":[{"options":{"Size":"Sachet"},"sku":"NW-CTM-SACHET","price":9,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-10rspngcover-11.webp"}}]}'::jsonb, now() - interval '24 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('red-spicy-chilli-powder', 'red-spicy-chilli-powder', true, 'Powders', true, '{"name":"Red & Spicy Chilli Powder","productType":"variant","brand":"NESSWA","shortDescription":"Add a fiery touch to your dishes with NESSWA Red & Spicy Chilly Powder. Made from carefully selected premium red chillies, it gives your food a vibrant color, irresistible aroma, and perfect spiciness — just like traditional homemade masalas.","fullDescription":"NESSWA Red & Spicy Chilly Powder is crafted to bring out the bold and authentic flavors of Indian cooking. Made from sun-dried, high-quality red chillies, this spice blend delivers an intense color, natural heat, and rich aroma that enhances any dish.\n\nPerfect for curries, marinades, chutneys, and everyday recipes, this powder ensures your food tastes as delicious as it looks. Every pack is hygienically processed and sealed to preserve its freshness and natural flavor.\n\n✅ Made from 100% Natural Red Chillies✅ No Artificial Colors or Preservatives✅ Rich Color and Aroma✅ Ideal for Everyday Cooking✅ Hygienically Packed for Freshness\n\nSpice up your meals with NESSWA and feel the ancient taste in every pinch.","categories":["Powders"],"categoryLabel":"Powders","tags":["Top Selling"],"tint":"#EA3352","images":[{"url":"/assets/img/products/n-500g-03.webp"}],"attributes":[{"name":"Size","values":["500g"]}],"variants":[{"options":{"Size":"500g"},"sku":"NW-RSCP-500G","price":249,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-500g-03.webp"}}]}'::jsonb, now() - interval '23 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('chettinadu-rasam-powder', 'chettinadu-rasam-powder', true, 'Powders', true, '{"name":"Chettinadu Rasam Powder","productType":"variant","brand":"NESSWA","shortDescription":"Experience the authentic taste of South India with NESSWA Chettinadu Rasam Powder. Made from premium-quality spices, this blend brings the traditional, tangy, and aromatic flavor of homemade rasam to your kitchen in minutes. Perfect for a comforting meal any day.","fullDescription":"NESSWA Chettinadu Rasam Powder captures the true essence of Tamil Nadu’s traditional cuisine. Crafted with a perfect mix of handpicked spices like coriander, cumin, pepper, red chilli, and garlic, it offers a balance of flavor, aroma, and warmth that enhances every meal.\n\nThis rasam powder delivers the authentic Chettinadu-style taste, known for its spicy, tangy, and aromatic character — ideal for pairing with rice or as a light, soothing soup.\n\n✅ 100% Natural Ingredients✅ No Artificial Flavors or Preservatives✅ Hygienically Packed to Retain Freshness✅ Suitable for Daily Use\n\nBring home the traditional goodness with NESSWA and feel the ancient taste in every sip.","categories":["Powders"],"categoryLabel":"Powders","tags":["Top Selling"],"tint":"#EA3352","images":[{"url":"/assets/img/products/n-500g-02.webp"}],"attributes":[{"name":"Size","values":["500g"]}],"variants":[{"options":{"Size":"500g"},"sku":"NW-CRP-500G","price":229,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-500g-02.webp"}}]}'::jsonb, now() - interval '22 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('kalyana-sambar-powder', 'kalyana-sambar-powder', true, 'Powders', false, '{"name":"Kalyana Sambar Powder","productType":"variant","brand":"NESSWA","shortDescription":"","fullDescription":"Recreate the rich, aromatic taste of Tamil Nadu kalyana veetu sambar right at home with our Kalyana Sambar Powder. Crafted using a time-honored recipe, this blend captures the authentic flavour served at South Indian weddings—thick, fragrant, and irresistibly delicious.\n\nMade from premium lentils and hand-roasted spices, this powder gives your sambar a deep color, perfect consistency, and a festive aroma that brings every meal alive.","categories":["Powders"],"categoryLabel":"Powders","tags":[],"tint":"#EA5233","images":[{"url":"/assets/img/products/n-500g-04.webp"}],"attributes":[{"name":"Size","values":["500g"]}],"variants":[{"options":{"Size":"500g"},"sku":"NW-KSP-500G","price":229,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-500g-04.webp"}}]}'::jsonb, now() - interval '21 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('ceylon-kuzhambu-chilli-powder', 'ceylon-kuzhambu-chilli-powder', true, 'Powders', false, '{"name":"Ceylon Kuzhambu Chilli Powder","productType":"variant","brand":"NESSWA","shortDescription":"A smooth, flavour-rich blend made from premium Ceylon chillies. Adds deep color, balanced heat, and a robust aroma to your kuzhambu, delivering a delicious, restaurant-style finish in every dish.","fullDescription":"Experience the deep, robust flavour of traditional South Indian kuzhambu with our Ceylon Kuzhambu Chilli Powder. Made using premium Ceylon chillies known for their rich color, medium heat, and smooth flavour, this blend brings a perfect balance of spice and aroma to your daily cooking.\n\nThe powder is finely ground and slow-roasted to enhance the natural oils of the chillies, giving your kuzhambu a restaurant-style finish with irresistible taste.","categories":["Powders"],"categoryLabel":"Powders","tags":[],"tint":"#EA8F33","images":[{"url":"/assets/img/products/n-500g-05.webp"}],"attributes":[{"name":"Size","values":["500g"]}],"variants":[{"options":{"Size":"500g"},"sku":"NW-CKCP-500G","price":249,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-500g-05.webp"}}]}'::jsonb, now() - interval '20 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('coriander-powder', 'coriander-powder', true, 'Powders', false, '{"name":"Coriander Powder","productType":"variant","brand":"NESSWA","shortDescription":"","fullDescription":"","categories":["Powders"],"categoryLabel":"Powders","tags":[],"tint":"#EACC33","images":[{"url":"/assets/img/products/n-500g-09.webp"}],"attributes":[{"name":"Size","values":["500g","50g"]}],"variants":[{"options":{"Size":"500g"},"sku":"NW-CP-500G","price":179,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-500g-09.webp"}},{"options":{"Size":"50g"},"sku":"NW-CP-50G","price":25,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-04.webp"}}]}'::jsonb, now() - interval '19 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('chilli-powder', 'chilli-powder', true, 'Powders', false, '{"name":"Chilli Powder","productType":"variant","brand":"NESSWA","shortDescription":"A vibrant, flavour-packed chilli blend made from premium sun-dried red chillies. Adds natural heat, rich aroma, and brilliant color to everyday and festive dishes—pure, fresh, and full of spice.","fullDescription":"Bring bold flavour and vibrant color to your cooking with our premium Chilli Powder. Made from carefully selected, sun-dried red chillies, this powder delivers natural heat, rich aroma, and brilliant redness—making every dish taste better and look more appetizing.\n\nWhether it’s daily meals or festive cooking, our chilli powder adds the perfect kick without compromising purity or quality.","categories":["Powders"],"categoryLabel":"Powders","tags":[],"tint":"#EA3352","images":[{"url":"/assets/img/products/n-pngcover-03.webp"}],"attributes":[{"name":"Size","values":["50g"]}],"variants":[{"options":{"Size":"50g"},"sku":"NW-CP-50G","price":35,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-03.webp"}}]}'::jsonb, now() - interval '18 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('idli-chilli-powder', 'idli-chilli-powder', true, 'Powders', false, '{"name":"Idli Chilli Powder","productType":"variant","brand":"NESSWA","shortDescription":"A flavourful South Indian blend made from roasted lentils, red chillies, sesame, garlic, and spices. Offers a nutty, spicy taste and rich aroma—perfect with idli, dosa, and hot ghee or gingelly oil.","fullDescription":"Enjoy the authentic taste of South Indian homes with our Idli Chilli Powder, also known as Idli Podi or Gun Powder. Made from premium lentils, red chillies, sesame seeds, garlic, and aromatic spices, this powder delivers a nutty, spicy, and flavorful combination that transforms simple idlis and dosas into a delicious meal.\n\nFreshly roasted and ground, it gives a rich aroma and coarse texture that blends perfectly with hot ghee or gingelly oil.","categories":["Powders"],"categoryLabel":"Powders","tags":[],"tint":"#33CCEA","images":[{"url":"/assets/img/products/n-pngcover-08.webp"}],"attributes":[{"name":"Size","values":["50g","Sachet"]}],"variants":[{"options":{"Size":"50g"},"sku":"NW-ICP-50G","price":40,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-08.webp"}},{"options":{"Size":"Sachet"},"sku":"NW-ICP-SACHET","price":9,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-10rspngcover-06.webp"}}]}'::jsonb, now() - interval '17 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('kulambu-chilli-powder', 'kulambu-chilli-powder', true, 'Powders', false, '{"name":"Kulambu Chilli Powder","productType":"variant","brand":"NESSWA","shortDescription":"A perfectly balanced spice blend crafted for traditional Tamil-style kulambu. Adds rich colour, balanced heat, and authentic homemade flavour to both veg and non-veg gravies—deep, aromatic, and delicious.","fullDescription":"Make every South Indian gravy burst with flavour using our Kulambu Chilli Powder. Specially crafted for traditional Tamil-style kulambu, this powder delivers the ideal balance of spice, colour, aroma, and thickness—giving your dishes that authentic homemade taste.\n\nMade from premium red chillies and a blend of handpicked spices, it enhances both vegetarian and non-vegetarian gravies with a deep, natural flavour.","categories":["Powders"],"categoryLabel":"Powders","tags":[],"tint":"#33EA8F","images":[{"url":"/assets/img/products/n-pngcover-09.webp"}],"attributes":[{"name":"Size","values":["50g"]}],"variants":[{"options":{"Size":"50g"},"sku":"NW-KCP-50G","price":35,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-09.webp"}}]}'::jsonb, now() - interval '16 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('pepper-powder', 'pepper-powder', true, 'Powders', false, '{"name":"Pepper Powder","productType":"variant","brand":"NESSWA","shortDescription":"A bold, aromatic spice made from freshly ground premium black peppercorns. Adds sharp heat, earthy flavour, and a refreshing kick to curries, soups, and everyday dishes—pure, strong, and naturally flavourful.","fullDescription":"Add a burst of sharp, earthy flavour to your dishes with our premium Pepper Powder, made from high-quality black peppercorns. Freshly ground to preserve its natural oils, this powder delivers a strong aroma, spicy heat, and authentic taste—perfect for enhancing everyday cooking.\n\nA must-have spice for every kitchen, it elevates everything from curries to soups with its bold and refreshing kick.","categories":["Powders"],"categoryLabel":"Powders","tags":[],"tint":"#5233EA","images":[{"url":"/assets/img/products/n-pngcover-11.webp"}],"attributes":[{"name":"Size","values":["50g","Sachet"]}],"variants":[{"options":{"Size":"50g"},"sku":"NW-PP-50G","price":79,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-11.webp"}},{"options":{"Size":"Sachet"},"sku":"NW-PP-SACHET","price":13,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-10rspngcover-04.webp"}}]}'::jsonb, now() - interval '15 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('rasam-powder', 'rasam-powder', true, 'Powders', false, '{"name":"Rasam Powder","productType":"variant","brand":"NESSWA","shortDescription":"A perfectly balanced South Indian spice blend that brings tangy, spicy, and aromatic flavour to your rasam. Made from freshly roasted ingredients, it adds rich aroma, natural colour, and comforting homemade taste to every meal.","fullDescription":"Bring home the traditional flavour of South Indian kitchens with our Rasam Powder, a perfectly balanced blend of spices crafted to deliver the classic tangy, spicy, and aromatic rasam your family will love. Made from freshly roasted ingredients, this powder gives your rasam a rich aroma, natural colour, and homely taste every time.\n\nJust a spoonful is enough to transform your meal with warmth and flavour.","categories":["Powders"],"categoryLabel":"Powders","tags":[],"tint":"#CC33EA","images":[{"url":"/assets/img/products/n-pngcover-12.webp"}],"attributes":[{"name":"Size","values":["50g","Sachet"]}],"variants":[{"options":{"Size":"50g"},"sku":"NW-RP-50G","price":35,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-12.webp"}},{"options":{"Size":"Sachet"},"sku":"NW-RP-SACHET","price":9,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-10rspngcover-03.webp"}}]}'::jsonb, now() - interval '14 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('sambar-powder', 'sambar-powder', true, 'Powders', false, '{"name":"Sambar Powder","productType":"variant","brand":"NESSWA","shortDescription":"A traditional South Indian blend of roasted lentils, spices, and sun-dried red chillies. Adds rich aroma, natural colour, and perfectly balanced flavour to your sambar—delicious, thick, and homestyle every time.","fullDescription":"Enjoy the comforting, traditional taste of home-style sambar with our premium Sambar Powder. Made using a perfect blend of roasted lentils, aromatic spices, and sun-dried red chillies, this powder brings out the true South Indian flavour that pairs beautifully with idli, dosa, rice, and all your favourite tiffin dishes.\n\nWith its rich aroma, natural colour, and balanced taste, this sambar powder ensures your sambar turns out delicious, thick, and flavourful every time.","categories":["Powders"],"categoryLabel":"Powders","tags":[],"tint":"#EA5233","images":[{"url":"/assets/img/products/n-pngcover-13.webp"}],"attributes":[{"name":"Size","values":["50g","Sachet"]}],"variants":[{"options":{"Size":"50g"},"sku":"NW-SP-50G","price":35,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-13.webp"}},{"options":{"Size":"Sachet"},"sku":"NW-SP-SACHET","price":9,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-10rspngcover-02.webp"}}]}'::jsonb, now() - interval '13 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('turmeric-powder', 'turmeric-powder', true, 'Powders', false, '{"name":"Turmeric Powder","productType":"variant","brand":"NESSWA","shortDescription":"A 100% pure, finely ground blend made from premium sun-dried turmeric roots. Adds vibrant color, earthy aroma, and natural curcumin goodness to your everyday cooking—pure, fresh, and traditionally wholesome.","fullDescription":"Bring home the goodness of 100% pure Turmeric Powder, made from high-quality, sun-dried turmeric roots. Known for its vibrant golden colour and earthy aroma, this powder enhances the flavour, colour, and health benefits of your everyday cooking.\n\nFinely ground and hygienically processed, it retains its natural curcumin content—giving you rich colour, authentic taste, and traditional purity in every spoon.","categories":["Powders"],"categoryLabel":"Powders","tags":[],"tint":"#EACC33","images":[{"url":"/assets/img/products/n-pngcover-14.webp"}],"attributes":[{"name":"Size","values":["50g"]}],"variants":[{"options":{"Size":"50g"},"sku":"NW-TP-50G","price":29,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-pngcover-14.webp"}}]}'::jsonb, now() - interval '12 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('yalpanam-curry-powder', 'yalpanam-curry-powder', true, 'Powders', false, '{"name":"Yalpanam Curry Powder","productType":"variant","brand":"NESSWA","shortDescription":"A bold, aromatic Sri Lankan-style blend made from expertly roasted spices. Adds deep colour, rich aroma, and the signature fiery flavour of authentic Jaffna curries—perfect for both veg and non-veg dishes.","fullDescription":"Experience the bold, aromatic taste of traditional Sri Lankan Jaffna cuisine with our Yalpanam Curry Powder. Crafted using a unique blend of roasted spices, this powder delivers the deep colour, rich aroma, and fiery flavour that Yalpanam-style curries are famous for.\n\nMade from premium ingredients and roasted to perfection, it adds an irresistible touch to both vegetarian and non-vegetarian dishes.","categories":["Powders"],"categoryLabel":"Powders","tags":[],"tint":"#EA8F33","images":[{"url":"/assets/img/products/n-500g-08.webp"}],"attributes":[{"name":"Size","values":["50g","Sachet"]}],"variants":[{"options":{"Size":"50g"},"sku":"NW-YCP-50G","price":45,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-500g-08.webp"}},{"options":{"Size":"Sachet"},"sku":"NW-YCP-SACHET","price":9,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-10rspngcover-01.webp"}}]}'::jsonb, now() - interval '11 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('asafoetida-powder', 'asafoetida-powder', true, 'Powders', false, '{"name":"Asafoetida Powder","productType":"variant","brand":"NESSWA","shortDescription":"A strong, aromatic hing blend that enhances flavour and aids digestion. Just a pinch adds deep, earthy fragrance and authentic taste to traditional Indian dishes—pure, potent, and essential in every kitchen.","fullDescription":"Bring home the rich aroma and digestive goodness of premium Asafoetida Powder (Hing). Known for its strong, earthy fragrance and flavour-enhancing properties, our hing powder elevates every dish with a traditional touch that’s essential in Indian cooking.\n\nJust a pinch is enough to give your recipes a deep, authentic taste while aiding digestion naturally.","categories":["Powders"],"categoryLabel":"Powders","tags":[],"tint":"#5233EA","images":[{"url":"/assets/img/products/n-spices2-01.webp"}],"attributes":[{"name":"Size","values":["Bottle"]}],"variants":[{"options":{"Size":"Bottle"},"sku":"NW-AP-BOTTLE","price":89,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-spices2-01.webp"}}]}'::jsonb, now() - interval '10 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('dhanushkodi-fish-gravy', 'dhanushkodi-fish-gravy', true, 'Ghee & Gravy', false, '{"name":"Dhanushkodi Fish Gravy","productType":"variant","brand":"NESSWA","shortDescription":"A coastal Tamil Nadu-style spice blend made from sun-dried chillies and aromatic spices. Adds bold flavour, tang, and rich aroma—perfect for meen kuzhambu and all types of fish curries with rice.","fullDescription":"Bring home the authentic coastal flavour of Tamil Nadu with our Dhanushkodi Fish Gravy Mix. Inspired by the traditional recipes of the Dhanushkodi seaside, this blend is crafted using sun-dried chillies, freshly ground spices, and a signature tang that gives fish curry its bold coastal punch.\n\nThe masala creates a beautifully rich, spicy, and aromatic gravy that pairs perfectly with rice. It balances heat, tanginess, and depth—ideal for all types of fish curry, including meen kuzhambu and coastal-style gravies.","categories":["Ghee & Gravy"],"categoryLabel":"Ghee & Gravy","tags":[],"tint":"#EA338F","images":[{"url":"/assets/img/products/n-500g-07.webp"}],"attributes":[{"name":"Size","values":["500g"]}],"variants":[{"options":{"Size":"500g"},"sku":"NW-DFG-500G","price":249,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-500g-07.webp"}}]}'::jsonb, now() - interval '9 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('ghee', 'ghee', true, 'Ghee & Gravy', false, '{"name":"Ghee","productType":"variant","brand":"NESSWA","shortDescription":"Premium, slow-boiled ghee made from high-quality butter. Rich, golden, and aromatic—perfect for cooking, sweets, and everyday meals, bringing authentic traditional flavour to your kitchen.","fullDescription":"Enjoy the pure, rich, and traditional taste of homemade ghee with our Premium Ghee. Made from high-quality butter using a slow-boiled method, this ghee has a deep golden colour, grainy texture, and irresistible aroma — perfect for cooking, sweets, and daily meals.\n\nIt enhances flavour, supports digestion, and brings the authentic taste of traditional Indian households to your kitchen.","categories":["Ghee & Gravy"],"categoryLabel":"Ghee & Gravy","tags":[],"tint":"#EACC33","images":[{"url":"/assets/img/products/n-bottle-04.webp"}],"attributes":[{"name":"Size","values":["Bottle"]}],"variants":[{"options":{"Size":"Bottle"},"sku":"NW-G-BOTTLE","price":349,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-bottle-04.webp"}}]}'::jsonb, now() - interval '8 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('garlic-pickle', 'garlic-pickle', true, 'Pickles', false, '{"name":"Garlic Pickle","productType":"variant","brand":"NESSWA","shortDescription":"A bold and fiery South Indian-style pickle made from whole garlic cloves, aromatic spices, and tangy masala. Bursting with spicy, tangy, and slightly sweet flavours, it perfectly complements rice, chapati, biryani, and more.","fullDescription":"Experience the bold, fiery, and irresistible flavour of traditional South Indian pickling with our Garlic Pickle. Made using whole, freshly peeled garlic cloves slow-cooked in a blend of aromatic spices, cold-pressed oils, and tangy masala, this pickle brings a perfect balance of heat, sourness, and mouthwatering aroma.\n\nEvery spoonful bursts with robust flavour — a delicious mix of spicy, tangy, and slightly sweet notes that perfectly complement curd rice, sambar rice, chapati, biryani, and more. Crafted using age-old recipes, this pickle promises both taste and authenticity in every bite.","categories":["Pickles"],"categoryLabel":"Pickles","tags":[],"tint":"#EA5233","images":[{"url":"/assets/img/products/n-bottle-01.webp"}],"attributes":[{"name":"Size","values":["Bottle"]}],"variants":[{"options":{"Size":"Bottle"},"sku":"NW-GP-BOTTLE","price":149,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-bottle-01.webp"}}]}'::jsonb, now() - interval '7 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('lime-pickle', 'lime-pickle', true, 'Pickles', false, '{"name":"Lime Pickle","productType":"variant","brand":"NESSWA","shortDescription":"A tangy, spicy South Indian-style pickle made from handpicked, sun-cured lemons and aromatic spices. Bursting with bold flavour, it perfectly complements rice, chapati, biryani, and everyday meals.","fullDescription":"Enjoy the perfect blend of tangy, spicy, and traditional flavours with our Lime Pickle. Made from handpicked, sun-cured lemons and a signature mix of aromatic spices, this pickle captures the authentic taste of homemade South Indian oorugai. Each piece is soaked in flavourful masala and cold-pressed oil, ensuring a burst of tang and heat in every bite.\n\nThe natural sourness of lime, combined with the richness of roasted spices, gives this pickle its bold and refreshing taste. It pairs beautifully with curd rice, sambar rice, chapati, paratha, biryani, and even simple meals—instantly elevating the flavour.","categories":["Pickles"],"categoryLabel":"Pickles","tags":[],"tint":"#EACC33","images":[{"url":"/assets/img/products/n-bottle-02.webp"}],"attributes":[{"name":"Size","values":["Bottle"]}],"variants":[{"options":{"Size":"Bottle"},"sku":"NW-LP-BOTTLE","price":129,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-bottle-02.webp"}}]}'::jsonb, now() - interval '6 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('mango-pickle', 'mango-pickle', true, 'Pickles', false, '{"name":"Mango Pickle","productType":"variant","brand":"NESSWA","shortDescription":"A tangy and spicy South Indian-style pickle made from handpicked raw mangoes and aromatic masalas. Bursting with bold flavour, sourness, and heat—perfect with rice, chapati, biryani, and everyday meals.","fullDescription":"Relish the bold, tangy, and mouthwatering taste of authentic homemade pickle with our Mango Pickle. Made using handpicked raw mangoes cut into perfect pieces, this pickle is blended with a signature mix of spicy, aromatic masalas and slow-cooked in cold-pressed oil to lock in freshness and flavour.\n\nEvery bite delivers the perfect balance of sourness, heat, and traditional spice — just like the classic pickle prepared in South Indian households. The rich masala, combined with the natural zest of raw mangoes, makes it a perfect companion for curd rice, sambar rice, chapati, paratha, biryani, and everyday meals.","categories":["Pickles"],"categoryLabel":"Pickles","tags":[],"tint":"#EA5233","images":[{"url":"/assets/img/products/n-bottle-03.webp"}],"attributes":[{"name":"Size","values":["Bottle"]}],"variants":[{"options":{"Size":"Bottle"},"sku":"NW-MP-BOTTLE","price":129,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-bottle-03.webp"}}]}'::jsonb, now() - interval '5 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('filter-coffee', 'filter-coffee', true, 'Tea & Coffee', false, '{"name":"Filter Coffee","productType":"variant","brand":"NESSWA","shortDescription":"A premium blend of coffee beans and chicory delivering strong aroma, rich froth, and authentic South Indian flavour—perfect for a traditional, refreshing cup of filter coffee.","fullDescription":"Experience the true essence of South Indian tradition with our Filter Coffee Powder. Perfectly blended with premium coffee beans and just the right touch of chicory, this mix gives a strong aroma, rich froth, and deep flavour — just like the classic filter coffee enjoyed in Tamil households.","categories":["Tea & Coffee"],"categoryLabel":"Tea & Coffee","tags":[],"tint":"#EA8F33","images":[{"url":"/assets/img/products/n-standy-02.webp"}],"attributes":[{"name":"Size","values":["Pack"]}],"variants":[{"options":{"Size":"Pack"},"sku":"NW-FC-PACK","price":199,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-standy-02.webp"}}]}'::jsonb, now() - interval '4 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('instant-coffee', 'instant-coffee', true, 'Tea & Coffee', false, '{"name":"Instant Coffee","productType":"variant","brand":"NESSWA","shortDescription":"Made from high-quality roasted beans, it dissolves instantly to deliver strong aroma and smooth, café-style flavour—perfect for quick, convenient coffee anytime.","fullDescription":"Enjoy quick and delicious café-style coffee anytime with our Instant Coffee. Made from high-quality roasted beans, this coffee dissolves instantly to deliver a strong aroma and smooth flavour, making it perfect for busy mornings or travel.","categories":["Tea & Coffee"],"categoryLabel":"Tea & Coffee","tags":[],"tint":"#EACC33","images":[{"url":"/assets/img/products/n-standy-03.webp"}],"attributes":[{"name":"Size","values":["Pack"]}],"variants":[{"options":{"Size":"Pack"},"sku":"NW-IC-PACK","price":199,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-standy-03.webp"}}]}'::jsonb, now() - interval '3 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('masala-tea', 'masala-tea', true, 'Tea & Coffee', false, '{"name":"Masala Tea","productType":"variant","brand":"NESSWA","shortDescription":"A flavorful blend of premium tea leaves and aromatic spices like ginger, cardamom, cinnamon, and cloves. Delivers warm, comforting, and energizing cups—perfect for mornings or relaxing evenings.","fullDescription":"Warm your senses with our Masala Tea, a rich blend of premium tea leaves and aromatic Indian spices like ginger, cardamom, cinnamon, and cloves. Each cup is full of warmth, flavour, and traditional comfort — perfect for energizing mornings or relaxing evenings.","categories":["Tea & Coffee"],"categoryLabel":"Tea & Coffee","tags":[],"tint":"#EA5233","images":[{"url":"/assets/img/products/n-standy-04.webp"}],"attributes":[{"name":"Size","values":["Pack"]}],"variants":[{"options":{"Size":"Pack"},"sku":"NW-MT-PACK","price":179,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-standy-04.webp"}}]}'::jsonb, now() - interval '2 minutes') on conflict (id) do nothing;
insert into public.products (id, slug, active, category, best_seller, data, created_at) values ('green-tea', 'green-tea', true, 'Tea & Coffee', false, '{"name":"Green Tea","productType":"variant","brand":"NESSWA","shortDescription":"Premium handpicked tea leaves offering a smooth, soothing flavour. Rich in natural antioxidants, it supports energy, metabolism, and wellness—perfect as a daily healthy beverage.","fullDescription":"Refresh your day with our Premium Green Tea, crafted from handpicked, tender tea leaves. Every cup delivers a smooth, soothing flavour packed with natural antioxidants that promote energy, metabolism, and overall wellness.\n\nIts mild aroma and light taste make it a perfect daily health drink.","categories":["Tea & Coffee"],"categoryLabel":"Tea & Coffee","tags":[],"tint":"#CCEA33","images":[{"url":"/assets/img/products/n-standy-01.webp"}],"attributes":[{"name":"Size","values":["Pack"]}],"variants":[{"options":{"Size":"Pack"},"sku":"NW-GT-PACK","price":179,"sellingPrice":null,"stock":100,"show":true,"image":{"url":"/assets/img/products/n-standy-01.webp"}}]}'::jsonb, now() - interval '1 minutes') on conflict (id) do nothing;
