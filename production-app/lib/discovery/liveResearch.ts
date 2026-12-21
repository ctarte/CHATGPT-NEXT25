import type {EvidenceBasis,EvidenceLens,EvidenceSource,EvidenceStatus,SourceAuthority} from "./evidence";
import type {ResearchPlan,ResearchQuery} from "./researchIntelligence";
import {distinctEvidence,uniqueEvidenceURLs,isCurrentEvidence,higherAuthority} from "./researchEvidencePolicy";

export type RawResearchResult={
 title:string;
 url:string;
 publisher?:string;
 publishedAt?:string;
 retrievedAt:string;
 excerpt?:string;
 claim:string;
 relation:"SUPPORTS"|"CHALLENGES"|"CONTEXT";
 sourceKind?:"GOVERNMENT"|"REGULATOR"|"EMPLOYER"|"COMPANY"|"ACADEMIC"|"TRADE"|"MARKETPLACE"|"NEWS"|"COMMUNITY"|"OTHER";
 basis?:EvidenceBasis;
};

export type NormalizedFinding={
 lens:EvidenceLens;
 scope?:"SHARED"|"CAREER"|"BUSINESS";
 claim:string;
 status:EvidenceStatus;
 sources:EvidenceSource[];
 uncertainty?:string;
 nextVerification?:string;
};

export type ClaimEvaluation={
 relation:"SUPPORTS"|"CHALLENGES"|"CONTEXT";
 confidence:"HIGH"|"MEDIUM"|"LOW";
 rationale:string;
};

