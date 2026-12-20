import "server-only";
import {createHash} from "node:crypto";
import {NextResponse} from "next/server";
import {createClient as createAdminClient} from "@supabase/supabase-js";
import {createClient} from "@/lib/supabase/server";
import {developmentPublicConfig} from "@/lib/supabase/development-config";
import {compileDiscoveryReport,RENDERER_VERSION,type DeliveryTier} from "@/lib/report/discovery-pdf";
import type {DiscoveryRecord} from "@/lib/discovery/record";

export const table="discovery_blueprint_deliveries";
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SHA=/^[0-9a-f]{64}$/;
export const noStore={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
export function json(body:Record<string,unknown>,status=200){return NextResponse.json(body,{status,headers:noStore})}
export function admin(){
 const {url}=developmentPublicConfig(),key=process.env.DBD_DEVELOPMENT_SUPABASE_SECRET_KEY;
 if(process.env.VERCEL_ENV!=="preview"||!key?.startsWith("sb_secret_"))throw new Error("Isolated Blueprint service unavailable.");
 return createAdminClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
export async function signedIn(){
 const db=await createClient();
 const {data:{user},error}=await db.auth.getUser();
 return error?null:user;
}
export async function operator(){
 const user=await signedIn(),role=user?.app_metadata?.dbd_blueprint_role;
 return user&&(role==="reviewer"||role==="admin")?{id:user.id,role}:null;
}
export function sameOrigin(req:Request){
 const origin=req.headers.get("origin");return origin===new URL(req.url).origin;
}
export function digest(data:string|Uint8Array){return createHash("sha256").update(data).digest("hex")}
export async function paidAccess(userId:string){
 const db=admin();
 const {data,error}=await db.from("purchase_entitlements").select("id,entitlement").eq("user_id",userId).eq("payment_status","paid");
 if(error)throw error;
 const tags=new Set((data||[]).map(x=>x.entitlement));
 const full=tags.has("FOUNDING_CLIENT")||tags.has("OPPORTUNITY_INTELLIGENCE");
 const discovery=full||tags.has("DISCOVERY");
 const premium=full||(tags.has("DISCOVERY")&&tags.has("OPPORTUNITY_INTELLIGENCE_UPGRADE"));
 return {discovery,premium,paidIds:(data||[]).map(x=>x.id),tier:(premium?"OPPORTUNITY_INTELLIGENCE":"DISCOVERY") as DeliveryTier};
}
export async function candidate(userId:string,name:string,tier:DeliveryTier,paidIds:string[]){
 if(!paidIds.length)return {reason:"A verified purchase is required.",report:null,sourceChecksum:null};
 const db=admin();
 const {data:participation,error:ledgerError}=await db.from("discovery_participations").select("id")
  .eq("user_id",userId).in("purchase_entitlement_id",paidIds).not("finished_at","is",null).limit(1).maybeSingle();
 if(ledgerError)throw ledgerError;
 if(!participation)return {reason:"Finish your Discovery rounds before requesting final review.",report:null,sourceChecksum:null};
 const {data,error}=await db.from("discovery_records").select("record").eq("user_id",userId).maybeSingle();
 if(error)throw error;
 if(!data?.record)return {reason:"Complete your saved Discovery before requesting final review.",report:null,sourceChecksum:null};
 const result=compileDiscoveryReport(data.record as DiscoveryRecord,name,tier);
 return {...result,sourceChecksum:result.report?digest(JSON.stringify({renderer:RENDERER_VERSION,report:result.report})):null};
}
export function pdfResponse(row:{pdf_base64:string;checksum:string},draft=false){
 const bytes=Buffer.from(row.pdf_base64,"base64");
 if(!bytes.length||bytes.length>3000000||bytes.subarray(0,5).toString()!=="%PDF-"||digest(bytes)!==row.checksum)
  return json({error:"The document could not be verified. Please contact support."},503);
 return new Response(new Uint8Array(bytes).buffer,{headers:{...noStore,"Content-Type":"application/pdf",
  "Content-Disposition":'attachment; filename="'+(draft?"DBD-Blueprint-Review.pdf":"Discovered-by-Design-Blueprint.pdf")+'"',"Content-Length":String(bytes.length)}});
}
export function canReadTier(access:{discovery:boolean;premium:boolean},tier:string){
 return access.discovery&&(tier==="DISCOVERY"||tier==="OPPORTUNITY_INTELLIGENCE"&&access.premium);
}
