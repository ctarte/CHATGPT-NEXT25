import {operator,admin,table,json,UUID,SHA,sameOrigin,pdfResponse,paidAccess,canReadTier,digest} from "@/lib/server/blueprint-delivery";
import {RENDERER_VERSION,REVIEWED_RENDERER_VERSION,renderDiscoveryPDF,type ReportContent} from "@/lib/report/discovery-pdf";
import {validateSourceReview,withSourceReview,type ReviewAudit} from "@/lib/report/source-review";
import {evidenceDigest} from "@/lib/server/opportunity-research";
export const dynamic="force-dynamic";
export const runtime="nodejs";
async function load(id:string,reviewerId:string){
 if(!UUID.test(id))return {error:json({error:"Blueprint not available."},404)};
 const {data:row,error}=await admin().from(table).select("id,user_id,tier,status,checksum,pdf_base64,renderer_version,source_checksum,review_context").eq("id",id).maybeSingle();
 if(error)throw error;
 if(!row||row.user_id===reviewerId)return {error:json({error:"Blueprint not available."},404)};
 if(row.tier!=="OPPORTUNITY_INTELLIGENCE"||row.status!=="PENDING_REVIEW"||row.renderer_version!==RENDERER_VERSION)return {error:json({error:"This source-review draft is no longer available."},409)};
 if(!canReadTier(await paidAccess(row.user_id),row.tier))return {error:json({error:"Customer entitlement could not be verified."},409)};
 const report=row.review_context as ReportContent|null;
 if(!report||report.tier!==row.tier||!report.reviewSources?.length||evidenceDigest({renderer:RENDERER_VERSION,report})!==row.source_checksum||pdfResponse(row,true).status!==200)return {error:json({error:"The frozen report could not be verified."},409)};
 return {row,report};
}
export async function GET(_req:Request,{params}:{params:Promise<{blueprintId:string}>}){
 try{
  const reviewer=await operator();if(!reviewer)return json({error:"Reviewer authorization required."},403);
  const {blueprintId}=await params;
  const result=await load(blueprintId,reviewer.id);if(result.error)return result.error;
  return json({checksum:result.row.checksum,sources:result.report.reviewSources});
 }catch{return json({error:"Unable to load source review."},503)}
}
export async function POST(req:Request,{params}:{params:Promise<{blueprintId:string}>}){
 try{
  const reviewer=await operator();if(!reviewer||!sameOrigin(req))return json({error:"Reviewer authorization required."},403);
  const body=await req.json().catch(()=>null);
  if(typeof body?.checksum!=="string"||!SHA.test(body.checksum))return json({error:"Confirm the exact source-review draft."},400);
  const {blueprintId}=await params;
  const result=await load(blueprintId,reviewer.id);if(result.error)return result.error;
  if(body.checksum!==result.row.checksum)return json({error:"Review version has changed."},409);
  const findings=validateSourceReview(result.report,body.findings);
  if(!findings)return json({error:"Use one to eight distinct report sources; attest to checking each and record the document date (or unknown), observation, customer implication, limitation and next verification step."},400);
  const audit:ReviewAudit={reviewerId:reviewer.id,reviewedAt:new Date().toISOString(),baseChecksum:result.row.checksum,findings};
  const reviewed=withSourceReview(result.report,audit);
  let bytes:Uint8Array;
  try{bytes=await renderDiscoveryPDF(reviewed)}catch{return json({error:"The revised PDF could not be rendered safely."},422)}
  if(bytes.length>3000000)return json({error:"The revised report exceeds the safe delivery size."},422);
  if(!canReadTier(await paidAccess(result.row.user_id),result.row.tier))return json({error:"Customer entitlement could not be verified."},409);
  const {data,error}=await admin().rpc("dbd_create_reviewed_blueprint",{p_base_id:blueprintId,p_base_checksum:body.checksum,p_source_checksum:evidenceDigest({renderer:REVIEWED_RENDERER_VERSION,base:result.row.source_checksum,audit}),p_pdf_checksum:digest(bytes),p_pdf_base64:Buffer.from(bytes).toString("base64"),p_review_findings:audit});
  if(error)throw error;
  return data?.[0]?json(data[0],201):json({error:"Review version has already changed."},409);
 }catch{return json({error:"Unable to create the source-reviewed Blueprint."},503)}
}
