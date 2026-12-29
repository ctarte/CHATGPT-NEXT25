import type {ReportContent,ReviewSource} from "./discovery-pdf";
type Finding={source:ReviewSource;sourceDate:string;observation:string;implication:string;limitation:string;nextAction:string};
export type ReviewAudit={reviewerId:string;reviewedAt:string;baseChecksum:string;findings:Finding[]};
const fields=["observation","implication","limitation","nextAction"] as const;
const clean=(v:unknown)=>typeof v==="string"?v.replace(/[\u0000-\u001f\u007f]/g," ").trim():"";
export function validateSourceReview(report:ReportContent,input:unknown):Finding[]|null{
 if(!report.reviewSources?.length||!Array.isArray(input)||input.length<1||input.length>8)return null;
 const findings:Finding[]=[],urls=new Set<string>();
 for(const raw of input){
  if(!raw||typeof raw!=="object"||!Number.isInteger(raw.sourceIndex)||raw.attested!==true)return null;
  const source=report.reviewSources[raw.sourceIndex];
  if(!source||urls.has(source.url))return null;
  let url:URL;try{url=new URL(source.url);if(!["https:","http:"].includes(url.protocol)||url.username||url.password)return null}catch{return null}
  const sourceDate=clean(raw.sourceDate);
  if(sourceDate!=="UNKNOWN"&&(!/^\d{4}-\d{2}-\d{2}$/.test(sourceDate)||!Number.isFinite(Date.parse(sourceDate))||new Date(sourceDate).toISOString().slice(0,10)!==sourceDate||sourceDate>new Date().toISOString().slice(0,10)))return null;
  const values=Object.fromEntries(fields.map(k=>[k,clean(raw[k])])) as Record<typeof fields[number],string>;
  if(fields.some(k=>values[k].length<15||values[k].length>500))return null;
  urls.add(source.url);findings.push({source,sourceDate,...values});
 }
 return findings;
}
export function withSourceReview(report:ReportContent,audit:ReviewAudit):ReportContent{
 const paragraphs=[
  "These observations were checked against the linked source pages on "+audit.reviewedAt.slice(0,10)+". They are specific signals, not a comprehensive market study or a guarantee of personal feasibility. Candidate assessments and unresolved questions remain in the appendix.",
  ...audit.findings.flatMap(({source,sourceDate,observation,implication,limitation,nextAction})=>[
   "Reviewed finding: "+source.opportunity+" · "+source.lens+(source.scope&&source.scope!=="SHARED"?" · "+source.scope:""),
   "What the source shows: "+observation,
   "What this means for you: "+implication,
   "Limit or counter-evidence: "+limitation,
   "Your next verification step: "+nextAction,
   "Source (checked by reviewer): "+source.label+" · "+source.url+(sourceDate==="UNKNOWN"?" · Document date not established":" · Reviewed source date: "+sourceDate)
  ])
 ];
 const chapters=report.chapters.flatMap(ch=>ch.title==="Your next 90 days"?[{title:"Source-checked findings and what they mean for you",paragraphs},{...ch,paragraphs:ch.paragraphs.map(p=>p.startsWith("Days 31–60")?p+" Use the specific source-checked verification steps in the preceding section to guide your interviews and pilot.":p)}]:[ch]);
 return {...report,chapters};
}
