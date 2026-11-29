// Development branch only: no shared or production credential fallback.
export function developmentPublicConfig(){
 const url=process.env.NEXT_PUBLIC_DBD_DEVELOPMENT_SUPABASE_URL;
 const key=process.env.NEXT_PUBLIC_DBD_DEVELOPMENT_SUPABASE_PUBLISHABLE_KEY;
 if(url!=="https://gkscvibcubqkzehvxmjn.supabase.co"||!key||!key.startsWith("sb_publishable_"))
  throw new Error("Isolated Development Supabase configuration missing or invalid.");
 return {url,key};
}
