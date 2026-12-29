-- Development only. Preserve original reports; a source-reviewed child is immutable.
alter table public.discovery_blueprint_deliveries
 add column review_context jsonb,
 add column supersedes_id uuid unique references public.discovery_blueprint_deliveries(id) on delete cascade,
 add column root_source_checksum text,
 add column review_findings jsonb;
alter table public.discovery_blueprint_deliveries
 drop constraint discovery_blueprint_deliveries_status_check,
 drop constraint discovery_blueprint_deliveries_check,
 add constraint discovery_blueprint_deliveries_status_check check (status in ('PENDING_REVIEW','SUPERSEDED','APPROVED','RELEASED')),
 add constraint discovery_blueprint_deliveries_check check (
 (status in ('PENDING_REVIEW','SUPERSEDED') and approved_at is null and approved_by is null and released_at is null and released_by is null)
 or (status='APPROVED' and approved_at is not null and approved_by is not null and qa_notes is not null and length(trim(qa_notes))>0 and released_at is null and released_by is null)
 or (status='RELEASED' and approved_at is not null and approved_by is not null and qa_notes is not null and length(trim(qa_notes))>0 and released_at is not null and released_by is not null)),
 add constraint dbd_review_context_size check (review_context is null or (tier='OPPORTUNITY_INTELLIGENCE' and octet_length(review_context::text)<=1000000)),
 add constraint dbd_review_child_shape check (
 (supersedes_id is null and root_source_checksum is null and review_findings is null)
 or (supersedes_id is not null and root_source_checksum is not null and root_source_checksum ~ '^[0-9a-f]{64}$' and review_findings is not null
 and jsonb_typeof(review_findings)='object' and octet_length(review_findings::text)<=60000 and tier='OPPORTUNITY_INTELLIGENCE'
 and renderer_version='dbd-discovery-pdf-v7-reviewed' and review_context is null and status<>'SUPERSEDED')),
 add constraint dbd_premium_draft_not_releasable check (
 renderer_version <> 'dbd-discovery-pdf-v7' or tier <> 'OPPORTUNITY_INTELLIGENCE' or (review_context is not null and status in ('PENDING_REVIEW','SUPERSEDED'))),
 add constraint dbd_reviewed_version_requires_parent check (renderer_version <> 'dbd-discovery-pdf-v7-reviewed' or supersedes_id is not null);

create function public.dbd_create_reviewed_blueprint(p_base_id uuid,p_base_checksum text,p_source_checksum text,p_pdf_checksum text,p_pdf_base64 text,p_review_findings jsonb)
returns table(id uuid,status text)
language plpgsql security invoker set search_path=''
as $$
declare original public.discovery_blueprint_deliveries%rowtype;
declare child_id uuid;
begin
 select d.* into original from public.discovery_blueprint_deliveries d where d.id=p_base_id for update;
 if not found or original.status<>'PENDING_REVIEW' or original.checksum<>p_base_checksum
 or original.tier<>'OPPORTUNITY_INTELLIGENCE' or original.renderer_version<>'dbd-discovery-pdf-v7' or original.review_context is null or original.supersedes_id is not null then
  return;
 end if;
 insert into public.discovery_blueprint_deliveries(user_id,tier,source_checksum,checksum,renderer_version,pdf_base64,supersedes_id,root_source_checksum,review_findings)
 values(original.user_id,original.tier,p_source_checksum,p_pdf_checksum,'dbd-discovery-pdf-v7-reviewed',p_pdf_base64,original.id,original.source_checksum,p_review_findings)
 returning discovery_blueprint_deliveries.id into child_id;
 update public.discovery_blueprint_deliveries d set status='SUPERSEDED' where d.id=original.id;
 return query select child_id,'PENDING_REVIEW'::text;
end;
$$;
revoke all on function public.dbd_create_reviewed_blueprint(uuid,text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.dbd_create_reviewed_blueprint(uuid,text,text,text,text,jsonb) to service_role;
