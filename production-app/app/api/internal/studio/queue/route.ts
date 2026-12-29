import {operator,admin,table,json} from "@/lib/server/blueprint-delivery";
export const dynamic="force-dynamic";
export async function GET(){
 try{
  const reviewer=await operator();if(!reviewer)return json({error:"Reviewer authorization required."},403);
  const {data,error}=await admin().from(table).select("id,user_id,tier,status,checksum,requested_at,approved_at,renderer_version,supersedes_id")
   .neq("user_id",reviewer.id).in("status",["PENDING_REVIEW","APPROVED"]).order("requested_at").limit(100);
  if(error)throw error;
  return json({role:reviewer.role,reports:data||[]});
 }catch{return json({error:"Unable to load Blueprint review queue."},503)}
}
