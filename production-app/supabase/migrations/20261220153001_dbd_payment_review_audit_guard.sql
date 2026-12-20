create or replace function public.dbd_record_payment_review_decision(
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
 if p_decision='RESTORE_VERIFIED_DISPUTE' and (h.reason<>'DISPUTE' or not qualifies or not (h.stripe_event_id=any(current_events))) then return 'NOT_RESTORABLE';end if;
 insert into public.dbd_payment_review_decisions(user_id,reviewed_by,decision,notes,stripe_event_ids)
 values(p_user_id,p_reviewer_id,p_decision,btrim(p_notes),current_events);
 if p_decision='RESTORE_VERIFIED_DISPUTE' then
  delete from public.dbd_payment_review_holds where user_id=p_user_id;
 end if;
 return 'RECORDED';
end;$$;
