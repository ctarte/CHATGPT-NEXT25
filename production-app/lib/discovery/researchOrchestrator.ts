import type {EvidenceLens,EvidenceSource} from "./evidence";
import type {NormalizedFinding,ResearchJob} from "./liveResearch";
import type {ResearchQuery} from "./researchIntelligence";
import type {OpportunityIntelligence} from "./opportunityIntelligence";
import {uniqueEvidenceURLs,distinctEvidence,isCurrentEvidence,higherAuthority} from "./researchEvidencePolicy";

export type ResearchTask={
 id:string;
 lens:EvidenceLens;
 query:string;
 purpose:"PRIMARY"|"CONTRADICTION"|"REFRESH"|"GAP";
 priority:1|2|3|4|5;
};

export function dedupeSources(sources:EvidenceSource[]){return uniqueEvidenceURLs(sources)}
export function sourceIsStale(source:EvidenceSource,freshnessDays:number,now=new Date()){return !isCurrentEvidence(source,freshnessDays,now)}

export function nextResearchTasks(job:ResearchJob,findings:NormalizedFinding[],now=new Date()):ResearchTask[]{
 const tasks:ResearchTask[]=[];
 job.plan.queries.forEach((q:ResearchQuery,index)=>{
  const key=(q.scope||"SHARED")+"-"+q.lens+"-"+index;
  const matching=findings.filter(f=>f.lens===q.lens&&(f.scope||"SHARED")===(q.scope||"SHARED"));
  const sources=dedupeSources(matching.flatMap(f=>f.sources));
  const fresh=distinctEvidence(sources.filter(s=>s.supports!=="CONTEXT"&&!sourceIsStale(s,q.freshnessDays,now)));
  if(!matching.length)tasks.push({id:job.id+"-"+key+"-gap",lens:q.lens,query:q.searches[0],purpose:"GAP",priority:5});
  else if(matching.some(f=>f.status==="UNRESOLVED"||f.status==="MIXED")||fresh.length<q.minimumIndependentSources||!fresh.some(higherAuthority))
   tasks.push({id:job.id+"-"+key+"-primary",lens:q.lens,query:q.searches[Math.min(index,q.searches.length-1)]||q.searches[0],purpose:fresh.length?"GAP":"REFRESH",priority:4});
  if(q.contradictionSearch&&q.lens==="COUNTER_EVIDENCE"&&!fresh.some(s=>s.supports==="CHALLENGES"))
   tasks.push({id:job.id+"-"+key+"-challenge",lens:q.lens,query:q.contradictionSearch,purpose:"CONTRADICTION",priority:5});
 });
 return tasks.sort((a,b)=>b.priority-a.priority);
}

export type DiscoveryReentry={
 shouldReenter:boolean;
 reason:"CONTRADICTED"|"MIXED"|"UNRESOLVED"|"NONE";
 instruction:string;
 preserve:string[];
 challenge:string[];
};

export function discoveryReentry(intel:OpportunityIntelligence):DiscoveryReentry{
 const contradicted=intel.dossier.items.filter(i=>i.status==="CONTRADICTED");
 const mixed=intel.dossier.items.filter(i=>i.status==="MIXED");
 const unresolved=intel.dossier.items.filter(i=>i.status==="UNRESOLVED");
 if(contradicted.length)return {shouldReenter:true,reason:"CONTRADICTED",instruction:"Redesign the opportunity around the parts that still fit the person while removing the assumptions contradicted by outside evidence.",preserve:["positive discovery reactions","desired life conditions","transferable strengths"],challenge:contradicted.map(i=>`${i.lens}: ${i.finding||i.question}`)};
 if(mixed.length)return {shouldReenter:true,reason:"MIXED",instruction:"Generate a lower-risk variation that can be tested where research is genuinely mixed.",preserve:["core attraction","positive evidence"],challenge:mixed.map(i=>`${i.lens}: ${i.uncertainty||i.question}`)};
 if(unresolved.length)return {shouldReenter:false,reason:"UNRESOLVED",instruction:"Do not redesign yet. Resolve the highest-value evidence gaps first.",preserve:["current hypothesis"],challenge:unresolved.map(i=>i.nextVerification||i.question)};
 return {shouldReenter:false,reason:"NONE",instruction:"The evidence layer does not require a Discovery reset. Proceed to a controlled test.",preserve:["full Discovery Record","evidence dossier"],challenge:[]};
}
