import {operator,admin,table,json,UUID,SHA,sameOrigin,pdfResponse,paidAccess,canReadTier} from "@/lib/server/blueprint-delivery";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function POST(req:Request,{params}:{params:Promise<{blueprintId:string}>}){
 try{
  const reviewer=await operator();
  if(reviewer?.role!=="admin"||!sameOrigin(req))return json({error:"Release administrator authorization required."},403);
  const {blueprintId}=await params;if(!UUID.test(blueprintId))return json({error:"Blueprint not available."},404);
  const body=await req.json().catch(()=>null);
  if(body?.release!==true||typeof body?.checksum!=="string"||!SHA.test(body.checksum))return json({error:"Confirm release of the exact approved PDF."},400);
  const db=admin();
  const {data:row,error}=await db.from(table).select("user_id,tier,status,checksum,pdf_base64,approved_at,approved_by").eq("id",blueprintId).maybeSingle();
  if(error)throw error;
  if(!row||row.user_id===reviewer.id)return json({error:"Blueprint not available."},404);
  if(row.status!=="APPROVED"||!row.approved_at||!row.approved_by||row.checksum!==body.checksum||pdfResponse(row,true).status!==200)return json({error:"An approved, integrity-verified PDF is required before release."},409);
  if(!canReadTier(await paidAccess(row.user_id),row.tier))return json({error:"Customer entitlement could not be verified."},409);
  const result=await db.from(table).update({status:"RELEASED",released_by:reviewer.id,released_at:new Date().toISOString()})
   .eq("id",blueprintId).eq("status","APPROVED").eq("checksum",body.checksum).select("id,status").maybeSingle();
  if(result.error)throw result.error;
  return result.data?json(result.data):json({error:"Release version has changed."},409);
 }catch{return json({error:"Unable to release Blueprint."},503)}
}
