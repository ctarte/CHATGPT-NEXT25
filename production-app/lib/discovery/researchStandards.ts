import type {EvidenceSource,SourceAuthority} from "./evidence";
import {distinctEvidence,isCurrentEvidence,higherAuthority} from "./researchEvidencePolicy";

export type ResearchConfidence="STRONG_EVIDENCE"|"USEFUL_SIGNAL"|"EARLY_SIGNAL"|"INSUFFICIENT_EVIDENCE";

export type SourceStandard={
 authority:SourceAuthority;
 role:string;
 use:string;
 caution:string;
};

export const sourceStandards:SourceStandard[]=[
 {authority:"PRIMARY",role:"Direct evidence",use:"Government, regulators, employers, companies and other first-party records for observable facts, requirements, openings, filings and current activity.",caution:"A company can accurately describe itself while still presenting its own interests."},
 {authority:"AUTHORITATIVE",role:"Independent expertise",use:"Academic, statistical and other authoritative research for structural trends, labor markets, demographics and documented change.",caution:"Methodology, population and publication date must match the question being asked."},
 {authority:"INDUSTRY",role:"Sector context",use:"Trade bodies and high-quality industry reporting for market change, practitioner context and developing patterns.",caution:"Industry narratives can amplify fashionable themes before durable demand is proven."},
 {authority:"MARKET_SIGNAL",role:"Behavioral signal",use:"Job postings, marketplaces, pricing, transactions and other observable activity that can reveal real-world demand.",caution:"A listing or asking price is a signal, not proof of a completed transaction or durable market."},
 {authority:"ANECDOTAL",role:"Question generator",use:"Community discussions and individual experiences for discovering objections, language and questions worth investigating.",caution:"Never use anecdote alone to establish market demand, economics or a structural trend."}
];

export function assessResearchConfidence(sources:EvidenceSource[],freshnessDays=365,now=new Date()){
 const relevant=sources.filter(s=>s.supports!=="CONTEXT");
 const independent=distinctEvidence(relevant).length;
 const fresh=relevant.filter(s=>isCurrentEvidence(s,freshnessDays,now));
 const strong=distinctEvidence(fresh.filter(higherAuthority));
 const current=distinctEvidence(fresh);
 const support=distinctEvidence(fresh.filter(s=>s.supports==="SUPPORTS"));
 const challenge=distinctEvidence(fresh.filter(s=>s.supports==="CHALLENGES"));
 let confidence:ResearchConfidence="INSUFFICIENT_EVIDENCE";
 // Search excerpts alone are inferred. Strong evidence requires current,
 // independent source streams including directly confirmed primary evidence.
 if(current.length>=3&&strong.some(s=>s.basis==="DIRECT")&&!(support.length&&challenge.length))confidence="STRONG_EVIDENCE";
 else if(current.length>=2&&strong.length>=1)confidence="USEFUL_SIGNAL";
 else if(sources.length>=1)confidence="EARLY_SIGNAL";
 return {
  confidence,independentPublishers:independent,primaryOrAuthoritative:strong.length,
  freshSources:current.length,supportingSources:support.length,challengingSources:challenge.length,
  hasCounterEvidence:challenge.length>0,
  language:confidence==="STRONG_EVIDENCE"
   ?"Multiple current, independent source streams include direct primary evidence. This supports a careful next step, not a guarantee."
   :confidence==="USEFUL_SIGNAL"
   ?"Current independent candidate evidence is useful for planning a verification or test; full-source review is still needed."
   :confidence==="EARLY_SIGNAL"
   ?"We found early candidate signals or background only. They do not establish a durable trend or feasibility."
   :"There is not enough current, independent evidence to draw a useful conclusion."
 };
}

export function researchQualityRules(){
 return [
  "Prefer direct and authoritative evidence for factual claims.",
  "Use industry sources for context, not as the sole proof of a structural trend.",
  "Treat marketplaces, postings and pricing as market signals rather than completed outcomes.",
  "Use anecdotes to discover questions—not to validate demand.",
  "Require independent publishers; repeated articles tracing back to one source count as one evidence stream.",
  "Match freshness to the question. Fast-changing technology, hiring and market signals require newer evidence than structural demographic context.",
  "Search deliberately for evidence that challenges the thesis.",
  "Keep unresolved questions visible rather than converting uncertainty into confidence.",
  "Separate what a source directly shows from what we infer or synthesize.",
  "End research with a reversible real-world test whenever research alone cannot resolve the decision."
 ];
}
