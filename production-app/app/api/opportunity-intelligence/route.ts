import {NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {getPurchaseAccess} from "@/lib/entitlements";
import {admin,sameOrigin,noStore} from "@/lib/server/development-admin";
import {signedIn} from "@/lib/server/blueprint-delivery";
import {saveVerifiedResearch} from "@/lib/server/opportunity-research";
import {runLiveIntelligence} from "@/lib/discovery/liveIntelligenceWorkflow";
import {braveResearchProvider} from "@/lib/research/brave";
import {loadDiscoveryRecord} from "@/lib/discovery/persistence";
import {keptFieldTitles} from "@/lib/discovery/fieldActions";
import {possibilityUniverse} from "@/lib/discovery/possibilities";
import type {DiscoveryRecord} from "@/lib/discovery/record";

export const dynamic="force-dynamic";
export const maxDuration=60;
function response(body:Record<string,unknown>,status=200){return NextResponse.json(body,{status,headers:noStore})}

export async function POST(req:Request){
 let userId:string|null=null,requestId:string|null=null;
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
  if(user.app_metadata?.dbd_test_fixture===true||process.env.VERCEL_ENV!=="preview"||!process.env.DBD_DEVELOPMENT_BRAVE_SEARCH_API_KEY)
   return response({error:"The isolated research service is not configured. Your Discovery remains saved.",code:"RESEARCH_SERVICE_UNAVAILABLE"},503);
  const db=admin();
  userId=user.id;requestId=randomUUID();
  const lease=await db.rpc("dbd_claim_opportunity_research",{p_user_id:userId,p_request_id:requestId});
  if(lease.error)throw lease.error;
  if(lease.data!=="CLAIMED"){requestId=null;return response({error:lease.data==="BUSY"?"Another research request is in progress.":lease.data==="LIMIT"?"Please return tomorrow or contact support to continue additional research.":"Your purchase access must be verified.",code:lease.data},lease.data==="ACCESS_REQUIRED"?403:429)}
  const pkg=await runLiveIntelligence({opportunity,path:expected,provider:braveResearchProvider});
  const nowAccess=await getPurchaseAccess();
  if(!nowAccess.verified||!nowAccess.opportunityIntelligence)return response({error:"Purchase access changed during research. Your Discovery remains saved."},403);
  // Do not overwrite the journal with a stale snapshot. Verified evidence is
  // separately stored and overlaid onto the current record whenever read.
  await saveVerifiedResearch(user.id,expected,pkg);
  return response({package:pkg});
 }catch{
  return response({error:"Unable to complete verified Opportunity Intelligence. Your Discovery remains saved."},503);
 }finally{
  if(userId&&requestId)try{await admin().from("dbd_opportunity_research_attempts").update({lease_until:new Date().toISOString()}).eq("user_id",userId).eq("request_id",requestId)}catch{/* lease expires safely */}
 }
}
