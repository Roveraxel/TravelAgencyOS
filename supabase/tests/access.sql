-- Drepturi pe roluri. Rulează într-o tranzacție anulată la final: nu lasă date în urmă.
begin;
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'a1@test.invalid'), ('00000000-0000-4000-8000-0000000000a2', 'a2@test.invalid'),
  ('00000000-0000-4000-8000-0000000000a3', 'a3@test.invalid'), ('00000000-0000-4000-8000-0000000000b1', 'b1@test.invalid');
insert into private.invites (code_hash, role) values (sha256('test-a'), 'owner'), (sha256('test-b'), 'owner');
insert into private.invites (code_hash, role, expires_at) values (sha256('test-old'), 'owner', now() - interval '1 day');
create function pg_temp.act(u text) returns void language sql as $$
  select set_config('request.jwt.claims', case when u = '' then '{}' else json_build_object('sub', '00000000-0000-4000-8000-0000000000' || u, 'role', 'authenticated')::text end, true);
$$;
create function pg_temp.fails(q text, want text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not like '%' || want || '%' then raise exception 'wrong error for [%]: %', q, sqlerrm; end if; return;
  end;
  raise exception 'should have failed: %', q;
end $$;
create temp table v (k text primary key, x text); grant all on v to authenticated, anon;

set local role authenticated;
select pg_temp.act('a1');
insert into v select 'A', public.join_agency('test-a', 'Ana', 'Agenția Țurcană');
select pg_temp.fails($$select public.join_agency('test-a', 'Iar', 'Alta')$$, 'INVITE_INVALID');
select pg_temp.fails($$select public.join_agency('test-old', 'Iar', 'Alta')$$, 'INVITE_INVALID');
do $$ begin assert (public.my_agencies()->0->>'slug') = 'agentia-turcana', 'slug'; end $$;
insert into v select 'acc', public.create_invite((select x::uuid from v where k = 'A'), 'accountant');
insert into v select 'lead', public.create_invite((select x::uuid from v where k = 'A'), 'leader');
do $$
declare ag uuid := (select x from v where k = 'A'); r jsonb;
begin
  r := public.save_changes(ag, '[
    {"table":"applications","id":"10000000-0000-4000-8000-000000000031","row":{"trip_id":"10000000-0000-4000-8000-000000000001","customer_id":"10000000-0000-4000-8000-000000000021","pax":3,"stage":"Confirmat","notes":["secret"]}},
    {"table":"applications","id":"10000000-0000-4000-8000-000000000032","row":{"trip_id":"10000000-0000-4000-8000-000000000001","customer_id":"10000000-0000-4000-8000-000000000022","pax":2,"stage":"Aplicat"}},
    {"table":"trips","id":"10000000-0000-4000-8000-000000000001","row":{"title":"T1","max_pax":4,"cost_per_pax":777,"price_per_pax":1000,"start_date":"2099-01-01","end_date":"2099-01-05","posting_status":"Publicat"}},
    {"table":"trips","id":"10000000-0000-4000-8000-000000000002","row":{"title":"T2","max_pax":4}},
    {"table":"customers","id":"10000000-0000-4000-8000-000000000021","row":{"name":"Client Unu","phone":"0700000001","note":"obs"}},
    {"table":"customers","id":"10000000-0000-4000-8000-000000000022","row":{"name":"Client Doi","phone":"0700000002"}}]');
  assert r->>'10000000-0000-4000-8000-000000000001' = '1', 'versions returned';
end $$;
-- suprarezervare, conflict, tot sau nimic
select pg_temp.fails(format($q$select public.save_changes(%L, '[{"table":"customers","id":"10000000-0000-4000-8000-000000000029","row":{"name":"Pierdut"}},{"table":"applications","id":"10000000-0000-4000-8000-000000000032","version":1,"row":{"stage":"Confirmat"}}]')$q$, (select x from v where k = 'A')), 'TRIP_FULL');
do $$ begin assert not exists (select 1 from public.customers where name = 'Pierdut'), 'all or nothing'; end $$;
select pg_temp.fails(format($q$select public.save_changes(%L, '[{"table":"trips","id":"10000000-0000-4000-8000-000000000001","version":1,"row":{"max_pax":2}}]')$q$, (select x from v where k = 'A')), 'TRIP_FULL');
do $$ begin perform public.save_changes((select x::uuid from v where k = 'A'), '[{"table":"trips","id":"10000000-0000-4000-8000-000000000001","version":1,"row":{"title":"T1 nou"}}]'); end $$;
select pg_temp.fails(format($q$select public.save_changes(%L, '[{"table":"trips","id":"10000000-0000-4000-8000-000000000001","version":1,"row":{"title":"vechi"}}]')$q$, (select x from v where k = 'A')), 'CONFLICT');
select pg_temp.fails(format($q$select public.save_changes(%L, '[{"table":"members","id":"10000000-0000-4000-8000-000000000001","row":{}}]')$q$, (select x from v where k = 'A')), 'BAD_CHANGES');
select pg_temp.fails($$select * from private.invites$$, 'permission denied');
select pg_temp.fails($$select public.redeem_invite('x', gen_random_uuid(), 'x', 'x')$$, 'permission denied');

-- contabil
select pg_temp.act('a2'); select public.join_agency((select x from v where k = 'acc'), 'Costel');
do $$ declare w jsonb := public.workspace((select x::uuid from v where k = 'A')); begin
  assert w->>'role' = 'accountant' and w::text like '%777%', 'accountant sees costs';
  assert w::text not like '%070000000%' and w::text not like '%secret%' and w::text not like '%obs%', 'accountant sees no contacts or notes';
  assert (select count(*) from public.trips) + (select count(*) from public.customers) + (select count(*) from public.members) = 0, 'no direct access';
end $$;
select pg_temp.fails(format($q$select public.save_changes(%L, '[{"table":"tasks","id":"10000000-0000-4000-8000-000000000041","row":{"title":"x"}}]')$q$, (select x from v where k = 'A')), 'row-level security');
select pg_temp.fails(format($q$select public.save_changes(%L, '[{"table":"trips","id":"10000000-0000-4000-8000-000000000001","version":2,"row":{"title":"x"}}]')$q$, (select x from v where k = 'A')), 'CONFLICT');
select pg_temp.fails(format($q$select public.create_invite(%L, 'owner')$q$, (select x from v where k = 'A')), 'NO_ACCESS');

-- lider: nimic până nu primește o plecare
select pg_temp.act('a3'); select public.join_agency((select x from v where k = 'lead'), 'Lia');
do $$ begin assert jsonb_array_length(public.workspace((select x::uuid from v where k = 'A'))->'trips') = 0, 'leader starts empty'; end $$;
select pg_temp.act('a1');
insert into public.trip_leaders values ((select x::uuid from v where k = 'A'), '10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000a3');
select pg_temp.act('a3');
do $$ declare w jsonb := public.workspace((select x::uuid from v where k = 'A')); begin
  assert jsonb_array_length(w->'trips') = 1 and jsonb_array_length(w->'customers') = 1, 'leader sees own trip and confirmed travellers';
  assert w::text like '%0700000001%', 'leader sees phone';
  assert w::text not like '%777%' and w::text not like '%price%' and w::text not like '%secret%' and w::text not like '%deposit%', 'leader sees no money or notes';
end $$;

-- altă agenție
select pg_temp.act('b1'); insert into v select 'B', public.join_agency('test-b', 'Bogdan', 'Agenția Țurcană');
select pg_temp.fails(format($q$select public.workspace(%L)$q$, (select x from v where k = 'A')), 'NO_ACCESS');
do $$ begin assert (select count(*) from public.trips) = 0 and (select count(*) from public.members) = 1, 'agencies apart'; end $$;
select pg_temp.fails(format($q$select public.save_changes(%L, '[{"table":"customers","id":"10000000-0000-4000-8000-000000000051","row":{"name":"B"}},{"table":"applications","id":"10000000-0000-4000-8000-000000000052","row":{"trip_id":"10000000-0000-4000-8000-000000000001","customer_id":"10000000-0000-4000-8000-000000000051","stage":"Aplicat"}}]')$q$, (select x from v where k = 'B')), 'foreign key');
select pg_temp.fails($$insert into public.members (agency_id, user_id, role, name) select x::uuid, '00000000-0000-4000-8000-0000000000b1', 'owner', 'B' from v where k = 'A'$$, 'permission denied');
delete from public.members; -- politica nu permite să te scoți pe tine
do $$ begin assert (select count(*) from public.members) = 1, 'owner stays'; end $$;

-- pagina publică
set local role anon; select pg_temp.act('');
select pg_temp.fails($$select * from public.trips$$, 'permission denied');
select pg_temp.fails(format($q$select public.workspace(%L)$q$, (select x from v where k = 'A')), 'permission denied');
do $$ declare b jsonb := public.public_board('agentia-turcana'); begin
  assert jsonb_array_length(b->'trips') = 1 and b->'trips'->0->>'spots_remaining' = '1', 'board';
  assert b::text not like '%777%' and b::text not like '%cost%', 'no costs in public';
  assert public.public_trip('10000000-0000-4000-8000-000000000002') is null, 'drafts are hidden';
end $$;
select pg_temp.fails($$select public.public_apply('10000000-0000-4000-8000-000000000001', null, 'Vio', '0711111111', '', 1, 0, 'Double', true)$$, 'NOT_OPEN');
set local role authenticated; select pg_temp.act('a1');
update public.agencies set privacy_url = 'https://exemplu.ro/confidentialitate';
set local role anon; select pg_temp.act('');
select pg_temp.fails($$select public.public_apply('10000000-0000-4000-8000-000000000001', null, 'Vio', '0711111111', '', 1, 0, 'Double', false)$$, 'PRIVACY_REQUIRED');
select pg_temp.fails($$select public.public_apply('10000000-0000-4000-8000-000000000001', null, 'Vio', '', 'nu-e-email', 1, 0, 'Double', true)$$, 'BAD_INPUT');
select public.public_apply('10000000-0000-4000-8000-000000000001', null, 'Vio', '0711111111', '', 1, 0, 'Double', true);
select public.public_apply('10000000-0000-4000-8000-000000000001', null, 'Vio iar', '0711-111-111', '', 1, 0, 'Double', true);
select public.public_apply('10000000-0000-4000-8000-000000000001', null, 'Doi', '', 'doi@test.invalid', 2, 0, 'Double', true);
set local role authenticated; select pg_temp.act('a1');
do $$ begin
  assert (select count(*) from public.customers where name like 'Vio%') = 1, 'no duplicate';
  assert (select stage from public.applications a join public.customers c on c.id = a.customer_id where c.name = 'Vio') = 'Calificat', 'qualified';
  assert (select stage from public.applications a join public.customers c on c.id = a.customer_id where c.name = 'Doi') = 'Listă de așteptare', 'waitlist when full';
end $$;
delete from public.members where user_id = '00000000-0000-4000-8000-0000000000a3';
select pg_temp.act('a3');
select pg_temp.fails(format($q$select public.workspace(%L)$q$, (select x from v where k = 'A')), 'NO_ACCESS');
reset role;
select 'access tests passed' as result;
rollback;
