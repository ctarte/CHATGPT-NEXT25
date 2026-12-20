-- NEXT25-DEVELOPMENT only. Durable signed reversal evidence and immutable staff review history.
create table public.dbd_payment_review_events (
 stripe_event_id text primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 stripe_payment_intent_id text not null check (stripe_payment_intent_id like 'pi_%'),
 stripe_object_id text not null,
 reason text not null check(reason in ('FULL_REFUND','DISPUTE')),
 received_at timestamptz not null default now()
);
create index dbd_payment_review_events_user_idx on public.dbd_payment_review_events(user_id,received_at);
create table public.dbd_payment_review_decisions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 reviewed_by uuid references auth.users(id) on delete set null,
 decision text not null check(decision in ('CONFIRM_HOLD','RESTORE_VERIFIED_DISPUTE')),
 notes text not null check(char_length(btrim(notes)) between 10 and 2000),
 stripe_event_ids text[] not null,
 reviewed_at timestamptz not null default now()
);
create index dbd_payment_review_decisions_user_idx on public.dbd_payment_review_decisions(user_id,reviewed_at desc);
alter table public.dbd_payment_review_events enable row level security;
alter table public.dbd_payment_review_decisions enable row level security;
revoke all on public.dbd_payment_review_events,public.dbd_payment_review_decisions from public,anon,authenticated,service_role;
grant select,insert on public.dbd_payment_review_events,public.dbd_payment_review_decisions to service_role;
-- The SECURITY DEFINER decision RPC has exclusive delete access; it validates the
-- current hold and all signed events under the same lock used for webhook ingestion.
create function public.dbd_record_payment_review_event(
 p_user_id uuid,p_payment_intent_id text,p_event_id text,p_object_id text,p_reason text
) returns boolean language plpgsql security invoker set search_path='' as $$
declare inserted text;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text,730291));
 insert into public.dbd_payment_review_events(stripe_event_id,user_id,stripe_payment_intent_id,stripe_object_id,reason)
 values(p_event_id,p_user_id,p_payment_intent_id,p_object_id,p_reason)
 on conflict(stripe_event_id) do nothing returning stripe_event_id into inserted;
 if inserted is null then return false; end if;
 insert into public.dbd_payment_review_holds(user_id,stripe_payment_intent_id,stripe_event_id,reason)
 values(p_user_id,p_payment_intent_id,p_event_id,p_reason) on conflict(user_id) do nothing;
 return true;
end;$$;
revoke all on function public.dbd_record_payment_review_event(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.dbd_record_payment_review_event(uuid,text,text,text,text) to service_role;

create function public.dbd_record_payment_review_decision(
 p_user_id uuid,p_reviewer_id uuid,p_held_at timestamptz,p_expected_event_ids text[],p_decision text,p_notes text
) returns text language plpgsql security definer set search_path='' as $$
declare h public.dbd_payment_review_holds%rowtype;
 current_events text[];
 qualifies boolean;
begin
 if p_user_id=p_reviewer_id or p_reviewer_id is null or p_decision not in ('CONFIRM_HOLD','RESTORE_VERIFIED_DISPUTE')
    or char_length(btrim(coalesce(p_notes,''))) not between 10 and 2000 then return 'INVALID';end if;
 -- Explicit staff roles come from trusted app metadata, not user-editable profile metadata.
 if not exists(select 1 from auth.users where id=p_reviewer_id and raw_app_meta_data->>'dbd_payment_role'='admin') then return 'FORBIDDEN';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text,730291));
 select * into h from public.dbd_payment_review_holds where user_id=p_user_id;
 if not found or h.held_at is distinct from p_held_at then return 'STALE';end if;
 select coalesce(array_agg(stripe_event_id order by stripe_event_id),array[]::text[]),
   coalesce(bool_and(reason='DISPUTE'),false) into current_events,qualifies
   from public.dbd_payment_review_events where user_id=p_user_id and received_at>=h.held_at-interval '1 second';
 if current_events is distinct from p_expected_event_ids then return 'STALE';end if;
 if p_decision='RESTORE_VERIFIED_DISPUTE' and (h.reason<>'DISPUTE' or not qualifies) then return 'NOT_RESTORABLE';end if;
 insert into public.dbd_payment_review_decisions(user_id,reviewed_by,decision,notes,stripe_event_ids)
 values(p_user_id,p_reviewer_id,p_decision,btrim(p_notes),current_events);
 if p_decision='RESTORE_VERIFIED_DISPUTE' then
  delete from public.dbd_payment_review_holds where user_id=p_user_id;
 end if;
 return 'RECORDED';
end;$$;
revoke all on function public.dbd_record_payment_review_decision(uuid,uuid,timestamptz,text[],text,text) from public,anon,authenticated;
grant execute on function public.dbd_record_payment_review_decision(uuid,uuid,timestamptz,text[],text,text) to service_role;
