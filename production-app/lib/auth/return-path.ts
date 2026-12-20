// Allow only intentional, same-site post-authentication destinations. Avoid URL
// parser normalization of tabs, escaped separators or protocol-relative paths.
const allowed=new Set(["/dashboard","/pricing","/auth/update-password","/start"]);
export function safeAuthReturnPath(value:unknown){
 return typeof value==="string"&&allowed.has(value)?value:"/dashboard";
}
