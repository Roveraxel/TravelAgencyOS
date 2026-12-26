-- TravelAgencyOS: agenții, echipă, circuite, clienți, anunțuri.
-- Tabelele sunt accesibile direct doar proprietarului. Liderul și contabilul primesc
-- datele prin workspace(), care scoate ce nu trebuie să vadă.

create schema if not exists private;
revoke all on schema private from public;

create table public.agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  -- Fără informare de confidențialitate, formularul public rămâne închis.
  privacy_url text not null default '' check (privacy_url = '' or privacy_url ~* '^https://[^\s"<>]+$'),
  created_at timestamptz not null default now()
);

create table public.members (
  agency_id uuid not null references public.agencies on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('owner', 'leader', 'accountant')),
  name text not null check (length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  primary key (agency_id, user_id)
);
create index on public.members (user_id);

create table public.trips (
  id uuid primary key,
  agency_id uuid not null references public.agencies on delete cascade,
  version int not null default 1,
  circuit_id uuid,
  title text not null check (length(trim(title)) between 1 and 160),
  destination text not null default '' check (length(destination) <= 200),
  start_date date,
  end_date date,
  cover_theme text not null default 'forest' check (cover_theme in ('forest', 'arctic', 'tropical')),
  min_pax int not null default 0 check (min_pax >= 0),
  max_pax int not null default 10 check (max_pax between 1 and 1000),
  cost_per_pax numeric(12,2) not null default 0 check (cost_per_pax >= 0),
  price_per_pax numeric(12,2) not null default 0 check (price_per_pax >= 0),
  fixed_cost numeric(12,2) not null default 0 check (fixed_cost >= 0),
  currency text not null default 'EUR' check (currency in ('EUR', 'RON', 'USD')),
  posting_status text not null default 'Draft' check (posting_status in ('Draft', 'Publicat', 'Locuri epuizate', 'Arhivat')),
  public_summary text not null default '' check (length(public_summary) <= 10000),
  images jsonb not null default '[]' check (jsonb_typeof(images) = 'array' and pg_column_size(images) < 100000),
  stays jsonb not null default '[]' check (jsonb_typeof(stays) = 'array'),
  created_at timestamptz not null default now(),
  check (end_date is null or start_date is not null and end_date >= start_date),
  check (min_pax <= max_pax),
  unique (id, agency_id)
);
create index on public.trips (agency_id);

create table public.ads (
  id uuid primary key,
  agency_id uuid not null references public.agencies on delete cascade,
  version int not null default 1,
  trip_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 160),
  channel text not null check (channel in ('Facebook', 'Instagram', 'Google', 'TikTok', 'Newsletter', 'Alt canal')),
  status text not null check (status in ('Ciornă', 'Activ', 'Oprit', 'Încheiat')),
  start_date date,
  end_date date,
  currency text not null check (currency in ('EUR', 'RON', 'USD')),
  budget numeric(12,2) not null default 0 check (budget >= 0),
  spent numeric(12,2) not null default 0 check (spent >= 0),
  text text not null default '' check (length(text) <= 10000),
  created_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date),
  foreign key (trip_id, agency_id) references public.trips (id, agency_id) on delete cascade,
  unique (id, trip_id)
);
create index on public.ads (agency_id);
create index on public.ads (trip_id, agency_id);

create table public.customers (
  id uuid primary key,
  agency_id uuid not null references public.agencies on delete cascade,
  version int not null default 1,
  name text not null check (length(trim(name)) between 1 and 80),
  channel text not null default '' check (length(channel) <= 40),
  phone text not null default '' check (length(phone) <= 30),
  email text not null default '' check (length(email) <= 160),
  note text not null default '' check (length(note) <= 2000),
  -- Când a confirmat clientul, în formularul public, că a citit informarea.
  privacy_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, agency_id)
);
create index on public.customers (agency_id);

