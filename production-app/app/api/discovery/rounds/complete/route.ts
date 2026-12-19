import {NextResponse} from "next/server";
import {createClient as createAdminClient} from "@supabase/supabase-js";
import {createClient} from "@/lib/supabase/server";
import {developmentPublicConfig} from "@/lib/supabase/development-config";
import {getPurchaseAccess} from "@/lib/entitlements";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const messages:Record<string,string>={
 ACCESS_REQUIRED:"A verified Discovery purchase is required before opening another round.",
 DISCOVERY_REQUIRED:"Complete your first Discovery answers before continuing.",
 DISCOVERY_FINISHED:"Your Discovery rounds have already been completed. Your working Blueprint remains available.",
 ALLOWANCE_EXHAUSTED:"Your three initial rounds and two refinements have been used.",
 ROUND_CONFLICT:"Your Discovery has changed in another session. Reload to continue from your saved progress.",
 ROUND_NOT_READY:"Finish reviewing the current round and its questions before continuing.",
 REACTION_REQUIRED:"Please react to at least one idea in this round so we know how to refine the next search.",
 REFINEMENT_FEEDBACK_REQUIRED:"Tell us what needs to change before requesting a refinement.",
 ROUND_IDEAS_REPEATED:"The search produced previously completed ideas. Please contact support before using another round.",
 REQUEST_CONFLICT:"This request conflicts with an earlier completed round. Please reload."
};

export async function POST(req:Request){
 try{
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)return NextResponse.json({code:"AUTH_REQUIRED",error:"Sign in to continue your Discovery."},{status:401});
  const access=await getPurchaseAccess();
  if(!access.verified)return NextResponse.json({code:"ACCESS_VERIFICATION_UNAVAILABLE",error:"Your purchase could not be verified."},{status:503});
  if(!access.discovery)return NextResponse.json({code:"ACCESS_REQUIRED",error:messages.ACCESS_REQUIRED},{status:403});
  let body:unknown;
  try{body=await req.json()}catch{return NextResponse.json({code:"INVALID_REQUEST",error:"Invalid round request."},{status:400})}
  if(!body||typeof body!=="object")return NextResponse.json({code:"INVALID_REQUEST",error:"Invalid round request."},{status:400});
  const r=body as Record<string,unknown>;
  if(typeof r.round!=="number"||!Number.isSafeInteger(r.round)||r.round<1||r.round>5||
    typeof r.requestKey!=="string"||!UUID.test(r.requestKey)||
    typeof r.goal!=="string"||!["continue","refine","finish"].includes(r.goal)||
    typeof r.feedback!=="string"||r.feedback.length>2000)
    return NextResponse.json({code:"INVALID_REQUEST",error:"Invalid round request."},{status:400});
  const {url}=developmentPublicConfig();
  const key=process.env.DBD_DEVELOPMENT_SUPABASE_SECRET_KEY;
  if(process.env.VERCEL_ENV!=="preview"||!key?.startsWith("sb_secret_"))
   return NextResponse.json({code:"ROUND_SERVICE_UNAVAILABLE",error:"The isolated round service is unavailable."},{status:503});
  const admin=createAdminClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await admin.rpc("dbd_complete_discovery_round",{
   p_user_id:user.id,p_round:r.round,p_request_key:r.requestKey,p_goal:r.goal,p_feedback:r.feedback
  });
  if(error||!data||typeof data.status!=="string"){
   console.error("Discovery round completion unavailable",{code:error?.code||"unknown"});
   return NextResponse.json({code:"ROUND_SERVICE_UNAVAILABLE",error:"Your round service is not available yet. Your saved answers remain intact."},{status:503});
  }
  const code=data.status as string;
  if(["ADVANCED","FINISHED","ALREADY_RECORDED"].includes(code))return NextResponse.json({status:code},{headers:{"Cache-Control":"private, no-store"}});
  return NextResponse.json({code,error:messages[code]||"Unable to complete this Discovery round."},{status:code==="ACCESS_REQUIRED"?403:code==="INVALID_REQUEST"?400:409});
 }catch{return NextResponse.json({code:"ROUND_SERVICE_UNAVAILABLE",error:"Unable to verify your Discovery round."},{status:503})}
}
