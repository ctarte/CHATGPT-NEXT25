create table public.dbd_live_research_qa_runs (
 case_key text primary key,
 started_at timestamptz not null default now(),
 finished_at timestamptz,
 status text not null default 'RUNNING' check(status in ('RUNNING','COMPLETED','FAILED')),
 calls integer not null default 0 check(calls between 0 and 28)
);
alter table public.dbd_live_research_qa_runs enable row level security;
revoke all on public.dbd_live_research_qa_runs from anon, authenticated;
grant select,insert,update on public.dbd_live_research_qa_runs to service_role;
comment on table public.dbd_live_research_qa_runs is 'Development-only, durable one-shot external research QA budget. No personal data or API credentials.';