create table public.applications (
  id uuid primary key,
  agency_id uuid not null references public.agencies on delete cascade,
  version int not null default 1,
  trip_id uuid not null,
  customer_id uuid not null,
  ad_id uuid,
  pax int not null default 1 check (pax between 1 and 50),
  budget_per_pax numeric(12,2) not null default 0 check (budget_per_pax >= 0),
  stage text not null check (stage in ('Aplicat', 'Calificat', 'Ofertă trimisă', 'Avans achitat', 'Confirmat', 'Listă de așteptare', 'Respins')),
  deposit_paid boolean not null default false,
  paid_in_full boolean not null default false,
  room_type text not null default 'Double' check (room_type in ('Double', 'Twin (Partajabil)', 'Single', 'Triple')),
  room_code text not null default 'Neasignat' check (length(room_code) <= 40),
  room_by_stay jsonb not null default '{}' check (jsonb_typeof(room_by_stay) = 'object'),
  qualification_status text not null default '' check (length(qualification_status) <= 60),
  qualification_reasons jsonb not null default '[]' check (jsonb_typeof(qualification_reasons) = 'array'),
  applied_at date not null default current_date,
  notes jsonb not null default '[]' check (jsonb_typeof(notes) = 'array'),
  created_at timestamptz not null default now(),
  -- Cheile compuse opresc legarea datelor a două agenții.
  foreign key (trip_id, agency_id) references public.trips (id, agency_id) on delete restrict,
  foreign key (customer_id, agency_id) references public.customers (id, agency_id) on delete cascade,
  foreign key (ad_id, trip_id) references public.ads (id, trip_id) on delete set null (ad_id)
);
create index on public.applications (agency_id);
create index on public.applications (trip_id, agency_id);
create index on public.applications (customer_id, agency_id);
create index on public.applications (ad_id, trip_id);

create table public.supplier_deadlines (
  id uuid primary key,
  agency_id uuid not null references public.agencies on delete cascade,
  version int not null default 1,
  trip_id uuid not null,
  supplier_name text not null check (length(trim(supplier_name)) between 1 and 300),
  kind text not null check (length(kind) <= 60),
  due_date date,
  amount numeric(12,2) not null default 0 check (amount >= 0),
  currency text not null default 'EUR' check (currency in ('EUR', 'RON', 'USD')),
  done boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (trip_id, agency_id) references public.trips (id, agency_id) on delete cascade
);
create index on public.supplier_deadlines (agency_id);
create index on public.supplier_deadlines (trip_id, agency_id);

create table public.tasks (
  id uuid primary key,
  agency_id uuid not null references public.agencies on delete cascade,
  version int not null default 1,
  trip_id uuid,
  title text not null check (length(trim(title)) between 1 and 300),
  due_date date,
  done boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (trip_id, agency_id) references public.trips (id, agency_id) on delete cascade
);
create index on public.tasks (agency_id);
create index on public.tasks (trip_id, agency_id);

-- Plecările fiecărui lider.
create table public.trip_leaders (
  agency_id uuid not null,
  trip_id uuid not null,
  user_id uuid not null,
  primary key (trip_id, user_id),
  foreign key (trip_id, agency_id) references public.trips (id, agency_id) on delete cascade,
  foreign key (agency_id, user_id) references public.members (agency_id, user_id) on delete cascade
);
create index on public.trip_leaders (agency_id, user_id);

