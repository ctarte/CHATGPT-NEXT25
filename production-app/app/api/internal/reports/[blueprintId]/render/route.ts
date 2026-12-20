import {operator,admin,table,json,UUID,pdfResponse} from "@/lib/server/blueprint-delivery";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(_req:Request,{params}:{params:Promise<{blueprintId:string}>}){
 try{
  const reviewer=await operator();if(!reviewer)return json({error:"Reviewer authorization required."},403);
  const {blueprintId}=await params;if(!UUID.test(blueprintId))return json({error:"Blueprint not available."},404);
  const result=await admin().from(table).select("user_id,pdf_base64,checksum").eq("id",blueprintId).maybeSingle();
  if(result.error)throw result.error;
  if(!result.data||result.data.user_id===reviewer.id)return json({error:"Blueprint not available."},404);
  return pdfResponse(result.data,true);
 }catch{return json({error:"Unable to retrieve review draft."},503)}
}
