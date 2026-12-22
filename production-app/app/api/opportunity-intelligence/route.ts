import {NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {getPurchaseAccess} from "@/lib/entitlements";
import {admin,sameOrigin,noStore} from "@/lib/server/development-admin";
import {signedIn} from "@/lib/server/blueprint-delivery";
import {saveVerifiedResearch} from "@/lib/server/opportunity-research";
import {runLiveIntelligence} from "@/lib/discovery/liveIntelligenceWorkflow";
import {createBraveResearchProvider} from "@/lib/research/brave";
import {loadDiscoveryRecord} from "@/lib/discovery/persistence";
import {keptFieldTitles} from "@/lib/discovery/fieldActions";
import {possibilityUniverse} from "@/lib/discovery/possibilities";
import type {DiscoveryRecord} from "@/lib/discovery/record";

export const dynamic="force-dynamic";
export const maxDuration=120;
const QA_CASE="2026-12-22-dedicated-brave-key-retry";
const QA_RETRY_CALL_LIMIT=27; // Preserve the 28-call combined allowance: first attempt recorded one.
const QA_DIRECTION="Specialty Research & Insight Practice";
const QA_BRANCH="work/checkout-entitlements-blueprint-review";
function response(body:Record<string,unknown>,status=200){return NextResponse.json(body,{status,headers:noStore})}

export async function POST(req:Request){
 let userId:string|null=null,requestId:string|null=null,qaClaimed=false,qaCompleted=false;
 try{
  const user=await signedIn();
  if(!user)return response({error:"Sign in before starting Opportunity Intelligence."},401);
  if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
  const access=await getPurchaseAccess();
  if(!access.verified)return response({error:"Purchase access could not be verified."},503);
  if(!access.opportunityIntelligence)return response({error:"Opportunity Intelligence requires an active premium purchase.",code:"PREMIUM_ACCESS_REQUIRED"},403);
  const body=await req.json().catch(()=>null);
  const opportunity=typeof body?.opportunity==="string"?body.opportunity.trim():"",path=body?.path;
  if(!opportunity||opportunity.length>180||!["CAREER","BUSINESS","BOTH"].includes(path))return response({error:"A valid opportunity and pathway are required."},400);
  const stored=await loadDiscoveryRecord();
  if(!stored?.record)return response({error:"Complete your Discovery before starting research."},409);
  const record=stored.record as DiscoveryRecord;
  if(!keptFieldTitles(record).includes(opportunity))return response({error:"Keep this direction in your personal Discovery Field before investigating it.",code:"DIRECTION_NOT_RETAINED"},409);
  const match=possibilityUniverse.find(p=>p.title===opportunity);
  const expected=match?.world==="CAREER"?"CAREER":match?.world==="BUSINESS"?"BUSINESS":"BOTH";
  if(path!==expected)return response({error:"The research pathway does not match this direction."},400);
  const qaMarker=user.app_metadata?.dbd_live_research_test;
  const oneShot=qaMarker===QA_CASE;
  const qaAllowed=oneShot&&opportunity===QA_DIRECTION&&path==="BUSINESS"&&process.env.VERCEL_GIT_COMMIT_REF===QA_BRANCH;
  // The dedicated branch secret is the only allowed key. Retired QA markers
  // must not fall through to normal premium access or reopen an old allowance.
  const key=process.env.DBD_DEVELOPMENT_BRAVE_SEARCH_API_KEY;
  if(user.app_metadata?.dbd_test_fixture===true||process.env.VERCEL_ENV!=="preview"||!key||(qaMarker!==undefined&&!qaAllowed))
   return response({error:"The isolated research service is not configured. Your Discovery remains saved.",code:"RESEARCH_SERVICE_UNAVAILABLE"},503);
  const db=admin();
  userId=user.id;requestId=randomUUID();
  const lease=await db.rpc("dbd_claim_opportunity_research",{p_user_id:userId,p_request_id:requestId});
  if(lease.error)throw lease.error;
  if(lease.data!=="CLAIMED"){requestId=null;return response({error:lease.data==="BUSY"?"Another research request is in progress.":lease.data==="LIMIT"?"Please return tomorrow or contact support to continue additional research.":"Your purchase access must be verified.",code:lease.data},lease.data==="ACCESS_REQUIRED"?403:429)}
  if(oneShot){
   const claimed=await db.from("dbd_live_research_qa_runs").insert({case_key:QA_CASE});
   if(claimed.error){if(claimed.error.code==="23505")return response({error:"The authorized live QA case has already been claimed.",code:"QA_ALREADY_CLAIMED"},409);throw claimed.error;}
   qaClaimed=true;
  }
  const provider=createBraveResearchProvider(key,oneShot?{beforeCall:async calls=>{
   if(calls>QA_RETRY_CALL_LIMIT)throw new Error("Research QA call budget exhausted.");
   const updated=await db.from("dbd_live_research_qa_runs").update({calls}).eq("case_key",QA_CASE).eq("status","RUNNING").select("calls").single();
   if(updated.error||updated.data?.calls!==calls)throw new Error("Research QA budget unavailable.");
  }}:undefined);
  const saved=Array.isArray(record.experiments)?record.experiments.find(e=>e?.possibility===opportunity&&typeof e.test==="string"&&e.test.trim()):undefined;
  // Private Discovery material stays server-side and is used only for the
  // decision brief; the external search provider receives the public direction.
  const savedExperiment=saved?{test:saved.test.trim().slice(0,400),time:typeof saved.time==="string"?saved.time.trim().slice(0,80):""}:undefined;
  const pkg=await runLiveIntelligence({opportunity,path:expected,provider,savedExperiment});
  const nowAccess=await getPurchaseAccess();
  if(!nowAccess.verified||!nowAccess.opportunityIntelligence)return response({error:"Purchase access changed during research. Your Discovery remains saved."},403);
  // Do not overwrite the journal with a stale snapshot. Verified evidence is
  // separately stored and overlaid onto the current record whenever read.
  await saveVerifiedResearch(user.id,expected,pkg);
  qaCompleted=true;
  return response({package:pkg});
 }catch(error){
  if(qaClaimed){
   const safeDiagnostics=/^(?:Brave Search (?:failed with status [1-5]\d\d|timed out|transport failed|returned invalid JSON|credential format invalid)|Research QA budget unavailable|Research QA call budget exhausted)\.$/;
   console.error("Live Development research QA stopped",error instanceof Error&&safeDiagnostics.test(error.message)?error.message:"Research processing or persistence failure");
  }
  return response({error:"Unable to complete verified Opportunity Intelligence. Your Discovery remains saved."},503);
 }finally{
  if(qaClaimed)try{await admin().from("dbd_live_research_qa_runs").update({status:qaCompleted?"COMPLETED":"FAILED",finished_at:new Date().toISOString()}).eq("case_key",QA_CASE)}catch{/* singleton remains claimed */}
  if(userId&&requestId)try{await admin().from("dbd_opportunity_research_attempts").update({lease_until:new Date().toISOString()}).eq("user_id",userId).eq("request_id",requestId)}catch{/* lease expires safely */}
 }
}