-- Invitații cu un singur uz. Se păstrează doar amprenta codului.
-- Fără agency_id, invitația deschide o agenție nouă.
create table private.invites (
  code_hash bytea primary key,
  agency_id uuid references public.agencies on delete cascade,
  role text not null check (role in ('owner', 'leader', 'accountant')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  check (agency_id is not null or role = 'owner')
);
create index on private.invites (agency_id);

/* ---------- REGULI ---------- */

create function private.my_role(p_agency uuid) returns text
language sql stable security definer set search_path = '' as $$
  select role from public.members where agency_id = p_agency and user_id = (select auth.uid());
$$;

create function private.taken_pax(p_trip uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(pax), 0)::int from public.applications
  where trip_id = p_trip and stage in ('Avans achitat', 'Confirmat');
$$;

-- Blocarea rândului plecării pune modificările simultane la coadă.
create function private.check_capacity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_trip uuid; v_max int; v_taken int;
begin
  if tg_table_name = 'trips' then v_trip := new.id;
  elsif new.stage in ('Avans achitat', 'Confirmat') then v_trip := new.trip_id;
  else return null;
  end if;
  select max_pax into v_max from public.trips where id = v_trip for update;
  select coalesce(sum(pax), 0) into v_taken from public.applications
    where trip_id = v_trip and stage in ('Avans achitat', 'Confirmat');
  if v_taken > v_max then raise exception 'TRIP_FULL'; end if;
  return null;
end $$;
create constraint trigger capacity after insert or update of stage, pax, trip_id on public.applications
  deferrable initially deferred for each row execute function private.check_capacity();
create constraint trigger capacity after update of max_pax on public.trips
  deferrable initially deferred for each row execute function private.check_capacity();

/* ---------- ACCES ---------- */

alter table public.agencies enable row level security;
alter table public.members enable row level security;
alter table public.trips enable row level security;
alter table public.ads enable row level security;
alter table public.customers enable row level security;
alter table public.applications enable row level security;
alter table public.supplier_deadlines enable row level security;
alter table public.tasks enable row level security;
alter table public.trip_leaders enable row level security;
alter table private.invites enable row level security;

create policy owner_read on public.agencies for select to authenticated using (private.my_role(id) = 'owner');
create policy owner_edit on public.agencies for update to authenticated
  using (private.my_role(id) = 'owner') with check (private.my_role(id) = 'owner');
create policy owner_all on public.trips for all to authenticated
  using (private.my_role(agency_id) = 'owner') with check (private.my_role(agency_id) = 'owner');
create policy owner_all on public.ads for all to authenticated
  using (private.my_role(agency_id) = 'owner') with check (private.my_role(agency_id) = 'owner');
create policy owner_all on public.customers for all to authenticated
  using (private.my_role(agency_id) = 'owner') with check (private.my_role(agency_id) = 'owner');
create policy owner_all on public.applications for all to authenticated
  using (private.my_role(agency_id) = 'owner') with check (private.my_role(agency_id) = 'owner');
create policy owner_all on public.supplier_deadlines for all to authenticated
  using (private.my_role(agency_id) = 'owner') with check (private.my_role(agency_id) = 'owner');
create policy owner_all on public.tasks for all to authenticated
  using (private.my_role(agency_id) = 'owner') with check (private.my_role(agency_id) = 'owner');
create policy owner_all on public.trip_leaders for all to authenticated
  using (private.my_role(agency_id) = 'owner') with check (private.my_role(agency_id) = 'owner');
create policy owner_read on public.members for select to authenticated using (private.my_role(agency_id) = 'owner');
-- Proprietarul poate scoate pe oricine, mai puțin pe sine: agenția nu rămâne fără proprietar.
create policy owner_remove on public.members for delete to authenticated
  using (private.my_role(agency_id) = 'owner' and user_id <> (select auth.uid()));

revoke all on all tables in schema public from anon, authenticated;
grant select on public.agencies, public.members to authenticated;
grant update (name, privacy_url) on public.agencies to authenticated;
grant delete on public.members to authenticated;
grant select, insert, update, delete on public.trips, public.ads, public.customers, public.applications,
  public.supplier_deadlines, public.tasks, public.trip_leaders to authenticated;

/* ---------- CITIRE DUPĂ ROL ---------- */

create function public.my_agencies() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'slug', a.slug,
      'privacy_url', a.privacy_url, 'role', m.role, 'member_name', m.name) order by m.created_at), '[]')
  from public.members m join public.agencies a on a.id = m.agency_id
  where m.user_id = (select auth.uid());
$$;

