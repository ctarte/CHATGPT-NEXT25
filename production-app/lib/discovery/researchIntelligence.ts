import type {EvidenceLens,SourceAuthority} from "./evidence";

export type ResearchQuery={
 lens:EvidenceLens;
 scope?:"SHARED"|"CAREER"|"BUSINESS";
 subject?:string;
 subjectAlternatives?:string[];
 path?:"CAREER"|"BUSINESS"|"BOTH";
 question:string;
 searches:string[];
 preferredAuthorities:SourceAuthority[];
 freshnessDays:number;
 minimumIndependentSources:number;
 contradictionSearch?:string;
};

export type ResearchPlan={
 opportunity:string;
 path:"CAREER"|"BUSINESS"|"BOTH";
 category:"EMPLOYMENT"|"ADVISORY"|"EDUCATION"|"CREATOR"|"ACQUISITION"|"SERVICE_BUSINESS"|"GENERAL";
 queries:ResearchQuery[];
};

function classify(title:string,path:ResearchPlan["path"]):ResearchPlan["category"]{
 const t=title.toLowerCase();
 if(path==="CAREER")return "EMPLOYMENT";
 if(/fractional|adviser|advisor|consult|expert/.test(t))return "ADVISORY";
 if(/teach|learning|course|education|workshop/.test(t))return "EDUCATION";
 if(/publish|write|creator|media|newsletter/.test(t))return "CREATOR";
 if(/acquisition|buy a business|search fund/.test(t))return "ACQUISITION";
 if(path==="BUSINESS")return "SERVICE_BUSINESS";
 return "GENERAL";
}

const base=(opportunity:string,year:number):ResearchQuery[]=>[
 {lens:"MARKET",question:"Can we observe current demand?",searches:[`${opportunity} demand market ${year}`,`${opportunity} hiring customers ${year}`],preferredAuthorities:["PRIMARY","AUTHORITATIVE","INDUSTRY"],freshnessDays:365,minimumIndependentSources:2,contradictionSearch:`${opportunity} decline layoffs closures challenges ${year}`},
 {lens:"CHANGE",question:"What is changing the value of this work?",searches:[`${opportunity} AI automation technology regulation trends ${year}`],preferredAuthorities:["PRIMARY","AUTHORITATIVE","INDUSTRY"],freshnessDays:365,minimumIndependentSources:2,contradictionSearch:`${opportunity} displaced automated obsolete risk`},
 {lens:"GEOGRAPHY",question:"Where are the strongest markets, can this be done remotely, and does where the customer lives materially affect access to this opportunity?",searches:[`${opportunity} strongest US cities states markets employers clients ${year}`,`${opportunity} remote hybrid onsite United States jobs clients ${year}`,`${opportunity} location requirements geographic concentration remote national market`],preferredAuthorities:["PRIMARY","AUTHORITATIVE","INDUSTRY","MARKET_SIGNAL"],freshnessDays:365,minimumIndependentSources:2,contradictionSearch:`${opportunity} onsite only location dependent licensing state restrictions remote limitations`}
];

