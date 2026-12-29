import {signedIn,admin,table,json,paidAccess,candidate,digest,sameOrigin} from "@/lib/server/blueprint-delivery";
import {renderDiscoveryPDF,RENDERER_VERSION} from "@/lib/report/discovery-pdf";
export const dynamic="force-dynamic";
export const revalidate=0;
export const runtime="nodejs";

export async function GET(){
 try{
  const user=await signedIn();
  if(!user)return json({error:"Sign in to view your Blueprint delivery."},401);
  const access=await paidAccess(user.id);
  if(!access.discovery)return json({status:access.reviewHold?"PAYMENT_REVIEW_REQUIRED":"ACCESS_REQUIRED",downloadAvailable:false,requestAvailable:false,message:access.reviewHold?"Your purchase is under review. Your saved Blueprint remains intact.":undefined});
  const name=typeof user.user_metadata?.full_name==="string"?user.user_metadata.full_name:"";
  const c=await candidate(user.id,name,access.tier,access.paidIds,user.app_metadata?.dbd_test_fixture===true);
  const {data:rows,error}=await admin().from(table).select("id,status,source_checksum,root_source_checksum,requested_at,released_at")
   .eq("user_id",user.id).eq("tier",access.tier).neq("status","SUPERSEDED").order("requested_at",{ascending:false}).limit(1);
  if(error)throw error;
  const latest=rows?.[0];
  const same=Boolean(latest&&c.sourceChecksum===(latest.root_source_checksum||latest.source_checksum));
  // Recognize historical versions; a later edit must not silently overwrite one.
  const {data:released,error:releaseError}=await admin().from(table).select("id,released_at")
   .eq("user_id",user.id).eq("tier",access.tier).eq("status","RELEASED").order("released_at",{ascending:false}).limit(1).maybeSingle();
  if(releaseError)throw releaseError;
  return json({status:latest?.status||"IN_PROGRESS",requestAvailable:Boolean(c.report&&!same),
   downloadAvailable:Boolean(released),downloadUrl:released?"/api/blueprints/"+released.id+"/download":null,
   message:latest?.status==="PENDING_REVIEW"?"Your requested Blueprint is awaiting review.":latest?.status==="APPROVED"?"Your Blueprint has passed review and is awaiting release.":latest?.status==="RELEASED"?"Your approved PDF is available below.":c.reason||"You may submit your saved Discovery for final Blueprint review."});
 }catch{return json({error:"Unable to verify Blueprint delivery status."},503)}
}

export async function POST(req:Request){
 try{
  const user=await signedIn();
  if(!user)return json({error:"Sign in to request your Blueprint."},401);
  if(!sameOrigin(req))return json({error:"Invalid request origin."},403);
  const data=await req.json().catch(()=>null);
  if(data?.requestReview!==true)return json({error:"Confirm that you want to submit your saved Discovery for review."},400);
  const access=await paidAccess(user.id);
  if(!access.discovery)return json({error:"A verified Discovery purchase is required."},403);
  const c=await candidate(user.id,typeof user.user_metadata?.full_name==="string"?user.user_metadata.full_name:"",access.tier,access.paidIds,user.app_metadata?.dbd_test_fixture===true);
  if(!c.report||!c.sourceChecksum)return json({error:c.reason||"Complete Discovery first."},409);
  const db=admin();
  const prior=await db.from(table).select("id,status").eq("user_id",user.id).eq("source_checksum",c.sourceChecksum).maybeSingle();
  if(prior.error)throw prior.error;
  if(prior.data){
   if(prior.data.status!=="SUPERSEDED")return json({status:prior.data.status,id:prior.data.id});
   const reviewed=await db.from(table).select("id,status").eq("user_id",user.id).eq("supersedes_id",prior.data.id).single();
   if(reviewed.error)throw reviewed.error;
   return json(reviewed.data);
  }
  // Bound storage and rendering abuse; do not overwrite older report versions.
  const count=await db.from(table).select("id",{count:"exact",head:true}).eq("user_id",user.id).is("supersedes_id",null);
  if(count.error)throw count.error;
  if((count.count||0)>=10)return json({error:"Please contact support for additional Blueprint versions."},429);
  if(access.tier==="OPPORTUNITY_INTELLIGENCE"&&Buffer.byteLength(JSON.stringify(c.report))>950000)return json({error:"Your report requires additional review before PDF delivery."},422);
  let bytes:Uint8Array;
  try{bytes=await renderDiscoveryPDF(c.report)}catch{return json({error:"Your PDF could not be rendered safely. Your saved Discovery remains intact; contact support for review."},422)}
  if(bytes.length>3000000)return json({error:"Your report requires additional review before PDF delivery."},422);
  const result=await db.from(table).insert({user_id:user.id,tier:access.tier,source_checksum:c.sourceChecksum,
   checksum:digest(bytes),renderer_version:RENDERER_VERSION,review_context:access.tier==="OPPORTUNITY_INTELLIGENCE"?c.report:null,pdf_base64:Buffer.from(bytes).toString("base64")}).select("id,status").single();
  if(result.error){
   if(result.error.code==="23505"){
    const existing=await db.from(table).select("id,status").eq("user_id",user.id).eq("source_checksum",c.sourceChecksum).single();
    if(!existing.error)return json({id:existing.data.id,status:existing.data.status});
   }
   throw result.error;
  }
  return json({status:result.data.status,id:result.data.id},201);
 }catch{return json({error:"Unable to submit your Blueprint for review. Saved Discovery remains intact."},503)}
}