create function public.workspace(p_agency uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r text := private.my_role(p_agency);
begin
  if r is null then raise exception 'NO_ACCESS'; end if;

  -- Liderul: plecările lui și cine merge. Fără bani, anunțuri, note sau cereri neconfirmate.
  if r = 'leader' then
    return (
      with t as (
        select x.* from public.trips x join public.trip_leaders l on l.trip_id = x.id
        where x.agency_id = p_agency and l.user_id = auth.uid()
      ), a as (
        select x.* from public.applications x join t on t.id = x.trip_id
        where x.stage in ('Avans achitat', 'Confirmat')
      )
      select jsonb_build_object('role', r,
        'trips', (select coalesce(jsonb_agg(to_jsonb(t) - array['cost_per_pax', 'fixed_cost', 'price_per_pax'] order by start_date), '[]') from t),
        'applications', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'version', version, 'trip_id', trip_id,
            'customer_id', customer_id, 'pax', pax, 'stage', stage, 'room_type', room_type, 'room_code', room_code,
            'room_by_stay', room_by_stay, 'applied_at', applied_at) order by created_at), '[]') from a),
        'customers', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'version', c.version, 'name', c.name, 'phone', c.phone)), '[]')
            from public.customers c where c.id in (select customer_id from a)),
        'ads', '[]'::jsonb, 'supplier_deadlines', '[]'::jsonb, 'tasks', '[]'::jsonb));
  end if;

  return jsonb_build_object('role', r,
    'trips', (select coalesce(jsonb_agg(to_jsonb(x) order by created_at), '[]') from public.trips x where agency_id = p_agency),
    -- Contabilul vede numele, plățile și costurile, fără contacte, observații sau note.
    'customers', (select coalesce(jsonb_agg(case when r = 'owner' then to_jsonb(x)
        else jsonb_build_object('id', id, 'version', version, 'name', name) end order by created_at desc), '[]')
        from public.customers x where agency_id = p_agency),
    'applications', (select coalesce(jsonb_agg(case when r = 'owner' then to_jsonb(x)
        else to_jsonb(x) - array['notes', 'qualification_reasons', 'room_by_stay'] end order by created_at desc), '[]')
        from public.applications x where agency_id = p_agency),
    'ads', (select coalesce(jsonb_agg(to_jsonb(x) order by created_at), '[]') from public.ads x where agency_id = p_agency),
    'supplier_deadlines', (select coalesce(jsonb_agg(to_jsonb(x) order by created_at desc), '[]') from public.supplier_deadlines x where agency_id = p_agency),
    'tasks', case when r = 'owner' then (select coalesce(jsonb_agg(to_jsonb(x) order by created_at desc), '[]') from public.tasks x where agency_id = p_agency) else '[]' end);
end $$;

/* ---------- SALVARE ---------- */

