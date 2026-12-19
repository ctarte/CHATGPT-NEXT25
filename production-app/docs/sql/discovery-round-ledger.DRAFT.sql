-- Development-only candidate. Validate against the isolated database before applying.
-- purchase_entitlements.id is bigint in migration 20261005_purchase_entitlements.sql.
-- Do not run on Production until explicitly approved. No customer data is migrated.
begin;

create table if not exists public.discovery_participations (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null unique references auth.users(id) on delete cascade,
 purchase_entitlement_id bigint not null references public.purchase_entitlements(id) on delete cascade,
 initial_rounds_completed integer not null default 0 check(initial_rounds_completed between 0 and 3),
 refinement_rounds_completed integer not null default 0 check(refinement_rounds_completed between 0 and 2),
 finished_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.discovery_round_completions (
 id uuid primary key default gen_random_uuid(),
 participation_id uuid not null references public.discovery_participations(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 request_key uuid not null,
 ordinal integer not null check(ordinal between 1 and 5),
 goal text not null check(goal in ('continue','refine','finish')),
 feedback text not null default '',
 reaction_snapshot jsonb not null,
 completed_at timestamptz not null default now(),
 unique(participation_id,request_key),
 unique(participation_id,ordinal)
);
create index if not exists discovery_round_completions_user_idx on public.discovery_round_completions(user_id);
alter table public.discovery_participations enable row level security;
alter table public.discovery_round_completions enable row level security;
revoke all on public.discovery_participations,public.discovery_round_completions from public,anon,authenticated;
grant select on public.discovery_participations,public.discovery_round_completions to authenticated;
grant select,insert,update on public.discovery_participations,public.discovery_round_completions to service_role;
grant select,update on public.discovery_records to service_role;
grant select on public.purchase_entitlements to service_role;
create policy discovery_participations_select_own on public.discovery_participations
 for select to authenticated using(user_id=(select auth.uid()));
create policy discovery_round_completions_select_own on public.discovery_round_completions
 for select to authenticated using(user_id=(select auth.uid()));

-- A regular customer may edit their own draft, but must never advance its
-- round counter directly. This also rejects an older browser's stale write
-- after the server's transaction has opened the next round.
create or replace function public.dbd_guard_round_record()
returns trigger language plpgsql security invoker set search_path='' as $$
declare active_round integer;
begin
 if current_user <> 'authenticated' then return new; end if;
 if tg_op='UPDATE' then
  if new.record->>'round' is distinct from old.record->>'round' then
   raise exception 'Discovery round changes require server authorization' using errcode='42501';
  end if;
 else
  select case when p.finished_at is not null then greatest(1,p.initial_rounds_completed+p.refinement_rounds_completed)
   else least(5,1+p.initial_rounds_completed+p.refinement_rounds_completed) end into active_round
  from public.discovery_participations p where p.user_id=new.user_id;
  if new.record->>'round' is distinct from coalesce(active_round,1)::text then
   raise exception 'Discovery record must start or resume the authorized round' using errcode='42501';
  end if;
 end if;
 return new;
end;
$$;
revoke all on function public.dbd_guard_round_record() from public,anon,authenticated;
create trigger dbd_guard_round_record before insert or update on public.discovery_records
 for each row execute function public.dbd_guard_round_record();

-- Called only by a trusted application service that derives p_user_id from
-- a verified session. SECURITY INVOKER: no public privilege elevation.
-- Locks the draft and participation for atomic, idempotent completion.
create or replace function public.dbd_complete_discovery_round(
 p_user_id uuid,p_round integer,p_request_key uuid,p_goal text,p_feedback text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 draft public.discovery_records%rowtype;
 participation public.discovery_participations%rowtype;
 previous public.discovery_round_completions%rowtype;
 purchase_id bigint;
 active integer;
 next_record jsonb;
 idea_ids jsonb;
 completed_idea_ids jsonb;
begin
 if p_user_id is null or p_request_key is null or p_round is null or p_round not between 1 and 5
  or p_goal is null or p_goal not in ('continue','refine','finish')
  or coalesce(length(p_feedback),0)>2000 then
  return jsonb_build_object('status','INVALID_REQUEST');
 end if;

 -- Lock order is consistent for all calls, even concurrent tabs.
 select * into draft from public.discovery_records where user_id=p_user_id for update;
 if not found then return jsonb_build_object('status','DISCOVERY_REQUIRED'); end if;

 select * into participation from public.discovery_participations where user_id=p_user_id for update;
 if not found then
  select e.id into purchase_id from public.purchase_entitlements e where e.user_id=p_user_id
   and e.payment_status='paid' and e.entitlement in ('DISCOVERY','OPPORTUNITY_INTELLIGENCE','FOUNDING_CLIENT')
   order by e.granted_at,e.id limit 1;
 else
  select e.id into purchase_id from public.purchase_entitlements e where e.id=participation.purchase_entitlement_id
   and e.user_id=p_user_id and e.payment_status='paid'
   and e.entitlement in ('DISCOVERY','OPPORTUNITY_INTELLIGENCE','FOUNDING_CLIENT');
 end if;
 if purchase_id is null then return jsonb_build_object('status','ACCESS_REQUIRED'); end if;
 if participation.id is null then
  insert into public.discovery_participations(user_id,purchase_entitlement_id)
   values(p_user_id,purchase_id) returning * into participation;
 end if;
 select * into previous from public.discovery_round_completions
  where participation_id=participation.id and request_key=p_request_key;
 if found then
  if previous.ordinal<>p_round or previous.goal<>p_goal or previous.feedback<>coalesce(p_feedback,'') then return jsonb_build_object('status','REQUEST_CONFLICT'); end if;
  return jsonb_build_object('status','ALREADY_RECORDED','record',draft.record);
 end if;
 if participation.finished_at is not null then return jsonb_build_object('status','DISCOVERY_FINISHED'); end if;
 active=participation.initial_rounds_completed+participation.refinement_rounds_completed+1;
 if p_round<>active or draft.record->>'round' is distinct from p_round::text then
  return jsonb_build_object('status','ROUND_CONFLICT');
 end if;
 if p_round=5 and p_goal<>'finish' then return jsonb_build_object('status','ALLOWANCE_EXHAUSTED'); end if;
 if p_round>=3 and p_goal<>'finish' and
   (p_goal<>'refine' or length(btrim(coalesce(p_feedback,'')))<3) then
  return jsonb_build_object('status','REFINEMENT_FEEDBACK_REQUIRED');
 end if;
 if draft.record->'progress'->>'stage' is distinct from '5' or
    draft.record->'progress'->>'round' is distinct from p_round::text or
    draft.record->'progress'->>'quickQuestion' is distinct from '4' then
  return jsonb_build_object('status','ROUND_NOT_READY');
 end if;
 idea_ids=draft.record->'progress'->'ideaIds';
 if jsonb_typeof(idea_ids) is distinct from 'array' or jsonb_typeof(draft.record->'reactions') is distinct from 'object' then
  return jsonb_build_object('status','ROUND_NOT_READY');
 end if;
 if jsonb_array_length(idea_ids)<1 or jsonb_array_length(idea_ids)>7 then return jsonb_build_object('status','ROUND_NOT_READY'); end if;
 if exists(select 1 from jsonb_array_elements(idea_ids) a where jsonb_typeof(a) is distinct from 'string') then
  return jsonb_build_object('status','ROUND_NOT_READY');
 end if;
 if not exists(select 1 from jsonb_array_elements_text(idea_ids) a(id)
  where draft.record->'reactions'->>a.id in ('THAT DOESN’T FEEL RIGHT','MAYBE','CURIOUS','SHOW ME MORE')) then
  return jsonb_build_object('status','REACTION_REQUIRED');
 end if;
 -- Do not accept any completed round whose idea list repeats a prior round.
 if exists(select 1 from public.discovery_round_completions c,
   lateral jsonb_array_elements_text(c.reaction_snapshot->'progress'->'ideaIds') prior(id),
   lateral jsonb_array_elements_text(idea_ids) new_idea(id)
   where c.participation_id=participation.id and prior.id=new_idea.id) then
  return jsonb_build_object('status','ROUND_IDEAS_REPEATED');
 end if;
 insert into public.discovery_round_completions(participation_id,user_id,request_key,ordinal,goal,feedback,reaction_snapshot)
  values(participation.id,p_user_id,p_request_key,p_round,p_goal,coalesce(p_feedback,''),draft.record);
 update public.discovery_participations set
  initial_rounds_completed=initial_rounds_completed+case when p_round<=3 then 1 else 0 end,
  refinement_rounds_completed=refinement_rounds_completed+case when p_round>3 then 1 else 0 end,
  finished_at=case when p_goal='finish' then now() else null end,updated_at=now()
  where id=participation.id;
 if p_goal='finish' then return jsonb_build_object('status','FINISHED','record',draft.record); end if;
 select coalesce(jsonb_agg(distinct idea),'[]'::jsonb) into completed_idea_ids
  from public.discovery_round_completions c,lateral jsonb_array_elements(c.reaction_snapshot->'progress'->'ideaIds') idea
  where c.participation_id=participation.id;
 next_record=jsonb_set(draft.record,'{round}',to_jsonb(p_round+1),false);
 if p_goal='refine' and length(btrim(coalesce(p_feedback,'')))>0 then
  next_record=jsonb_set(next_record,'{knowledge}',
   (case when jsonb_typeof(next_record->'knowledge')='object' then next_record->'knowledge' else '{}'::jsonb end)||jsonb_build_object('roundFeedback'||p_round,p_feedback),true);
 end if;
 next_record=jsonb_set(next_record,'{progress}',
  jsonb_build_object('stage',4,'index',0,'round',p_round+1,'quickQuestion',4,
   'ideaIds','[]'::jsonb,'completedIdeaIds',completed_idea_ids,
   'reentry',coalesce(draft.record->'progress'->>'reentry','')),false);
 update public.discovery_records set record=next_record,updated_at=now() where user_id=p_user_id;
 return jsonb_build_object('status','ADVANCED','record',next_record);
end;
$$;
revoke all on function public.dbd_complete_discovery_round(uuid,integer,uuid,text,text) from public,anon,authenticated;
grant execute on function public.dbd_complete_discovery_round(uuid,integer,uuid,text,text) to service_role;
commit;

-- Before hosted application: verify catalog, existing data, grants and RLS;
-- review the SQL tests and test paid and unpaid browser paths; explicitly
-- approve the isolated Development migration. Refund/dispute policy and
-- staff exception grants remain separate release requirements.
