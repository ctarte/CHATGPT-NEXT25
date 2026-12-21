import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync,existsSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
// Node's native TS runner uses explicit suffixes; the app uses bundler imports.
registerHooks({resolve(specifier,context,nextResolve){
 try{return nextResolve(specifier,context)}catch(error){
  if(error.code==='ERR_MODULE_NOT_FOUND'&&/^\.\.?\//.test(specifier)&&!/(?:\.ts|\.js|\.json|\.mjs)$/.test(specifier))return nextResolve(specifier+'.ts',context);
  throw error;
 }
}});
const {buildResearchPlan}=await import('../lib/discovery/researchIntelligence.ts');
const {createEvidenceDossier,applyEvidenceUpdates}=await import('../lib/discovery/evidence.ts');
const {synthesizeFinding}=await import('../lib/discovery/liveResearch.ts');
const {assessResearchConfidence}=await import('../lib/discovery/researchStandards.ts');
const {buildOpportunityIntelligencePlan}=await import('../lib/discovery/opportunityChangeIntelligence.ts');

const {runLiveIntelligence}=await import('../lib/discovery/liveIntelligenceWorkflow.ts');
const {nextResearchTasks}=await import('../lib/discovery/researchOrchestrator.ts');
const {distinctEvidence,evidenceURLKey,isCurrentEvidence}=await import('../lib/discovery/researchEvidencePolicy.ts');
const opportunity='Market Research Analyst';
const now=new Date('2027-01-04T12:00:00Z');
const plan=buildResearchPlan(opportunity,'BOTH',now);
assert(plan.queries.some(q=>q.searches.some(s=>s.includes('2027'))),'Research year did not roll over');
assert(!plan.queries.some(q=>[...q.searches,q.contradictionSearch||''].some(s=>s.includes('2026'))),'Search year remains hardcoded');
const change=buildOpportunityIntelligencePlan(opportunity,now.toISOString());
assert(change.questions.some(q=>q.searches.some(s=>s.includes('2027'))));
assert(!change.questions.some(q=>q.searches.some(s=>s.includes('2026')||s.includes('{CURRENT_YEAR}'))));
const economic=plan.queries.filter(q=>q.lens==='ECONOMICS');
assert.deepEqual(economic.map(q=>q.scope).sort(),['BUSINESS','CAREER']);
const dossier=createEvidenceDossier(opportunity,'BOTH');
assert.deepEqual(dossier.items.filter(x=>x.lens==='ECONOMICS').map(x=>x.scope).sort(),['BUSINESS','CAREER']);
assert.equal(createEvidenceDossier(opportunity,'CAREER').items.filter(x=>x.lens==='ECONOMICS')[0].scope,'CAREER');
assert.equal(createEvidenceDossier(opportunity,'BUSINESS').items.filter(x=>x.lens==='ECONOMICS')[0].scope,'BUSINESS');

// Manually verified benchmark from BLS OOH, checked 2026-12-20. The facts concern
// occupational employment and employee wages, not independent business profits.
const wageEvidence=[
 {title:'Market Research Analysts',url:'https://www.bls.gov/ooh/business-and-financial/market-research-analysts.htm',publisher:'bls.gov',retrievedAt:'2026-12-20',excerpt:'Median employee wage $78,760 in May 2025; employment is projected to grow 7% from 2025 to 2035.',claim:'Employee wage and projected employment of market research analysts.',sourceKind:'GOVERNMENT',basis:'DIRECT',relation:'CONTEXT'},
 {title:'Management Analysts',url:'https://www.bls.gov/ooh/business-and-financial/management-analysts.htm',publisher:'bls.gov',retrievedAt:'2026-12-20',excerpt:'Median annual employee wage $101,860 in May 2025; projected employment growth 10% from 2025 to 2035.',claim:'Employee wage and projected employment of management analysts.',sourceKind:'GOVERNMENT',basis:'DIRECT',relation:'CONTEXT'}
];
const business=synthesizeFinding(economic.find(q=>q.scope==='BUSINESS'),wageEvidence);
assert.equal(business.status,'UNRESOLVED');assert(business.sources.every(s=>s.supports==='CONTEXT'),'Employee wages became business financial evidence');
assert.match(business.claim,/Employee wages and advertised rates do not establish actual business revenue/);
const career=synthesizeFinding(economic.find(q=>q.scope==='CAREER'),wageEvidence);
const updated=applyEvidenceUpdates(dossier,[{...business,finding:business.claim},{...career,finding:career.claim}]);
assert.equal(updated.items.find(x=>x.lens==='ECONOMICS'&&x.scope==='BUSINESS').status,'UNRESOLVED');
const fixtureSource=(host,publishedAt,supports)=>({label:'Synthetic confidence test',url:'https://'+host+'/example',publisher:host,checkedAt:now.toISOString(),publishedAt,authority:'PRIMARY',basis:'DIRECT',supports});
const weak=assessResearchConfidence([fixtureSource('example.com',undefined,'SUPPORTS'),fixtureSource('example.org',undefined,'SUPPORTS'),fixtureSource('example.net','2027-02-01','CONTEXT')],365,now);
assert.notEqual(weak.confidence,'STRONG_EVIDENCE');assert.equal(weak.freshSources,0,'Retrieval date or future date incorrectly counted as publication freshness');
const context=assessResearchConfidence([fixtureSource('example.com','2026-12-01','CONTEXT'),fixtureSource('example.org','2026-12-01','CONTEXT'),fixtureSource('example.net','2026-12-01','CONTEXT')],365,now);
assert.equal(context.confidence,'EARLY_SIGNAL');assert.equal(context.independentPublishers,0,'Context-only results were treated as supporting evidence');
const competition=buildResearchPlan('Specialty Research & Insight Practice','BUSINESS',now).queries.find(q=>q.lens==='COMPETITION');
assert(buildResearchPlan('Specialty Research & Insight Practice','BUSINESS',now).queries.some(q=>q.lens==='ENTRY'&&q.scope==='BUSINESS'&&q.subject==='market research consulting'&&q.searches[0].includes('qualifications')),'Independent practice entry requirements omitted');
assert(buildResearchPlan('Expert-Led Learning Studio','BUSINESS',now).queries.some(q=>q.lens==='ENTRY'),'Education direction entry requirements omitted');
const genericSba=synthesizeFinding(competition,[{title:'Market research and competitive analysis',url:'https://legacy.sba.gov/business-guide/plan-your-business/market-research-competitive-analysis',publisher:'legacy.sba.gov',retrievedAt:now.toISOString(),excerpt:'Market research helps identify customers and competitors; competitive research helps a consulting practice identify market growth.',claim:'General market research and competitive analysis guidance',sourceKind:'GOVERNMENT',basis:'DIRECT',relation:'CONTEXT'}]);
assert.equal(genericSba.sources[0].supports,'CONTEXT','General SBA business guidance misclassified as niche competition evidence');
const market=plan.queries.find(q=>q.lens==='MARKET');
const sameAgency=['www.bls.gov','data.bls.gov'].map(host=>({title:'Market research analyst job growth',url:'https://'+host+'/example',publisher:host,retrievedAt:now.toISOString(),excerpt:'Market research analyst employment and demand growth.',claim:'Market research analyst job growth and demand',sourceKind:'GOVERNMENT',basis:'DIRECT',relation:'CONTEXT'}));
const agency=synthesizeFinding(market,sameAgency);
assert.equal(agency.status,'UNRESOLVED','Subdomains of one government agency counted as independent publishers');
// Regression cases are synthetic. They test the evidence policy, not market facts.
const evidence=(host,excerpt,extra={})=>({title:'Market research consulting services',url:'https://'+host+'/report',publisher:host,retrievedAt:now.toISOString(),publishedAt:'2026-12-15',excerpt,claim:excerpt,sourceKind:'GOVERNMENT',basis:'INFERRED',relation:'CONTEXT',...extra});
const businessPlan=buildResearchPlan('Specialty Research & Insight Practice','BUSINESS',now);
const bm=businessPlan.queries.find(q=>q.lens==='MARKET');
// Independent benchmark source-page spot-checks (2026-12-21).
// A contract award is a real buyer example, but a public-agency contract is
// not representative individual consultant earnings.
const contract={title:'Media and Market Research Services',url:'https://a856-cityrecord.nyc.gov/RequestDetail/20260505016',publisher:'a856-cityrecord.nyc.gov',publishedAt:'2026-05-11',retrievedAt:now.toISOString(),excerpt:'Public health department solicitation awarded for market research services for public health media campaigns; contract amount $6,000,000.',claim:'Government solicitation award for market research services.',sourceKind:'GOVERNMENT',basis:'DIRECT',relation:'CONTEXT'};
const census={title:'Marketing research and public opinion polling',url:'https://data.census.gov/profile/541910_-_Marketing_research_and_public_opinion_polling?codeset=naics~541910',publisher:'data.census.gov',retrievedAt:now.toISOString(),excerpt:'Census industry profile reports 2023 employer establishments for NAICS 541910 marketing research and public opinion polling.',claim:'Industry establishment count, not individual practice earnings.',sourceKind:'GOVERNMENT',basis:'DIRECT',relation:'CONTEXT'};
assert.equal(synthesizeFinding(bm,[contract],now).sources[0].supports,'SUPPORTS','A specific real buyer contract did not register as a candidate demand example');
assert.equal(synthesizeFinding(bm,[contract],now).status,'UNRESOLVED','A single buyer example became market validation');
assert(synthesizeFinding(businessPlan.queries.find(q=>q.lens==='ECONOMICS'),[contract,census],now).sources.every(s=>s.supports==='CONTEXT'),'Institutional award or industry totals treated as solo-practice earnings');
assert(synthesizeFinding(bm,[census],now).sources[0].supports==='CONTEXT','Industry counts were treated as current purchase proof');
const vague=evidence('example.gov','The consulting market is growing; our research covers broad trends and potential opportunities across industries.');
assert.equal(synthesizeFinding(bm,[vague],now).sources[0].supports,'CONTEXT','Generic market language counted as specific demand');
const actual=evidence('example.gov','Companies hired market research consulting firms under paid contracts for customer research services.');
const confirm=evidence('example.edu','Businesses paid market research consulting providers to conduct an independent customer study.',{sourceKind:'ACADEMIC'});
for(const date of [undefined,'2020-01-01','2027-03-01']){
 const result=synthesizeFinding(bm,[{...actual,publishedAt:date},{...confirm,publishedAt:date}],now);
 assert.equal(result.status,'UNRESOLVED','Undated, stale or future evidence established demand');
}
assert.equal(synthesizeFinding(bm,[actual,confirm],now).status,'SUPPORTED','Specific, dated independent primary evidence did not produce a corroborated candidate signal');
assert.equal(synthesizeFinding(bm,[actual,{...actual,url:'https://data.example.gov/report?utm_source=test'}],now).status,'UNRESOLVED');
const syndicationText='Companies hired market research consulting providers under paid contracts to perform customer research and deliver detailed evidence about their clients.';
assert.equal(synthesizeFinding(bm,[{...actual,excerpt:syndicationText,claim:syndicationText},{...confirm,excerpt:syndicationText,claim:syndicationText}],now).status,'UNRESOLVED','Syndicated duplicate text counted twice');
const oldClaim=synthesizeFinding(bm,[{...actual,publishedAt:undefined},confirm],now);
assert.match(oldClaim.claim,/does not establish/i);
assert(oldClaim.nextVerification.includes('buyer segment'),'No actionable verification follow-up');
assert.equal(evidenceURLKey('https://www.example.gov/report?utm_campaign=ignored&id=3#anchor'),evidenceURLKey('https://example.gov/report?id=3'));
assert(!isCurrentEvidence(fixtureSource('example.gov',undefined,'SUPPORTS'),365,now));
const excerpts=[fixtureSource('example.gov','2026-12-12','SUPPORTS'),fixtureSource('abc.edu','2026-12-15','SUPPORTS'),fixtureSource('sample.gov','2026-12-16','SUPPORTS')].map(s=>({...s,basis:'INFERRED'}));
assert.notEqual(assessResearchConfidence(excerpts,365,now).confidence,'STRONG_EVIDENCE','Unreviewed snippets promoted to strong direct evidence');
const bothPlan=buildResearchPlan('Market Research Analyst','BOTH',now);
const onlyCareer={lens:'ECONOMICS',scope:'CAREER',status:'SUPPORTED',claim:'Synthetic career evidence',sources:[]};
const tasks=nextResearchTasks({id:'scope-test',opportunity,path:'BOTH',plan:bothPlan,createdAt:now.toISOString(),state:'PARTIAL'},[onlyCareer],now);
assert(tasks.some(t=>t.id.includes('BUSINESS-ECONOMICS')&&t.purpose==='GAP'),'Career findings concealed unresolved business economics');
const fakeProvider=async q=>q.lens==='MARKET'?[actual,confirm]:[];
const partial=await runLiveIntelligence({opportunity:'Specialty Research & Insight Practice',path:'BUSINESS',provider:fakeProvider,now,savedExperiment:{test:'Interview three qualified buyers',time:'14 days'}});
assert(!partial.researchComplete&&partial.readiness.commitment==='EXPLORE','Unresolved critical questions were hidden by market sources');
assert(partial.decisionBrief.nextStep.includes('Interview three qualified buyers')&&partial.decisionBrief.needsProof.some(x=>x.includes('BUYER')),'Decision brief lost specific verification or the saved test');
assert(!partial.decisionBrief.experiment,'Invented budget or time for customer-saved test');
console.log('PASS: exact source identity, freshness, conservative source excerpts, scoped coverage and personalized action.');

const capturePath=process.env.DBD_CAPTURED_RESEARCH_JSON;
if(capturePath){
 const capture=JSON.parse(readFileSync(capturePath,'utf8'));
 const canonical=v=>v===null||typeof v!=='object'?(JSON.stringify(v)??'null'):Array.isArray(v)?'['+v.map(canonical).join(',')+']':'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
 assert.equal(capture.provider,'BRAVE');
 assert.equal(createHash('sha256').update(canonical(capture.result)).digest('hex'),capture.result_checksum,'Captured evidence checksum mismatch');
 const original=capture.result.dossier;
 const classification={PRIMARY:'GOVERNMENT',AUTHORITATIVE:'ACADEMIC',INDUSTRY:'TRADE',MARKET_SIGNAL:'MARKETPLACE',ANECDOTAL:'OTHER'};
 let sourceCount=0;const captureNow=new Date('2026-12-20T16:05:00Z');
 const replay=await runLiveIntelligence({opportunity:original.opportunity,path:original.path,now:captureNow,savedExperiment:{test:'Interview three potential fictional clients',time:'14 days'},provider:async q=>{
  const item=original.items.find(i=>i.lens===q.lens&&(i.scope||'SHARED')===(q.scope||'SHARED'));
  const sources=item?.sources||[];sourceCount+=sources.length;
  return sources.map(s=>({title:s.label,url:s.url,publisher:s.publisher,publishedAt:s.publishedAt,retrievedAt:s.checkedAt,excerpt:s.note||'',claim:s.note||'',relation:'CONTEXT',sourceKind:classification[s.authority],basis:'INFERRED'}));
 }});
 assert(sourceCount>=100&&replay.dossier.items.some(i=>i.sources?.length),'Captured real candidates not replayed');
 assert.equal(replay.dossier.items.find(i=>i.lens==='COMPETITION').sources.find(s=>s.publisher==='legacy.sba.gov')?.supports,'CONTEXT','Captured SBA planning guidance was misclassified');
 assert.equal(replay.dossier.items.find(i=>i.lens==='ENTRY').status,'UNRESOLVED','Missing historical entry evidence invented');
 assert.equal(replay.readiness.commitment,'EXPLORE','Candidate evidence overstated readiness');
 assert(!replay.researchComplete&&replay.decisionBrief.nextStep.includes('Interview three potential fictional clients'));
 const result={dossier:replay.dossier,readiness:replay.readiness,decisionBrief:replay.decisionBrief};
 if(process.env.DBD_RECLASSIFIED_RESEARCH_JSON)writeFileSync(process.env.DBD_RECLASSIFIED_RESEARCH_JSON,JSON.stringify({provider:'DEVELOPMENT_FIXTURE',result,result_checksum:createHash('sha256').update(canonical(result)).digest('hex')},null,2));
 console.log('CAPTURED_REPLAY '+JSON.stringify({inputCandidates:sourceCount,lenses:replay.dossier.items.map(i=>({lens:i.lens,status:i.status,candidates:i.sources?.length||0,related:i.sources?.filter(s=>s.supports!=='CONTEXT').length||0})),commitment:replay.readiness.commitment,complete:replay.researchComplete}));
}
console.log('PASS: year rollover, distinct career/business economics, employee wage context only for business, unresolved business profits, and honest publication freshness.');
