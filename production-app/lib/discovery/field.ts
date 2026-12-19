import type {Possibility} from "./possibilities";
import type {DiscoveryProfile} from "./profile";
import type {Synthesis} from "./synthesis";

export type FieldItem={title:string;world:string;lane:string;description:string;reason:string;watch:string;experiment:string};
export type DiscoveryField={curiosities:string[];explore:FieldItem[];unexpected:FieldItem[];knowledge:FieldItem|null};

export function buildDiscoveryField(universe:Possibility[],wanted:string[],avoid:string[],profile:DiscoveryProfile,synthesis:Synthesis,rejectedTitles:readonly string[]=[]):DiscoveryField{
 const score=(p:Possibility)=>
  p.signals.filter(x=>wanted.includes(x)).length*3
  -p.conditions.filter(x=>avoid.includes(x)).length*3
  +(synthesis.directions.includes(p.title)?5:0);
 // A customer rejection is an explicit boundary, not another weak ranking signal.
 const rejected=new Set(rejectedTitles);
 const ranked=[...universe].sort((a,b)=>(Number(rejected.has(a.title))-Number(rejected.has(b.title)))*100+score(b)-score(a));
 const toItem=(p:Possibility):FieldItem=>{
  const matches=p.signals.filter(x=>wanted.includes(x)).slice(0,2);
  const conflicts=p.conditions.filter(x=>avoid.includes(x)).slice(0,2);
  const why=matches.length
   ?"Connects with your interest in "+matches.join(" and ").toLowerCase()+"."
   :p.desc;
  return {title:p.title,world:p.world,lane:p.lane,description:[p.desc,p.activities,p.audience&&`Potential audience: ${p.audience}`,p.incomeModel&&`Possible income: ${p.incomeModel}`].filter(Boolean).join(' '),watch:p.watch,experiment:p.experiment,reason:why+(conflicts.length?" Worth examining carefully because it may involve "+conflicts.join(" and ").toLowerCase()+".":"")};
 };
 // Show credible matches first, then widen the field rather than filling it with near-identical options.
 const candidates=ranked.filter(p=>p.lane!=="SURPRISE ME"&&!rejected.has(p.title));
 const selected:Possibility[]=[];
 const used=new Set<string>();
 const add=(p:Possibility|undefined)=>{if(p&&!used.has(p.title)){selected.push(p);used.add(p.title)}};
 // Category variety is valuable only when it does not displace a substantially stronger fit.
 // With no customer signals, avoid implying that a ranked list is personalized.
 const hasEvidence=wanted.length>0||avoid.length>0;
 if(hasEvidence){
  add(candidates[0]);
  while(selected.length<Math.min(5,candidates.length)){
   const remaining=candidates.filter(p=>!used.has(p.title));
   if(!remaining.length)break;
   const best=score(remaining[0]);
   const represented=new Set(selected.map(p=>p.world));
   const alternate=remaining.find(p=>!represented.has(p.world)&&score(p)>=Math.max(0,best-3));
   add(alternate||remaining[0]);
  }
 }
 // Keep rejected items visible so the customer can reverse a reaction.
 const rejectedItems=universe.filter(p=>rejected.has(p.title)&&p.lane!=="SURPRISE ME");
 const explore=[...selected.filter(p=>!rejected.has(p.title)),...rejectedItems].map(toItem);
 const unexpected=[...(hasEvidence?ranked.filter(p=>p.lane==="SURPRISE ME"&&!rejected.has(p.title)&&!used.has(p.title)).slice(0,2):[]),...universe.filter(p=>p.lane==="SURPRISE ME"&&rejected.has(p.title))].map(toItem);
 const knowledgeCandidate=hasEvidence?ranked.find(p=>p.world==="WHAT YOU KNOW"&&!rejected.has(p.title)&&!used.has(p.title)&&!unexpected.some(x=>x.title===p.title)):undefined;
 return {curiosities:wanted.slice(0,3),explore,unexpected,knowledge:knowledgeCandidate?toItem(knowledgeCandidate):null};
}
