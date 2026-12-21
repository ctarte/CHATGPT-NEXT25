import type {EvidenceSource} from "./evidence";

// Search results commonly repeat tracking URLs or syndicate identical text.
// Preserve meaningful query parameters; never count repeated publishers as independent.
export function evidenceURLKey(value:string):string{
 try{
  const u=new URL(value);if(!["http:","https:"].includes(u.protocol)||u.username||u.password)return "";
  u.hash="";for(const key of [...u.searchParams.keys()])if(/^utm_|^(gclid|fbclid|msclkid|mc_cid|mc_eid)$/i.test(key))u.searchParams.delete(key);
  u.searchParams.sort();
  return u.hostname.toLowerCase().replace(/^www\./,"")+u.pathname.replace(/\/$/,"")+u.search;
 }catch{return ""}
}
export function publisherIdentity(value:string):string{
 try{
  const host=new URL(value).hostname.toLowerCase().replace(/^www\./,"");
  const parts=host.split(".");
  if(parts.length<=2)return host;
  // Conservative grouping for familiar multi-level public suffixes, plus
  // single-agency .gov and university .edu domains. Shared publishers are
  // deliberately counted once; this is not a complete public-suffix database.
  const two=parts.slice(-2).join(".");
  return /^(co\.uk|org\.uk|ac\.uk|gov\.uk|com\.au|org\.au|edu\.au|co\.nz|co\.in|co\.jp)$/.test(two)?parts.slice(-3).join("."):two;
 }catch{return ""}
}
export function isCurrentEvidence(source:EvidenceSource,days:number,now=new Date()):boolean{
 // A search retrieval timestamp is never proof of the claim's publication date.
 const date=source.publishedAt?new Date(source.publishedAt).getTime():NaN;
 return Number.isFinite(date)&&date<=now.getTime()&&date>=now.getTime()-days*86400000;
}
const syndicationKey=(s:EvidenceSource)=>{
 const t=(s.note||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
 return t.length>=100?t:"";
};
export function distinctEvidence(sources:EvidenceSource[]):EvidenceSource[]{
 const urls=new Set<string>(),publishers=new Set<string>(),excerpts=new Set<string>();
 return sources.filter(s=>{
  const url=evidenceURLKey(s.url),publisher=publisherIdentity(s.url),excerpt=syndicationKey(s);
  if(!url||!publisher||urls.has(url)||publishers.has(publisher)||(excerpt&&excerpts.has(excerpt)))return false;
  urls.add(url);publishers.add(publisher);if(excerpt)excerpts.add(excerpt);return true;
 });
}
export function uniqueEvidenceURLs(sources:EvidenceSource[]):EvidenceSource[]{
 const seen=new Set<string>();
 return sources.filter(s=>{const key=evidenceURLKey(s.url);if(!key||seen.has(key))return false;seen.add(key);return true;});
}
export const higherAuthority=(s:EvidenceSource)=>s.authority==="PRIMARY"||s.authority==="AUTHORITATIVE";
