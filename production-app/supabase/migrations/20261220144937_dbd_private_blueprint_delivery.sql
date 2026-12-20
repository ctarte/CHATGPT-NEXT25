-- Isolated NEXT25-DEVELOPMENT only. Customer access is exclusively via
-- authenticated, entitlement-checked server routes. PDF bytes and review
-- metadata are never exposed through the public customer Data API.
begin;
create table public.discovery_blueprint_deliveries (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 tier text not null check (tier in ('DISCOVERY','OPPORTUNITY_INTELLIGENCE')),
 source_checksum text not null check (source_checksum ~ '^[0-9a-f]{64}$'),
 checksum text not null check (checksum ~ '^[0-9a-f]{64}$'),
 renderer_version text not null,
 pdf_base64 text not null check (length(pdf_base64) between 100 and 4000000),
 status text not null default 'PENDING_REVIEW' check (status in ('PENDING_REVIEW','APPROVED','RELEASED')),
 requested_at timestamptz not null default now(),
 approved_at timestamptz,
 approved_by uuid,
 qa_notes text check (length(qa_notes) <= 2000),
 released_at timestamptz,
 released_by uuid,
 unique(user_id,source_checksum),
 check ((status = 'PENDING_REVIEW' and approved_at is null and approved_by is null and released_at is null and released_by is null)
     or (status = 'APPROVED' and approved_at is not null and approved_by is not null and qa_notes is not null and length(trim(qa_notes)) > 0 and released_at is null and released_by is null)
     or (status = 'RELEASED' and approved_at is not null and approved_by is not null and qa_notes is not null and length(trim(qa_notes)) > 0 and released_at is not null and released_by is not null))
);
create index discovery_blueprint_deliveries_user_recent on public.discovery_blueprint_deliveries(user_id,tier,requested_at desc);
create index discovery_blueprint_deliveries_review_queue on public.discovery_blueprint_deliveries(status,requested_at);
alter table public.discovery_blueprint_deliveries enable row level security;
revoke all on public.discovery_blueprint_deliveries from public,anon,authenticated,service_role;
grant select,insert on public.discovery_blueprint_deliveries to service_role;
grant update(status,approved_at,approved_by,qa_notes,released_at,released_by) on public.discovery_blueprint_deliveries to service_role;
commit;
