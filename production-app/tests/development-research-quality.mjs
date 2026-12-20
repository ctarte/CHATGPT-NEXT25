import assert from 'node:assert/strict';
import {buildResearchPlan} from '../lib/discovery/researchIntelligence.ts';
import {createEvidenceDossier,applyEvidenceUpdates} from '../lib/discovery/evidence.ts';
import {synthesizeFinding} from '../lib/discovery/liveResearch.ts';
import {assessResearchConfidence} from '../lib/discovery/researchStandards.ts';
import {buildOpportunityIntelligencePlan} from '../lib/discovery/opportunityChangeIntelligence.ts';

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
assert(buildResearchPlan('Specialty Research & Insight Practice','BUSINESS',now).queries.some(q=>q.lens==='ENTRY'&&q.scope==='BUSINESS'&&q.searches[0].includes('market research consulting')),'Independent practice entry requirements omitted');
assert(buildResearchPlan('Expert-Led Learning Studio','BUSINESS',now).queries.some(q=>q.lens==='ENTRY'),'Education direction entry requirements omitted');
const genericSba=synthesizeFinding(competition,[{title:'Market research and competitive analysis',url:'https://legacy.sba.gov/business-guide/plan-your-business/market-research-competitive-analysis',publisher:'legacy.sba.gov',retrievedAt:now.toISOString(),excerpt:'Market research helps identify customers and competitors; competitive research helps a consulting practice identify market growth.',claim:'General market research and competitive analysis guidance',sourceKind:'GOVERNMENT',basis:'DIRECT',relation:'CONTEXT'}]);
assert.equal(genericSba.sources[0].supports,'CONTEXT','General SBA business guidance misclassified as niche competition evidence');
const market=plan.queries.find(q=>q.lens==='MARKET');
const sameAgency=['www.bls.gov','data.bls.gov'].map(host=>({title:'Market research analyst job growth',url:'https://'+host+'/example',publisher:host,retrievedAt:now.toISOString(),excerpt:'Market research analyst employment and demand growth.',claim:'Market research analyst job growth and demand',sourceKind:'GOVERNMENT',basis:'DIRECT',relation:'CONTEXT'}));
const agency=synthesizeFinding(market,sameAgency);
assert.equal(agency.status,'UNRESOLVED','Subdomains of one government agency counted as independent publishers');
console.log('PASS: year rollover, distinct career/business economics, employee wage context only for business, unresolved business profits, and honest publication freshness.');
