import "server-only";
import type {RawResearchResult} from "../discovery/liveResearch";
import type {ResearchProvider} from "../discovery/liveIntelligenceWorkflow";

type BraveResult={title?:string;url?:string;description?:string;page_age?:string;profile?:{long_name?:string};language?:string};
type BraveResponse={web?:{results?:BraveResult[]}};

function publisher(url:string){
 try{return new URL(url).hostname.replace(/^www\./,"")}catch{return undefined}
}
function sourceKind(url:string):RawResearchResult["sourceKind"]{
 const h=(publisher(url)||"").toLowerCase();
 if(/\.gov$/.test(h))return "GOVERNMENT";
 if(/\.edu$/.test(h))return "ACADEMIC";
 // Recognized job/talent marketplaces are market signals, not primary authorities.
 if(/(^|\.)(linkedin\.com|indeed\.com|glassdoor\.com|ziprecruiter\.com|monster\.com|careerbuilder\.com|dice\.com|wellfound\.com|flexjobs\.com|upwork\.com|fiverr\.com)$/.test(h))return "MARKETPLACE";
 // Established journalism/business publications are useful industry evidence.
 if(/(^|\.)(reuters\.com|apnews\.com|bloomberg\.com|wsj\.com|ft\.com|forbes\.com|fortune\.com|cnbc\.com|businessinsider\.com|fastcompany\.com|inc\.com)$/.test(h))return "NEWS";
 // Known professional/trade bodies are industry evidence. Keep this allowlist narrow.
 if(/(^|\.)(shrm\.org|ama\.org|aicpa-cima\.com|aicpa\.org|cfainstitute\.org|pmi\.org|score\.org)$/.test(h))return "TRADE";
 return "OTHER";
}
async function search(key:string,q:string,freshnessDays?:number){
 if(!key)throw new Error("Development research service is not configured.");
 const u=new URL("https://api.search.brave.com/res/v1/web/search");
 u.searchParams.set("q",q);u.searchParams.set("count","10");u.searchParams.set("country","US");u.searchParams.set("search_lang","en");u.searchParams.set("safesearch","moderate");u.searchParams.set("text_decorations","false");
 if(freshnessDays&&freshnessDays<=365)u.searchParams.set("freshness",freshnessDays<=1?"pd":freshnessDays<=7?"pw":freshnessDays<=31?"pm":"py");
 let r:Response;
 try{r=await fetch(u,{headers:{Accept:"application/json","X-Subscription-Token":key},cache:"no-store",signal:AbortSignal.timeout(12000)})}
 catch(error){throw new Error(error instanceof Error&&error.name==="TimeoutError"?"Brave Search timed out.":"Brave Search transport failed.")}
 if(!r.ok)throw new Error(`Brave Search failed with status ${r.status}.`);
 try{return await r.json() as BraveResponse}catch{throw new Error("Brave Search returned invalid JSON.")}
}
function normalize(data:BraveResponse,relation:RawResearchResult["relation"],retrievedAt:string):RawResearchResult[]{
 return (data.web?.results||[]).filter(x=>{if(!x.url||!x.title||x.url.length>2000)return false;try{const u=new URL(x.url);return (u.protocol==="https:"||u.protocol==="http:")&&!!u.hostname&&!u.username&&!u.password}catch{return false}}).map(x=>({
  title:x.title!.slice(0,300),url:x.url!,publisher:publisher(x.url!),publishedAt:x.page_age,retrievedAt,
  excerpt:x.description?.slice(0,1500),claim:(x.description||x.title!).slice(0,1500),relation,sourceKind:sourceKind(x.url!),basis:"INFERRED"
 }));
}
const authoritySearches=(q:string,lens:string,path:string,scope?:string)=>[
 path==="BUSINESS"||scope==="BUSINESS"
  ? (lens==="MARKET"||lens==="BUYER"||lens==="ENTRY"?`${q} site:gov`:`${q} site:census.gov OR site:bea.gov OR site:sba.gov`)
  : `${q} site:bls.gov OR site:census.gov OR site:bea.gov OR site:sba.gov`,
 `${q} site:.edu`
];

export function createBraveResearchProvider(key:string,oneShot?:{beforeCall:(count:number)=>Promise<void>}):ResearchProvider{
 // Reject pasted spaces, line breaks, non-ASCII characters, or empty values
 // before reserving even one provider call. Never log the key or its length.
 if(!/^[!-~]+$/.test(key))throw new Error("Brave Search credential format invalid.");
 let count=0,lastStart=0;
 async function get(q:string,freshnessDays?:number){
  if(oneShot){
   if(count>=28)throw new Error("Research QA call budget exhausted.");
   const pause=Math.max(0,lastStart+1100-Date.now());if(pause)await new Promise(resolve=>setTimeout(resolve,pause));
   await oneShot.beforeCall(++count);lastStart=Date.now();
  }
  return search(key,q,freshnessDays);
 }
 return async ({searches,contradictionSearch,freshnessDays,preferredAuthorities,lens,path,scope})=>{
 const retrievedAt=new Date().toISOString();
 const authorityQueries=(preferredAuthorities||[]).some(a=>a==="PRIMARY"||a==="AUTHORITATIVE")
  ? authoritySearches(searches[0],lens,path,scope).slice(0,2):[];
 const primaryQueries=oneShot?[searches[0],...(authorityQueries.length?[authorityQueries[0]]:[])]:[...new Set([searches[0],...(authorityQueries.length?[authorityQueries[0]]:[]),...searches.slice(1),...authorityQueries.slice(1)])].slice(0,3);
 const primary:BraveResponse[]=[];
 if(oneShot){for(const q of primaryQueries)primary.push(await get(q,freshnessDays))}
 else primary.push(...await Promise.all(primaryQueries.map(q=>get(q,freshnessDays))));
 // Retrieval only supplies candidates. The claim evaluator decides whether each result supports,
 // challenges, or merely contextualizes the research question.
 const primaryCandidates=primary.flatMap(x=>normalize(x,"CONTEXT",retrievedAt));
 const contradictionCandidates=contradictionSearch?normalize(await get(contradictionSearch,freshnessDays),"CONTEXT",retrievedAt):[];
 return [...primaryCandidates,...contradictionCandidates];
 };
}
