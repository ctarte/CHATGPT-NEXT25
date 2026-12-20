import {operator,admin,table,json,UUID,SHA,sameOrigin,pdfResponse,paidAccess,canReadTier} from "@/lib/server/blueprint-delivery";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function POST(req:Request,{params}:{params:Promise<{blueprintId:string}>}){
 try{
  const reviewer=await operator();
  if(!reviewer||!sameOrigin(req))return json({error:"Reviewer authorization required."},403);
  const {blueprintId}=await params;
  if(!UUID.test(blueprintId))return json({error:"Blueprint not available."},404);
  const body=await req.json().catch(()=>null);
  if(body?.approve!==true||typeof body?.checksum!=="string"||!SHA.test(body.checksum)||typeof body?.notes!=="string"||body.notes.trim().length<10||body.notes.length>2000)
   return json({error:"Confirm approval of the exact reviewed PDF and record your QA notes."},400);
  const db=admin();
  const {data:row,error}=await db.from(table).select("user_id,tier,status,checksum,pdf_base64").eq("id",blueprintId).maybeSingle();
  if(error)throw error;
  if(!row||row.user_id===reviewer.id)return json({error:"Blueprint not available."},404);
  if(row.status!=="PENDING_REVIEW"||row.checksum!==body.checksum||pdfResponse(row,true).status!==200)return json({error:"Review version has changed or is already processed."},409);
  if(!canReadTier(await paidAccess(row.user_id),row.tier))return json({error:"Customer entitlement could not be verified."},409);
  const result=await db.from(table).update({status:"APPROVED",approved_by:reviewer.id,approved_at:new Date().toISOString(),qa_notes:body.notes.trim()})
   .eq("id",blueprintId).eq("status","PENDING_REVIEW").eq("checksum",body.checksum).select("id,status").maybeSingle();
  if(result.error)throw result.error;
  if(!result.data)return json({error:"Review version has changed."},409);
  return json(result.data);
 }catch{return json({error:"Unable to record Blueprint review."},503)}
}
