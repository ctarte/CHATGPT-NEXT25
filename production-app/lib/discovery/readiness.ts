import type {OpportunityIntelligence} from "./opportunityIntelligence";
import type {ExperimentInterpretation,ExperimentResult} from "./experimentLearning";
import type {Experiment} from "./experimentDesigner";
import {assessResearchConfidence,type ResearchConfidence} from "./researchStandards";

export type ReadinessState="STRONG_SIGNAL"|"PROMISING"|"MIXED"|"UNRESOLVED"|"CAUTION";
export type CommitmentLevel="EXPLORE"|"TEST"|"PILOT"|"PREPARE"|"COMMIT";

export type ReadinessDimension={
 key:"PERSON_FIT"|"MARKET"|"ECONOMICS"|"ENTRY"|"REAL_WORLD"|"RISK"|"REVERSIBILITY";
 label:string;
 state:ReadinessState;
 basis:string;
 unresolved?:string;
};

export type OpportunityReadiness={
 opportunity:string;
 dimensions:ReadinessDimension[];
 commitment:CommitmentLevel;
 headline:string;
 explanation:string;
 unresolved:string[];
 researchConfidence:ResearchConfidence;
 researchLanguage:string;
 hardConstraints:string[];
};

const evidenceState=(intel:OpportunityIntelligence,lens:string):ReadinessState=>{
 const items=intel.dossier.items.filter(i=>i.lens===lens);
 if(items.some(i=>i.status==="CONTRADICTED"))return "CAUTION";
 if(!items.length||items.some(i=>i.status==="UNRESOLVED"))return "UNRESOLVED";
 if(items.some(i=>i.status==="MIXED"))return "MIXED";
 return "PROMISING";
};

export function buildReadiness(intel:OpportunityIntelligence,experiment?:Experiment,result?:ExperimentResult,interpretation?:ExperimentInterpretation):OpportunityReadiness{
 const unresolved=intel.dossier.items.filter(i=>i.status==="UNRESOLVED").map(i=>i.question);
 const critical=intel.dossier.items.filter(i=>["MARKET","BUYER","ECONOMICS","ENTRY"].includes(i.lens));
 const hardConstraints=intel.dossier.items.filter(i=>i.status==="CONTRADICTED"&&["ENTRY","ECONOMICS","COUNTER_EVIDENCE"].includes(i.lens)).map(i=>`${i.lens}: ${i.finding||i.question}`);
 if(interpretation?.state==="REDESIGN")hardConstraints.push(`REAL_WORLD: ${interpretation.language}`);
 // Do not pool unrelated evidence across lenses; the weakest material
 // question limits the confidence of the decision, even with many other links.
 const rank:Record<ResearchConfidence,number>={INSUFFICIENT_EVIDENCE:0,EARLY_SIGNAL:1,USEFUL_SIGNAL:2,STRONG_EVIDENCE:3};
 const assessed=critical.map(item=>{
  const query=intel.job.plan.queries.find(q=>q.lens===item.lens&&(q.scope||"SHARED")===(item.scope||"SHARED"));
  return assessResearchConfidence(item.sources||[],query?.freshnessDays||365,new Date(intel.refreshedAt||intel.job.createdAt));
 });
 const research=assessed.sort((a,b)=>rank[a.confidence]-rank[b.confidence])[0]||assessResearchConfidence([]);
 const resultMismatch=Boolean(result&&experiment&&result.experimentId!==experiment.id);
 const resultIncomplete=Boolean(result&&experiment&&result.attempts<experiment.targetCount);
 const realWorld:ReadinessState=resultMismatch||resultIncomplete?"UNRESOLVED":!interpretation?"UNRESOLVED":interpretation.state==="EXPAND"?"STRONG_SIGNAL":interpretation.state==="REFINE"?"MIXED":interpretation.state==="REDESIGN"?"CAUTION":"UNRESOLVED";
 const dimensions:ReadinessDimension[]=[
  {key:"PERSON_FIT",label:"PERSONAL FIT",state:"PROMISING",basis:"The opportunity earned investigation through Discovery reactions and fit signals.",unresolved:"Personal fit should continue to be tested through behavior, not assumed from assessment answers alone."},
  {key:"MARKET",label:"MARKET EVIDENCE",state:evidenceState(intel,"MARKET"),basis:"Current demand signals in the Opportunity Dossier; scope and applicability require review."},
  {key:"ECONOMICS",label:"ECONOMIC REALITY",state:evidenceState(intel,"ECONOMICS"),basis:"Compensation, pricing, cost and margin evidence in the Opportunity Dossier."},
  {key:"ENTRY",label:"ENTRY FEASIBILITY",state:evidenceState(intel,"ENTRY")==="PROMISING"?"UNRESOLVED":evidenceState(intel,"ENTRY"),basis:"Documented requirements are not proof that your own credentials, capital, capabilities or access meet them."},
  {key:"REAL_WORLD",label:"REAL-WORLD RESPONSE",state:realWorld,basis:resultMismatch?"The recorded result does not belong to this experiment.":resultIncomplete&&experiment?`The experiment has ${result?.attempts||0} of ${experiment.targetCount} planned attempts. Complete the test before treating the result as decision evidence.`:interpretation?.language||"No completed behavioral experiment has been interpreted yet."},
  {key:"RISK",label:"UNRESOLVED RISK",state:unresolved.length?"UNRESOLVED":"PROMISING",basis:unresolved.length?`${unresolved.length} important evidence questions remain open.`:"No required evidence question remains unresolved."},
  {key:"REVERSIBILITY",label:"REVERSIBILITY",state:experiment&&experiment.maxSpend<=500&&experiment.timeboxDays<=21?"STRONG_SIGNAL":"PROMISING",basis:experiment?`Current test is capped at $${experiment.maxSpend} and ${experiment.timeboxDays} days.`:"The next step should remain small and reversible."}
 ];
 const materialConstraint=hardConstraints.length>0;
 const caution=dimensions.some(d=>d.state==="CAUTION");
 const open=dimensions.some(d=>d.state==="UNRESOLVED");
 const strong=realWorld==="STRONG_SIGNAL"&&!caution&&!open;
 const researchTooWeak=research.confidence==="INSUFFICIENT_EVIDENCE"||research.confidence==="EARLY_SIGNAL";
 const commitment:CommitmentLevel=materialConstraint?"EXPLORE":caution?"EXPLORE":researchTooWeak?"EXPLORE":open?"TEST":strong?"PILOT":"TEST";
 return {
  opportunity:intel.dossier.opportunity,
  dimensions,
  commitment,
  headline:materialConstraint?"STOP AND REDESIGN THIS VERSION BEFORE YOU INVEST MORE.":caution?"THIS VERSION NEEDS WORK BEFORE YOU INVEST MORE.":researchTooWeak?"THE RESEARCH IS NOT STRONG ENOUGH YET. KEEP INVESTIGATING.":open?"INTERESTING SIGNALS. IMPORTANT QUESTIONS ARE STILL OPEN.":strong?"THE EVIDENCE JUSTIFIES A LARGER—but still controlled—TEST.":"PROMISING ENOUGH TO KEEP TESTING. NOT ENOUGH TO MAKE A LEAP.",
  explanation:"Readiness is shown by dimension rather than compressed into a single match score. Different kinds of evidence deserve different weight.",
  unresolved,
  researchConfidence:research.confidence,
  researchLanguage:research.language,
  hardConstraints
 };
}
