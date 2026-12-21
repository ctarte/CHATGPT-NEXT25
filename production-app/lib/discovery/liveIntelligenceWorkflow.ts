import type {EvidenceDossier} from "./evidence";
import {createEvidenceDossier} from "./evidence";
import {buildResearchPlan,type ResearchQuery} from "./researchIntelligence";
import {createResearchJob,type RawResearchResult,type NormalizedFinding,synthesizeFinding} from "./liveResearch";
import {assembleOpportunityIntelligence,type OpportunityIntelligence} from "./opportunityIntelligence";
import {nextResearchTasks,discoveryReentry} from "./researchOrchestrator";
import {buildReadiness,type OpportunityReadiness} from "./readiness";
import {executiveReadinessBrief} from "./readinessBrief";
import {buildOpportunityDecisionPage,type OpportunityDecisionPage} from "./decisionPage";
import {designExperiment,type Experiment} from "./experimentDesigner";
import type {ExperimentResult,ExperimentInterpretation} from "./experimentLearning";

export type ResearchProvider=(
 query:ResearchQuery & {opportunity:string;path:"CAREER"|"BUSINESS"|"BOTH"}
)=>Promise<RawResearchResult[]>;

export type LiveIntelligencePackage={
 opportunity:string;
 dossier:EvidenceDossier;
 intelligence:OpportunityIntelligence;
 readiness:OpportunityReadiness;
 decisionBrief:OpportunityDecisionPage;
 researchComplete:boolean;
 remainingResearch:ReturnType<typeof nextResearchTasks>;
 generatedAt:string;
};

export async function runLiveIntelligence(input:{
 opportunity:string;
 path:"CAREER"|"BUSINESS"|"BOTH";
 provider:ResearchProvider;
 experiment?:Experiment;
 savedExperiment?:{test:string;time:string};
 result?:ExperimentResult;
 interpretation?:ExperimentInterpretation;
 now?:Date;
}):Promise<LiveIntelligencePackage>{
 const now=input.now||new Date();
 const base=createEvidenceDossier(input.opportunity,input.path);
 const plan=buildResearchPlan(input.opportunity,input.path,now);
 const job=createResearchJob(`research-${now.getTime()}`,plan,now.toISOString());
 const findings:NormalizedFinding[]=[];
 for(const q of plan.queries){
  const raw=await input.provider({...q,opportunity:input.opportunity,path:input.path});
  const finding=synthesizeFinding(q,raw,now);
  findings.push({...finding,scope:q.scope});
 }
 const intelligence=assembleOpportunityIntelligence(job,base,findings,now.toISOString());
 const remainingResearch=nextResearchTasks(intelligence.job,intelligence.findings,now);
 const proposed=input.experiment||designExperiment(intelligence,0,14);
 const readiness=buildReadiness(intelligence,input.experiment,input.result,input.interpretation);
 const executive=executiveReadinessBrief(readiness);
 const reentry=discoveryReentry(intelligence);
 const decisionBrief=buildOpportunityDecisionPage(input.opportunity,readiness,executive,base.hypothesis,proposed,reentry);
 const priorities=[...intelligence.dossier.items.filter(i=>i.lens!=="TEST"&&i.status!=="SUPPORTED")].sort((a,b)=>{
  const rank=(lens:string)=>["COUNTER_EVIDENCE","BUYER","MARKET","ECONOMICS","ENTRY","CHANGE","GEOGRAPHY","COMPETITION"].indexOf(lens);
  return rank(a.lens)-rank(b.lens);
 });
 const actionable=priorities.filter(i=>i.nextVerification).slice(0,4).map(i=>(i.scope&&i.scope!=="SHARED"?i.scope+" · ":"")+i.lens.replaceAll("_"," ")+": "+i.nextVerification);
 decisionBrief.needsProof=[...actionable,...decisionBrief.needsProof];
 const first=priorities.find(i=>i.nextVerification);
 const planned=input.savedExperiment?.test?.trim();
 decisionBrief.nextStep=(reentry.shouldReenter?"Reconsider this version of "+input.opportunity+" before investing more. ":"Keep "+input.opportunity+" in exploration rather than making a major commitment. ")+
  (first?.nextVerification?first.nextVerification+" ":"")+
  (planned?"Your saved proposed test: "+planned+(input.savedExperiment?.time?" ("+input.savedExperiment.time+").":".")+" Record actual responses; revise or stop if evidence contradicts the direction.":"If the evidence still warrants a test: "+proposed.action+" "+proposed.stopRule);
 // The customer may have saved a different proposed test. Do not invent
 // time, budget or approval boundaries for their own plan.
 if(planned)decisionBrief.experiment=undefined;
 return {opportunity:input.opportunity,dossier:intelligence.dossier,intelligence,readiness,decisionBrief,researchComplete:remainingResearch.length===0,remainingResearch,generatedAt:now.toISOString()};
}

export function persistencePatch(pkg:LiveIntelligencePackage){
 return {
  evidenceDossiers:{[pkg.opportunity]:pkg.dossier},
  readiness:{[pkg.opportunity]:pkg.readiness},
  decisionBriefs:{[pkg.opportunity]:pkg.decisionBrief}
 };
}
