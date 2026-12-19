-- The workflow must only run this file on its disposable PostgreSQL service.
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to authenticated,service_role;
grant execute on function auth.uid() to authenticated,service_role;
\i production-app/supabase/migrations/004_build122_discovery_records.sql
\i production-app/supabase/migrations/20261005_purchase_entitlements.sql
\i production-app/docs/sql/discovery-round-ledger.DRAFT.sql

insert into auth.users(id) values('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002');
insert into public.purchase_entitlements(user_id,stripe_session_id,stripe_event_id,price_id,payment_status,entitlement)
 values('10000000-0000-4000-8000-000000000001','cs_test_ephemeral','evt_test_ephemeral','price_test_ephemeral','paid','DISCOVERY');
insert into public.discovery_records(user_id,record) values
 ('10000000-0000-4000-8000-000000000001','{"version":2,"round":1,"reactions":{"idea1":"MAYBE"},"progress":{"stage":5,"round":1,"quickQuestion":4,"ideaIds":["idea1"]}}'),
 ('10000000-0000-4000-8000-000000000002','{"version":2,"round":1,"reactions":{"idea2":"CURIOUS"},"progress":{"stage":5,"round":1,"quickQuestion":4,"ideaIds":["idea2"]}}');
set role service_role;
do $$
declare
 a uuid='10000000-0000-4000-8000-000000000001';
 b uuid='10000000-0000-4000-8000-000000000002';
 k uuid='20000000-0000-4000-8000-000000000001';
 result jsonb;
begin
 result=public.dbd_complete_discovery_round(b,1,k,'continue','');
 if result->>'status' is distinct from 'ACCESS_REQUIRED' then raise exception 'Unpaid customer gained a round: %',result; end if;
 result=public.dbd_complete_discovery_round(a,1,k,'continue','');
 if result->>'status' is distinct from 'ADVANCED' or result->'record'->>'round' is distinct from '2' then raise exception 'Round 1 did not advance: %',result; end if;
 result=public.dbd_complete_discovery_round(a,1,k,'continue','');
 if result->>'status' is distinct from 'ALREADY_RECORDED' then raise exception 'Retry did not preserve allowance: %',result; end if;
 if (select count(*) from public.discovery_round_completions where user_id=a)<>1 then raise exception 'Duplicate completion'; end if;
 result=public.dbd_complete_discovery_round(a,1,k,'finish','');
 if result->>'status' is distinct from 'REQUEST_CONFLICT' then raise exception 'Conflicting request reused idempotency key'; end if;
end $$;

reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
do $$
begin
 if has_function_privilege(current_user,'public.dbd_complete_discovery_round(uuid,integer,uuid,text,text)','EXECUTE') then
  raise exception 'Customer can call server completion RPC';
 end if;
 if (select count(*) from public.discovery_participations)<>1 then raise exception 'RLS failed for participant'; end if;
 begin
  update public.discovery_records set record=jsonb_set(record,'{round}','3'::jsonb) where user_id=auth.uid();
  raise exception 'Direct round change was permitted';
 exception when insufficient_privilege then null;
 end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
do $$begin
 if exists(select 1 from public.discovery_participations) or exists(select 1 from public.discovery_round_completions) then
  raise exception 'Unpaid customer saw other customer ledger';
 end if;
end$$;
reset role;
set role service_role;

do $$
declare
 a uuid='10000000-0000-4000-8000-000000000001';
 n integer;
 result jsonb;
begin
 -- Second round must present a genuinely new set.
 update public.discovery_records set record=jsonb_set(record,'{progress}', '{"stage":5,"round":2,"quickQuestion":4,"ideaIds":["idea1"]}') where user_id=a;
 result=public.dbd_complete_discovery_round(a,2,gen_random_uuid(),'continue','');
 if result->>'status' is distinct from 'ROUND_IDEAS_REPEATED' then raise exception 'Previously completed ideas were accepted: %',result; end if;
 for n in 2..5 loop
  update public.discovery_records set record=jsonb_set(jsonb_set(record,'{progress}',jsonb_build_object('stage',5,'round',n,'quickQuestion',4,'ideaIds',jsonb_build_array('idea'||n))),'{reactions}',jsonb_build_object('idea'||n,'CURIOUS')) where user_id=a;
  if n=3 then
   result=public.dbd_complete_discovery_round(a,n,gen_random_uuid(),'continue','');
   if result->>'status' is distinct from 'REFINEMENT_FEEDBACK_REQUIRED' then raise exception 'Unapproved fourth round: %',result; end if;
  elsif n=5 then
   result=public.dbd_complete_discovery_round(a,n,gen_random_uuid(),'refine','More fit');
   if result->>'status' is distinct from 'ALLOWANCE_EXHAUSTED' then raise exception 'Sixth round was allowed: %',result; end if;
  end if;
  result=public.dbd_complete_discovery_round(a,n,gen_random_uuid(),case when n=5 then 'finish' when n>=3 then 'refine' else 'continue' end,'Fictional feedback');
  if result->>'status' is distinct from (case when n=5 then 'FINISHED' else 'ADVANCED' end) then raise exception 'Round % did not complete: %',n,result; end if;
 end loop;
 if not exists(select 1 from public.discovery_participations where user_id=a and initial_rounds_completed=3 and refinement_rounds_completed=2 and finished_at is not null) then
  raise exception 'Wrong allowance totals';
 end if;
 if (select count(*) from public.discovery_round_completions where user_id=a)<>5 then raise exception 'Wrong immutable completion count'; end if;
end $$;
reset role;
select 'PASS: isolated five-round ledger, unpaid denial, idempotency, no repeated ideas, RLS and direct-write guard' as result;
