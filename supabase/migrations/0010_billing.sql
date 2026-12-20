-- 0010 (was 0006): billing (provider-neutral events + checkout intents) and the parent portal read scope.
-- Money stays integer piasters everywhere. No float, no currency string, no provider call from the browser.

-- =====================================================================
-- 1. Billing settings: the provider HMAC secret lives only in the database.
--    No policy and no grant, so the client can never read it. Only the
--    security-definer functions below can.
-- =====================================================================
create table if not exists public.billing_settings (
  key        text primary key,
  value      text not null,
  updated_at timestamptz not null default now()
);
alter table public.billing_settings enable row level security;
revoke all on public.billing_settings from anon, authenticated;

create or replace function public.billing_set_secret(p_provider text, p_secret text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if p_provider is null or p_provider = '' then
    raise exception 'invalid_request' using errcode = 'P0001';
  end if;
  if p_secret is null or length(p_secret) < 8 then
    raise exception 'weak_secret' using errcode = 'P0001';
  end if;
  insert into public.billing_settings(key, value) values ('hmac:' || p_provider, p_secret)
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
grant execute on function public.billing_set_secret(text, text) to authenticated;

-- =====================================================================
-- 2. Checkout intents. A checkout is created from the live balance of one
--    invoice, never from an amount the browser sends.
-- =====================================================================
create table if not exists public.checkout_sessions (
  id               uuid primary key default gen_random_uuid(),
  academy_id       uuid not null references public.academies(id) on delete cascade,
  invoice_id       uuid not null references public.invoices(id) on delete cascade,
  amount_piasters  integer not null check (amount_piasters > 0),
  provider         text not null default 'stub' check (provider in ('stub','paymob')),
  status           text not null default 'pending' check (status in ('pending','paid','expired','cancelled','failed')),
  provider_order_id text,
  created_by       uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null default now() + interval '2 hours',
  paid_at          timestamptz
);
create index if not exists ix_checkout_invoice on public.checkout_sessions(invoice_id);
create index if not exists ix_checkout_provider_order on public.checkout_sessions(provider, provider_order_id);
alter table public.checkout_sessions enable row level security;

drop policy if exists cs_select on public.checkout_sessions;
create policy cs_select on public.checkout_sessions for select to authenticated
  using (
    public.has_role(academy_id, array['owner','accountant'])
    or exists (select 1 from public.invoices i where i.id = invoice_id and public.guards_player(i.player_id))
  );

drop policy if exists cs_insert on public.checkout_sessions;
create policy cs_insert on public.checkout_sessions for insert to authenticated
  with check (
    public.has_role(academy_id, array['owner','accountant'])
    or exists (select 1 from public.invoices i
               where i.id = invoice_id and i.academy_id = checkout_sessions.academy_id
                 and public.guards_player(i.player_id))
  );

grant select, insert on public.checkout_sessions to authenticated;

-- =====================================================================
-- 3. Provider-neutral billing events, keyed by the provider's own event id.
--    The unique key is what makes a repeated delivery harmless.
-- =====================================================================
create table if not exists public.billing_events (
  id                      uuid primary key default gen_random_uuid(),
  academy_id              uuid references public.academies(id) on delete set null,
  provider                text not null,
  provider_event_id       text not null,
  type                    text not null default '',
  status                  text not null default 'received'
                          check (status in ('received','applied','duplicate','unmatched','amount_mismatch','rejected','ignored')),
  amount_piasters         integer check (amount_piasters is null or amount_piasters >= 0),
  checkout_id             uuid references public.checkout_sessions(id) on delete set null,
  provider_transaction_id text,
  note                    text not null default '',
  payload                 jsonb not null default '{}'::jsonb,
  received_at             timestamptz not null default now(),
  unique (provider, provider_event_id)
);
create index if not exists ix_events_academy on public.billing_events(academy_id, received_at desc);
alter table public.billing_events enable row level security;

drop policy if exists be_select on public.billing_events;
create policy be_select on public.billing_events for select to authenticated
  using (academy_id is not null and public.has_role(academy_id, array['owner','accountant']));
grant select on public.billing_events to authenticated;

-- a payment produced by a provider event carries that event id, so the same
-- event can never produce a second payment even if the event row were lost
alter table public.payments add column if not exists provider_event_id text;
create unique index if not exists ux_payments_provider_event
  on public.payments(provider_event_id) where provider_event_id is not null;

-- =====================================================================
-- 4. Paymob adapter, test flow only.
--    Canonical string order is the documented one for the Transaction
--    Processed (POST) callback: amount_cents, created_at, currency,
--    error_occured, has_parent_transaction, obj.id, integration_id,
--    is_3d_secure, is_auth, is_capture, is_refunded, is_standalone_payment,
--    is_voided, order.id, owner, pending, source_data.pan,
--    source_data.sub_type, source_data.type, success.
--    Missing values concatenate as empty string; booleans as true/false.
-- =====================================================================
create or replace function public.billing_paymob_canonical(p_obj jsonb) returns text
language sql immutable as $$
  select coalesce(p_obj->>'amount_cents','')
      || coalesce(p_obj->>'created_at','')
      || coalesce(p_obj->>'currency','')
      || coalesce(p_obj->>'error_occured','')
      || coalesce(p_obj->>'has_parent_transaction','')
      || coalesce(p_obj->>'id','')
      || coalesce(p_obj->>'integration_id','')
      || coalesce(p_obj->>'is_3d_secure','')
      || coalesce(p_obj->>'is_auth','')
      || coalesce(p_obj->>'is_capture','')
      || coalesce(p_obj->>'is_refunded','')
      || coalesce(p_obj->>'is_standalone_payment','')
      || coalesce(p_obj->>'is_voided','')
      || coalesce(p_obj->'order'->>'id','')
      || coalesce(p_obj->>'owner','')
      || coalesce(p_obj->>'pending','')
      || coalesce(p_obj->'source_data'->>'pan','')
      || coalesce(p_obj->'source_data'->>'sub_type','')
      || coalesce(p_obj->'source_data'->>'type','')
      || coalesce(p_obj->>'success','');
$$;

-- Ingest one provider event. Callable without a user JWT (webhooks carry none),
-- and safe to expose because the signature is checked here, against a secret
-- that never leaves this database.
create or replace function public.billing_ingest_event(p_provider text, p_payload jsonb, p_hmac text)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  secret       text;
  canonical    text;
  expected     text;
  obj          jsonb;
  v_event_id   text;
  v_type       text;
  v_amount     integer;
  v_txn        text;
  v_checkout   uuid;
  v_order_ref  text;
  v_ev_id      uuid;
  v_session    public.checkout_sessions;
begin
  if p_provider is null or p_provider = '' or p_payload is null then
    raise exception 'invalid_request' using errcode = 'P0001';
  end if;
  if p_provider not in ('paymob') then
    raise exception 'unknown_provider' using errcode = 'P0001';
  end if;

  select value into secret from public.billing_settings where key = 'hmac:' || p_provider;
  if secret is null then
    raise exception 'billing_not_configured' using errcode = 'P0001';
  end if;

  obj := coalesce(p_payload->'obj', p_payload);
  canonical := public.billing_paymob_canonical(obj);
  expected := encode(hmac(canonical, secret, 'sha512'), 'hex');
  if p_hmac is null or lower(btrim(p_hmac)) <> expected then
    raise exception 'invalid_signature' using errcode = 'P0001';
  end if;

  v_event_id := coalesce(p_payload->>'type', 'TRANSACTION') || ':' || coalesce(obj->>'id', '');
  v_txn      := obj->>'id';
  v_amount   := nullif(obj->>'amount_cents', '')::integer;
  v_type     := case
                  when coalesce((obj->>'pending')::boolean, false) then 'payment.pending'
                  when coalesce((obj->>'success')::boolean, false) then 'payment.succeeded'
                  else 'payment.failed'
                end;

  -- our own checkout id comes back as the merchant order reference; fall back
  -- to the provider order id stored when the checkout was created
  v_order_ref := coalesce(obj->'order'->>'merchant_order_id', '');
  if v_order_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_checkout := v_order_ref::uuid;
  else
    select id into v_checkout from public.checkout_sessions
     where provider = p_provider and provider_order_id = (obj->'order'->>'id')
     limit 1;
  end if;

  insert into public.billing_events(provider, provider_event_id, type, amount_piasters,
                                    checkout_id, provider_transaction_id, payload)
  values (p_provider, v_event_id, v_type, v_amount, v_checkout, v_txn, p_payload)
  on conflict (provider, provider_event_id) do nothing
  returning id into v_ev_id;

  if v_ev_id is null then
    return jsonb_build_object('status', 'duplicate', 'event', v_event_id);
  end if;

  if v_type <> 'payment.succeeded' then
    update public.billing_events set status = 'ignored', note = v_type where id = v_ev_id;
    return jsonb_build_object('status', 'ignored', 'event', v_event_id, 'type', v_type);
  end if;

  if v_checkout is null then
    update public.billing_events set status = 'unmatched', note = 'no checkout reference' where id = v_ev_id;
    return jsonb_build_object('status', 'unmatched', 'event', v_event_id);
  end if;

  select * into v_session from public.checkout_sessions where id = v_checkout;
  if v_session.id is null then
    update public.billing_events set status = 'unmatched', note = 'checkout not found' where id = v_ev_id;
    return jsonb_build_object('status', 'unmatched', 'event', v_event_id);
  end if;

  if v_session.status <> 'pending' then
    update public.billing_events set status = 'rejected', academy_id = v_session.academy_id,
           note = 'checkout is ' || v_session.status where id = v_ev_id;
    return jsonb_build_object('status', 'rejected', 'reason', 'checkout_not_pending', 'event', v_event_id);
  end if;

  if v_amount is null or v_amount <> v_session.amount_piasters then
    update public.billing_events set status = 'amount_mismatch', academy_id = v_session.academy_id,
           note = 'expected ' || v_session.amount_piasters::text where id = v_ev_id;
    return jsonb_build_object('status', 'amount_mismatch', 'event', v_event_id);
  end if;

  begin
    insert into public.payments(academy_id, invoice_id, date, amount_piasters, method, reference, provider_event_id)
    values (v_session.academy_id, v_session.invoice_id, current_date, v_amount, 'card',
            coalesce(v_txn, ''), v_ev_id);
  exception when others then
    update public.billing_events set status = 'rejected', academy_id = v_session.academy_id,
           note = sqlerrm where id = v_ev_id;
    return jsonb_build_object('status', 'rejected', 'reason', sqlerrm, 'event', v_event_id);
  end;

  update public.checkout_sessions set status = 'paid', paid_at = now() where id = v_session.id;
  update public.billing_events set status = 'applied', academy_id = v_session.academy_id where id = v_ev_id;

  return jsonb_build_object('status', 'applied', 'event', v_event_id,
                            'amount_piasters', v_amount, 'invoice_id', v_session.invoice_id);
end $$;

revoke all on function public.billing_ingest_event(text, jsonb, text) from public;
grant execute on function public.billing_ingest_event(text, jsonb, text) to anon, authenticated;
grant execute on function public.billing_paymob_canonical(jsonb) to authenticated;

-- =====================================================================
-- 5. Parent portal read scope.
--    A parent reads their own child's team, that team's sessions and parts,
--    and that team's games. Nothing else is opened: other children,
--    teammates, members, money of other families and the audit log stay shut.
-- =====================================================================
create or replace function public.guards_team(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.players p
    join public.player_guardians g on g.player_id = p.id
    where p.team_id = tid and g.user_id = auth.uid()
  );
$$;
grant execute on function public.guards_team(uuid) to authenticated;

drop policy if exists teams_select_parent on public.teams;
create policy teams_select_parent on public.teams for select to authenticated
  using (public.guards_team(id));

drop policy if exists sessions_select_parent on public.sessions;
create policy sessions_select_parent on public.sessions for select to authenticated
  using (public.guards_team(team_id));

drop policy if exists parts_select_parent on public.session_parts;
create policy parts_select_parent on public.session_parts for select to authenticated
  using (exists (select 1 from public.sessions s where s.id = session_id and public.guards_team(s.team_id)));

drop policy if exists games_select_parent on public.games;
create policy games_select_parent on public.games for select to authenticated
  using (public.guards_team(team_id));

-- the parent portal is read-only: a parent still has no write policy on any
-- of the tables above, and 0001 already gave parents no insert/update/delete.
