import "server-only";
import {createClient as createAdminClient} from "@supabase/supabase-js";
import {developmentPublicConfig} from "@/lib/supabase/development-config";
export const noStore={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
export function admin(){
 const {url}=developmentPublicConfig(),key=process.env.DBD_DEVELOPMENT_SUPABASE_SECRET_KEY;
 if(process.env.VERCEL_ENV!=="preview"||!key?.startsWith("sb_secret_"))throw new Error("Isolated Development service unavailable.");
 return createAdminClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
export function sameOrigin(req:Request){
 const origin=req.headers.get("origin");return origin===new URL(req.url).origin;
}
