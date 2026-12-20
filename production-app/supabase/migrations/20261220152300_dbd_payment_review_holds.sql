-- Development only: persist a reversible review hold independently of payment history.
create table public.dbd_payment_review_holds (
 user_id uuid primary key references auth.users(id) on delete cascade,
 stripe_payment_intent_id text not null check (stripe_payment_intent_id like 'pi_%'),
 stripe_event_id text not null unique,
 reason text not null check (reason in ('FULL_REFUND','DISPUTE')),
 held_at timestamptz not null default now()
);
alter table public.dbd_payment_review_holds enable row level security;
revoke all on public.dbd_payment_review_holds from public,anon,authenticated,service_role;
grant select(user_id) on public.dbd_payment_review_holds to authenticated;
grant select,insert on public.dbd_payment_review_holds to service_role;
create policy dbd_payment_review_own on public.dbd_payment_review_holds for select to authenticated using (user_id=(select auth.uid()));
-- Restrictive policies prevent direct customer API access even when the customer
-- has a prior paid entitlement. Saved records and PDFs are not deleted.
create policy dbd_payment_review_entitlement_gate on public.purchase_entitlements as restrictive for select to authenticated
 using (not exists(select 1 from public.dbd_payment_review_holds h where h.user_id=(select auth.uid())));
create policy dbd_payment_review_record_gate on public.discovery_records as restrictive for all to authenticated
 using (not exists(select 1 from public.dbd_payment_review_holds h where h.user_id=(select auth.uid())))
 with check (not exists(select 1 from public.dbd_payment_review_holds h where h.user_id=(select auth.uid())));
create policy dbd_payment_review_participation_gate on public.discovery_participations as restrictive for select to authenticated
 using (not exists(select 1 from public.dbd_payment_review_holds h where h.user_id=(select auth.uid())));
create policy dbd_payment_review_round_gate on public.discovery_round_completions as restrictive for select to authenticated
 using (not exists(select 1 from public.dbd_payment_review_holds h where h.user_id=(select auth.uid())));