const categoryQueries=(category:ResearchPlan["category"],opportunity:string,year:number):ResearchQuery[]=>{
 if(category==="EMPLOYMENT")return [
  {lens:"BUYER",question:"Which employers are hiring adjacent roles now?",searches:[`${opportunity} jobs employers hiring`],preferredAuthorities:["PRIMARY","AUTHORITATIVE"],freshnessDays:90,minimumIndependentSources:3},
  {lens:"ENTRY",question:"What experience, skills, credentials, and practical barriers determine whether someone can realistically enter this field, and which requirements are truly required versus merely preferred?",searches:[`${opportunity} jobs required preferred qualifications experience skills`,`${opportunity} job postings minimum requirements credentials certification degree`,`${opportunity} entry barriers experience required hiring qualifications`],preferredAuthorities:["PRIMARY","AUTHORITATIVE","INDUSTRY"],freshnessDays:90,minimumIndependentSources:3,contradictionSearch:`${opportunity} no degree no certification alternative qualifications transferable experience`}
 ];
 if(category==="ADVISORY")return [
  {lens:"BUYER",question:"Who actually hires, retains, or pays for this outside expertise, who makes the buying decision, and what business problem triggers the purchase?",searches:[`${opportunity} companies hire retain fractional consultant CEO founder clients`,`${opportunity} buyer CEO founder owner decision maker engage outside adviser`,`${opportunity} client case study hired retained fractional adviser business problem`],preferredAuthorities:["PRIMARY","INDUSTRY","MARKET_SIGNAL"],freshnessDays:365,minimumIndependentSources:3,contradictionSearch:`${opportunity} companies do not hire fractional consultant objections alternatives in-house`},
  {lens:"ENTRY",question:"For this advisory field, what is actually required to become credible enough for clients to hire someone: formal degrees or certifications, demonstrated executive/professional experience, a track record of results, specialized expertise, or some combination? Distinguish true entry requirements from optional credibility enhancers.",searches:[`${opportunity} client hiring requirements adviser consultant executive experience track record`,`${opportunity} fractional adviser consultant qualifications experience results case study clients`,`${opportunity} professional association qualifications fractional executive consultant`,`${opportunity} degree certification required versus experience consultant adviser`],preferredAuthorities:["PRIMARY","AUTHORITATIVE","INDUSTRY"],freshnessDays:365,minimumIndependentSources:4,contradictionSearch:`${opportunity} clients hire based on experience track record no degree certification required transferable executive experience`},
  {lens:"COMPETITION",question:"How are comparable experts positioned and sold?",searches:[`${opportunity} consulting firms fractional services pricing`],preferredAuthorities:["PRIMARY","INDUSTRY","MARKET_SIGNAL"],freshnessDays:365,minimumIndependentSources:3}
 ];
 if(category==="EDUCATION")return [
  {lens:"BUYER",question:"Who pays to learn this, and in what format?",searches:[`${opportunity} course workshop training buyers`],preferredAuthorities:["PRIMARY","INDUSTRY","MARKET_SIGNAL"],freshnessDays:365,minimumIndependentSources:3},
  {lens:"ENTRY",question:"What credentials, subject expertise, teaching experience, delivery costs and permissions are actually required, rather than optional?",searches:[`${opportunity} instructor requirements credentials education licensing course delivery`],preferredAuthorities:["PRIMARY","AUTHORITATIVE","INDUSTRY"],freshnessDays:730,minimumIndependentSources:2,contradictionSearch:`${opportunity} optional certification no license experience independent instructors`},
  {lens:"COMPETITION",question:"What learning alternatives already exist?",searches:[`${opportunity} courses workshops certification alternatives`],preferredAuthorities:["PRIMARY","MARKET_SIGNAL"],freshnessDays:365,minimumIndependentSources:4}
 ];
 if(category==="ACQUISITION")return [
  {lens:"ENTRY",question:"What capital, financing and operator requirements shape entry?",searches:[`${opportunity} acquisition financing SBA equity requirements`],preferredAuthorities:["PRIMARY","AUTHORITATIVE","INDUSTRY"],freshnessDays:365,minimumIndependentSources:3},
  {lens:"MARKET",question:"Is there a healthy supply of businesses matching this thesis?",searches:[`${opportunity} businesses for sale multiples deal volume ${year}`],preferredAuthorities:["AUTHORITATIVE","INDUSTRY","MARKET_SIGNAL"],freshnessDays:365,minimumIndependentSources:3}
 ];
 return [
  {lens:"BUYER",question:"Who has the problem and budget to pay for this?",searches:[`${opportunity} customers buyers use cases`],preferredAuthorities:["PRIMARY","INDUSTRY","MARKET_SIGNAL"],freshnessDays:365,minimumIndependentSources:3},
  {lens:"ENTRY",question:"What experience, demonstrated expertise, required licenses, startup resources and client credibility are needed to enter this independent practice? Distinguish mandatory requirements from preferences.",searches:[`${opportunity} independent practice required qualifications client experience licensing credentials`,`${opportunity} starting consulting business client requirements skills track record`],preferredAuthorities:["PRIMARY","AUTHORITATIVE","INDUSTRY"],freshnessDays:730,minimumIndependentSources:2,contradictionSearch:`${opportunity} optional certifications no degree requirements business entry barriers`},
  {lens:"COMPETITION",question:"What are buyers using instead?",searches:[`${opportunity} competitors alternatives pricing`],preferredAuthorities:["PRIMARY","INDUSTRY","MARKET_SIGNAL"],freshnessDays:365,minimumIndependentSources:3}
 ];
};