const STOP=new Set(["and","with","what","your","the","this","for","work","practice","studio","direction","opportunity"]);
const terms=(value:string)=>value.toLowerCase().replace(/&#x27;|&#39;|&apos;/g,"'").replace(/[^a-z0-9 ]/g," ").split(/\s+/).filter(w=>w.length>=3).map(w=>w.replace(/^marketing$/,"market").replace(/adviser(s)?$/,"advisor").replace(/consultants?$/,"consulting").replace(/ies$/,"y").replace(/s$/,""));
const subjectMatches=(q:ResearchQuery,r:RawResearchResult)=>{
 const subjects=[q.subject||q.searches[0]||"",...(q.subjectAlternatives||[])];
 const title=terms(r.title),excerpt=terms(r.excerpt||r.claim);
 const words=new Set([...title,...excerpt]);
 return subjects.some(value=>{
  const subject=terms(value).filter(w=>!STOP.has(w)&&!/^(20\d{2})$/.test(w));
  const found=subject.filter(w=>words.has(w)).length;
  if(!subject.length||found<Math.min(subject.length,Math.max(2,Math.ceil(subject.length*.67))))return false;
  return subject.length<2||subject.some((w,i)=>i+1<subject.length&&[title,excerpt].some(t=>t.some((x,j)=>x===w&&t[j+1]===subject[i+1])));
 });
};
const observation=(r:RawResearchResult)=>r.excerpt||r.claim||"";
const reasonableText=(r:RawResearchResult)=>observation(r).toLowerCase();
const activity=/\b(hir(?:e|es|ed|ing)|job openings?|job postings?|open positions?|employment (?:grew|growth|projected|increased|declined)|projected to grow|paid|pays?|purchased?|contract(?:s|ed)?|retained|commissioned|buyer budgets?|client spending|market demand (?:grew|increased|rose|fell|declined)|demand (?:grew|increased|rose|fell|declined|is rising|is falling)|orders?|sales (?:grew|increased|rose|fell|declined))\b/;
const paidBusiness=/\b(client spending|buyer budgets?|paid (?:for|client|contract)|client contracts?|contract awards?|contract awarded|solicitation awarded|contract amount|commissioned|purchased?|retained|(?:clients?|buyers?|businesses|companies) (?:pay|paid|hire|hired|retain|retained|commission|contract(?:ed)?|purchase(?:d)?)|consulting (?:revenue|fees)|demand for (?:market research|consulting|research services))\b/;
const materialRisk=/\b(declin(?:e|ed|ing)|fall(?:en|ing)?|layoffs?|closures?|displac(?:ed|ement)|obsole(?:te|scence)|weak demand|lower demand|margin pressure|pricing pressure|fee pressure|unprofitable|client churn|oversupply|losing clients|cannot (?:enter|qualify)|no longer (?:hire|buy|pay)|licensing barriers?|prohibits?|not profitable|failure rate)\b/;
const futureRisk=/\b(risk|challenge|could|may|might|potential|possible|expected|forecast|projected)\b/;
const amounts=/(?:\$\s?\d|\b\d+(?:\.\d+)?\s?(?:percent|%|dollars?|usd)\b)/i;
const requirement=/\b(required|must have|must hold|must possess|minimum|mandatory|prerequisite|preferred|not required|no (?:degree|license|certification) required|eligibility|licensing requirements?)\b/;
export function evaluateResearchResult(query:ResearchQuery,result:RawResearchResult):ClaimEvaluation{
 const context=(rationale:string):ClaimEvaluation=>({relation:"CONTEXT",confidence:"LOW",rationale});
 if(!subjectMatches(query,result))return context("The retrieved text does not describe this opportunity specifically enough.");
 const t=reasonableText(result);
 if(t.trim().length<30)return context("A title alone is not evidence.");
 // General planning and promotional speculation are valuable questions,
 // not observations that establish market demand, fees or competition.
 if(/\/business-guide\/|\/counseling\//i.test(result.url)&&/(\.|^)sba\.gov$/i.test(result.publisher||""))
  return context("General business planning guidance, not direct evidence about this opportunity.");
 const business=query.scope==="BUSINESS"||query.path==="BUSINESS";
 const employee=query.scope==="CAREER"||query.path==="CAREER";
 let direct=false;
 switch(query.lens){
  case "MARKET": direct=business?paidBusiness.test(t):activity.test(t);break;
  case "BUYER": direct=business?paidBusiness.test(t):/\b(employers?|companies|organizations?|hiring managers?|recruiters?)\b/.test(t)&&activity.test(t);break;
  case "ECONOMICS":direct=amounts.test(t)&&scopedEconomicSignal(query,result);break;
  case "ENTRY":direct=requirement.test(t)&&lensClaimSignal("ENTRY",result);break;
  case "GEOGRAPHY":direct=geographyClaimSignal(result)&&!/\b(hq|headquarters|global offices|location:|based in)\b/.test(t)&&/\b(remote|hybrid|onsite|on-site|work from home|must reside|clients? in|jobs? in|hiring in|state licensing|employment concentration|nationally|nationwide)\b/.test(t);break;
  case "COMPETITION":direct=/\b(alternative to|instead of|competes with|competitors include|competing providers|(?:offers?|provides?) (?:market research|consulting|research services|(?:a )?workshop|training|courses?)|case study|service fees|project fees|retainer)\b/.test(t);break;
  case "CHANGE":direct=lensClaimSignal("CHANGE",result)&&(/\b(adopt(?:ed|ion)|automat(?:ed|ion)|replac(?:ed|ement)|reduc(?:ed|tion)|increas(?:ed|ing)|implemented|changes? to|new regulation|rule (?:requires|takes effect)|survey|study|report)\b/.test(t));break;
  case "COUNTER_EVIDENCE": direct=counterEvidenceClaimSignal(result)&&materialRisk.test(t);break;
  default: direct=false;
 }
 if(!direct)return context("Relevant background, but the retrieved excerpt does not establish a concrete observation for this question.");
 // Evidence of a requirement or a competitor is not evidence that this
 // particular customer can satisfy it; never interpret it as a fit verdict.
 const adverse=materialRisk.test(t)&&!(/\b(no|not|without)\s+(?:evidence of |significant )?(?:decline|layoffs?|closures?|pricing pressure|margin pressure)\b/.test(t));
 if(query.lens==="COUNTER_EVIDENCE"&&!adverse)return context("A positive result is not proof that risks are absent.");
 if(business&&query.lens==="MARKET"&&!paidBusiness.test(t))return context("Employee employment evidence alone does not establish independent-practice demand.");
 return {relation:adverse?"CHALLENGES":"SUPPORTS",confidence:futureRisk.test(t)?"LOW":"MEDIUM",rationale:"The excerpt contains a question-specific candidate observation; the full source must be checked before relying on it."};
}

export type ResearchJob={
 id:string;
 opportunity:string;
 path:ResearchPlan["path"];
 createdAt:string;
 plan:ResearchPlan;
 state:"PLANNED"|"RUNNING"|"PARTIAL"|"COMPLETE"|"FAILED";
};

function authority(kind:RawResearchResult["sourceKind"]):SourceAuthority{
 if(kind==="GOVERNMENT"||kind==="REGULATOR"||kind==="EMPLOYER"||kind==="COMPANY")return "PRIMARY";
 if(kind==="ACADEMIC")return "AUTHORITATIVE";
 if(kind==="TRADE"||kind==="NEWS")return "INDUSTRY";
 if(kind==="MARKETPLACE")return "MARKET_SIGNAL";
 return "ANECDOTAL";
}

export function normalizeSource(raw:RawResearchResult):EvidenceSource{
 return {
  label:raw.title,
  url:raw.url,
  publisher:raw.publisher,
  publishedAt:raw.publishedAt,
  checkedAt:raw.retrievedAt,
  authority:authority(raw.sourceKind),
  basis:raw.basis||"DIRECT",
  supports:raw.relation,
  note:raw.excerpt
 };
}

const geographyClaimSignal=(r:RawResearchResult)=>{
 const t=`${r.title} ${r.excerpt||""} ${r.claim||""}`.toLowerCase();
 const access=/\b(remote|hybrid|onsite|on-site|work from home|nationwide|nationally|across the united states|anywhere in the united states)\b/.test(t);
 const constraint=/\b(license|licensing|licensed|state restriction|travel required|must reside|residency|local presence|in-person|commute|relocation)\b/.test(t);
 const activity=/\b(demand|jobs?|openings?|clients?|customers?|employers?|market|concentration|hiring|opportunities|workforce)\b/.test(t);
 const place=/\b(alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming)\b/.test(t);
 const headquarters=/\b(hq|headquarters|founded|based in)\b/.test(t);
 return access||constraint||(place&&activity&&!headquarters);
};

const lensClaimSignal=(lens:EvidenceLens,r:RawResearchResult)=>{
 const t=`${r.title} ${r.excerpt||""} ${r.claim||""}`.toLowerCase();
 const tests:Partial<Record<EvidenceLens,RegExp>>={
  MARKET:/\b(demand|market|customers?|clients?|hiring|jobs?|openings?|adoption|spending|revenue|growth|growing|decline|declining)\b/,
  ECONOMICS:/\b(rate|rates|pricing|price|fee|fees|compensation|salary|revenue|margin|cost|costs|hourly|monthly|annual|retainer|pay|paid|earnings?)\b/,
  CHANGE:/\b(ai|automation|technology|regulation|regulatory|trend|trends|change|changing|disrupt|disruption|replace|replacement|evolve|evolving|future)\b/,
  ENTRY:/\b(experience|skills?|qualification|qualifications|credential|credentials|certification|certifications|degree|degrees|track record|expertise|requirements?|barrier|barriers)\b/,
  COMPETITION:/\b(competitor|competitors|alternative|alternatives|consulting firms?|services?|pricing|positioning|marketplace)\b/,
  COUNTER_EVIDENCE:/\b(failure|failures|risk|risks|challenge|challenges|complaint|complaints|decline|declining|barrier|barriers|weak demand|layoff|layoffs|closure|closures|cost pressure|margin pressure)\b/
 };
 const test=tests[lens];
 return test?test.test(t):true;
};

const counterEvidenceClaimSignal=(r:RawResearchResult)=>{
 const t=`${r.title} ${r.excerpt||""} ${r.claim||""}`.toLowerCase();
 const opportunityRisk=/\b(weak demand|falling demand|declining demand|low demand|client acquisition|acquire clients|customer acquisition|pricing pressure|price pressure|fee pressure|margin pressure|oversupply|saturated|saturation|competition|competitive|regulatory barrier|regulatory barriers|licensing barrier|licensing barriers|displace|displacement|obsolete|obsolescence|layoff|layoffs|closure|closures|low pay|poor economics|unprofitable|profitability|failure rate|business failure|client churn|retention problem|lack of clients|lack of customers)\b/.test(t);
 const opportunityActor=/\b(adviser|advisor|advisory|consultant|consulting|fractional|executive|specialist|practice|firm|firms|service|services|client|clients|customer|customers|buyer|buyers|employer|employers)\b/.test(t);
 return opportunityRisk&&opportunityActor;
};

const buyerClaimSignal=(r:RawResearchResult)=>{
 const t=`${r.title} ${r.excerpt||""} ${r.claim||""}`.toLowerCase();
 const buyer=/\b(founder|owner|ceo|executive|leadership team|management team|employer|company|companies|business|businesses|organization|organizations|client|clients|customer|customers|buyer|buyers)\b/.test(t);
 const purchase=/\b(hire|hires|hiring|hired|retain|retains|retained|engage|engages|engaged|contract|contracts|contracted|pay|pays|paid|purchase|purchases|buy|buys|employ|employs|employed|seeking|looking for)\b/.test(t);
 const outsideExpertise=/\b(adviser|advisor|advisory|consultant|consulting|fractional|interim|outsourced|external|independent|expert|specialist|executive)\b/.test(t);
 return buyer&&purchase&&outsideExpertise;
};

function scopedEconomicSignal(query:ResearchQuery,r:RawResearchResult){
 if(query.lens!=="ECONOMICS")return true;
 const t=`${r.title} ${r.excerpt||""} ${r.claim||""}`.toLowerCase();
 const employee=/\b(wages?|salar(?:y|ies)|employee compensation|hourly pay|job pay|benefits)\b/.test(t);
 const business=/\b(client fees?|project fees?|consulting fees?|retainers?|buyer budgets?|billable (?:hours|time|utilization)|operating costs?|operating expenses?|gross margin|net profit|business revenue|cost of acquiring clients|pricing pressure|margin pressure|competitor pricing)\b/.test(t);
 if(query.scope==="BUSINESS")return business;
 if(query.scope==="CAREER")return employee;
 return false;
}
const verification=(q:ResearchQuery)=>{
 const subject=q.subject||"this direction";
 switch(q.lens){
  case "MARKET":return q.path==="BUSINESS"?"Identify a buyer segment and check actual purchases or recent engagements for "+subject+", rather than relying on broad industry growth.":"Check current openings or measured demand for "+subject+" in the market you could realistically reach.";
  case "BUYER":return q.scope==="CAREER"?"Find specific employers with open roles and note their hiring criteria.":"Identify specific decision-makers, their problem, current alternative and willingness to pay.";
  case "ECONOMICS":return q.scope==="BUSINESS"?"Compare real buyer budgets, quoted project fees, billable capacity and operating costs; do not infer revenue or profit from employee wages.":"Compare dated compensation ranges for matching roles and geography, including benefits and experience requirements.";
  case "ENTRY":return "Verify which requirements are legally mandatory, which are employer or client preferences, and which your existing experience satisfies.";
  case "GEOGRAPHY":return "Check specific locations or remote-work policies and whether licensing, travel or local client access changes feasibility.";
  case "COMPETITION":return "Identify comparable providers, substitutes, actual offers and how buyers choose between them.";
  case "CHANGE":return "Verify documented changes to the work, distinguish current adoption from forecasts, and identify skills or services becoming more or less valuable.";
  case "COUNTER_EVIDENCE":return "Check unsuccessful examples, client acquisition barriers, substitution or pricing pressure; decide what finding would stop this version.";
  default:return q.question;
 }
};
export function synthesizeFinding(query:ResearchQuery,results:RawResearchResult[],now=new Date()):NormalizedFinding{
 const evaluated=results.map(r=>{
  const e=evaluateResearchResult(query,r);
  return {...r,relation:e.relation,basis:r.basis==="DIRECT"&&e.confidence!=="LOW"?"DIRECT":"INFERRED"} as RawResearchResult;
 });
 const rank:Record<SourceAuthority,number>={PRIMARY:5,AUTHORITATIVE:4,INDUSTRY:3,MARKET_SIGNAL:2,ANECDOTAL:1};
 const relationRank:Record<RawResearchResult["relation"],number>={SUPPORTS:3,CHALLENGES:3,CONTEXT:1};
 const freshness=(s:EvidenceSource)=>isCurrentEvidence(s,query.freshnessDays,now);
 const sources=uniqueEvidenceURLs(evaluated.map(normalizeSource).sort((a,b)=>
  relationRank[b.supports]-relationRank[a.supports]||Number(freshness(b))-Number(freshness(a))||rank[b.authority]-rank[a.authority]));
 const relevant=sources.filter(s=>s.supports!=="CONTEXT");
 const current=relevant.filter(freshness);
 const supporting=distinctEvidence(current.filter(s=>s.supports==="SUPPORTS"));
 const challenging=distinctEvidence(current.filter(s=>s.supports==="CHALLENGES"));
 const qualifies=(items:EvidenceSource[])=>items.length>=query.minimumIndependentSources&&items.some(higherAuthority);
 let status:EvidenceStatus="UNRESOLVED";
 if(supporting.length&&challenging.length)status="MIXED";
 else if(qualifies(challenging))status="CONTRADICTED";
 else if(qualifies(supporting)&&query.lens!=="COUNTER_EVIDENCE")status="SUPPORTED";
 const lead=challenging[0]||supporting[0]||relevant[0];
 const sourceName=lead?.label.slice(0,160);
 const action=verification(query);
 const fallback=query.lens==="ECONOMICS"&&query.scope==="BUSINESS"?"Current evidence does not establish independent practice fees, utilization, costs or profit. Employee wages and advertised rates do not establish actual business revenue.":query.lens==="ECONOMICS"&&query.scope==="CAREER"?"Current evidence does not establish representative employee compensation for the specific role.":query.lens==="COUNTER_EVIDENCE"?"No sufficiently relevant current negative evidence has been established; this does not mean risks are absent.":"Current evidence does not establish an answer to this question.";
 const claim=status==="UNRESOLVED"
  ?fallback+(lead?" A candidate worth checking is "+sourceName+".":"")
  :status==="MIXED"
  ?"Current source excerpts point in different directions. Review both "+supporting[0].label.slice(0,120)+" and "+challenging[0].label.slice(0,120)+" before making a decision."
  :status==="CONTRADICTED"
  ?"Several current independent source excerpts indicate a potential constraint or adverse condition. Start by reviewing "+sourceName+"."
  :"Several current independent source excerpts offer a consistent, question-specific signal. Start by reviewing "+sourceName+". This is not proof of personal feasibility or a guaranteed outcome.";
 const n=distinctEvidence(current).length;
 const uncertainty=status==="UNRESOLVED"
  ?"Found "+n+" current independent candidate evidence stream"+(n===1?"":"s")+"; "+query.minimumIndependentSources+" and at least one primary or authoritative source are needed. Undated, stale, or background-only results do not establish the finding."
  :status==="MIXED"?"The current candidate signals disagree; check full source pages and scope.":"Review full source pages, dates and applicability before relying on this finding.";
 return {lens:query.lens,scope:query.scope,claim,status,sources,uncertainty,nextVerification:action};
}
export function createResearchJob(id:string,plan:ResearchPlan,createdAt=new Date().toISOString()):ResearchJob{
 return {id,opportunity:plan.opportunity,path:plan.path,createdAt,plan,state:"PLANNED"};
}
