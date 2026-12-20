import {getPurchaseAccess} from "@/lib/entitlements";
import {NextResponse} from "next/server";
import {loadDiscoveryRecord,saveDiscoveryRecord} from "../../../lib/discovery/persistence";
import type {DiscoveryRecord} from "../../../lib/discovery/record";
const MAX_BYTES=250_000;
function validRecord(x:unknown):x is DiscoveryRecord{
 if(!x||typeof x!=="object")return false;
 const r=x as Record<string,unknown>;
 return [1,2].includes(Number(r.version))&&typeof r.startingPoint==="string"&&Array.isArray(r.wantMore)&&Array.isArray(r.wantLess)&&Array.isArray(r.seen)&&typeof r.reactions==="object"&&typeof r.rejectionReasons==="object"&&typeof r.knowledge==="object"&&typeof r.fieldActions==="object"&&Array.isArray(r.briefsOpened);
}
export const dynamic="force-dynamic";
export const revalidate=0;
export async function GET(){try{const access=await getPurchaseAccess();if(access.authenticated&&!access.verified)return NextResponse.json({error:"Unable to verify purchase access."},{status:503});if(access.reviewHold)return NextResponse.json({error:"Your purchase is under review. Saved Discovery remains intact.",code:"PAYMENT_REVIEW_REQUIRED"},{status:403});const record=await loadDiscoveryRecord();return NextResponse.json({record:record??null})}catch(e){const m=e instanceof Error?e.message:"Unable to load discovery record.";return NextResponse.json({error:m},{status:m.includes("Authentication")?401:500})}}
export async function PUT(req:Request){try{const access=await getPurchaseAccess();if(access.authenticated&&!access.verified)return NextResponse.json({error:"Unable to verify purchase access."},{status:503});if(access.reviewHold)return NextResponse.json({error:"Your purchase is under review. Saved Discovery remains intact.",code:"PAYMENT_REVIEW_REQUIRED"},{status:403});const raw=await req.text();if(raw.length>MAX_BYTES)return NextResponse.json({error:"Discovery record is too large."},{status:413});const record=JSON.parse(raw) as unknown;if(!validRecord(record))return NextResponse.json({error:"Invalid or unsupported discovery record."},{status:400});// Fail closed on client-driven round progression until transactional purchase-bound
 // completion events are available. Existing same-round edits remain permitted.
 const requestedRound=(record as DiscoveryRecord).round;
 if(!Number.isSafeInteger(requestedRound)||requestedRound<1||requestedRound>5)
  return NextResponse.json({error:"Invalid Discovery round."},{status:400});
 // The browser also stores a round inside progress. Do not allow two conflicting
 // round numbers to be persisted as a way around the primary round guard.
 const progressRound=(record as DiscoveryRecord).progress?.round;
 if(progressRound!==undefined&&progressRound!==requestedRound)
  return NextResponse.json({error:"Discovery progress round does not match the active round."},{status:400});
 const existing=await loadDiscoveryRecord();
 const storedRound=existing?.record?.round;
 if(existing&&(!Number.isSafeInteger(storedRound)||requestedRound!==storedRound))
  return NextResponse.json({error:"Round changes require verified server authorization.",code:"ROUND_ADVANCEMENT_NOT_ENABLED"},{status:409});
 if(!existing&&requestedRound!==1)
  return NextResponse.json({error:"A new Discovery must begin at round one.",code:"ROUND_ADVANCEMENT_NOT_ENABLED"},{status:409});
 await saveDiscoveryRecord({...record,version:2});return NextResponse.json({saved:true})}catch(e){const m=e instanceof Error?e.message:"Unable to save discovery record.";return NextResponse.json({error:m},{status:m.includes("Authentication")?401:500})}}