function economicsQueries(opportunity:string,path:ResearchPlan["path"],year:number):ResearchQuery[]{
 const career:ResearchQuery={lens:"ECONOMICS",scope:"CAREER",question:"What salary, employee compensation and benefits are typical for related employment, with dates, geography and occupational boundaries?",searches:[`${opportunity} employee wages compensation salary BLS ${year}`,`${opportunity} job postings salary range hiring ${year}`],preferredAuthorities:["PRIMARY","AUTHORITATIVE","INDUSTRY"],freshnessDays:730,minimumIndependentSources:2,contradictionSearch:`${opportunity} low employee pay benefits part time compensation constraints`};
 const business:ResearchQuery={lens:"ECONOMICS",scope:"BUSINESS",question:"What do independent practice fees, buyer budgets, costs, billable utilization and profit look like? Employee salaries are not business revenue.",searches:[`${opportunity} independent consulting project fees client pricing costs margins ${year}`,`${opportunity} business client budgets retainer pricing operating expenses ${year}`],preferredAuthorities:["PRIMARY","AUTHORITATIVE","INDUSTRY"],freshnessDays:730,minimumIndependentSources:2,contradictionSearch:`${opportunity} independent business low fees margin pressure client acquisition operating costs`};
 return path==="CAREER"?[career]:path==="BUSINESS"?[business]:[career,business];
}
export function buildResearchPlan(opportunity:string,path:ResearchPlan["path"],now=new Date()):ResearchPlan{
 const year=now.getUTCFullYear();
 const category=classify(opportunity,path);
 // The personalized label is not a standard occupation. Use a precise adjacent
 // industry search phrase, without altering the customer's saved direction.
 const searchTitle=opportunity==="Specialty Research & Insight Practice"?"market research consulting":opportunity;
 const specific=path==="BOTH"
  ?[
    ...categoryQueries("EMPLOYMENT",searchTitle,year).map(q=>({...q,scope:"CAREER" as const})),
    ...categoryQueries("SERVICE_BUSINESS",searchTitle,year).map(q=>({...q,scope:"BUSINESS" as const}))
   ]
  :categoryQueries(category,searchTitle,year).map(q=>({...q,scope:path as "CAREER"|"BUSINESS"}));
 const queries:ResearchQuery[]=[...base(searchTitle,year).map(q=>({...q,scope:"SHARED" as const})),...economicsQueries(searchTitle,path,year),...specific,{lens:"COUNTER_EVIDENCE",scope:"SHARED",question:"What would make us stop pursuing this version?",searches:[`${searchTitle} failure challenges complaints declining demand`],preferredAuthorities:["PRIMARY","AUTHORITATIVE","INDUSTRY","MARKET_SIGNAL"],freshnessDays:730,minimumIndependentSources:2,contradictionSearch:`${searchTitle} evidence of durable demand growth`}];
 // Personalized names are hypotheses, not industry terms. This mapped
 // direction has a specific searchable adjacent sector. Procurement awards
 // answer buyer/demand questions; sector totals and employee pay are context,
 // not an independent consultant's earnings forecast.
 const specialty:Partial<Record<EvidenceLens,string[]>>={
  MARKET:[`"market research services" contract award customer research ${year}`,`NAICS 541910 marketing research public opinion polling establishments revenue ${year}`],
  BUYER:[`"market research services" contract awarded request for proposals agency buyer ${year}`,`market research services customer research contract award client case study ${year}`],
  ECONOMICS:[`"market research services" independent consultant project fees buyer budgets billable hours`,`market research consulting project pricing client fees operating costs margin ${year}`],
  ENTRY:[`"market research services" request for proposals minimum qualifications experience requirements`,`independent market research consultant client requirements skills certification`],
  GEOGRAPHY:[`NAICS 541910 marketing research establishments by state geographic concentration`,`"market research services" remote nationwide client engagement ${year}`],
  CHANGE:[`"market research industry" AI adoption survey research buyer demand ${year}`,`"market research services" AI automation client research procurement trends ${year}`],
  COMPETITION:[`"market research services" consulting firm offers competitive intelligence customer research pricing`,`"market research services" competitors alternatives in-house research external provider`],
  COUNTER_EVIDENCE:[`"market research services" pricing pressure client acquisition AI substitution declining demand ${year}`]
 };
 const mapped=opportunity==="Specialty Research & Insight Practice"&&path==="BUSINESS";
 return {opportunity,path,category,queries:queries.map(q=>({...q,subject:searchTitle,path,...(mapped?{subjectAlternatives:["market research services","marketing research","market research industry","market research consultant","market research firms"],searches:specialty[q.lens]||q.searches}: {})}))};
}
