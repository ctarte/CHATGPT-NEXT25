import "server-only";
import {createHash} from "node:crypto";
import {admin} from "@/lib/server/development-admin";
import type {DiscoveryRecord} from "@/lib/discovery/record";
import type {LiveIntelligencePackage} from "@/lib/discovery/liveIntelligenceWorkflow";
type EvidencePatch=Pick<LiveIntelligencePackage,"dossier","readiness","decisionBrief">;
function canonical(value:unknown):string{
 if(value===null||typeof value!=="object")return JSON.stringify(value)??"null";
 if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
 const obj=value as Record<string,unknown>;
 return "{"+Object.keys(obj).filter(k=>obj[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+canonical(obj[k])).join(",")+"}";
}
export const evidenceDigest=(value:unknown)=>createHash("sha256").update(canonical(value)).digest("hex");
export async function saveVerifiedResearch(userId:string,path:"CAREER"|"BUSINESS"|"BOTH",pkg:LiveIntelligencePackage){
 const result:EvidencePatch=JSON.parse(JSON.stringify({dossier:pkg.dossier,readiness:pkg.readiness,decisionBrief:pkg.decisionBrief}));
 if(Buffer.byteLength(JSON.stringify(result))>750000)throw Error("Research result exceeds safe storage size.");
 const r=await admin().from("dbd_opportunity_research_results").insert({
  user_id:userId,opportunity:pkg.opportunity,path,provider:"BRAVE",result,result_checksum:evidenceDigest(result),generated_at:pkg.generatedAt
 });
 if(r.error)throw r.error;
}
// Replace rather than merge customer-writable evidence. The search outcome
// remains an auditable input to human review, not a verified earnings promise.
export async function verifiedResearchRecord(record:DiscoveryRecord,userId:string,allowFixture=false):Promise<DiscoveryRecord>{
 const fields:Pick<DiscoveryRecord,"evidenceDossiers"|"readiness"|"decisionBriefs">={evidenceDossiers:{},readiness:{},decisionBriefs:{}};
 const q=await admin().from("dbd_latest_opportunity_research_results").select("opportunity,result,result_checksum,provider,generated_at,id")
  .eq("user_id",userId).in("provider",allowFixture&&process.env.VERCEL_ENV==="preview"?["BRAVE","DEVELOPMENT_FIXTURE"]:["BRAVE"])
  .order("generated_at",{ascending:false}).order("id",{ascending:false}).limit(201);
 if(q.error||!q.data||q.data.length>200)throw Error("Stored research lookup exceeds the review boundary.");
 const seen=new Set<string>();
 for(const row of q.data||[]){
  if(seen.has(row.opportunity))continue;seen.add(row.opportunity);
  if(evidenceDigest(row.result)!==row.result_checksum)throw Error("Stored evidence integrity verification failed.");
  const payload=row.result as EvidencePatch;
  if(payload.dossier?.opportunity!==row.opportunity||payload.decisionBrief?.title!==row.opportunity)continue;
  // Use defineProperty-safe object spread so a custom direction cannot modify
  // the prototype or introduce another customer's data.
  fields.evidenceDossiers={...fields.evidenceDossiers,[row.opportunity]:payload.dossier};
  fields.readiness={...fields.readiness,[row.opportunity]:payload.readiness};
  fields.decisionBriefs={...fields.decisionBriefs,[row.opportunity]:payload.decisionBrief};
 }
 return {...record,...fields};
}
