-- Keep each direction's latest server result visible despite repeated research over time.
create view public.dbd_latest_opportunity_research_results with (security_invoker=true) as
 select distinct on(user_id,opportunity,provider) id,user_id,opportunity,path,provider,result,result_checksum,generated_at
 from public.dbd_opportunity_research_results order by user_id,opportunity,provider,generated_at desc,id desc;
revoke all on public.dbd_latest_opportunity_research_results from public,anon,authenticated,service_role;
grant select on public.dbd_latest_opportunity_research_results to service_role;
