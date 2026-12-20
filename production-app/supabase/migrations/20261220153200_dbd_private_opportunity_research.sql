-- Development only. Research evidence is server-owned, not part of the editable customer journal.
create table public.dbd_opportunity_research_results (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 opportunity text not null check(char_length(opportunity) between 1 and 180),
 path text not null check(path in ('CAREER','BUSINESS','BOTH')),
 provider text not null check(provider in ('BRAVE','DEVELOPMENT_FIXTURE')),
 result jsonb not null check(jsonb_typeof(result)='object' and result ?& array['dossier','readiness','decisionBrief']),
 result_checksum text not null check(result_checksum ~ '^[0-9a-f]{64}$'),
 generated_at timestamptz not null default now()
);
create index dbd_opportunity_research_results_user_idx on public.dbd_opportunity_research_results(user_id,opportunity,generated_at desc);
create table public.dbd_opportunity_research_attempts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 request_id uuid not null,
 lease_until timestamptz not null,
 window_started_at timestamptz not null,
 request_count integer not null check(request_count between 1 and 12)
);
alter table public.dbd_opportunity_research_results enable row level security;
alter table public.dbd_opportunity_research_attempts enable row level security;
revoke all on public.dbd_opportunity_research_results,public.dbd_opportunity_research_attempts from public,anon,authenticated,service_role;
grant select,insert on public.dbd_opportunity_research_results to service_role;
grant select,insert,update on public.dbd_opportunity_research_attempts to service_role;
create function public.dbd_claim_opportunity_research(p_user_id uuid,p_request_id uuid) returns text
language plpgsql security invoker set search_path='' as $$
declare a public.dbd_opportunity_research_attempts%rowtype;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text,730292));
 if exists(select 1 from public.dbd_payment_review_holds where user_id=p_user_id) then return 'ACCESS_REQUIRED';end if;
 select * into a from public.dbd_opportunity_research_attempts where user_id=p_user_id;
 if found then
  if a.lease_until>now() then return 'BUSY';end if;
  if a.window_started_at>now()-interval '24 hours' and a.request_count>=12 then return 'LIMIT';end if;
  update public.dbd_opportunity_research_attempts set request_id=p_request_id,lease_until=now()+interval '2 minutes',
   request_count=case when a.window_started_at<=now()-interval '24 hours' then 1 else a.request_count+1 end,
   window_started_at=case when a.window_started_at<=now()-interval '24 hours' then now() else a.window_started_at end where user_id=p_user_id;
 else
  insert into public.dbd_opportunity_research_attempts(user_id,request_id,lease_until,window_started_at,request_count)
   values(p_user_id,p_request_id,now()+interval '2 minutes',now(),1);
 end if;
 return 'CLAIMED';
end;$$;
revoke all on function public.dbd_claim_opportunity_research(uuid,uuid) from public,anon,authenticated;
grant execute on function public.dbd_claim_opportunity_research(uuid,uuid) to service_role;
