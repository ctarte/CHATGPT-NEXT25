-- Development checkout reservations. One active reservation per signed-in customer.
-- Keep the Stripe Session ID private; use the same attempt identifier for Stripe
-- idempotency and never replace an open payable session without expiring it.
begin;
create table public.dbd_checkout_attempts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 attempt_id uuid not null default gen_random_uuid() unique,
 tier text not null check(tier in ('DISCOVERY','OPPORTUNITY_INTELLIGENCE','OPPORTUNITY_INTELLIGENCE_UPGRADE')),
 session_id text unique check(session_id is null or session_id ~ '^cs_test_[A-Za-z0-9]+$'),
 deployment_origin text not null check(deployment_origin ~ '^https://chatgpt-next-25-[a-z0-9]+-ct-next-25\.vercel\.app$'),
 created_at timestamptz not null default now()
);
alter table public.dbd_checkout_attempts enable row level security;
revoke all on public.dbd_checkout_attempts from public,anon,authenticated,service_role;
grant select,insert,update on public.dbd_checkout_attempts to service_role;
commit;
