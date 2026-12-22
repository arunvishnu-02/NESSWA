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