-- Toate modificările unui pas se salvează împreună sau deloc. Rulează cu drepturile
-- celui care salvează, deci regulile de acces de mai sus se aplică.
create function public.save_changes(p_agency uuid, p_changes jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_tables constant text[] := array['trips', 'ads', 'customers', 'applications', 'supplier_deadlines', 'tasks'];
  c jsonb; v_row jsonb; v_table text; v_cols text; v_set text; v_version int; v_out jsonb := '{}';
begin
  if jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) > 2000 then raise exception 'BAD_CHANGES'; end if;
  if exists (select 1 from jsonb_array_elements(p_changes) x where not coalesce(x->>'table' = any (v_tables), false)) then
    raise exception 'BAD_CHANGES';
  end if;

  -- Părinții se scriu înaintea copiilor.
  for c in select x from jsonb_array_elements(p_changes) x where x ? 'row' order by array_position(v_tables, x->>'table') loop
    v_table := c->>'table';
    v_row := (c->'row') - array['version', 'created_at', 'agency_id'] || jsonb_build_object('id', c->>'id', 'agency_id', p_agency);
    select string_agg(format('%I', a.attname), ', '), string_agg(format('%1$I = r.%1$I', a.attname), ', ') filter (where a.attname <> 'id')
      into v_cols, v_set
      from pg_catalog.pg_attribute a
      where a.attrelid = format('public.%I', v_table)::regclass and a.attnum > 0 and not a.attisdropped and v_row ? a.attname;
    if c->>'version' is null then
      execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1) returning version', v_table, v_cols)
        into v_version using v_row;
    else
      execute format('update public.%1$I t set %2$s, version = t.version + 1 from jsonb_populate_record(null::public.%1$I, $1) r
          where t.id = r.id and t.agency_id = $2 and t.version = $3 returning t.version', v_table, v_set)
        into v_version using v_row, p_agency, (c->>'version')::int;
      if v_version is null then raise exception 'CONFLICT'; end if;
    end if;
    v_out := v_out || jsonb_build_object(c->>'id', v_version);
  end loop;

  for c in select x from jsonb_array_elements(p_changes) x where not x ? 'row' order by array_position(v_tables, x->>'table') desc loop
    execute format('delete from public.%I where id = $1 and agency_id = $2', c->>'table') using (c->>'id')::uuid, p_agency;
  end loop;

  set constraints all immediate;
  return v_out;
end $$;

/* ---------- ECHIPĂ ---------- */

create function public.create_invite(p_agency uuid, p_role text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if private.my_role(p_agency) is distinct from 'owner' then raise exception 'NO_ACCESS'; end if;
  insert into private.invites (code_hash, agency_id, role) values (sha256(convert_to(v_code, 'UTF8')), p_agency, p_role);
  return v_code;
end $$;

create function public.invite_info(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('role', i.role, 'agency', a.name)
  from private.invites i left join public.agencies a on a.id = i.agency_id
  where i.code_hash = sha256(convert_to(p_code, 'UTF8')) and i.used_at is null and i.expires_at > now();
$$;

create function private.redeem(p_code text, p_user uuid, p_name text, p_agency_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare i private.invites; v_agency uuid; v_slug text;
begin
  -- Codul se consumă o singură dată, chiar dacă vin două cereri simultan.
  update private.invites set used_at = now()
    where code_hash = sha256(convert_to(p_code, 'UTF8')) and used_at is null and expires_at > now()
    returning * into i;
  if not found then raise exception 'INVITE_INVALID'; end if;
  v_agency := i.agency_id;
  if v_agency is null then
    v_slug := trim(both '-' from left(regexp_replace(translate(lower(p_agency_name), 'ăâîșțşţ', 'aaistst'), '[^a-z0-9]+', '-', 'g'), 40));
    if length(v_slug) < 3 or exists (select 1 from public.agencies where slug = v_slug) then
      v_slug := trim(both '-' from v_slug || '-' || left(gen_random_uuid()::text, 6));
    end if;
    insert into public.agencies (name, slug) values (trim(p_agency_name), v_slug) returning id into v_agency;
  end if;
  insert into public.members (agency_id, user_id, role, name) values (v_agency, p_user, i.role, trim(p_name));
  return v_agency;
end $$;

-- Pentru cineva care are deja cont.
create function public.join_agency(p_code text, p_name text, p_agency_name text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'NO_ACCESS'; end if;
  return private.redeem(p_code, auth.uid(), p_name, p_agency_name);
end $$;

-- Pentru funcția „join”, care tocmai a creat contul. Doar serverul o poate apela.
create function public.redeem_invite(p_code text, p_user uuid, p_name text, p_agency_name text) returns uuid
language sql security definer set search_path = '' as $$
  select private.redeem(p_code, p_user, p_name, p_agency_name);
$$;

/* ---------- PAGINI PUBLICE ---------- */

create function private.public_trip_json(t public.trips) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'title', t.title, 'destination', t.destination, 'start_date', t.start_date, 'end_date', t.end_date,
    'cover_theme', t.cover_theme, 'images', t.images, 'price_per_pax', t.price_per_pax, 'currency', t.currency,
    'public_summary', t.public_summary, 'posting_status', t.posting_status, 'max_pax', t.max_pax,
    'spots_remaining', greatest(0, t.max_pax - private.taken_pax(t.id)));
$$;

create function public.public_board(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('agency', jsonb_build_object('name', a.name, 'slug', a.slug, 'privacy_url', a.privacy_url),
    'trips', (select coalesce(jsonb_agg(private.public_trip_json(t) order by t.start_date), '[]') from public.trips t
      where t.agency_id = a.id and t.posting_status in ('Publicat', 'Locuri epuizate') and (t.start_date is null or t.start_date >= current_date)))
  from public.agencies a where a.slug = p_slug;
$$;

create function public.public_trip(p_trip uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('agency', jsonb_build_object('name', a.name, 'slug', a.slug, 'privacy_url', a.privacy_url),
    'trips', jsonb_build_array(private.public_trip_json(t)))
  from public.trips t join public.agencies a on a.id = t.agency_id
  where t.id = p_trip and t.posting_status in ('Publicat', 'Locuri epuizate') and (t.start_date is null or t.start_date >= current_date);
$$;

create function public.public_apply(p_trip uuid, p_ad uuid, p_name text, p_phone text, p_email text, p_pax int,
  p_budget numeric, p_room_type text, p_privacy boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.trips; a public.ads; v_cust uuid := gen_random_uuid(); v_taken int; v_status text; v_stage text; v_reasons jsonb;
  v_phone text := left(trim(coalesce(p_phone, '')), 30); v_email text := lower(left(trim(coalesce(p_email, '')), 160)); v_day text;
begin
  select x.* into t from public.trips x join public.agencies g on g.id = x.agency_id
    where x.id = p_trip and x.posting_status in ('Publicat', 'Locuri epuizate') and g.privacy_url <> ''
      and (x.start_date is null or x.start_date >= current_date) for update of x;
  if not found then raise exception 'NOT_OPEN'; end if;
  if p_privacy is distinct from true then raise exception 'PRIVACY_REQUIRED'; end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 80 or p_pax is null or p_pax not between 1 and 50
    or (length(regexp_replace(v_phone, '\D', '', 'g')) < 7 and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'BAD_INPUT';
  end if;
  -- Același om, aceeași plecare: cererea există deja.
  if exists (select 1 from public.applications p join public.customers c on c.id = p.customer_id
      where p.trip_id = t.id and p.stage <> 'Respins' and ((v_email <> '' and lower(c.email) = v_email)
        or (v_phone <> '' and regexp_replace(c.phone, '\D', '', 'g') = regexp_replace(v_phone, '\D', '', 'g')))) then
    return;
  end if;
  -- Frână pentru abuz: numele și adresa nu ajută un robot care trimite mii de cereri.
  if (select count(*) from public.applications where trip_id = t.id and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'TOO_MANY';
  end if;

  select * into a from public.ads where id = p_ad and trip_id = t.id;
  v_taken := private.taken_pax(t.id);
  v_reasons := case when v_taken + p_pax > t.max_pax
    then jsonb_build_array(format('Depășește locurile disponibile (%s/%s ocupate)', v_taken, t.max_pax)) else '[]' end;
  if coalesce(p_budget, 0) > 0 and p_budget < t.price_per_pax * 0.85 then
    v_status := 'Buget sub prag'; v_stage := 'Aplicat';
    v_reasons := v_reasons || jsonb_build_array(format('Buget (%s %s) sub prețul plecării (%s %s)', trim_scale(p_budget), t.currency, trim_scale(t.price_per_pax), t.currency));
  elsif v_taken + p_pax > t.max_pax then v_status := 'Necesită verificare'; v_stage := 'Listă de așteptare';
  else v_status := 'Calificat automat'; v_stage := 'Calificat';
    v_reasons := '["Buget și locuri compatibile cu circuitul"]';
  end if;

  v_day := extract(day from current_date)::int || ' ' || (array['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'])[extract(month from current_date)::int];
  insert into public.customers (id, agency_id, name, channel, phone, email, privacy_accepted_at)
    values (v_cust, t.agency_id, trim(p_name), coalesce(a.channel, 'Pagina publică'), v_phone, v_email, now());
  insert into public.applications (id, agency_id, trip_id, customer_id, ad_id, pax, budget_per_pax, stage, room_type, qualification_status, qualification_reasons, notes)
    values (gen_random_uuid(), t.agency_id, t.id, v_cust, a.id, p_pax, greatest(0, least(coalesce(p_budget, 0), 1000000)), v_stage,
      case when p_room_type in ('Double', 'Twin (Partajabil)', 'Single', 'Triple') then p_room_type else 'Double' end, v_status, v_reasons,
      jsonb_build_array(v_day || ' · Aplicat prin pagina publică' || coalesce(', din anunțul „' || a.name || '”', '')));
end $$;

/* ---------- CINE POATE APELA CE ---------- */

revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.my_role to authenticated;
grant execute on function public.my_agencies, public.workspace, public.save_changes, public.create_invite, public.join_agency to authenticated;
grant execute on function public.invite_info, public.public_board, public.public_trip, public.public_apply to anon, authenticated;
grant execute on function public.redeem_invite, public.invite_info to service_role;
