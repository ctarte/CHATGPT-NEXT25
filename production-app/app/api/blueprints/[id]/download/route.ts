import {signedIn,admin,table,json,paidAccess,canReadTier,pdfResponse,UUID} from "@/lib/server/blueprint-delivery";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
 try{
  const user=await signedIn();if(!user)return json({error:"Sign in to download your Blueprint."},401);
  const {id}=await params;if(!UUID.test(id))return json({error:"Blueprint not available."},404);
  const access=await paidAccess(user.id);
  if(!access.discovery)return json({error:"Blueprint not available."},404);
  const {data,error}=await admin().from(table).select("tier,pdf_base64,checksum").eq("id",id).eq("user_id",user.id).eq("status","RELEASED").maybeSingle();
  if(error)throw error;
  if(!data||!canReadTier(access,data.tier))return json({error:"Blueprint not available."},404);
  if(!canReadTier(await paidAccess(user.id),data.tier))return json({error:"Blueprint not available."},404);
  return pdfResponse(data);
 }catch{return json({error:"Blueprint delivery is temporarily unavailable."},503)}
}
